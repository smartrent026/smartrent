import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import {
  Sparkles,
  Bookmark,
  Bell,
  Calendar,
  Clock,
  MessageSquare,
  LogOut,
  PlusSquare,
  LayoutDashboard,
  BarChart3,
  Menu,
  X,
  User as UserIcon,
  ChevronDown,
  Shield
} from 'lucide-react';
import NotificationCenter from './NotificationCenter';
import ThemeToggle from './ThemeToggle';
import { getStoredUser, clearStoredAuth } from '../utils/authStorage';
import { API_BASE, getStoredToken } from '../utils/apiConfig';

const Navbar = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [, setAuthVersion] = useState(0);
  const userMenuRef = useRef(null);

  useEffect(() => {
    const refreshAuth = () => setAuthVersion((v) => v + 1);
    window.addEventListener('auth-user-updated', refreshAuth);
    window.addEventListener('storage', refreshAuth);
    return () => {
      window.removeEventListener('auth-user-updated', refreshAuth);
      window.removeEventListener('storage', refreshAuth);
    };
  }, []);

  useEffect(() => {
    if (!userMenuOpen) return undefined;
    const handleOutside = (e) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) {
        setUserMenuOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setUserMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [userMenuOpen]);

  const token = getStoredToken();
  const user = getStoredUser();

  useEffect(() => {
    const fetchUnreadMessages = async () => {
      const authToken = getStoredToken();
      if (!authToken) {
        setUnreadMessages(0);
        return;
      }
      try {
        const res = await fetch(`${API_BASE}/messaging/unread-count?_t=${Date.now()}`, {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${authToken}` }
        });
        const data = await res.json();
        if (data.success && typeof data.data?.unreadCount === 'number') {
          setUnreadMessages(data.data.unreadCount);
        }
      } catch {
        // ignore network hiccup
      }
    };

    fetchUnreadMessages();
    const onUnreadChange = () => fetchUnreadMessages();
    window.addEventListener('messages-unread-updated', onUnreadChange);
    return () => window.removeEventListener('messages-unread-updated', onUnreadChange);
  }, [location.pathname, token]);

  const handleLogout = () => {
    clearStoredAuth();
    setMobileOpen(false);
    setUserMenuOpen(false);
    navigate('/login');
  };

  const isActive = (path) => {
    if (path === '/') return location.pathname === '/';
    return location.pathname.startsWith(path);
  };

  const getDesktopLinkClass = (path) => {
    const active = isActive(path);
    return active
      ? 'inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-full border font-semibold text-xs sm:text-sm transition'
      : 'inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-full border border-transparent font-medium text-xs sm:text-sm transition hover:bg-[var(--surface-tint)]';
  };

  const getDesktopLinkStyle = (path) => {
    const active = isActive(path);
    return active
      ? { color: 'var(--brand-strong)', background: 'var(--brand-soft)', borderColor: 'var(--brand)' }
      : { color: 'var(--ink)' };
  };

  const getMobileLinkClass = (path) => {
    const active = isActive(path);
    return active
      ? 'flex items-center gap-2 min-h-[44px] px-3.5 py-2 rounded-xl font-semibold border transition'
      : 'flex items-center gap-2 min-h-[44px] px-3.5 py-2 rounded-xl font-medium transition hover:bg-[var(--surface-tint)]';
  };

  const getMobileLinkStyle = (path) => {
    const active = isActive(path);
    return active
      ? { color: 'var(--brand-strong)', background: 'var(--brand-soft)', borderColor: 'var(--brand)' }
      : { color: 'var(--ink)' };
  };

  const closeMenus = () => {
    setMobileOpen(false);
    setUserMenuOpen(false);
  };

  const firstName = user?.name ? user.name.trim().split(/\s+/)[0] : 'Account';
  const roleLabel = user?.role ? user.role.charAt(0).toUpperCase() + user.role.slice(1) : 'Renter';
  const canListProperty = user?.role === 'owner' || user?.role === 'admin';
  const isOwner = user?.role === 'owner';
  const isAdmin = user?.role === 'admin';

  return (
    <nav
      aria-label="Primary navigation"
      className="sticky top-0 z-40 w-full border-b"
      style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
    >
      <div className="w-full px-4 sm:px-6 lg:px-10 py-2.5 flex justify-between items-center gap-3">
        {/* Brand Logo */}
        <Link to="/" className="flex items-center gap-2.5 min-h-[44px] group shrink-0" onClick={closeMenus}>
          <img
            src="/logo.png"
            alt="SmartRent.AI"
            className="w-9 h-9 rounded-lg object-contain transition-transform duration-200 group-hover:scale-105"
          />
          <span className="text-lg font-bold tracking-tight" style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}>
            SmartRent.AI
          </span>
        </Link>

        {/* Desktop nav links */}
        <div className="hidden lg:flex items-center gap-1.5 text-sm font-medium">
          <Link
            to="/"
            className={getDesktopLinkClass('/')}
            style={getDesktopLinkStyle('/')}
            aria-current={isActive('/') ? 'page' : undefined}
          >
            Home
          </Link>
          <Link
            to="/properties"
            className={getDesktopLinkClass('/properties')}
            style={getDesktopLinkStyle('/properties')}
            aria-current={isActive('/properties') ? 'page' : undefined}
          >
            Properties
          </Link>

          {token && (
            <>
              <Link
                to="/recommendations"
                className={getDesktopLinkClass('/recommendations')}
                style={getDesktopLinkStyle('/recommendations')}
                aria-current={isActive('/recommendations') ? 'page' : undefined}
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" /> AI matches
              </Link>
              <Link
                to="/saved"
                className={getDesktopLinkClass('/saved')}
                style={getDesktopLinkStyle('/saved')}
                aria-current={isActive('/saved') ? 'page' : undefined}
              >
                <Bookmark className="w-3.5 h-3.5" aria-hidden="true" /> Saved
              </Link>
              <Link
                to="/bookings"
                className={getDesktopLinkClass('/bookings')}
                style={getDesktopLinkStyle('/bookings')}
                aria-current={isActive('/bookings') ? 'page' : undefined}
              >
                <Calendar className="w-3.5 h-3.5" aria-hidden="true" /> Bookings
              </Link>
              <Link
                to="/visits"
                className={getDesktopLinkClass('/visits')}
                style={getDesktopLinkStyle('/visits')}
                aria-current={isActive('/visits') ? 'page' : undefined}
              >
                <Clock className="w-3.5 h-3.5" aria-hidden="true" /> Visits
              </Link>
              <Link
                to="/messages"
                className={getDesktopLinkClass('/messages')}
                style={getDesktopLinkStyle('/messages')}
                aria-current={isActive('/messages') ? 'page' : undefined}
              >
                <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Messages</span>
                {unreadMessages > 0 && (
                  <span
                    aria-label={`${unreadMessages} unread messages`}
                    className="ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-bold tabular-nums"
                    style={{ background: 'var(--brand)', color: 'var(--brand-ink)' }}
                  >
                    {unreadMessages > 99 ? '99+' : unreadMessages}
                  </span>
                )}
              </Link>
              {isOwner && (
                <Link
                  to="/owner/dashboard"
                  className={getDesktopLinkClass('/owner/dashboard')}
                  style={getDesktopLinkStyle('/owner/dashboard')}
                  aria-current={isActive('/owner/dashboard') ? 'page' : undefined}
                >
                  <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" /> Dashboard
                </Link>
              )}
              {isAdmin && (
                <Link
                  to="/admin"
                  className={getDesktopLinkClass('/admin')}
                  style={getDesktopLinkStyle('/admin')}
                  aria-current={isActive('/admin') ? 'page' : undefined}
                >
                  <LayoutDashboard className="w-3.5 h-3.5" aria-hidden="true" /> Admin
                </Link>
              )}
            </>
          )}
        </div>

        {/* Right side controls */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <ThemeToggle className="hidden sm:inline-flex" />

          {token ? (
            <>
              {canListProperty && (
                <Link
                  to="/add-property"
                  className="btn btn-primary btn-sm hidden md:inline-flex"
                  onClick={closeMenus}
                >
                  <PlusSquare className="w-4 h-4" aria-hidden="true" /> List a property
                </Link>
              )}

              <NotificationCenter />

              {/* Role-Aware User Account Menu */}
              <div ref={userMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setUserMenuOpen((v) => !v)}
                  aria-expanded={userMenuOpen}
                  aria-haspopup="menu"
                  aria-label="Open account menu"
                  className="inline-flex items-center gap-2 min-h-[44px] pl-1.5 pr-2.5 rounded-full border transition hover:border-[var(--brand)] cursor-pointer"
                  style={{
                    background: userMenuOpen ? 'var(--brand-soft)' : 'var(--surface)',
                    borderColor: userMenuOpen ? 'var(--brand)' : 'var(--border)',
                    color: 'var(--ink)'
                  }}
                >
                  <span
                    className="w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs shrink-0"
                    style={{ background: 'var(--surface-tint)', color: 'var(--brand)' }}
                  >
                    {user?.name ? user.name.charAt(0).toUpperCase() : '?'}
                  </span>
                  <span className="hidden sm:inline text-xs font-semibold max-w-[90px] truncate">
                    {firstName}
                  </span>
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform ${userMenuOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
                </button>

                {userMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Account menu"
                    className="absolute right-0 mt-2 w-60 rounded-2xl border shadow-2xl p-2 z-50"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
                  >
                    <div className="px-3 py-2.5 border-b mb-1.5" style={{ borderColor: 'var(--border-soft)' }}>
                      <p className="text-sm font-semibold truncate" style={{ color: 'var(--ink)' }}>
                        {user?.name || 'SmartRent User'}
                      </p>
                      <span
                        className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full mt-1"
                        style={
                          isAdmin
                            ? { background: 'var(--danger-soft)', color: 'var(--danger)' }
                            : { background: 'var(--brand-soft)', color: 'var(--brand-strong)' }
                        }
                      >
                        <Shield className="w-2.5 h-2.5" aria-hidden="true" /> {roleLabel}
                      </span>
                    </div>

                    <Link
                      to="/profile"
                      role="menuitem"
                      onClick={closeMenus}
                      className="flex items-center gap-2.5 min-h-[44px] px-3 rounded-xl text-xs font-semibold transition hover:bg-[var(--surface-tint)]"
                      style={isActive('/profile') ? { background: 'var(--brand-soft)', color: 'var(--brand-strong)' } : { color: 'var(--ink)' }}
                    >
                      <UserIcon className="w-4 h-4" aria-hidden="true" /> Profile &amp; Preferences
                    </Link>

                    <Link
                      to="/bookings"
                      role="menuitem"
                      onClick={closeMenus}
                      className="flex items-center gap-2.5 min-h-[44px] px-3 rounded-xl text-xs font-semibold transition hover:bg-[var(--surface-tint)]"
                      style={isActive('/bookings') ? { background: 'var(--brand-soft)', color: 'var(--brand-strong)' } : { color: 'var(--ink)' }}
                    >
                      <Calendar className="w-4 h-4" aria-hidden="true" /> {user?.role === 'owner' ? 'Booking Requests' : 'My Bookings'}
                    </Link>

                    <Link
                      to="/visits"
                      role="menuitem"
                      onClick={closeMenus}
                      className="flex items-center gap-2.5 min-h-[44px] px-3 rounded-xl text-xs font-semibold transition hover:bg-[var(--surface-tint)]"
                      style={isActive('/visits') ? { background: 'var(--brand-soft)', color: 'var(--brand-strong)' } : { color: 'var(--ink)' }}
                    >
                      <Clock className="w-4 h-4" aria-hidden="true" /> {user?.role === 'owner' ? 'Visit Requests' : 'My Visits'}
                    </Link>

                    {isOwner && (
                      <Link
                        to="/owner/dashboard"
                        role="menuitem"
                        onClick={closeMenus}
                        className="flex items-center gap-2.5 min-h-[44px] px-3 rounded-xl text-xs font-semibold transition hover:bg-[var(--surface-tint)]"
                        style={isActive('/owner/dashboard') ? { background: 'var(--brand-soft)', color: 'var(--brand-strong)' } : { color: 'var(--ink)' }}
                      >
                        <BarChart3 className="w-4 h-4" aria-hidden="true" /> Owner Dashboard
                      </Link>
                    )}

                    <Link
                      to="/saved"
                      role="menuitem"
                      onClick={closeMenus}
                      className="flex items-center gap-2.5 min-h-[44px] px-3 rounded-xl text-xs font-semibold transition hover:bg-[var(--surface-tint)]"
                      style={isActive('/saved') ? { background: 'var(--brand-soft)', color: 'var(--brand-strong)' } : { color: 'var(--ink)' }}
                    >
                      <Bookmark className="w-4 h-4" aria-hidden="true" /> Saved Properties
                    </Link>

                    <Link
                      to="/saved-searches"
                      role="menuitem"
                      onClick={closeMenus}
                      className="flex items-center gap-2.5 min-h-[44px] px-3 rounded-xl text-xs font-semibold transition hover:bg-[var(--surface-tint)]"
                      style={isActive('/saved-searches') ? { background: 'var(--brand-soft)', color: 'var(--brand-strong)' } : { color: 'var(--ink)' }}
                    >
                      <Bell className="w-4 h-4" aria-hidden="true" /> Saved Searches
                    </Link>

                    {canListProperty && (
                      <Link
                        to="/add-property"
                        role="menuitem"
                        onClick={closeMenus}
                        className="flex items-center gap-2.5 min-h-[44px] px-3 rounded-xl text-xs font-semibold transition hover:bg-[var(--surface-tint)]"
                        style={isActive('/add-property') ? { background: 'var(--brand-soft)', color: 'var(--brand-strong)' } : { color: 'var(--ink)' }}
                      >
                        <PlusSquare className="w-4 h-4" aria-hidden="true" /> List a Property
                      </Link>
                    )}

                    {isAdmin && (
                      <Link
                        to="/admin"
                        role="menuitem"
                        onClick={closeMenus}
                        className="flex items-center gap-2.5 min-h-[44px] px-3 rounded-xl text-xs font-semibold transition hover:bg-[var(--danger-soft)]"
                        style={
                          isActive('/admin')
                            ? { background: 'var(--danger-soft)', color: 'var(--danger)' }
                            : { color: 'var(--danger)' }
                        }
                      >
                        <LayoutDashboard className="w-4 h-4" aria-hidden="true" /> Admin Dashboard
                      </Link>
                    )}

                    <div className="my-1.5 border-t" style={{ borderColor: 'var(--border-soft)' }} />

                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleLogout}
                      className="w-full flex items-center gap-2.5 min-h-[44px] px-3 rounded-xl text-xs font-semibold transition hover:bg-[var(--danger-soft)] text-left"
                      style={{ color: 'var(--danger)' }}
                    >
                      <LogOut className="w-4 h-4" aria-hidden="true" /> Log out
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="hidden sm:flex items-center gap-2">
              <Link to="/login" className="btn btn-secondary btn-sm">Sign in</Link>
              <Link to="/register" className="btn btn-primary btn-sm">Get started</Link>
            </div>
          )}

          <button
            type="button"
            className="lg:hidden btn-ghost w-11 h-11 p-0 flex items-center justify-center rounded-xl"
            onClick={() => setMobileOpen((v) => !v)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile menu */}
      {mobileOpen && (
        <div
          className="lg:hidden border-t px-4 py-4 space-y-1.5 text-sm font-medium"
          style={{ borderColor: 'var(--border)', background: 'var(--bg-elevated)' }}
        >
          <Link
            to="/"
            onClick={closeMenus}
            className={getMobileLinkClass('/')}
            style={getMobileLinkStyle('/')}
            aria-current={isActive('/') ? 'page' : undefined}
          >
            Home
          </Link>
          <Link
            to="/properties"
            onClick={closeMenus}
            className={getMobileLinkClass('/properties')}
            style={getMobileLinkStyle('/properties')}
            aria-current={isActive('/properties') ? 'page' : undefined}
          >
            Properties
          </Link>
          {token ? (
            <>
              <Link
                to="/recommendations"
                onClick={closeMenus}
                className={getMobileLinkClass('/recommendations')}
                style={getMobileLinkStyle('/recommendations')}
                aria-current={isActive('/recommendations') ? 'page' : undefined}
              >
                <Sparkles className="w-4 h-4" aria-hidden="true" /> AI matches
              </Link>
              <Link
                to="/saved"
                onClick={closeMenus}
                className={getMobileLinkClass('/saved')}
                style={getMobileLinkStyle('/saved')}
                aria-current={isActive('/saved') ? 'page' : undefined}
              >
                <Bookmark className="w-4 h-4" aria-hidden="true" /> Saved
              </Link>
              <Link
                to="/saved-searches"
                onClick={closeMenus}
                className={getMobileLinkClass('/saved-searches')}
                style={getMobileLinkStyle('/saved-searches')}
                aria-current={isActive('/saved-searches') ? 'page' : undefined}
              >
                <Bell className="w-4 h-4" aria-hidden="true" /> Saved searches
              </Link>
              <Link
                to="/bookings"
                onClick={closeMenus}
                className={getMobileLinkClass('/bookings')}
                style={getMobileLinkStyle('/bookings')}
                aria-current={isActive('/bookings') ? 'page' : undefined}
              >
                <Calendar className="w-4 h-4" aria-hidden="true" /> Bookings
              </Link>
              <Link
                to="/visits"
                onClick={closeMenus}
                className={getMobileLinkClass('/visits')}
                style={getMobileLinkStyle('/visits')}
                aria-current={isActive('/visits') ? 'page' : undefined}
              >
                <Clock className="w-4 h-4" aria-hidden="true" /> Visits
              </Link>
              <Link
                to="/messages"
                onClick={closeMenus}
                className={getMobileLinkClass('/messages')}
                style={getMobileLinkStyle('/messages')}
                aria-current={isActive('/messages') ? 'page' : undefined}
              >
                <MessageSquare className="w-4 h-4" aria-hidden="true" />
                <span>Messages</span>
                {unreadMessages > 0 && (
                  <span
                    className="ml-auto px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums"
                    style={{ background: 'var(--brand)', color: 'var(--brand-ink)' }}
                  >
                    {unreadMessages > 99 ? '99+' : unreadMessages}
                  </span>
                )}
              </Link>
              <Link
                to="/profile"
                onClick={closeMenus}
                className={getMobileLinkClass('/profile')}
                style={getMobileLinkStyle('/profile')}
                aria-current={isActive('/profile') ? 'page' : undefined}
              >
                <UserIcon className="w-4 h-4" aria-hidden="true" /> Profile ({roleLabel})
              </Link>
              {isOwner && (
                <Link
                  to="/owner/dashboard"
                  onClick={closeMenus}
                  className={getMobileLinkClass('/owner/dashboard')}
                  style={getMobileLinkStyle('/owner/dashboard')}
                  aria-current={isActive('/owner/dashboard') ? 'page' : undefined}
                >
                  <BarChart3 className="w-4 h-4" aria-hidden="true" /> Dashboard
                </Link>
              )}
              {canListProperty && (
                <Link
                  to="/add-property"
                  onClick={closeMenus}
                  className={getMobileLinkClass('/add-property')}
                  style={getMobileLinkStyle('/add-property')}
                  aria-current={isActive('/add-property') ? 'page' : undefined}
                >
                  <PlusSquare className="w-4 h-4" aria-hidden="true" /> List a property
                </Link>
              )}
              {isAdmin && (
                <Link
                  to="/admin"
                  onClick={closeMenus}
                  className={getMobileLinkClass('/admin')}
                  style={
                    isActive('/admin')
                      ? { background: 'var(--danger-soft)', color: 'var(--danger)', borderColor: 'var(--danger)' }
                      : { color: 'var(--danger)' }
                  }
                  aria-current={isActive('/admin') ? 'page' : undefined}
                >
                  <LayoutDashboard className="w-4 h-4" aria-hidden="true" /> Admin dashboard
                </Link>
              )}
              <div className="flex items-center justify-between pt-3 mt-2 border-t" style={{ borderColor: 'var(--border)' }}>
                <ThemeToggle />
                <button type="button" onClick={handleLogout} className="btn btn-secondary btn-sm">
                  <LogOut className="w-4 h-4" aria-hidden="true" /> Log out
                </button>
              </div>
            </>
          ) : (
            <div className="flex items-center justify-between pt-3 mt-2 border-t" style={{ borderColor: 'var(--border)' }}>
              <ThemeToggle />
              <div className="flex gap-2">
                <Link to="/login" onClick={closeMenus} className="btn btn-secondary btn-sm">Sign in</Link>
                <Link to="/register" onClick={closeMenus} className="btn btn-primary btn-sm">Get started</Link>
              </div>
            </div>
          )}
        </div>
      )}
    </nav>
  );
};

export default Navbar;
