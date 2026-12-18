import React, { useEffect, useState, useRef, useCallback } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { io } from 'socket.io-client';
import { Send, User, MessageSquare, ArrowLeft, AlertCircle, Check, CheckCheck, Building2, ExternalLink } from 'lucide-react';
import StateCard from '../components/StateCard';
import { getStoredUser } from '../utils/authStorage';
import { API_BASE, SOCKET_URL, getStoredToken } from '../utils/apiConfig';

const socket = io(SOCKET_URL, { autoConnect: false });

const Messages = () => {
  const [conversations, setConversations] = useState([]);
  const [activeConv, setActiveConv] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [convError, setConvError] = useState('');
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [msgError, setMsgError] = useState('');
  const [sending, setSending] = useState(false);
  const messagesEndRef = useRef(null);
  const location = useLocation();
  const openConvIdFromNav = location.state?.openConversationId || '';

  const currentUser = getStoredUser();

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const fetchConversations = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setLoadingConvs(false);
      return;
    }
    setLoadingConvs(true);
    setConvError('');
    try {
      const res = await fetch(`${API_BASE}/messaging/conversations`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        const convs = data.data?.conversations || data.conversations || [];
        setConversations(convs);
        if (openConvIdFromNav) {
          const matched = convs.find((c) => c._id === openConvIdFromNav);
          if (matched) setActiveConv(matched);
        }
      } else {
        setConvError(data.message || 'Could not load conversations.');
      }
    } catch (err) {
      console.error('Failed to fetch conversations:', err);
      setConvError('Unable to reach the messaging service.');
    } finally {
      setLoadingConvs(false);
    }
  }, []);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setLoadingConvs(false);
      return undefined;
    }

    socket.auth = { token };
    socket.connect();
    fetchConversations();

    return () => {
      socket.disconnect();
    };
  }, [fetchConversations]);

  const fetchMessages = useCallback(async (conv) => {
    if (!conv) return;
    const token = getStoredToken();
    if (!token) return;

    setLoadingMsgs(true);
    setMsgError('');
    try {
      const res = await fetch(`${API_BASE}/messaging/messages/${conv._id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        const msgs = data.data?.messages || data.messages || [];
        setMessages(msgs);
        setConversations((prev) =>
          prev.map((c) => (c._id === conv._id ? { ...c, unreadCount: 0 } : c))
        );
        window.dispatchEvent(new Event('messages-unread-updated'));
      } else {
        setMsgError(data.message || 'Could not load messages.');
      }
    } catch (err) {
      console.error('Failed to fetch messages:', err);
      setMsgError('Unable to load message history.');
    } finally {
      setLoadingMsgs(false);
    }
  }, []);

  useEffect(() => {
    if (!activeConv) return;
    const token = getStoredToken();
    if (!token) return;

    socket.emit('joinConversation', activeConv._id);
    fetchMessages(activeConv);
  }, [activeConv, fetchMessages]);

  useEffect(() => {
    const handleReceive = (msg) => {
      const msgConvId = msg.conversation?._id || msg.conversation || msg.conversationId;
      const senderId = msg.sender?._id || msg.sender;
      const isFromOther = senderId && senderId !== currentUser._id;

      setConversations((prev) =>
        prev.map((c) => {
          if (c._id !== msgConvId) return c;
          const isOpen = activeConv?._id === c._id;
          return {
            ...c,
            lastMessage: msg.messageText || c.lastMessage,
            unreadCount: isOpen ? 0 : (c.unreadCount || 0) + (isFromOther ? 1 : 0)
          };
        })
      );

      if (activeConv && msgConvId === activeConv._id) {
        setMessages((prev) => [...prev, msg]);
        if (isFromOther) {
          const token = getStoredToken();
          if (token) {
            fetch(`${API_BASE}/messaging/conversations/${activeConv._id}/read`, {
              method: 'PATCH',
              headers: { Authorization: `Bearer ${token}` }
            })
              .then(() => window.dispatchEvent(new Event('messages-unread-updated')))
              .catch(() => {});
          }
        }
      }
    };

    const handleMessagesRead = ({ conversationId, readBy, readAt }) => {
      if (!activeConv || conversationId !== activeConv._id || readBy === currentUser._id) return;
      setMessages((prev) =>
        prev.map((m) => {
          const sid = m.sender?._id || m.sender;
          if (sid === currentUser._id && !m.readAt) {
            return { ...m, readAt: readAt || new Date().toISOString() };
          }
          return m;
        })
      );
    };

    socket.on('receiveMessage', handleReceive);
    socket.on('messagesRead', handleMessagesRead);
    return () => {
      socket.off('receiveMessage', handleReceive);
      socket.off('messagesRead', handleMessagesRead);
    };
  }, [activeConv, currentUser._id]);

  const handleSend = async (e) => {
    e.preventDefault();
    if (!text.trim() || !activeConv || sending) return;

    const token = getStoredToken();
    if (!token) return;
    const tempText = text;
    setText('');
    setSending(true);

    try {
      const res = await fetch(`${API_BASE}/messaging/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          conversationId: activeConv._id,
          messageText: tempText
        })
      });
      const data = await res.json();

      if (!data.success) {
        setText(tempText);
      }
    } catch (err) {
      console.error('Error sending message:', err);
      setText(tempText);
    } finally {
      setSending(false);
    }
  };

  const activeOtherName = activeConv
    ? activeConv.tenant?._id === currentUser._id
      ? activeConv.landlord?.name
      : activeConv.tenant?.name
    : '';

  return (
    <div className="w-full surface flex flex-col md:flex-row h-[calc(100dvh-11rem)] min-h-[500px] max-h-[680px] overflow-hidden">
      {/* Sidebar: Conversations List */}
      <div
        className={`w-full md:w-1/3 md:border-r flex-col h-full ${activeConv ? 'hidden md:flex' : 'flex'}`}
        style={{ borderColor: 'var(--border)', background: 'var(--surface-tint)' }}
      >
        <div
          className="p-4 font-bold text-base flex items-center gap-2 border-b"
          style={{ borderColor: 'var(--border)', color: 'var(--ink)' }}
        >
          <MessageSquare className="w-5 h-5" style={{ color: 'var(--brand)' }} aria-hidden="true" />
          <h1 className="text-base font-semibold" style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}>
            Direct messages
          </h1>
        </div>

        <div className="flex-1 overflow-y-auto divide-y" style={{ borderColor: 'var(--border-soft)' }}>
          {loadingConvs ? (
            <div className="p-4 space-y-3 animate-pulse">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full shrink-0" style={{ background: 'var(--surface-tint-strong)' }} />
                  <div className="space-y-1.5 flex-1">
                    <div className="h-3.5 w-1/2 rounded" style={{ background: 'var(--surface-tint-strong)' }} />
                    <div className="h-3 w-3/4 rounded" style={{ background: 'var(--surface)' }} />
                  </div>
                </div>
              ))}
            </div>
          ) : convError ? (
            <div className="p-4">
              <StateCard
                icon={AlertCircle}
                tone="error"
                title="Couldn't load chats"
                description={convError}
                actionLabel="Try again"
                onAction={fetchConversations}
              />
            </div>
          ) : conversations.length === 0 ? (
            <div className="p-4">
              <StateCard
                icon={MessageSquare}
                title="No conversations yet"
                description="Message a property owner from any listing to start a chat."
                actionLabel="Browse rentals"
                actionTo="/properties"
              />
            </div>
          ) : (
            conversations.map((c) => {
              const otherUser = c.tenant?._id === currentUser._id ? c.landlord : c.tenant;
              const isSelected = activeConv?._id === c._id;

              return (
                <button
                  key={c._id}
                  type="button"
                  onClick={() => setActiveConv(c)}
                  className="w-full min-h-[56px] p-4 text-left cursor-pointer transition flex items-center gap-3 hover:bg-[var(--surface)]/60"
                  style={
                    isSelected
                      ? { background: 'var(--brand-soft)', borderLeft: '3px solid var(--brand)' }
                      : undefined
                  }
                >
                  <div className="p-2 rounded-full shrink-0" style={{ background: 'var(--surface)', color: 'var(--brand)' }}>
                    <User className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-sm truncate" style={{ color: 'var(--ink)' }}>
                        {otherUser?.name || 'User'}
                      </p>
                      {Number(c.unreadCount) > 0 && (
                        <span
                          className="px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums shrink-0"
                          style={{ background: 'var(--brand)', color: 'var(--brand-ink)' }}
                        >
                          {c.unreadCount}
                        </span>
                      )}
                    </div>
                    {c.property?.title && (
                      <p className="text-[11px] font-medium truncate" style={{ color: 'var(--brand)' }}>
                        {c.property.title}
                      </p>
                    )}
                    <p className="text-xs truncate mt-0.5" style={{ color: 'var(--ink-soft)' }}>
                      {c.lastMessage || 'Open conversation'}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Main Chat Body */}
      <div
        className={`flex-1 flex-col justify-between h-full ${activeConv ? 'flex' : 'hidden md:flex'}`}
        style={{ background: 'var(--bg)' }}
      >
        {activeConv ? (
          <>
            <div
              className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-3"
              style={{ borderColor: 'var(--border)', background: 'var(--surface)', color: 'var(--ink)' }}
            >
              <div className="flex items-center gap-2 font-bold min-w-0">
                <button
                  type="button"
                  onClick={() => setActiveConv(null)}
                  aria-label="Back to conversations"
                  className="md:hidden w-11 h-11 -ml-2 rounded-lg flex items-center justify-center hover:bg-[var(--surface-tint)]"
                  style={{ color: 'var(--ink)' }}
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <span className="text-xs font-normal shrink-0" style={{ color: 'var(--ink-faint)' }}>
                  Chatting with:
                </span>
                <span className="truncate" style={{ color: 'var(--brand)' }}>
                  {activeOtherName || 'User'}
                </span>
              </div>

              {activeConv.property?._id && (
                <Link
                  to={`/properties/${activeConv.property._id}`}
                  className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl border max-w-full sm:max-w-xs hover:border-[var(--brand)] transition"
                  style={{ background: 'var(--surface-2)', borderColor: 'var(--border-soft)' }}
                >
                  <div
                    className="w-9 h-9 rounded-lg overflow-hidden shrink-0 flex items-center justify-center"
                    style={{ background: 'var(--surface-tint)', color: 'var(--ink-faint)' }}
                  >
                    {activeConv.property.images?.[0] ? (
                      <img
                        src={activeConv.property.images[0]}
                        alt={activeConv.property.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Building2 className="w-4 h-4" aria-hidden="true" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold truncate" style={{ color: 'var(--ink)' }}>
                      {activeConv.property.title}
                    </p>
                    <p className="text-[11px] font-bold tabular-nums" style={{ color: 'var(--brand)' }}>
                      PKR {Number(activeConv.property.price || 0).toLocaleString()}/mo
                    </p>
                  </div>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--ink-faint)' }} aria-hidden="true" />
                </Link>
              )}
            </div>

            <div className="flex-1 p-4 overflow-y-auto space-y-3">
              {loadingMsgs ? (
                <div className="space-y-3 animate-pulse">
                  {[1, 2, 3].map((n) => (
                    <div key={n} className={`flex ${n % 2 === 0 ? 'justify-end' : 'justify-start'}`}>
                      <div className="h-10 w-48 rounded-2xl" style={{ background: 'var(--surface-tint)' }} />
                    </div>
                  ))}
                </div>
              ) : msgError ? (
                <StateCard
                  icon={AlertCircle}
                  tone="error"
                  title="Couldn't load messages"
                  description={msgError}
                  actionLabel="Try again"
                  onAction={() => fetchMessages(activeConv)}
                />
              ) : messages.length === 0 ? (
                <div className="h-full flex items-center justify-center p-4">
                  <p className="text-sm text-center" style={{ color: 'var(--ink-soft)' }}>
                    Say hello to start your conversation.
                  </p>
                </div>
              ) : (
                messages.map((m, idx) => {
                  const senderId = m.sender?._id || m.sender;
                  const isMe = senderId === currentUser._id;

                  return (
                    <div key={m._id || idx} className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className="max-w-[78%] sm:max-w-[70%] rounded-2xl px-4 py-2 text-sm space-y-1"
                        style={
                          isMe
                            ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderBottomRightRadius: 2 }
                            : { background: 'var(--surface)', color: 'var(--ink)', border: '1px solid var(--border)', borderBottomLeftRadius: 2 }
                        }
                      >
                        <p className="leading-relaxed">{m.messageText}</p>
                        <div
                          className="flex items-center justify-end gap-1 text-[10px] opacity-80 tabular-nums"
                        >
                          <span>
                            {m.createdAt
                              ? new Date(m.createdAt).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit'
                                })
                              : 'Just now'}
                          </span>
                          {isMe && (
                            m.readAt ? (
                              <CheckCheck className="w-3.5 h-3.5" aria-label="Read" />
                            ) : (
                              <Check className="w-3.5 h-3.5" aria-label="Sent" />
                            )
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            <form
              onSubmit={handleSend}
              className="p-3 border-t flex gap-2"
              style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
            >
              <label htmlFor="chat-message-input" className="sr-only">
                Type a message
              </label>
              <input
                id="chat-message-input"
                type="text"
                placeholder="Type a message..."
                value={text}
                onChange={(e) => setText(e.target.value)}
                className="input flex-1"
              />
              <button
                type="submit"
                disabled={sending || !text.trim()}
                aria-label="Send message"
                className="btn btn-primary"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center p-6">
            <div className="max-w-sm w-full">
              <StateCard
                icon={MessageSquare}
                title="Select a conversation"
                description="Choose a thread from the sidebar to read messages and reply."
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default Messages;
