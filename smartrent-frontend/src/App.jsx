import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation, Link } from 'react-router-dom';
import Navbar from './components/Navbar';
import Chatbot from './components/Chatbot';
import Footer from './components/Footer';
import Home from './pages/Home';
import Properties from './pages/Properties';
import Login from './pages/Login';
import Register from './pages/Register';
import Bookings from './pages/Bookings';
import Profile from './pages/Profile';
import Messages from './pages/Messages';
import SavedProperties from './pages/SavedProperties';
import SavedSearches from './pages/SavedSearches';
import AddProperty from './pages/Addproperty';
import EditProperty from './pages/EditProperty';
import AdminDashboard from './pages/AdminDashboard';
import OwnerDashboard from './pages/OwnerDashboard';
import Recommendations from './pages/Recommendations';
import PropertyDetail from './pages/PropertyDetail';
import Compare from './pages/Compare';
import Visits from './pages/Visits';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import ErrorBoundary from './components/ErrorBoundary';
import IdleLogoutHandler from './components/IdleLogoutHandler';
import ToastContainer from './components/ToastContainer';
import CompareBar from './components/CompareBar';
import { CompareProvider } from './context/CompareContext';
import { getStoredToken, getStoredUser } from './utils/authStorage';

const ProtectedRoute = ({ children, allowedRoles }) => {
  const token = getStoredToken();
  const user = getStoredUser();
  if (!token) return <Navigate to="/login" replace />;
  if (allowedRoles && !allowedRoles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
};

const MainLayout = ({ children }) => {
  const location = useLocation();
  const isHome = location.pathname === '/';
  return (
    <main id="main-content" className={`flex-grow w-full ${isHome ? '' : 'px-4 sm:px-6 lg:px-10 py-6'}`}>
      <ErrorBoundary>{children}</ErrorBoundary>
    </main>
  );
};

const NotFound = () => (
  <div className="max-w-lg mx-auto my-16 surface p-8 text-center space-y-4">
    <p className="text-4xl font-bold" style={{ fontFamily: 'var(--font-display)', color: 'var(--brand)' }}>
      404
    </p>
    <h1 className="text-xl font-semibold" style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}>
      Page not found
    </h1>
    <p className="text-sm" style={{ color: 'var(--ink-soft)' }}>
      The address you entered doesn&apos;t exist or may have been moved.
    </p>
    <div className="flex items-center justify-center gap-3 pt-2">
      <Link to="/" className="btn btn-primary btn-sm">
        Go to Home
      </Link>
      <Link to="/properties" className="btn btn-secondary btn-sm">
        Browse Properties
      </Link>
    </div>
  </div>
);

function App() {
  return (
    <CompareProvider>
      <Router>
        <IdleLogoutHandler />
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        <div className="app-shell flex flex-col justify-between font-sans min-h-screen">
          <Navbar />
          <ToastContainer />
          <MainLayout>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/properties" element={<Properties />} />
              <Route path="/properties/:id" element={<PropertyDetail />} />
              <Route path="/compare" element={<Compare />} />
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password" element={<ForgotPassword />} />
              <Route path="/reset-password/:token" element={<ResetPassword />} />
              <Route path="/bookings" element={<ProtectedRoute><Bookings /></ProtectedRoute>} />
              <Route path="/visits" element={<ProtectedRoute><Visits /></ProtectedRoute>} />
              <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
              <Route path="/messages" element={<ProtectedRoute><Messages /></ProtectedRoute>} />
              <Route path="/saved" element={<ProtectedRoute><SavedProperties /></ProtectedRoute>} />
              <Route path="/saved-searches" element={<ProtectedRoute><SavedSearches /></ProtectedRoute>} />
              <Route path="/add-property" element={<ProtectedRoute allowedRoles={['owner', 'admin']}><AddProperty /></ProtectedRoute>} />
              <Route path="/edit-property/:id" element={<ProtectedRoute allowedRoles={['owner', 'admin']}><EditProperty /></ProtectedRoute>} />
              <Route path="/admin" element={<ProtectedRoute allowedRoles={['admin']}><AdminDashboard /></ProtectedRoute>} />
              <Route path="/owner/dashboard" element={<ProtectedRoute allowedRoles={['owner']}><OwnerDashboard /></ProtectedRoute>} />
              <Route path="/recommendations" element={<ProtectedRoute><Recommendations /></ProtectedRoute>} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </MainLayout>
          <CompareBar />
          <Chatbot />
          <Footer />
        </div>
      </Router>
    </CompareProvider>
  );
}

export default App;
