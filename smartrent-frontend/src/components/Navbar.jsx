import React, { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import {
  Sparkles,
  Bookmark,
  Heart,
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
  Shield,
  Search,
  Home as HomeIcon,
  Building2,
  BadgeCheck,
  MapPin
} from 'lucide-react';
import NotificationCenter from './NotificationCenter';
import ThemeToggle from './ThemeToggle';
import { getStoredUser, clearStoredAuth } from '../utils/authStorage';
import { API_BASE, getStoredToken } from '../utils/apiConfig';

const BROWSE_TYPES = [
  { label: 'All properties', to: '/properties', icon: HomeIcon },
  { label: 'Houses', to: '/properties?type=House', icon: HomeIcon },
  { label: 'Apartments', to: '/properties?type=Apartment', icon: Building2 },
  { label: 'Upper & lower portions', to: '/properties?type=Upper+Portion', icon: Building2 },
  { label: 'Verified listings', to: '/properties?verified=true', icon: BadgeCheck }
];

const BROWSE_AREAS = ['DHA', 'Gulberg', 'Bahria Town', 'Johar Town'];

const Navbar = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [browseOpen, setBrowseOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [, setAuthVersion] = useState(0);
  const [hoveredKey, setHoveredKey] = useState(null);
  const [pillStyle, setPillStyle] = useState({ left: 0, width: 0, opacity: 0 });

  const userMenuRef = useRef(null);
  const browseRef = useRef(null);
  const navTrackRef = useRef(null);
  const itemRefs = useRef({});

  // Track scroll for full-width -> floating pill morph animation
  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 24);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const refreshAuth = () => setAuthVersion((v) => v + 1);
    window.addEventListener('auth-user-updated', refreshAuth);
    window.addEventListener('storage', refreshAuth);
    return () => {
      window.removeEventListener('auth-user-updated', refreshAuth);
      window.removeEventListener('storage', refreshAuth);
    };
  }, []);

  // Close dropdowns on outside click / Escape
  useEffect(() => {
    if (!userMenuOpen && !browseOpen) return undefined;
    const handleOutside = (e) => {
      if (userMenuOpen && userMenuRef.current && !userMenuRef.current.contains(e.target)) {
        setUserMenuOpen(false);
      }
      if (browseOpen && browseRef.current && !browseRef.current.contains(e.target)) {
        setBrowseOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        setUserMenuOpen(false);
        setBrowseOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [userMenuOpen, browseOpen]);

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

  const firstName = user?.name ? user.name.trim().split(/\s+/)[0] : 'Account';
  const roleLabel = user?.role ? user.role.charAt(0).toUpperCase() + user.role.slice(1) : 'Renter';
  const canListProperty = user?.role === 'owner' || user?.role === 'admin';
  const isOwner = user?.role === 'owner';
  const isAdmin = user?.role === 'admin';

  const isActive = useCallback(
    (path) => {
      if (path === '/') return location.pathname === '/';
      if (path.includes('?')) {
        const [base, query] = path.split('?');
        return location.pathname === base && location.search === `?${query}`;
      }
      return location.pathname === path || location.pathname.startsWith(`${path}/`);
    },
    [location.pathname, location.search]
  );

  // Desktop center navigation items
  const desktopItems = useMemo(() => {
    if (!token) {
      return [
        { key: 'home', label: 'Home', to: '/' },
        { key: 'rentals', label: 'Rentals', isDropdown: true, matchPath: '/properties' },
        { key: 'verified', label: 'Verified', to: '/properties?verified=true' },
        { key: 'newest', label: 'New Listings', to: '/properties?sort=newest' },
        { key: 'calculator', label: 'Fair Rent AI', to: '/#rent-calculator', isHash: true }
      ];
    }

    const items = [
      { key: 'home', label: 'Home', to: '/' },
      { key: 'rentals', label: 'Rentals', isDropdown: true, matchPath: '/properties' },
      { key: 'recommendations', label: 'AI Matches', to: '/recommendations' },
      { key: 'bookings', label: 'Bookings', to: '/bookings' },
      { key: 'visits', label: 'Visits', to: '/visits' },
      { key: 'messages', label: 'Messages', to: '/messages', badge: unreadMessages }
    ];

    if (isOwner) {
      items.push({ key: 'owner-dashboard', label: 'Dashboard', to: '/owner/dashboard' });
    }
    if (isAdmin) {
      items.push({ key: 'admin', label: 'Admin', to: '/admin' });
    }
    return items;
  }, [token, isOwner, isAdmin, unreadMessages]);

  // Determine which center item is currently active
  const activeKey = useMemo(() => {
    // Check exact query-matched items first
    for (const item of desktopItems) {
      if (item.to && item.to.includes('?') && isActive(item.to)) {
        return item.key;
      }
    }
    // Then check non-query items
    for (const item of desktopItems) {
      if (item.isDropdown && location.pathname.startsWith('/properties')) {
        return item.key;
      }
      if (item.to && !item.to.includes('?') && isActive(item.to)) {
        return item.key;
      }
    }
    return null;
  }, [desktopItems, isActive, location.pathname]);

  const highlightedKey = hoveredKey || activeKey;

  // Measure and animate the sliding Sea Green pill
  const updatePill = useCallback(() => {
    const track = navTrackRef.current;
    const target = highlightedKey ? itemRefs.current[highlightedKey] : null;
    if (!track || !target) {
      setPillStyle((prev) => (prev.opacity === 0 ? prev : { ...prev, opacity: 0 }));
      return;
    }
    const trackRect = track.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    setPillStyle({
      left: targetRect.left - trackRect.left,
      width: targetRect.width,
      opacity: 1
    });
  }, [highlightedKey]);

  useLayoutEffect(() => {
    updatePill();
  }, [updatePill, scrolled, desktopItems]);

  useEffect(() => {
    const handleResize = () => updatePill();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [updatePill]);

  const closeMenus = () => {
    setMobileOpen(false);
    setUserMenuOpen(false);
    setBrowseOpen(false);
  };

  const handleLogout = () => {
    clearStoredAuth();
    closeMenus();
    navigate('/login');
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    const q = searchText.trim();
    closeMenus();
    if (q) {
      navigate(`/properties?location=${encodeURIComponent(q)}`);
    } else {
      navigate('/properties');
    }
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
      ? { color: 'var(--brand-ink)', background: 'var(--brand)', borderColor: 'var(--brand)' }
      : { color: 'var(--ink)' };
  };

  return (
    <header
      className={`nav-shell sticky top-0 z-50 w-full ${
        scrolled ? 'pt-3 px-3 sm:px-6 lg:px-10' : 'pt-0 px-0'
      }`}
    >
      <nav
        aria-label="Primary navigation"
        className={`nav-bar w-full mx-auto flex justify-between items-center gap-3 ${
          scrolled
            ? 'max-w-[1440px] rounded-full border shadow-[0_14px_34px_-14px_rgba(16,24,20,0.22)] backdrop-blur-md px-4 sm:px-6 py-2'
            : 'max-w-full rounded-none border-b shadow-none px-4 sm:px-6 lg:px-10 py-3'
        }`}
        style={{
          background: scrolled
            ? 'color-mix(in srgb, var(--bg-elevated) 92%, transparent)'
            : 'var(--bg-elevated)',
          borderColor: scrolled ? 'var(--border)' : 'var(--border-soft)'
        }}
      >
        {/* Brand Logo + Subtitle */}
        <Link
          to="/"
          className="flex items-center gap-2.5 min-h-[44px] group shrink-0"
          onClick={closeMenus}
        >
          <img
            src="/logo.png"
            alt="SmartRent.AI"
            className="w-9 h-9 rounded-full object-contain transition-transform duration-300 group-hover:scale-105"
          />
          <div className="leading-none">
            <span
              className="block text-base sm:text-lg font-bold tracking-tight"
              style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}
            >
              SmartRent.AI
            </span>
            <span
              className="block text-[9.5px] font-semibold uppercase tracking-[0.18em] mt-0.5"
              style={{ color: 'var(--brand)' }}
            >
              Lahore Rentals
            </span>
          </div>
        </Link>

        {/* Center Desktop Navigation with Animated Sliding Pill */}
        <div
          ref={navTrackRef}
          onMouseLeave={() => setHoveredKey(null)}
          className={`nav-pill-track hidden lg:flex items-center relative ${
            scrolled
              ? 'rounded-full border p-1 gap-0.5'
              : 'rounded-full border border-transparent p-1 gap-1'
          }`}
          style={{
            background: scrolled ? 'var(--surface-tint)' : 'transparent',
            borderColor: scrolled ? 'var(--border-soft)' : 'transparent'
          }}
        >
          {/* Animated sliding Sea Green pill */}
          <span
            aria-hidden="true"
            className="nav-sliding-pill pointer-events-none absolute top-1 bottom-1 rounded-full z-0"
            style={{
              left: 0,
              width: `${pillStyle.width}px`,
              transform: `translateX(${pillStyle.left}px)`,
              opacity: pillStyle.opacity,
              background: 'var(--brand)'
            }}
          />

          {desktopItems.map((item) => {
            const isHighlighted = highlightedKey === item.key;

            if (item.isDropdown) {
              return (
                <div key={item.key} ref={browseRef} className="relative z-10">
                  <button
                    ref={(el) => {
                      itemRefs.current[item.key] = el;
                    }}
                    type="button"
                    onMouseEnter={() => setHoveredKey(item.key)}
                    onClick={() => {
                      setBrowseOpen((v) => !v);
                      setUserMenuOpen(false);
                    }}
                    aria-expanded={browseOpen}
                    aria-haspopup="menu"
                    className="inline-flex items-center gap-1 px-4 min-h-[38px] rounded-full text-sm font-semibold transition-colors duration-200 cursor-pointer whitespace-nowrap"
                    style={{ color: isHighlighted ? 'var(--brand-ink)' : 'var(--ink)' }}
                  >
                    <span>{item.label}</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform duration-200 ${
                        browseOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>

                  {browseOpen && (
                    <div
                      role="menu"
                      aria-label="Browse rentals"
                      className="nav-dropdown-in absolute left-0 mt-3 w-72 rounded-2xl border shadow-2xl p-2.5 z-50"
                      style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
                    >
                      <p
                        className="px-3 pt-1 pb-1.5 text-[11px] font-semibold uppercase tracking-wider"
                        style={{ color: 'var(--ink-faint)' }}
                      >
                        Property Types
                      </p>
                      <div className="space-y-0.5">
                        {BROWSE_TYPES.map((entry) => {
                          const Icon = entry.icon;
                          return (
                            <Link
                              key={entry.label}
                              to={entry.to}
                              role="menuitem"
                              onClick={closeMenus}
                              className="flex items-center gap-2.5 min-h-[40px] px-3 rounded-xl text-xs font-semibold transition hover:bg-[var(--surface-tint)]"
                              style={{ color: 'var(--ink)' }}
                            >
                              <Icon className="w-4 h-4 shrink-0" style={{ color: 'var(--brand)' }} aria-hidden="true" />
                              <span>{entry.label}</span>
                            </Link>
                          );
                        })}
                      </div>

                      <div className="my-2 border-t" style={{ borderColor: 'var(--border-soft)' }} />

                      <p
                        className="px-3 pt-0.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider"
                        style={{ color: 'var(--ink-faint)' }}
                      >
                        Popular Lahore Areas
                      </p>
                      <div className="grid grid-cols-2 gap-1 px-1 pb-1">
                        {BROWSE_AREAS.map((area) => (
                          <Link
                            key={area}
                            to={`/properties?location=${encodeURIComponent(area)}`}
                            role="menuitem"
                            onClick={closeMenus}
                            className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-medium transition hover:bg-[var(--surface-tint)]"
                            style={{ color: 'var(--ink-soft)' }}
                          >
                            <MapPin className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--brand)' }} aria-hidden="true" />
                            <span className="truncate">{area}</span>
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            }

            if (item.isHash) {
              return (
                <button
                  key={item.key}
                  ref={(el) => {
                    itemRefs.current[item.key] = el;
                  }}
                  type="button"
                  onMouseEnter={() => setHoveredKey(item.key)}
                  onClick={() => {
                    closeMenus();
                    if (location.pathname === '/') {
                      document.getElementById('rent-calculator')?.scrollIntoView({ behavior: 'smooth' });
                    } else {
                      navigate('/');
                      setTimeout(() => {
                        document.getElementById('rent-calculator')?.scrollIntoView({ behavior: 'smooth' });
                      }, 150);
                    }
                  }}
                  className="relative z-10 inline-flex items-center gap-1.5 px-4 min-h-[38px] rounded-full text-sm font-semibold transition-colors duration-200 whitespace-nowrap cursor-pointer"
                  style={{ color: isHighlighted ? 'var(--brand-ink)' : 'var(--ink)' }}
                >
                  <span>{item.label}</span>
                </button>
              );
            }

            return (
              <Link
                key={item.key}
                ref={(el) => {
                  itemRefs.current[item.key] = el;
                }}
                to={item.to}
                onMouseEnter={() => setHoveredKey(item.key)}
                onClick={closeMenus}
                aria-current={activeKey === item.key ? 'page' : undefined}
                className="relative z-10 inline-flex items-center gap-1.5 px-4 min-h-[38px] rounded-full text-sm font-semibold transition-colors duration-200 whitespace-nowrap"
                style={{ color: isHighlighted ? 'var(--brand-ink)' : 'var(--ink)' }}
              >
                <span>{item.label}</span>
                {item.badge > 0 && (
                  <span
                    aria-label={`${item.badge} unread messages`}
                    className="px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums leading-none"
                    style={{
                      background: isHighlighted ? 'var(--brand-ink)' : 'var(--brand)',
                      color: isHighlighted ? 'var(--brand)' : 'var(--brand-ink)'
                    }}
                  >
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </div>

        {/* Right Side: Pill Search + Action Icons */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Quick Search Pill (desktop) */}
          <form
            onSubmit={handleSearchSubmit}
            role="search"
            aria-label="Quick property search"
            className="hidden xl:flex items-center relative"
          >
            <Search
              className="w-4 h-4 absolute left-3.5 pointer-events-none"
              style={{ color: 'var(--ink-faint)' }}
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search Lahore areas..."
              aria-label="Search Lahore areas"
              className="w-48 2xl:w-56 h-10 pl-10 pr-4 rounded-full border text-xs font-medium transition-all duration-200 focus:w-60 focus:outline-none"
              style={{
                background: 'var(--surface-tint)',
                borderColor: 'var(--border)',
                color: 'var(--ink)'
              }}
            />
          </form>

          <ThemeToggle className="hidden sm:inline-flex" />

          {token ? (
            <>
              {canListProperty && (
                <Link
                  to="/add-property"
                  className="btn btn-primary btn-sm hidden md:inline-flex rounded-full"
                  onClick={closeMenus}
                >
                  <PlusSquare className="w-4 h-4" aria-hidden="true" /> List property
                </Link>
              )}

              {/* Saved Icon Shortcut */}
              <Link
                to="/saved"
                onClick={closeMenus}
                aria-label="Saved properties"
                title="Saved properties"
                className="hidden sm:inline-flex items-center justify-center w-10 h-10 rounded-full transition hover:bg-[var(--surface-tint)]"
                style={{
                  color: isActive('/saved') ? 'var(--brand)' : 'var(--ink)'
                }}
              >
                <Heart
                  className="w-5 h-5"
                  fill={isActive('/saved') ? 'currentColor' : 'none'}
                  aria-hidden="true"
                />
              </Link>

              <NotificationCenter />

              {/* Role-Aware User Account Menu */}
              <div ref={userMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setUserMenuOpen((v) => !v);
                    setBrowseOpen(false);
                  }}
                  aria-expanded={userMenuOpen}
                  aria-haspopup="menu"
                  aria-label="Open account menu"
                  className="inline-flex items-center gap-2 min-h-[40px] pl-1.5 pr-2.5 rounded-full border transition hover:border-[var(--brand)] cursor-pointer"
                  style={{
                    background: userMenuOpen ? 'var(--brand-soft)' : 'var(--surface)',
                    borderColor: userMenuOpen ? 'var(--brand)' : 'var(--border)',
                    color: 'var(--ink)'
                  }}
                >
                  <span
                    className="w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs shrink-0"
                    style={{ background: 'var(--brand)', color: 'var(--brand-ink)' }}
                  >
                    {user?.name ? user.name.charAt(0).toUpperCase() : '?'}
                  </span>
                  <span className="hidden sm:inline text-xs font-semibold max-w-[84px] truncate">
                    {firstName}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-200 ${
                      userMenuOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>

                {userMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Account menu"
                    className="nav-dropdown-in absolute right-0 mt-3 w-60 rounded-2xl border shadow-2xl p-2 z-50"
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
                      className="flex items-center gap-2.5 min-h-[42px] px-3 rounded-xl text-xs font-semibold transition hover:bg-[var(--surface-tint)]"
                      style={isActive('/profile') ? { background: 'var(--brand-soft)', color: 'var(--brand-strong)' } : { color: 'var(--ink)' }}
                    >
                      <UserIcon className="w-4 h-4" aria-hidden="true" /> Profile &amp; Preferences
                    </Link>

                    <Link
                      to="/bookings"
                      role="menuitem"
                      onClick={closeMenus}
                      className="flex items-center gap-2.5 min-h-[42px] px-3 rounded-xl text-xs font-semibold transition hover:bg-[var(--surface-tint)]"
                      style={isActive('/bookings') ? { background: 'var(--brand-soft)', color: 'var(--brand-strong)' } : { color: 'var(--ink)' }}
                    >
                      <Calendar className="w-4 h-4" aria-hidden="true" /> {user?.role === 'owner' ? 'Booking Requests' : 'My Bookings'}
                    </Link>

                    <Link
                      to="/visits"
                      role="menuitem"
                      onClick={closeMenus}
                      className="flex items-center gap-2.5 min-h-[42px] px-3 rounded-xl text-xs font-semibold transition hover:bg-[var(--surface-tint)]"
                      style={isActive('/visits') ? { background: 'var(--brand-soft)', color: 'var(--brand-strong)' } : { color: 'var(--ink)' }}
                    >
                      <Clock className="w-4 h-4" aria-hidden="true" /> {user?.role === 'owner' ? 'Visit Requests' : 'My Visits'}
                    </Link>

                    {isOwner && (
                      <Link
                        to="/owner/dashboard"
                        role="menuitem"
                        onClick={closeMenus}
                        className="flex items-center gap-2.5 min-h-[42px] px-3 rounded-xl text-xs font-semibold transition hover:bg-[var(--surface-tint)]"
                        style={isActive('/owner/dashboard') ? { background: 'var(--brand-soft)', color: 'var(--brand-strong)' } : { color: 'var(--ink)' }}
                      >
                        <BarChart3 className="w-4 h-4" aria-hidden="true" /> Owner Dashboard
                      </Link>
                    )}

                    <Link
                      to="/saved"
                      role="menuitem"
                      onClick={closeMenus}
                      className="flex items-center gap-2.5 min-h-[42px] px-3 rounded-xl text-xs font-semibold transition hover:bg-[var(--surface-tint)]"
                      style={isActive('/saved') ? { background: 'var(--brand-soft)', color: 'var(--brand-strong)' } : { color: 'var(--ink)' }}
                    >
                      <Bookmark className="w-4 h-4" aria-hidden="true" /> Saved Properties
                    </Link>

                    <Link
                      to="/saved-searches"
                      role="menuitem"
                      onClick={closeMenus}
                      className="flex items-center gap-2.5 min-h-[42px] px-3 rounded-xl text-xs font-semibold transition hover:bg-[var(--surface-tint)]"
                      style={isActive('/saved-searches') ? { background: 'var(--brand-soft)', color: 'var(--brand-strong)' } : { color: 'var(--ink)' }}
                    >
                      <Bell className="w-4 h-4" aria-hidden="true" /> Saved Searches
                    </Link>

                    {canListProperty && (
                      <Link
                        to="/add-property"
                        role="menuitem"
                        onClick={closeMenus}
                        className="flex items-center gap-2.5 min-h-[42px] px-3 rounded-xl text-xs font-semibold transition hover:bg-[var(--surface-tint)]"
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
                        className="flex items-center gap-2.5 min-h-[42px] px-3 rounded-xl text-xs font-semibold transition hover:bg-[var(--danger-soft)]"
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
                      className="w-full flex items-center gap-2.5 min-h-[42px] px-3 rounded-xl text-xs font-semibold transition hover:bg-[var(--danger-soft)] text-left cursor-pointer"
                      style={{ color: 'var(--danger)' }}
                    >
                      <LogOut className="w-4 h-4" aria-hidden="true" /> Log out
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="hidden sm:flex items-center gap-1.5">
              <Link
                to="/login"
                onClick={closeMenus}
                aria-label="Sign in"
                title="Sign in"
                className="inline-flex items-center gap-1.5 px-3.5 h-10 rounded-full text-xs font-semibold border transition hover:bg-[var(--surface-tint)]"
                style={{ borderColor: 'var(--border)', color: 'var(--ink)' }}
              >
                <UserIcon className="w-4 h-4" aria-hidden="true" />
                <span>Sign in</span>
              </Link>
              <Link
                to="/register"
                onClick={closeMenus}
                className="inline-flex items-center justify-center px-4 h-10 rounded-full text-xs font-semibold transition hover:opacity-95"
                style={{ background: 'var(--brand)', color: 'var(--brand-ink)' }}
              >
                Get started
              </Link>
            </div>
          )}

          {/* Mobile Menu Toggle */}
          <button
            type="button"
            className="lg:hidden btn-ghost w-11 h-11 p-0 flex items-center justify-center rounded-full"
            onClick={() => setMobileOpen((v) => !v)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </nav>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className={`nav-dropdown-in lg:hidden border px-4 py-4 space-y-2 text-sm font-medium shadow-xl ${
            scrolled ? 'mt-2 rounded-3xl' : 'border-x-0 border-t-0 rounded-b-2xl'
          }`}
          style={{ borderColor: 'var(--border)', background: 'var(--bg-elevated)' }}
        >
          {/* Mobile Search */}
          <form onSubmit={handleSearchSubmit} role="search" className="relative mb-2">
            <Search
              className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: 'var(--ink-faint)' }}
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search Lahore areas (DHA, Gulberg...)"
              aria-label="Search Lahore areas"
              className="w-full h-11 pl-10 pr-4 rounded-full border text-sm"
              style={{
                background: 'var(--surface-tint)',
                borderColor: 'var(--border)',
                color: 'var(--ink)'
              }}
            />
          </form>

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
            Browse Properties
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
                <button type="button" onClick={handleLogout} className="btn btn-secondary btn-sm rounded-full">
                  <LogOut className="w-4 h-4" aria-hidden="true" /> Log out
                </button>
              </div>
            </>
          ) : (
            <div className="flex items-center justify-between pt-3 mt-2 border-t" style={{ borderColor: 'var(--border)' }}>
              <ThemeToggle />
              <div className="flex gap-2">
                <Link to="/login" onClick={closeMenus} className="btn btn-secondary btn-sm rounded-full">Sign in</Link>
                <Link to="/register" onClick={closeMenus} className="btn btn-primary btn-sm rounded-full">Get started</Link>
              </div>
            </div>
          )}
        </div>
      )}
    </header>
  );
};

export default Navbar;
