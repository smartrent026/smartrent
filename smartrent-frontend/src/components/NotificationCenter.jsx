import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { 
  Bell, CheckCheck, Circle, Trash2, Calendar, MessageSquare, 
  Shield, Sparkles, AlertCircle
} from 'lucide-react';
import { io } from 'socket.io-client';
import { getStoredUser } from '../utils/authStorage';
import { API_BASE, SOCKET_URL, getStoredToken } from '../utils/apiConfig';

const NotificationCenter = () => {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const dropdownRef = useRef(null);
  const socketRef = useRef(null);

  const currentUser = getStoredUser();
  const token = getStoredToken();

  const fetchNotifications = useCallback(async () => {
    const authToken = getStoredToken();
    if (!authToken) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/notifications`, {
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json();
      if (data.success) {
        const list = data.data?.notifications || data.notifications || [];
        setNotifications(list);
      } else {
        setError(data.message || 'Could not load notifications.');
      }
    } catch (err) {
      console.error('Failed to fetch notifications:', err);
      setError('Unable to load alerts right now.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchNotifications();

    // ── Real-time Socket.io Notification Listener ──
    if (currentUser?._id && token) {
      try {
        const socket = io(SOCKET_URL, {
          autoConnect: true,
          auth: { token }
        });
        socketRef.current = socket;

        socket.on('connect', () => {
          socket.emit('joinUser', currentUser._id);
        });

        socket.on('newNotification', (notif) => {
          setNotifications((prev) => [notif, ...prev]);
        });

        socket.on('unreadUpdated', () => {
          window.dispatchEvent(new Event('messages-unread-updated'));
        });

        return () => {
          socket.disconnect();
        };
      } catch (err) {
        console.warn('Notification socket error:', err);
      }
    }

    // Fallback polling every 20 seconds
    const interval = setInterval(fetchNotifications, 20000);
    return () => clearInterval(interval);
  }, [fetchNotifications, currentUser?._id, token]);

  // ── Click Outside to Close Dropdown ──
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setOpen(false);
      }
    };

    if (open) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [open]);

  const markAllAsRead = async () => {
    if (!token) return;

    try {
      await fetch(`${API_BASE}/notifications/read-all`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` }
      });
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch (err) {
      console.error('Error marking notifications as read:', err);
    }
  };

  const markSingleAsRead = async (id) => {
    if (!token) return;

    try {
      await fetch(`${API_BASE}/notifications/${id}/read`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` }
      });
      setNotifications((prev) =>
        prev.map((n) => (n._id === id ? { ...n, isRead: true } : n))
      );
    } catch (err) {
      console.error(err);
    }
  };

  const deleteSingleNotification = async (e, id) => {
    e.stopPropagation();
    if (!token) return;

    try {
      await fetch(`${API_BASE}/notifications/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      setNotifications((prev) => prev.filter((n) => n._id !== id));
    } catch (err) {
      console.error('Error deleting notification:', err);
    }
  };

  const clearAllNotifications = async () => {
    if (!token || !window.confirm('Clear all notifications?')) return;

    try {
      await fetch(`${API_BASE}/notifications`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      setNotifications([]);
    } catch (err) {
      console.error('Error clearing notifications:', err);
    }
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const getTypeIcon = (type) => {
    switch (type) {
      case 'booking':
        return <Calendar className="w-3.5 h-3.5" style={{ color: 'var(--brand)' }} aria-hidden="true" />;
      case 'message':
        return <MessageSquare className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} aria-hidden="true" />;
      case 'system':
        return <Shield className="w-3.5 h-3.5" style={{ color: 'var(--gold)' }} aria-hidden="true" />;
      default:
        return <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--brand)' }} aria-hidden="true" />;
    }
  };

  const formatTime = (dateStr) => {
    if (!dateStr) return 'Just now';
    const date = new Date(dateStr);
    const now = new Date();
    const diffSec = Math.floor((now - date) / 1000);

    if (diffSec < 60) return 'Just now';
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  };

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
        className="relative w-11 h-11 rounded-full transition flex items-center justify-center hover:bg-[var(--surface-tint)]"
        style={{ color: 'var(--ink-soft)' }}
        title="Notifications"
      >
        <Bell className="w-5 h-5" aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            className="absolute top-1.5 right-1.5 text-[10px] min-w-[16px] h-4 px-1 rounded-full flex items-center justify-center font-extrabold shadow-md tabular-nums"
            style={{ background: 'var(--danger)', color: 'var(--brand-ink)' }}
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          className="absolute right-0 mt-2 w-[min(22rem,calc(100vw-2rem))] sm:w-96 rounded-2xl z-50 overflow-hidden border shadow-2xl"
          style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: '0 16px 40px rgba(0,0,0,0.25)' }}
          role="region"
          aria-label="Notifications panel"
        >
          {/* Header */}
          <div
            className="p-3.5 border-b flex justify-between items-center"
            style={{ borderColor: 'var(--border)', background: 'var(--surface-tint)' }}
          >
            <div className="flex items-center gap-2">
              <span className="font-bold text-xs" style={{ color: 'var(--ink)' }}>
                Notifications
              </span>
              {unreadCount > 0 && (
                <span className="badge badge-brand tabular-nums">
                  {unreadCount} new
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllAsRead}
                  className="text-[11px] font-bold flex items-center gap-1 hover:underline transition min-h-[32px] px-1"
                  style={{ color: 'var(--brand)' }}
                  title="Mark all as read"
                >
                  <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" /> Read all
                </button>
              )}

              {notifications.length > 0 && (
                <button
                  type="button"
                  onClick={clearAllNotifications}
                  className="text-[11px] font-medium hover:underline transition min-h-[32px] px-1"
                  style={{ color: 'var(--ink-soft)' }}
                  title="Clear all notifications"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Notifications List */}
          <div className="max-h-80 overflow-y-auto divide-y" style={{ borderColor: 'var(--border-soft)' }}>
            {loading ? (
              <div className="p-3.5 space-y-3 animate-pulse">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="flex items-start gap-2.5">
                    <div className="w-7 h-7 rounded-lg shrink-0" style={{ background: 'var(--surface-tint)' }} />
                    <div className="flex-1 space-y-1.5">
                      <div className="h-3 w-4/5 rounded" style={{ background: 'var(--surface-tint-strong)' }} />
                      <div className="h-2.5 w-1/3 rounded" style={{ background: 'var(--surface-tint)' }} />
                    </div>
                  </div>
                ))}
              </div>
            ) : error ? (
              <div className="py-8 px-6 text-center space-y-3" role="alert">
                <AlertCircle className="w-7 h-7 mx-auto" style={{ color: 'var(--danger)' }} aria-hidden="true" />
                <div className="space-y-1">
                  <p className="text-xs font-semibold" style={{ color: 'var(--ink)' }}>Couldn&apos;t load alerts</p>
                  <p className="text-[11px]" style={{ color: 'var(--ink-soft)' }}>{error}</p>
                </div>
                <button type="button" onClick={fetchNotifications} className="btn btn-primary btn-sm">
                  Try again
                </button>
              </div>
            ) : notifications.length === 0 ? (
              <div className="py-10 px-6 text-center space-y-3">
                <Bell className="w-8 h-8 mx-auto opacity-50" style={{ color: 'var(--ink-faint)' }} aria-hidden="true" />
                <div className="space-y-1">
                  <p className="text-xs font-semibold" style={{ color: 'var(--ink)' }}>No alerts yet</p>
                  <p className="text-[11px]" style={{ color: 'var(--ink-soft)' }}>
                    Booking requests, approvals, and messages appear here.
                  </p>
                </div>
                <Link
                  to="/properties"
                  onClick={() => setOpen(false)}
                  className="btn btn-secondary btn-sm"
                >
                  Browse rentals
                </Link>
              </div>
            ) : (
              notifications.map((n) => (
                <div
                  key={n._id}
                  onClick={() => !n.isRead && markSingleAsRead(n._id)}
                  className="p-3 text-xs transition cursor-pointer flex items-start gap-2.5 group relative hover:bg-[var(--surface-tint)]/40"
                  style={{
                    background: !n.isRead ? 'var(--brand-soft)' : 'transparent',
                    color: 'var(--ink)'
                  }}
                >
                  {/* Type Icon */}
                  <div className="p-1.5 rounded-lg shrink-0 mt-0.5" style={{ background: 'var(--surface-tint)' }}>
                    {getTypeIcon(n.type)}
                  </div>

                  {/* Text & Timestamp */}
                  <div className="flex-1 overflow-hidden pr-6">
                    <p
                      className={`leading-snug text-xs ${!n.isRead ? 'font-bold' : 'font-normal'}`}
                      style={{ color: !n.isRead ? 'var(--ink)' : 'var(--ink-soft)' }}
                    >
                      {n.message || n.text || n.title}
                    </p>
                    <span className="text-[10px] block mt-1 font-medium" style={{ color: 'var(--ink-faint)' }}>
                      {formatTime(n.createdAt)}
                    </span>
                  </div>

                  {/* Actions: Delete notification */}
                  <button
                    onClick={(e) => deleteSingleNotification(e, n._id)}
                    className="absolute right-2 top-3 p-1 rounded hover:text-[var(--danger)] opacity-0 group-hover:opacity-100 transition"
                    style={{ color: 'var(--ink-faint)' }}
                    title="Delete notification"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>

                  {/* Unread dot indicator */}
                  {!n.isRead && (
                    <Circle
                      className="w-2 h-2 absolute right-3 top-4 shrink-0 group-hover:hidden"
                      style={{ color: 'var(--brand)', fill: 'var(--brand)' }}
                    />
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default NotificationCenter;
