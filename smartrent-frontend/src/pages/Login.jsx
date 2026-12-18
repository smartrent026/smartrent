import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Building2, Mail, Lock, Eye, EyeOff, KeyRound, ArrowLeft, RefreshCw, CheckCircle2 } from 'lucide-react';
import { setStoredAuth } from '../utils/authStorage';
import { MAX_PASSWORD_BYTES } from '../utils/passwordPolicy';
import { API_BASE } from '../utils/apiConfig';

const Login = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [formData, setFormData] = useState({ email: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(() => location.state?.idleMessage || '');
  const [successMsg, setSuccessMsg] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});

  // Verification step state
  const [step, setStep] = useState('login'); // 'login' | 'otp'
  const [otp, setOtp] = useState('');
  const [otpLoading, setOtpLoading] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resending, setResending] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || window.google?.accounts?.oauth2) return;
    const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    if (existing) return;
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    document.body.appendChild(script);
  }, [GOOGLE_CLIENT_ID]);

  useEffect(() => {
    let timer;
    if (resendCooldown > 0) {
      timer = setInterval(() => {
        setResendCooldown((prev) => prev - 1);
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const handleGoogleLogin = () => {
    setError('');
    setSuccessMsg('');

    if (!GOOGLE_CLIENT_ID) {
      setError('Google Sign-In is not configured yet. Please set VITE_GOOGLE_CLIENT_ID in your environment.');
      return;
    }

    if (!window.google?.accounts?.oauth2) {
      setError('Google Sign-In is still loading. Please try again in a moment.');
      return;
    }

    setGoogleLoading(true);
    try {
      const client = window.google.accounts.oauth2.initTokenClient({
        client_id: GOOGLE_CLIENT_ID,
        scope: 'openid email profile',
        callback: async (tokenResponse) => {
          if (tokenResponse?.error || !tokenResponse?.access_token) {
            setGoogleLoading(false);
            if (tokenResponse?.error !== 'popup_closed_by_user') {
              setError('Google sign-in was cancelled or failed.');
            }
            return;
          }

          try {
            const res = await fetch(`${API_BASE}/auth/google`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ accessToken: tokenResponse.access_token })
            });
            const data = await res.json();
            if (data.success && data.token) {
              setStoredAuth(data.token, data.user, { rememberMe });
              navigate('/');
            } else {
              setError(data.message || 'Google sign-in failed.');
            }
          } catch {
            setError('Server connection error during Google sign-in.');
          } finally {
            setGoogleLoading(false);
          }
        },
        error_callback: () => {
          setGoogleLoading(false);
        }
      });

      client.requestAccessToken();
    } catch {
      setGoogleLoading(false);
      setError('Could not initialize Google Sign-In.');
    }
  };

  const validateLoginForm = () => {
    const nextErrors = {};
    const emailTrim = formData.email.trim();
    if (!emailTrim) {
      nextErrors.email = 'Email address is required.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrim)) {
      nextErrors.email = 'Enter a valid email address.';
    }
    if (!formData.password) {
      nextErrors.password = 'Password is required.';
    }
    setFieldErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateLoginForm()) return;
    setLoading(true);
    setError('');
    setSuccessMsg('');

    try {
      const res = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...formData, email: formData.email.trim() }),
      });
      const data = await res.json();

      if (data.success && data.token) {
        setStoredAuth(data.token, data.user, { rememberMe });
        navigate(data.user?.role === 'admin' ? '/admin' : '/');
      } else if (data.needsVerification || res.status === 403) {
        // Trigger verification step
        setStep('otp');
        setError('');
        setSuccessMsg('Please enter the OTP sent to your email to verify your account.');
      } else {
        setError(data.message || 'Login failed.');
      }
    } catch (err) {
      setError('Server connection error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    if (!otp || otp.trim().length < 4) {
      setError('Please enter the verification code.');
      return;
    }

    setOtpLoading(true);
    setError('');
    setSuccessMsg('');

    try {
      const res = await fetch(`${API_BASE}/auth/verify-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: formData.email,
          otp: otp.trim(),
        }),
      });
      const data = await res.json();

      if (data.success && data.token) {
        setStoredAuth(data.token, data.user, { rememberMe });
        navigate(data.user?.role === 'admin' ? '/admin' : '/');
      } else {
        setError(data.message || 'Invalid or expired OTP. Please try again.');
      }
    } catch (err) {
      setError('Verification failed. Server connection error.');
    } finally {
      setOtpLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0 || resending) return;

    setResending(true);
    setError('');
    setSuccessMsg('');

    try {
      const res = await fetch(`${API_BASE}/auth/resend-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: formData.email }),
      });
      const data = await res.json();

      if (data.success) {
        setResendCooldown(60);
        setSuccessMsg(data.message || 'A fresh OTP has been sent to your email.');
      } else {
        setError(data.message || 'Could not resend OTP. Please try again.');
      }
    } catch (err) {
      setError('Failed to resend OTP. Server connection error.');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="w-full max-w-5xl mx-auto py-6 sm:py-10">
      <div
        className="grid lg:grid-cols-12 rounded-2xl border overflow-hidden"
        style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
      >
        {/* Left Lahore Context Panel */}
        <aside
          className="hidden lg:flex lg:col-span-5 flex-col justify-between p-10"
          style={{ background: 'var(--brand)', color: 'var(--brand-ink)' }}
        >
          <div className="space-y-6">
            <p className="text-sm font-bold tracking-tight opacity-90">SmartRent.AI</p>
            <div className="space-y-3">
              <h2
                className="text-3xl font-bold leading-tight"
                style={{ fontFamily: 'var(--font-display)', color: 'var(--brand-ink)' }}
              >
                Pick up where you left off in Lahore.
              </h2>
              <p className="text-sm leading-relaxed opacity-90">
                Access your saved houses and flats, scheduled property visits, and direct conversations with landlords.
              </p>
            </div>

            <ul className="space-y-3 pt-4 border-t text-xs sm:text-sm" style={{ borderColor: 'color-mix(in srgb, var(--brand-ink) 22%, transparent)' }}>
              <li className="opacity-95">Saved homes and price-drop alerts</li>
              <li className="opacity-95">In-person and video visit schedules</li>
              <li className="opacity-95">Direct messaging without broker calls</li>
            </ul>
          </div>

          <p className="text-xs opacity-80">
            DHA, Gulberg, Bahria Town, Johar Town &amp; Askari
          </p>
        </aside>

        {/* Right Form Column */}
        <div className="lg:col-span-7 p-6 sm:p-10 space-y-6">
          <div className="space-y-1.5">
            {step === 'otp' && (
              <div
                className="w-10 h-10 rounded-lg flex items-center justify-center mb-3"
                style={{ background: 'var(--brand-soft)', color: 'var(--brand-strong)' }}
              >
                <KeyRound className="w-5 h-5" aria-hidden="true" />
              </div>
            )}
            <h1
              className="text-2xl sm:text-3xl font-bold"
              style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}
            >
              {step === 'otp' ? 'Verify your email' : 'Sign in'}
            </h1>
            <p className="text-sm" style={{ color: 'var(--ink-soft)' }}>
              {step === 'otp'
                ? `Enter the 6-digit code sent to ${formData.email}.`
                : 'Enter your email and password to continue.'}
            </p>
          </div>

          {error && (
            <div role="alert" className="p-3 rounded-lg text-xs font-medium" style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}>
              {error}
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-lg text-xs font-medium flex items-center gap-2" style={{ background: 'var(--success-soft)', color: 'var(--success)' }}>
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{successMsg}</span>
            </div>
          )}

          {step === 'otp' ? (
            /* OTP VERIFICATION VIEW */
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="login-otp" className="field-label">Verification code (OTP)</label>
                <input
                  id="login-otp"
                  type="text"
                  maxLength={6}
                  required
                  autoFocus
                  placeholder="123456"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                  className="input text-center text-xl font-bold tracking-widest py-3"
                  style={{ letterSpacing: '8px' }}
                />
                <p className="text-xs" style={{ color: 'var(--ink-faint)' }}>
                  Check both your inbox and spam folder.
                </p>
              </div>

              <button type="submit" disabled={otpLoading} className="btn btn-primary btn-block btn-lg">
                {otpLoading ? 'Verifying…' : 'Verify and sign in'}
              </button>

              <div className="flex items-center justify-between pt-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setStep('login');
                    setError('');
                    setSuccessMsg('');
                  }}
                  className="inline-flex items-center gap-1 font-medium hover:underline cursor-pointer"
                  style={{ color: 'var(--ink-soft)' }}
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" /> Back to sign in
                </button>

                <button
                  type="button"
                  onClick={handleResendOtp}
                  disabled={resendCooldown > 0 || resending}
                  className="inline-flex items-center gap-1 font-semibold disabled:opacity-50 hover:underline cursor-pointer"
                  style={{ color: 'var(--brand)' }}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${resending ? 'animate-spin' : ''}`} aria-hidden="true" />
                  {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend code'}
                </button>
              </div>
            </form>
          ) : (
            /* LOGIN VIEW */
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="login-email" className="field-label">Email address</label>
                <div className="relative flex items-center">
                  <Mail className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--ink-faint)' }} aria-hidden="true" />
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    placeholder="bilal@example.com"
                    value={formData.email}
                    aria-invalid={Boolean(fieldErrors.email)}
                    aria-describedby={fieldErrors.email ? 'login-email-error' : undefined}
                    onChange={(e) => {
                      setFormData({ ...formData, email: e.target.value });
                      if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: '' }));
                    }}
                    className="input has-icon-left pl-10"
                    style={fieldErrors.email ? { borderColor: 'var(--danger)' } : undefined}
                  />
                </div>
                {fieldErrors.email && (
                  <p id="login-email-error" role="alert" className="text-xs font-medium" style={{ color: 'var(--danger)' }}>
                    {fieldErrors.email}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="login-password" className="field-label mb-0">Password</label>
                  <Link to="/forgot-password" className="text-xs font-medium hover:underline" style={{ color: 'var(--brand)' }}>
                    Forgot password?
                  </Link>
                </div>
                <div className="relative flex items-center">
                  <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--ink-faint)' }} aria-hidden="true" />
                  <input
                    id="login-password"
                    type={showPass ? 'text' : 'password'}
                    autoComplete="current-password"
                    maxLength={MAX_PASSWORD_BYTES}
                    placeholder="Enter your password"
                    value={formData.password}
                    aria-invalid={Boolean(fieldErrors.password)}
                    aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
                    onChange={(e) => {
                      setFormData({ ...formData, password: e.target.value });
                      if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: '' }));
                    }}
                    className="input has-icon-both pl-10 pr-11"
                    style={fieldErrors.password ? { borderColor: 'var(--danger)' } : undefined}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass(!showPass)}
                    className="absolute right-0.5 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center rounded-lg cursor-pointer"
                    style={{ color: 'var(--ink-soft)' }}
                    aria-label={showPass ? 'Hide password' : 'Show password'}
                    aria-pressed={showPass}
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {fieldErrors.password && (
                  <p id="login-password-error" role="alert" className="text-xs font-medium" style={{ color: 'var(--danger)' }}>
                    {fieldErrors.password}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between">
                <label className="inline-flex items-center gap-2.5 min-h-[44px] text-xs cursor-pointer select-none" style={{ color: 'var(--ink-soft)' }}>
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 rounded cursor-pointer"
                    style={{ accentColor: 'var(--brand)' }}
                  />
                  <span>Keep me signed in on this device</span>
                </label>
              </div>

              <button type="submit" disabled={loading || googleLoading} className="btn btn-primary btn-block btn-lg">
                {loading ? 'Signing in…' : 'Sign in'}
              </button>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t" style={{ borderColor: 'var(--border-soft)' }} />
                <span className="mx-3 text-xs font-medium" style={{ color: 'var(--ink-faint)' }}>
                  or
                </span>
                <div className="flex-grow border-t" style={{ borderColor: 'var(--border-soft)' }} />
              </div>

              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={googleLoading || loading}
                className="btn btn-secondary btn-block btn-lg flex items-center justify-center gap-2.5"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>{googleLoading ? 'Connecting to Google…' : 'Continue with Google'}</span>
              </button>
            </form>
          )}

          <p className="text-sm pt-2 border-t" style={{ borderColor: 'var(--border-soft)', color: 'var(--ink-soft)' }}>
            New to SmartRent.AI?{' '}
            <Link to="/register" className="font-semibold hover:underline" style={{ color: 'var(--brand)' }}>
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};

export default Login;
