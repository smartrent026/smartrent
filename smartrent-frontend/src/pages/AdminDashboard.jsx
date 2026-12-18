import React, { useEffect, useState, useCallback } from 'react';
import { 
  Users, Home, Calendar, DollarSign, Trash2, Shield, UserCheck, 
  ExternalLink, Search, CheckCircle2, AlertCircle, Loader2, MapPin, Building,
  Clock, CheckCircle, XCircle, Pencil, BadgeCheck, ShieldOff, Flag, EyeOff, Bell,
  LayoutDashboard, Star, Download, Ban, RotateCcw
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { API_BASE, getStoredToken } from '../utils/apiConfig';
import { exportToCsv } from '../utils/exportCsv';
import VerifiedBadge from '../components/VerifiedBadge';
import ActivityFeed from '../components/admin/ActivityFeed';
import StatsCharts from '../components/admin/StatsCharts';
import SystemHealthCard from '../components/admin/SystemHealthCard';
import VisitsTable from '../components/admin/VisitsTable';
import ReviewsTable from '../components/admin/ReviewsTable';

const AdminDashboard = () => {
  const [stats, setStats] = useState({ totalUsers: 0, totalProperties: 0, totalBookings: 0, totalRevenue: 0 });
  const [users, setUsers] = useState([]);
  const [properties, setProperties] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [reports, setReports] = useState([]);
  const [visits, setVisits] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [activityEvents, setActivityEvents] = useState([]);
  const [systemHealth, setSystemHealth] = useState(null);
  const [overviewError, setOverviewError] = useState('');
  const [visitsError, setVisitsError] = useState('');
  const [reviewsError, setReviewsError] = useState('');
  const [reportFilter, setReportFilter] = useState('all');
  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'users' | 'properties' | 'bookings' | 'visits' | 'reviews' | 'reports'
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(null); // id of item being modified
  const [notification, setNotification] = useState(null);
  
  // Search & filter states
  const [userSearch, setUserSearch] = useState('');
  const [emailVerifiedFilter, setEmailVerifiedFilter] = useState('all'); // 'all' | 'verified' | 'unverified'
  const [propertySearch, setPropertySearch] = useState('');
  const [verificationFilter, setVerificationFilter] = useState('all'); // 'all' | 'pending' | 'verified'
  const [bookingSearch, setBookingSearch] = useState('');

  const token = getStoredToken();

  const showNotification = (message, type = 'success') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 4000);
  };

  const fetchOverviewExtras = useCallback(async () => {
    const headers = { Authorization: `Bearer ${token}` };
    setOverviewError('');
    try {
      const [analyticsRes, activityRes, healthRes] = await Promise.all([
        fetch(`${API_BASE}/admin/analytics`, { headers }),
        fetch(`${API_BASE}/admin/activity`, { headers }),
        fetch(`${API_BASE}/admin/system-health`, { headers })
      ]);
      const [analyticsData, activityData, healthData] = await Promise.all([
        analyticsRes.json().catch(() => null),
        activityRes.json().catch(() => null),
        healthRes.json().catch(() => null)
      ]);
      if (analyticsRes.ok && analyticsData?.success) setAnalytics(analyticsData.data);
      if (activityRes.ok && activityData?.success) setActivityEvents(activityData.data?.events || []);
      if (healthRes.ok && healthData?.success) setSystemHealth(healthData.data);
      if (!analyticsRes.ok && !activityRes.ok) {
        setOverviewError('Could not load overview analytics.');
      }
    } catch {
      setOverviewError('Unable to reach the server for overview metrics.');
    }
  }, [token]);

  const fetchVisitsAndReviews = useCallback(async () => {
    const headers = { Authorization: `Bearer ${token}` };
    setVisitsError('');
    setReviewsError('');
    try {
      const [visitsRes, reviewsRes] = await Promise.all([
        fetch(`${API_BASE}/admin/visits?limit=200`, { headers }),
        fetch(`${API_BASE}/admin/reviews?limit=200`, { headers })
      ]);
      const [visitsData, reviewsData] = await Promise.all([
        visitsRes.json().catch(() => null),
        reviewsRes.json().catch(() => null)
      ]);
      if (visitsRes.ok && visitsData?.success) setVisits(visitsData.data?.visits || []);
      else setVisitsError(visitsData?.message || 'Could not load visit requests.');

      if (reviewsRes.ok && reviewsData?.success) setReviews(reviewsData.data?.reviews || []);
      else setReviewsError(reviewsData?.message || 'Could not load reviews.');
    } catch {
      setVisitsError('Unable to load visit requests.');
      setReviewsError('Unable to load reviews.');
    }
  }, [token]);

  const fetchDashboardData = useCallback(async () => {
    setLoading(true);
    try {
      const headers = { Authorization: `Bearer ${token}` };

      const [statsRes, usersRes, propsRes, bookingsRes, reportsRes] = await Promise.all([
        fetch(`${API_BASE}/admin/stats`, { headers }),
        fetch(`${API_BASE}/admin/users?limit=200`, { headers }),
        fetch(`${API_BASE}/admin/properties?limit=500`, { headers }),
        fetch(`${API_BASE}/admin/bookings?limit=200`, { headers }),
        fetch(`${API_BASE}/admin/reports?limit=100`, { headers })
      ]);

      const [statsData, usersData, propsData, bookingsData, reportsData] = await Promise.all([
        statsRes.json().catch(() => null),
        usersRes.json().catch(() => null),
        propsRes.json().catch(() => null),
        bookingsRes.json().catch(() => null),
        reportsRes.json().catch(() => null)
      ]);

      if (statsData?.success) setStats(statsData.data);
      if (usersData?.success) setUsers(usersData.data.users || []);
      if (propsData?.success) setProperties(propsData.data.properties || []);
      if (bookingsData?.success) setBookings(bookingsData.data.bookings || []);
      if (reportsData?.success) setReports(reportsData.data.reports || []);

      await Promise.all([fetchOverviewExtras(), fetchVisitsAndReviews()]);
    } catch (err) {
      console.error('Error fetching admin data:', err);
      showNotification('Failed to load dashboard data', 'error');
    } finally {
      setLoading(false);
    }
  }, [token, fetchOverviewExtras, fetchVisitsAndReviews]);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  // ── Handle Change User Role ──
  const handleRoleChange = async (userId, newRole) => {
    setActionLoading(`role-${userId}`);
    try {
      const res = await fetch(`${API_BASE}/admin/users/${userId}/role`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ role: newRole })
      });
      const data = await res.json();

      if (data.success) {
        setUsers(prev => prev.map(u => u._id === userId ? { ...u, role: newRole } : u));
        showNotification(data.message || `User role updated to ${newRole}`);
      } else {
        showNotification(data.message || 'Failed to update user role', 'error');
      }
    } catch (err) {
      console.error('Role update error:', err);
      showNotification('Server error while updating role', 'error');
    } finally {
      setActionLoading(null);
    }
  };

  // ── Handle Delete User ──
  const handleDeleteUser = async (userId, userName) => {
    if (!window.confirm(`Are you sure you want to delete user "${userName}"? This cannot be undone.`)) return;

    setActionLoading(`user-del-${userId}`);
    try {
      const res = await fetch(`${API_BASE}/admin/users/${userId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();

      if (data.success) {
        setUsers(prev => prev.filter(u => u._id !== userId));
        setStats(prev => ({ ...prev, totalUsers: Math.max(0, prev.totalUsers - 1) }));
        showNotification(`User "${userName}" deleted successfully`);
      } else {
        showNotification(data.message || 'Failed to delete user', 'error');
      }
    } catch (err) {
      console.error('Delete user error:', err);
      showNotification('Server error while deleting user', 'error');
    } finally {
      setActionLoading(null);
    }
  };

  // ── Handle Delete Property ──
  const handleDeleteProperty = async (propertyId, propertyTitle) => {
    if (!window.confirm(`Are you sure you want to delete the property "${propertyTitle}"? This will remove all associated bookings.`)) return;

    setActionLoading(`prop-del-${propertyId}`);
    try {
      const res = await fetch(`${API_BASE}/admin/properties/${propertyId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();

      if (data.success) {
        setProperties(prev => prev.filter(p => p._id !== propertyId));
        // Also remove related bookings from state
        setBookings(prev => prev.filter(b => b.property?._id !== propertyId));
        setStats(prev => ({ ...prev, totalProperties: Math.max(0, prev.totalProperties - 1) }));
        showNotification(`Property "${propertyTitle}" deleted successfully`);
      } else {
        showNotification(data.message || 'Failed to delete property', 'error');
      }
    } catch (err) {
      console.error('Delete property error:', err);
      showNotification('Server error while deleting property', 'error');
    } finally {
      setActionLoading(null);
    }
  };

  // ── Handle Verify / Unverify Property ──
  const handleVerifyToggle = async (propertyId, currentVerified, propertyTitle) => {
    setActionLoading(`prop-verify-${propertyId}`);
    try {
      const res = await fetch(`${API_BASE}/admin/properties/${propertyId}/verify`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ verified: !currentVerified })
      });
      const data = await res.json();
      if (data.success && data.data?.property) {
        const updated = data.data.property;
        setProperties((prev) =>
          prev.map((p) => (p._id === propertyId ? { ...p, ...updated } : p))
        );
        showNotification(
          updated.verified
            ? `Verified "${propertyTitle}"`
            : `Removed verification from "${propertyTitle}"`
        );
      } else {
        showNotification(data.message || 'Failed to update verification status', 'error');
      }
    } catch (err) {
      console.error('Verify property error:', err);
      showNotification('Server error while updating verification status', 'error');
    } finally {
      setActionLoading(null);
    }
  };

  // ── Handle Report Moderation Action ──
  const handleReportAction = async (reportId, action) => {
    setActionLoading(`report-${reportId}-${action}`);
    try {
      const res = await fetch(`${API_BASE}/admin/reports/${reportId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ action })
      });
      const data = await res.json();
      if (data.success && data.data?.report) {
        const updated = data.data.report;
        setReports((prev) => prev.map((r) => (r._id === reportId ? updated : r)));
        if (action === 'hide_listing' && updated.property?._id) {
          setProperties((prev) =>
            prev.map((p) =>
              p._id === updated.property._id ? { ...p, status: 'Rented', isHidden: true } : p
            )
          );
        }
        showNotification(data.message || 'Report updated');
      } else {
        showNotification(data.message || 'Failed to act on report', 'error');
      }
    } catch (err) {
      console.error('Report moderation error:', err);
      showNotification('Server error updating report', 'error');
    } finally {
      setActionLoading(null);
    }
  };

  // ── Handle Delete Booking ──
  const handleDeleteBooking = async (bookingId) => {
    if (!window.confirm('Are you sure you want to delete/cancel this booking record?')) return;

    setActionLoading(`booking-del-${bookingId}`);
    try {
      const res = await fetch(`${API_BASE}/admin/bookings/${bookingId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();

      if (data.success) {
        setBookings(prev => prev.filter(b => b._id !== bookingId));
        setStats(prev => ({ ...prev, totalBookings: Math.max(0, prev.totalBookings - 1) }));
        showNotification('Booking deleted successfully');
      } else {
        showNotification(data.message || 'Failed to delete booking', 'error');
      }
    } catch (err) {
      console.error('Delete booking error:', err);
      showNotification('Server error while deleting booking', 'error');
    } finally {
      setActionLoading(null);
    }
  };

  // ── Handle Suspend / Reactivate User ──
  const handleToggleSuspend = async (userId, currentSuspended, userName) => {
    const verb = currentSuspended ? 'reactivate' : 'suspend';
    if (!window.confirm(`Are you sure you want to ${verb} "${userName}"?`)) return;

    setActionLoading(`user-sus-${userId}`);
    try {
      const res = await fetch(`${API_BASE}/admin/users/${userId}/suspend`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ isSuspended: !currentSuspended })
      });
      const data = await res.json();
      if (res.ok && data.success && data.data?.user) {
        setUsers((prev) =>
          prev.map((u) => (u._id === userId ? { ...u, isSuspended: data.data.user.isSuspended } : u))
        );
        showNotification(data.message || `User ${verb}d successfully`);
        fetchOverviewExtras();
      } else {
        showNotification(data.message || `Failed to ${verb} user`, 'error');
      }
    } catch {
      showNotification('Server error updating user status', 'error');
    } finally {
      setActionLoading(null);
    }
  };

  // ── Handle Delete Review (existing DELETE /api/reviews/:id) ──
  const handleDeleteReview = async (reviewId, reviewerName) => {
    if (!window.confirm(`Delete review by "${reviewerName}"? This cannot be undone.`)) return;

    setActionLoading(`review-del-${reviewId}`);
    try {
      const res = await fetch(`${API_BASE}/reviews/${reviewId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setReviews((prev) => prev.filter((r) => r._id !== reviewId));
        showNotification('Review deleted successfully');
      } else {
        showNotification(data.message || 'Failed to delete review', 'error');
      }
    } catch {
      showNotification('Server error while deleting review', 'error');
    } finally {
      setActionLoading(null);
    }
  };

  const statCards = [
    { label: 'Total Users', value: stats.totalUsers, icon: Users, color: 'var(--brand)' },
    { label: 'Total Listings', value: stats.totalProperties, icon: Home, color: 'var(--accent)' },
    { label: 'Total Bookings', value: stats.totalBookings, icon: Calendar, color: 'var(--success)' },
    { label: 'Platform Revenue', value: `${stats.totalRevenue.toLocaleString()} PKR`, icon: DollarSign, color: 'var(--gold)' },
  ];

  const filteredUsers = users.filter((u) => {
    if (emailVerifiedFilter === 'verified' && !u.isVerified) return false;
    if (emailVerifiedFilter === 'unverified' && u.isVerified) return false;
    return (
      u.name?.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.email?.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.role?.toLowerCase().includes(userSearch.toLowerCase())
    );
  });

  const handleExportUsersCsv = () => {
    exportToCsv(
      'users',
      [
        { label: 'Name', getValue: (u) => u.name || '' },
        { label: 'Email', getValue: (u) => u.email || '' },
        { label: 'Role', getValue: (u) => u.role || '' },
        { label: 'Email Verified', getValue: (u) => (u.isVerified ? 'Yes' : 'No') },
        { label: 'Suspended', getValue: (u) => (u.isSuspended ? 'Yes' : 'No') },
        { label: 'Joined', getValue: (u) => (u.createdAt ? new Date(u.createdAt).toISOString().slice(0, 10) : '') }
      ],
      filteredUsers
    );
  };

  const handleExportPropertiesCsv = () => {
    exportToCsv(
      'properties',
      [
        { label: 'Title', getValue: (p) => p.title || '' },
        { label: 'Location', getValue: (p) => p.location || '' },
        { label: 'Type', getValue: (p) => p.propertyType || '' },
        { label: 'Price (PKR)', getValue: (p) => p.price || 0 },
        { label: 'Status', getValue: (p) => p.status || '' },
        { label: 'Verified', getValue: (p) => (p.verified ? 'Yes' : 'No') },
        { label: 'Owner', getValue: (p) => p.owner?.name || '' }
      ],
      filteredProperties
    );
  };

  const handleExportBookingsCsv = () => {
    exportToCsv(
      'bookings',
      [
        { label: 'Property', getValue: (b) => b.property?.title || '' },
        { label: 'Location', getValue: (b) => b.property?.location || '' },
        { label: 'Renter', getValue: (b) => b.renter?.name || '' },
        { label: 'Renter Email', getValue: (b) => b.renter?.email || '' },
        { label: 'Total (PKR)', getValue: (b) => b.totalPrice || 0 },
        { label: 'Start Date', getValue: (b) => (b.startDate ? new Date(b.startDate).toISOString().slice(0, 10) : '') },
        { label: 'End Date', getValue: (b) => (b.endDate ? new Date(b.endDate).toISOString().slice(0, 10) : '') },
        { label: 'Status', getValue: (b) => b.status || '' }
      ],
      filteredBookings
    );
  };

  const pendingVerificationCount = properties.filter((p) => !p.verified).length;

  const filteredProperties = properties.filter((p) => {
    if (verificationFilter === 'pending' && p.verified) return false;
    if (verificationFilter === 'verified' && !p.verified) return false;
    return (
      p.title?.toLowerCase().includes(propertySearch.toLowerCase()) ||
      p.location?.toLowerCase().includes(propertySearch.toLowerCase()) ||
      p.propertyType?.toLowerCase().includes(propertySearch.toLowerCase()) ||
      p.owner?.name?.toLowerCase().includes(propertySearch.toLowerCase())
    );
  });

  const openReportsCount = reports.filter((r) => r.status === 'open').length;
  const filteredReports = reports.filter((r) =>
    reportFilter === 'all' ? true : r.status === reportFilter
  );

  const filteredBookings = bookings.filter(b => 
    b.property?.title?.toLowerCase().includes(bookingSearch.toLowerCase()) ||
    b.property?.location?.toLowerCase().includes(bookingSearch.toLowerCase()) ||
    b.renter?.name?.toLowerCase().includes(bookingSearch.toLowerCase()) ||
    b.renter?.email?.toLowerCase().includes(bookingSearch.toLowerCase()) ||
    b.status?.toLowerCase().includes(bookingSearch.toLowerCase())
  );

  return (
    <div className="w-full space-y-8 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}>
            Admin Control Center
          </h1>
          <p className="text-sm mt-1" style={{ color: 'var(--ink-soft)' }}>
            Manage user roles, platform permissions, delete properties, and remove bookings.
          </p>
        </div>

        {/* Global Alert Notification */}
        {notification && (
          <div
            role="status"
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border"
            style={
              notification.type === 'error'
                ? { background: 'var(--danger-soft)', borderColor: 'var(--danger)', color: 'var(--danger)' }
                : { background: 'var(--success-soft)', borderColor: 'var(--success)', color: 'var(--success)' }
            }
          >
            {notification.type === 'error' ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
            <span>{notification.message}</span>
          </div>
        )}
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="surface p-5 rounded-2xl flex items-center gap-4 border shadow-sm" style={{ borderColor: 'var(--border)' }}>
            <div className="p-3 rounded-xl flex items-center justify-center shrink-0" style={{ background: 'var(--surface-tint)', color }}>
              <Icon className="w-6 h-6" />
            </div>
            <div className="overflow-hidden">
              <p className="text-xs font-semibold uppercase tracking-wider truncate" style={{ color: 'var(--ink-faint)' }}>{label}</p>
              <h3 className="text-xl font-extrabold truncate mt-0.5" style={{ color: 'var(--ink)' }}>{value}</h3>
            </div>
          </div>
        ))}
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1 border-b overflow-x-auto no-scrollbar" style={{ borderColor: 'var(--border)' }}>
        <button
          type="button"
          onClick={() => setActiveTab('overview')}
          className="flex items-center gap-2 px-4 py-3 font-bold text-sm border-b-2 transition -mb-px whitespace-nowrap cursor-pointer"
          style={
            activeTab === 'overview'
              ? { borderColor: 'var(--brand)', color: 'var(--brand)' }
              : { borderColor: 'transparent', color: 'var(--ink-soft)' }
          }
        >
          <LayoutDashboard className="w-4 h-4" aria-hidden="true" />
          <span>Overview</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('users')}
          className="flex items-center gap-2 px-4 py-3 font-bold text-sm border-b-2 transition -mb-px whitespace-nowrap cursor-pointer"
          style={
            activeTab === 'users'
              ? { borderColor: 'var(--brand)', color: 'var(--brand)' }
              : { borderColor: 'transparent', color: 'var(--ink-soft)' }
          }
        >
          <Users className="w-4 h-4" />
          <span>Users</span>
          <span
            className="text-[11px] px-2 py-0.5 rounded-full font-semibold ml-1"
            style={{ background: 'var(--surface-tint)', color: 'var(--ink-soft)' }}
          >
            {users.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('properties')}
          className="flex items-center gap-2 px-4 py-3 font-bold text-sm border-b-2 transition -mb-px whitespace-nowrap cursor-pointer"
          style={
            activeTab === 'properties'
              ? { borderColor: 'var(--brand)', color: 'var(--brand)' }
              : { borderColor: 'transparent', color: 'var(--ink-soft)' }
          }
        >
          <Home className="w-4 h-4" />
          <span>Properties</span>
          <span
            className="text-[11px] px-2 py-0.5 rounded-full font-semibold ml-1"
            style={{ background: 'var(--surface-tint)', color: 'var(--ink-soft)' }}
          >
            {properties.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('bookings')}
          className="flex items-center gap-2 px-4 py-3 font-bold text-sm border-b-2 transition -mb-px whitespace-nowrap cursor-pointer"
          style={
            activeTab === 'bookings'
              ? { borderColor: 'var(--brand)', color: 'var(--brand)' }
              : { borderColor: 'transparent', color: 'var(--ink-soft)' }
          }
        >
          <Calendar className="w-4 h-4" />
          <span>Bookings</span>
          <span
            className="text-[11px] px-2 py-0.5 rounded-full font-semibold ml-1"
            style={{ background: 'var(--surface-tint)', color: 'var(--ink-soft)' }}
          >
            {bookings.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('visits')}
          className="flex items-center gap-2 px-4 py-3 font-bold text-sm border-b-2 transition -mb-px whitespace-nowrap cursor-pointer"
          style={
            activeTab === 'visits'
              ? { borderColor: 'var(--brand)', color: 'var(--brand)' }
              : { borderColor: 'transparent', color: 'var(--ink-soft)' }
          }
        >
          <Clock className="w-4 h-4" aria-hidden="true" />
          <span>Visits</span>
          <span
            className="text-[11px] px-2 py-0.5 rounded-full font-semibold ml-1"
            style={{ background: 'var(--surface-tint)', color: 'var(--ink-soft)' }}
          >
            {visits.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('reviews')}
          className="flex items-center gap-2 px-4 py-3 font-bold text-sm border-b-2 transition -mb-px whitespace-nowrap cursor-pointer"
          style={
            activeTab === 'reviews'
              ? { borderColor: 'var(--brand)', color: 'var(--brand)' }
              : { borderColor: 'transparent', color: 'var(--ink-soft)' }
          }
        >
          <Star className="w-4 h-4" aria-hidden="true" />
          <span>Reviews</span>
          <span
            className="text-[11px] px-2 py-0.5 rounded-full font-semibold ml-1"
            style={{ background: 'var(--surface-tint)', color: 'var(--ink-soft)' }}
          >
            {reviews.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('reports')}
          className="flex items-center gap-2 px-4 py-3 font-bold text-sm border-b-2 transition -mb-px whitespace-nowrap cursor-pointer"
          style={
            activeTab === 'reports'
              ? { borderColor: 'var(--brand)', color: 'var(--brand)' }
              : { borderColor: 'transparent', color: 'var(--ink-soft)' }
          }
        >
          <Flag className="w-4 h-4" />
          <span>Reports</span>
          <span
            className="text-[11px] px-2 py-0.5 rounded-full font-semibold ml-1"
            style={{
              background: openReportsCount > 0 ? 'var(--danger-soft)' : 'var(--surface-tint)',
              color: openReportsCount > 0 ? 'var(--danger)' : 'var(--ink-soft)'
            }}
          >
            {openReportsCount > 0 ? `${openReportsCount} open` : reports.length}
          </span>
        </button>
      </div>

      {/* TAB 0: OVERVIEW (ANALYTICS CHARTS + ACTIVITY FEED + SYSTEM HEALTH) */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <StatsCharts
            analytics={analytics}
            loading={loading && !analytics}
            error={overviewError}
            onRetry={fetchOverviewExtras}
          />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7">
              <ActivityFeed
                events={activityEvents}
                loading={loading && activityEvents.length === 0}
                error={overviewError}
                onRetry={fetchOverviewExtras}
                onNavigateTab={setActiveTab}
              />
            </div>
            <div className="lg:col-span-5">
              <SystemHealthCard
                health={systemHealth}
                loading={loading && !systemHealth}
                error={overviewError}
              />
            </div>
          </div>
        </div>
      )}

      {/* TAB 1: USERS & ROLE MANAGEMENT */}
      {activeTab === 'users' && (
        <div className="surface p-6 rounded-2xl border space-y-4 shadow-sm" style={{ borderColor: 'var(--border)' }}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold" style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}>
                Registered Users &amp; Roles
              </h2>
              <p className="text-xs" style={{ color: 'var(--ink-faint)' }}>
                Change user access level, suspend/reactivate accounts, or remove users.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={emailVerifiedFilter}
                onChange={(e) => setEmailVerifiedFilter(e.target.value)}
                aria-label="Filter users by email verification"
                className="input w-auto text-xs"
              >
                <option value="all">All emails</option>
                <option value="verified">Verified only</option>
                <option value="unverified">Unverified only</option>
              </select>

              <div className="relative w-full sm:w-56">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--ink-faint)' }} />
                <input
                  type="text"
                  placeholder="Search users..."
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  className="input has-icon-left text-xs w-full pl-10 pr-3 py-2 rounded-xl"
                />
              </div>

              <button
                type="button"
                onClick={handleExportUsersCsv}
                disabled={filteredUsers.length === 0}
                className="btn btn-secondary btn-sm"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3" style={{ color: 'var(--ink-soft)' }}>
              <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
              <p className="text-xs">Loading users list...</p>
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="py-12 text-center" style={{ color: 'var(--ink-soft)' }}>
              <p className="text-sm">No users found matching your search.</p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border" style={{ borderColor: 'var(--border-soft)' }}>
              <table className="w-full text-left text-sm" style={{ color: 'var(--ink-soft)' }}>
                <thead className="text-[11px] font-bold uppercase tracking-wider border-b" style={{ background: 'var(--surface-tint)', borderColor: 'var(--border)', color: 'var(--ink-faint)' }}>
                  <tr>
                    <th className="px-4 py-3.5">User</th>
                    <th className="px-4 py-3.5">Email</th>
                    <th className="px-4 py-3.5">Current Role</th>
                    <th className="px-4 py-3.5">Change Role</th>
                    <th className="px-4 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--border-soft)' }}>
                  {filteredUsers.map((u) => {
                    const isChanging = actionLoading === `role-${u._id}`;
                    const isDeleting = actionLoading === `user-del-${u._id}`;
                    return (
                      <tr key={u._id} className="hover:bg-[var(--surface-tint)]/40 transition">
                        <td className="px-4 py-3 font-semibold" style={{ color: 'var(--ink)' }}>
                          <div className="flex items-center gap-2.5">
                            <span className="w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs bg-indigo-600/20 text-indigo-400 border border-indigo-500/30">
                              {u.name ? u.name.charAt(0).toUpperCase() : '?'}
                            </span>
                            <span>{u.name}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs" style={{ color: 'var(--ink-soft)' }}>
                          <div>{u.email}</div>
                          <div className="flex items-center gap-1.5 mt-1">
                            <span className={`badge ${u.isVerified ? 'badge-success' : 'badge-neutral'}`}>
                              {u.isVerified ? 'Verified' : 'Unverified'}
                            </span>
                            {u.isSuspended && <span className="badge badge-danger">Suspended</span>}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full uppercase border ${
                            u.role === 'admin'
                              ? 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                              : u.role === 'owner'
                              ? 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                              : 'bg-indigo-500/10 border-indigo-500/30 text-indigo-400'
                          }`}>
                            <Shield className="w-3 h-3" />
                            {u.role}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <select
                              disabled={isChanging}
                              value={u.role}
                              onChange={(e) => handleRoleChange(u._id, e.target.value)}
                              className="input text-xs font-semibold py-1.5 px-2.5 rounded-lg border cursor-pointer focus:ring-1 focus:ring-indigo-500"
                              style={{ background: 'var(--surface-tint)', borderColor: 'var(--border)' }}
                            >
                              <option value="renter">Renter</option>
                              <option value="owner">Owner</option>
                              <option value="admin">Admin</option>
                            </select>
                            {isChanging && <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400" />}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={actionLoading === `user-sus-${u._id}`}
                              onClick={() => handleToggleSuspend(u._id, u.isSuspended, u.name)}
                              className="p-2 rounded-lg transition border border-transparent disabled:opacity-50 cursor-pointer"
                              style={{
                                color: u.isSuspended ? 'var(--brand)' : 'var(--gold)',
                                background: u.isSuspended ? 'var(--brand-soft)' : 'var(--gold-soft)'
                              }}
                              title={u.isSuspended ? 'Reactivate account' : 'Suspend account'}
                              aria-label={u.isSuspended ? `Reactivate ${u.name}` : `Suspend ${u.name}`}
                            >
                              {actionLoading === `user-sus-${u._id}` ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : u.isSuspended ? (
                                <RotateCcw className="w-4 h-4" />
                              ) : (
                                <Ban className="w-4 h-4" />
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => handleDeleteUser(u._id, u.name)}
                              className="p-2 rounded-lg transition border border-transparent disabled:opacity-50 cursor-pointer"
                              style={{ color: 'var(--danger)', background: 'var(--danger-soft)' }}
                              title="Delete user account"
                              aria-label={`Delete ${u.name}`}
                            >
                              {isDeleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: PROPERTIES MANAGEMENT & DELETION */}
      {activeTab === 'properties' && (
        <div className="surface p-6 rounded-2xl border space-y-4 shadow-sm" style={{ borderColor: 'var(--border)' }}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold" style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}>
                Manage & Delete Properties
              </h2>
              <p className="text-xs" style={{ color: 'var(--ink-faint)' }}>
                Review live listings, open public details, or permanently remove spam/outdated properties.
              </p>
            </div>

            {/* Filter & Search Controls */}
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
              <div className="flex items-center gap-1 p-1 rounded-xl border" style={{ background: 'var(--surface-2)', borderColor: 'var(--border)' }}>
                {[
                  { id: 'all', label: `All (${properties.length})` },
                  { id: 'pending', label: `Pending verification (${pendingVerificationCount})` },
                  { id: 'verified', label: `Verified (${properties.length - pendingVerificationCount})` }
                ].map((opt) => {
                  const active = verificationFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setVerificationFilter(opt.id)}
                      aria-pressed={active}
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition"
                      style={{
                        background: active ? 'var(--brand-soft)' : 'transparent',
                        color: active ? 'var(--brand)' : 'var(--ink-soft)'
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="relative w-full sm:w-56">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--ink-faint)' }} />
                <input
                  type="text"
                  placeholder="Search properties..."
                  value={propertySearch}
                  onChange={(e) => setPropertySearch(e.target.value)}
                  className="input has-icon-left text-xs w-full pl-10 pr-3 py-2 rounded-xl"
                />
              </div>

              <button
                type="button"
                onClick={handleExportPropertiesCsv}
                disabled={filteredProperties.length === 0}
                className="btn btn-secondary btn-sm"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3" style={{ color: 'var(--ink-soft)' }}>
              <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
              <p className="text-xs">Loading property listings...</p>
            </div>
          ) : filteredProperties.length === 0 ? (
            <div className="py-12 text-center" style={{ color: 'var(--ink-soft)' }}>
              <p className="text-sm">No properties found.</p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border" style={{ borderColor: 'var(--border-soft)' }}>
              <table className="w-full text-left text-sm" style={{ color: 'var(--ink-soft)' }}>
                <thead className="text-[11px] font-bold uppercase tracking-wider border-b" style={{ background: 'var(--surface-tint)', borderColor: 'var(--border)', color: 'var(--ink-faint)' }}>
                  <tr>
                    <th className="px-4 py-3.5">Property Details</th>
                    <th className="px-4 py-3.5">Location</th>
                    <th className="px-4 py-3.5">Rent / Month</th>
                    <th className="px-4 py-3.5">Type & Bed</th>
                    <th className="px-4 py-3.5">Owner</th>
                    <th className="px-4 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--border-soft)' }}>
                  {filteredProperties.map((p) => {
                    const isDeleting = actionLoading === `prop-del-${p._id}`;
                    return (
                      <tr key={p._id} className="hover:bg-[var(--surface-tint)]/40 transition">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className="w-11 h-11 rounded-lg overflow-hidden shrink-0 border" style={{ background: 'var(--surface-tint)', borderColor: 'var(--border)' }}>
                              {p.images && p.images[0] ? (
                                <img src={p.images[0]} alt={p.title} className="w-full h-full object-cover" />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center" style={{ color: 'var(--ink-faint)' }}>
                                  <Building className="w-5 h-5" />
                                </div>
                              )}
                            </div>
                            <div className="overflow-hidden max-w-[220px]">
                              <p className="font-bold text-xs truncate" style={{ color: 'var(--ink)' }}>{p.title}</p>
                              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                <span
                                  className="inline-block text-[10px] font-bold px-1.5 py-0.5 rounded"
                                  style={
                                    p.status === 'Rented'
                                      ? { background: 'var(--danger-soft)', color: 'var(--danger)' }
                                      : { background: 'var(--success-soft)', color: 'var(--success)' }
                                  }
                                >
                                  {p.status || 'Available'}
                                </span>
                                {p.verified ? (
                                  <VerifiedBadge compact verifiedAt={p.verifiedAt} />
                                ) : (
                                  <span
                                    className="inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded"
                                    style={{ background: 'var(--gold-soft)', color: 'var(--gold)' }}
                                  >
                                    Unverified
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs" style={{ color: 'var(--ink-soft)' }}>
                          <span className="flex items-center gap-1 truncate max-w-[150px]">
                            <MapPin className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--ink-faint)' }} />
                            {p.location}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs font-extrabold" style={{ color: 'var(--brand)' }}>
                          {p.price?.toLocaleString()} PKR
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <span className="font-medium" style={{ color: 'var(--ink)' }}>{p.propertyType || 'Apartment'}</span>
                          <span className="text-[11px] block" style={{ color: 'var(--ink-faint)' }}>{p.bedrooms || 1} Bed · {p.bathrooms || 1} Bath</span>
                        </td>
                        <td className="px-4 py-3 text-xs" style={{ color: 'var(--ink-soft)' }}>
                          <p className="font-semibold" style={{ color: 'var(--ink)' }}>{p.owner?.name || 'Unknown'}</p>
                          <p className="text-[10px]" style={{ color: 'var(--ink-faint)' }}>{p.owner?.email || 'N/A'}</p>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={actionLoading === `prop-verify-${p._id}`}
                              onClick={() => handleVerifyToggle(p._id, Boolean(p.verified), p.title)}
                              className="p-2 rounded-lg transition border disabled:opacity-50"
                              style={{
                                background: p.verified ? 'var(--gold-soft)' : 'var(--accent-soft)',
                                borderColor: p.verified ? 'var(--gold)' : 'var(--accent)',
                                color: p.verified ? 'var(--gold)' : 'var(--accent)'
                              }}
                              title={p.verified ? 'Unverify listing' : 'Verify listing'}
                              aria-label={p.verified ? `Unverify ${p.title}` : `Verify ${p.title}`}
                            >
                              {actionLoading === `prop-verify-${p._id}` ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : p.verified ? (
                                <ShieldOff className="w-4 h-4" />
                              ) : (
                                <BadgeCheck className="w-4 h-4" />
                              )}
                            </button>

                            <Link
                              to={`/properties/${p._id}`}
                              target="_blank"
                              className="p-2 rounded-lg text-indigo-400 hover:bg-indigo-500/10 transition border border-transparent hover:border-indigo-500/30"
                              title="View live property listing"
                            >
                              <ExternalLink className="w-4 h-4" />
                            </Link>

                            <Link
                              to={`/edit-property/${p._id}`}
                              className="p-2 rounded-lg text-amber-500 hover:bg-amber-500/10 transition border border-transparent hover:border-amber-500/30"
                              title="Edit this property listing"
                            >
                              <Pencil className="w-4 h-4" />
                            </Link>

                            <button
                              disabled={isDeleting}
                              onClick={() => handleDeleteProperty(p._id, p.title)}
                              className="p-2 rounded-lg text-rose-400 hover:bg-rose-500/10 transition border border-transparent hover:border-rose-500/30 disabled:opacity-50"
                              title="Delete this property listing"
                            >
                              {isDeleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: BOOKINGS MANAGEMENT & DELETION */}
      {activeTab === 'bookings' && (
        <div className="surface p-6 rounded-2xl border space-y-4 shadow-sm" style={{ borderColor: 'var(--border)' }}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold" style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}>
                Platform Bookings & Cancellation
              </h2>
              <p className="text-xs" style={{ color: 'var(--ink-faint)' }}>
                View all bookings, inspect renter details, and remove or cancel obsolete bookings.
              </p>
            </div>

            {/* Search & Export */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--ink-faint)' }} />
                <input
                  type="text"
                  placeholder="Search bookings..."
                  value={bookingSearch}
                  onChange={(e) => setBookingSearch(e.target.value)}
                  className="input has-icon-left text-xs w-full pl-10 pr-3 py-2 rounded-xl"
                />
              </div>
              <button
                type="button"
                onClick={handleExportBookingsCsv}
                disabled={filteredBookings.length === 0}
                className="btn btn-secondary btn-sm"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3" style={{ color: 'var(--ink-soft)' }}>
              <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
              <p className="text-xs">Loading platform bookings...</p>
            </div>
          ) : filteredBookings.length === 0 ? (
            <div className="py-12 text-center" style={{ color: 'var(--ink-soft)' }}>
              <p className="text-sm">No bookings found matching your search.</p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border" style={{ borderColor: 'var(--border-soft)' }}>
              <table className="w-full text-left text-sm" style={{ color: 'var(--ink-soft)' }}>
                <thead className="text-[11px] font-bold uppercase tracking-wider border-b" style={{ background: 'var(--surface-tint)', borderColor: 'var(--border)', color: 'var(--ink-faint)' }}>
                  <tr>
                    <th className="px-4 py-3.5">Property</th>
                    <th className="px-4 py-3.5">Renter Details</th>
                    <th className="px-4 py-3.5">Total Amount</th>
                    <th className="px-4 py-3.5">Dates</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-4 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--border-soft)' }}>
                  {filteredBookings.map((b) => {
                    const isDeleting = actionLoading === `booking-del-${b._id}`;
                    return (
                      <tr key={b._id} className="hover:bg-[var(--surface-tint)]/40 transition">
                        <td className="px-4 py-3">
                          <div className="max-w-[200px]">
                            <p className="font-bold text-xs truncate" style={{ color: 'var(--ink)' }}>
                              {b.property?.title || 'Unknown Property'}
                            </p>
                            <span className="text-[10px] flex items-center gap-1 mt-0.5 truncate" style={{ color: 'var(--ink-faint)' }}>
                              <MapPin className="w-3 h-3 shrink-0" />
                              {b.property?.location || 'N/A'}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs" style={{ color: 'var(--ink-soft)' }}>
                          <p className="font-semibold" style={{ color: 'var(--ink)' }}>{b.renter?.name || 'Unknown Renter'}</p>
                          <p className="text-[10px]" style={{ color: 'var(--ink-faint)' }}>{b.renter?.email || 'N/A'}</p>
                        </td>
                        <td className="px-4 py-3 text-xs font-extrabold" style={{ color: 'var(--brand)' }}>
                          {b.totalPrice ? `${b.totalPrice.toLocaleString()} PKR` : 'N/A'}
                        </td>
                        <td className="px-4 py-3 text-[11px]" style={{ color: 'var(--ink-faint)' }}>
                          <p className="font-medium" style={{ color: 'var(--ink)' }}>
                            {b.startDate ? new Date(b.startDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'N/A'} – {b.endDate ? new Date(b.endDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'N/A'}
                          </p>
                          {b.createdAt && (
                            <span className="text-[10px] flex items-center gap-1 mt-0.5" style={{ color: 'var(--ink-faint)' }}>
                              <Clock className="w-3 h-3 shrink-0" />
                              Booked: {new Date(b.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} at {new Date(b.createdAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full uppercase border ${
                            b.status === 'approved'
                              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                              : b.status === 'rejected'
                              ? 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                              : 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                          }`}>
                            {b.status === 'approved' && <CheckCircle className="w-3 h-3" />}
                            {b.status === 'rejected' && <XCircle className="w-3 h-3" />}
                            {b.status === 'pending' && <Clock className="w-3 h-3" />}
                            {b.status || 'pending'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            disabled={isDeleting}
                            onClick={() => handleDeleteBooking(b._id)}
                            className="p-2 rounded-lg text-rose-400 hover:bg-rose-500/10 transition border border-transparent hover:border-rose-500/30 disabled:opacity-50"
                            title="Delete this booking record"
                          >
                            {isDeleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: VISITS MANAGEMENT */}
      {activeTab === 'visits' && (
        <VisitsTable
          visits={visits}
          loading={loading && visits.length === 0}
          error={visitsError}
          onRetry={fetchVisitsAndReviews}
        />
      )}

      {/* TAB 5: REVIEWS MODERATION */}
      {activeTab === 'reviews' && (
        <ReviewsTable
          reviews={reviews}
          loading={loading && reviews.length === 0}
          error={reviewsError}
          deletingId={actionLoading?.startsWith('review-del-') ? actionLoading.replace('review-del-', '') : null}
          onDelete={handleDeleteReview}
          onRetry={fetchVisitsAndReviews}
        />
      )}

      {/* TAB 6: LISTING REPORTS & MODERATION */}
      {activeTab === 'reports' && (
        <div className="surface p-6 rounded-2xl border space-y-4 shadow-sm" style={{ borderColor: 'var(--border)' }}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold" style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}>
                Listing Reports &amp; Moderation
              </h2>
              <p className="text-xs" style={{ color: 'var(--ink-faint)' }}>
                Review tenant reports and hide listings, notify owners, or dismiss unfounded reports.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl border" style={{ background: 'var(--surface-2)', borderColor: 'var(--border)' }}>
              {['all', 'open', 'reviewed', 'dismissed', 'action_taken'].map((st) => {
                const active = reportFilter === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setReportFilter(st)}
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold capitalize transition"
                    style={{
                      background: active ? 'var(--brand-soft)' : 'transparent',
                      color: active ? 'var(--brand)' : 'var(--ink-soft)'
                    }}
                  >
                    {st.replace('_', ' ')}
                  </button>
                );
              })}
            </div>
          </div>

          {filteredReports.length === 0 ? (
            <div className="py-12 text-center" style={{ color: 'var(--ink-soft)' }}>
              <p className="text-sm">No listing reports match this status.</p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border" style={{ borderColor: 'var(--border-soft)' }}>
              <table className="w-full text-left text-xs" style={{ color: 'var(--ink-soft)' }}>
                <thead className="text-[11px] font-bold uppercase tracking-wider border-b" style={{ background: 'var(--surface-tint)', borderColor: 'var(--border)', color: 'var(--ink-faint)' }}>
                  <tr>
                    <th className="px-4 py-3">Property</th>
                    <th className="px-4 py-3">Reason &amp; Note</th>
                    <th className="px-4 py-3">Reporter</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Moderation Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--border-soft)' }}>
                  {filteredReports.map((r) => {
                    const busy = Boolean(actionLoading && actionLoading.startsWith(`report-${r._id}-`));
                    return (
                      <tr key={r._id} className="hover:bg-[var(--surface-tint)]/40 transition">
                        <td className="px-4 py-3">
                          <p className="font-bold truncate max-w-[180px]" style={{ color: 'var(--ink)' }}>
                            {r.property?.title || 'Deleted property'}
                          </p>
                          <p className="text-[11px] truncate max-w-[180px]" style={{ color: 'var(--ink-faint)' }}>
                            {r.property?.location || ''}
                          </p>
                        </td>
                        <td className="px-4 py-3 max-w-[240px]">
                          <p className="font-semibold" style={{ color: 'var(--ink)' }}>{r.reason}</p>
                          {r.note && <p className="text-[11px] line-clamp-2 mt-0.5">{r.note}</p>}
                          {r.adminAction && (
                            <p className="text-[10px] mt-1 font-medium" style={{ color: 'var(--brand)' }}>
                              {r.adminAction}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3">{r.reporter?.name || 'User'}</td>
                        <td className="px-4 py-3">
                          <span
                            className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border"
                            style={
                              r.status === 'action_taken'
                                ? { background: 'var(--danger-soft)', borderColor: 'var(--danger)', color: 'var(--danger)' }
                                : r.status === 'dismissed'
                                ? { background: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--ink-faint)' }
                                : r.status === 'reviewed'
                                ? { background: 'var(--success-soft)', borderColor: 'var(--success)', color: 'var(--success)' }
                                : { background: 'var(--gold-soft)', borderColor: 'var(--gold)', color: 'var(--gold)' }
                            }
                          >
                            {r.status.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={busy || r.status === 'action_taken'}
                              onClick={() => handleReportAction(r._id, 'hide_listing')}
                              className="btn btn-danger btn-sm text-[11px] disabled:opacity-45"
                              title="Hide listing from public search"
                            >
                              <EyeOff className="w-3.5 h-3.5" aria-hidden="true" /> Hide
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleReportAction(r._id, 'notify_owner')}
                              className="btn btn-secondary btn-sm text-[11px]"
                              title="Notify owner to review listing"
                            >
                              <Bell className="w-3.5 h-3.5" aria-hidden="true" /> Notify
                            </button>
                            <button
                              type="button"
                              disabled={busy || r.status === 'dismissed'}
                              onClick={() => handleReportAction(r._id, 'dismiss')}
                              className="btn btn-ghost btn-sm text-[11px] disabled:opacity-45"
                            >
                              Dismiss
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default AdminDashboard;
