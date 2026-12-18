import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Building2, Mail, Lock, User, Eye, EyeOff, KeyRound, ArrowLeft, RefreshCw, CheckCircle2 } from 'lucide-react';
import { setStoredAuth } from '../utils/authStorage';
import { MAX_PASSWORD_BYTES, validateStrongPassword } from '../utils/passwordPolicy';
import { API_BASE } from '../utils/apiConfig';

const Register = () => {
  const navigate = useNavigate();
  const [formData, setFormData] = useState({ name: '', email: '', password: '', role: 'renter' });
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});

  // OTP Step State
  const [step, setStep] = useState('form'); // 'form' | 'otp'
  const [otp, setOtp] = useState('');
  const [otpLoading, setOtpLoading] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resending, setResending] = useState(false);

  // Cooldown countdown effect
  useEffect(() => {
    let timer;
    if (resendCooldown > 0) {
      timer = setInterval(() => {
        setResendCooldown((prev) => prev - 1);
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const validateRegisterForm = () => {
    const nextErrors = {};
    if (!formData.name.trim() || formData.name.trim().length < 2) {
      nextErrors.name = 'Enter your full name (at least 2 characters).';
    }
    const emailTrim = formData.email.trim();
    if (!emailTrim) {
      nextErrors.email = 'Email address is required.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrim)) {
      nextErrors.email = 'Enter a valid email address.';
    }
    const passwordCheck = validateStrongPassword(formData.password);
    if (!passwordCheck.valid) {
      nextErrors.password = passwordCheck.message;
    }
    if (!confirmPassword) {
      nextErrors.confirmPassword = 'Please confirm your password.';
    } else if (formData.password !== confirmPassword) {
      nextErrors.confirmPassword = 'Passwords do not match.';
    }
    if (!agreed) {
      nextErrors.agreed = 'Please agree to the Terms and Conditions.';
    }
    setFieldErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateRegisterForm()) return;

    setLoading(true);
    setError('');
    setSuccessMsg('');

    try {
      const res = await fetch(`${API_BASE}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...formData,
          name: formData.name.trim(),
          email: formData.email.trim()
        }),
      });
      const data = await res.json();

      if (data.success) {
        // Switch to OTP verification step
        setStep('otp');
        setResendCooldown(60);
        setSuccessMsg(data.message || 'OTP sent! Please check your email inbox (and spam folder).');
      } else {
        setError(data.message || 'Registration failed.');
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
        setStoredAuth(data.token, data.user);
        navigate('/');
      } else {
        setError(data.message || 'Invalid or expired OTP. Please try again.');
      }
    } catch (err) {
      setError('Verification failed. Please check your connection.');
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
        setSuccessMsg(data.message || 'A new OTP has been sent to your email.');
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
                One account for renting or listing in Lahore.
              </h2>
              <p className="text-sm leading-relaxed opacity-90">
                Choose whether you are looking for a place or listing a property — you can manage everything from one dashboard.
              </p>
            </div>

            <div className="space-y-4 pt-4 border-t text-xs sm:text-sm" style={{ borderColor: 'color-mix(in srgb, var(--brand-ink) 22%, transparent)' }}>
              <div>
                <p className="font-bold">For renters</p>
                <p className="opacity-90 mt-0.5 leading-relaxed">
                  Save listings, compare up to three homes side by side, book visits, and message owners directly.
                </p>
              </div>
              <div>
                <p className="font-bold">For owners</p>
                <p className="opacity-90 mt-0.5 leading-relaxed">
                  Post properties with local comparable rent estimates, track views, and approve conflict-free bookings.
                </p>
              </div>
            </div>
          </div>

          <p className="text-xs opacity-80">
            Email verification keeps listings and messages real.
          </p>
        </aside>

        {/* Right Form Column */}
        <div className="lg:col-span-7 p-6 sm:p-10 space-y-5">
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
              {step === 'otp' ? 'Verify your email' : 'Create an account'}
            </h1>
            <p className="text-sm" style={{ color: 'var(--ink-soft)' }}>
              {step === 'otp' ? (
                <span>
                  Enter the 6-digit code sent to <strong className="font-semibold" style={{ color: 'var(--ink)' }}>{formData.email}</strong>.
                </span>
              ) : (
                'Save Lahore listings, schedule visits, or list a property.'
              )}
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
            /* STEP 2: OTP VERIFICATION */
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="reg-otp" className="field-label">Verification code (OTP)</label>
                <input
                  id="reg-otp"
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
                {otpLoading ? 'Verifying…' : 'Verify and complete'}
              </button>

              <div className="flex items-center justify-between pt-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setStep('form');
                    setError('');
                    setSuccessMsg('');
                  }}
                  className="inline-flex items-center gap-1 font-medium hover:underline cursor-pointer"
                  style={{ color: 'var(--ink-soft)' }}
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" /> Back to edit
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
            /* STEP 1: REGISTRATION FORM */
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="reg-name" className="field-label">Full name</label>
                  <div className="relative flex items-center">
                    <User className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--ink-faint)' }} aria-hidden="true" />
                    <input
                      id="reg-name"
                      type="text"
                      autoComplete="name"
                      placeholder="Bilal Ahmed"
                      value={formData.name}
                      aria-invalid={Boolean(fieldErrors.name)}
                      aria-describedby={fieldErrors.name ? 'reg-name-error' : undefined}
                      onChange={(e) => {
                        setFormData({ ...formData, name: e.target.value });
                        if (fieldErrors.name) setFieldErrors((prev) => ({ ...prev, name: '' }));
                      }}
                      className="input has-icon-left pl-10"
                      style={fieldErrors.name ? { borderColor: 'var(--danger)' } : undefined}
                    />
                  </div>
                  {fieldErrors.name && (
                    <p id="reg-name-error" role="alert" className="text-xs font-medium" style={{ color: 'var(--danger)' }}>
                      {fieldErrors.name}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="reg-email" className="field-label">Email address</label>
                  <div className="relative flex items-center">
                    <Mail className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--ink-faint)' }} aria-hidden="true" />
                    <input
                      id="reg-email"
                      type="email"
                      autoComplete="email"
                      placeholder="bilal@example.com"
                      value={formData.email}
                      aria-invalid={Boolean(fieldErrors.email)}
                      aria-describedby={fieldErrors.email ? 'reg-email-error' : undefined}
                      onChange={(e) => {
                        setFormData({ ...formData, email: e.target.value });
                        if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: '' }));
                      }}
                      className="input has-icon-left pl-10"
                      style={fieldErrors.email ? { borderColor: 'var(--danger)' } : undefined}
                    />
                  </div>
                  {fieldErrors.email && (
                    <p id="reg-email-error" role="alert" className="text-xs font-medium" style={{ color: 'var(--danger)' }}>
                      {fieldErrors.email}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="reg-password" className="field-label">Password</label>
                  <div className="relative flex items-center">
                    <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--ink-faint)' }} aria-hidden="true" />
                    <input
                      id="reg-password"
                      type={showPass ? 'text' : 'password'}
                      autoComplete="new-password"
                      maxLength={MAX_PASSWORD_BYTES}
                      placeholder="Create a password"
                      value={formData.password}
                      aria-invalid={Boolean(fieldErrors.password)}
                      aria-describedby={fieldErrors.password ? 'reg-password-error' : 'reg-password-hint'}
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
                    <p id="reg-password-error" role="alert" className="text-xs font-medium" style={{ color: 'var(--danger)' }}>
                      {fieldErrors.password}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="reg-confirm" className="field-label">Confirm password</label>
                  <div className="relative flex items-center">
                    <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--ink-faint)' }} aria-hidden="true" />
                    <input
                      id="reg-confirm"
                      type={showConfirm ? 'text' : 'password'}
                      autoComplete="new-password"
                      maxLength={MAX_PASSWORD_BYTES}
                      placeholder="Repeat password"
                      value={confirmPassword}
                      aria-invalid={Boolean(fieldErrors.confirmPassword)}
                      aria-describedby={fieldErrors.confirmPassword ? 'reg-confirm-error' : undefined}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        if (fieldErrors.confirmPassword) setFieldErrors((prev) => ({ ...prev, confirmPassword: '' }));
                      }}
                      className="input has-icon-both pl-10 pr-11"
                      style={fieldErrors.confirmPassword ? { borderColor: 'var(--danger)' } : undefined}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirm(!showConfirm)}
                      className="absolute right-0.5 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center rounded-lg cursor-pointer"
                      style={{ color: 'var(--ink-soft)' }}
                      aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                      aria-pressed={showConfirm}
                    >
                      {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {fieldErrors.confirmPassword && (
                    <p id="reg-confirm-error" role="alert" className="text-xs font-medium" style={{ color: 'var(--danger)' }}>
                      {fieldErrors.confirmPassword}
                    </p>
                  )}
                </div>
              </div>

              <p id="reg-password-hint" className="text-xs" style={{ color: 'var(--ink-faint)' }}>
                Use 8 to 72 characters with uppercase, lowercase, a number, and a symbol.
              </p>

              <div className="space-y-1.5">
                <span className="field-label">I am joining as</span>
                <div className="grid grid-cols-2 gap-2.5" role="group" aria-label="Account role">
                  {['renter', 'owner'].map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setFormData({ ...formData, role: r })}
                      aria-pressed={formData.role === r}
                      className="min-h-[44px] py-2 px-3 rounded-lg text-xs sm:text-sm font-semibold transition border cursor-pointer"
                      style={
                        formData.role === r
                          ? { background: 'var(--brand-soft)', borderColor: 'var(--brand)', color: 'var(--brand-strong)' }
                          : { background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--ink-soft)' }
                      }
                    >
                      {r === 'renter' ? 'Renter' : 'Property owner'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <label className="flex items-start gap-2.5 min-h-[44px] py-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={agreed}
                    aria-invalid={Boolean(fieldErrors.agreed)}
                    aria-describedby={fieldErrors.agreed ? 'reg-terms-error' : undefined}
                    onChange={(e) => {
                      setAgreed(e.target.checked);
                      if (fieldErrors.agreed) setFieldErrors((prev) => ({ ...prev, agreed: '' }));
                    }}
                    className="mt-0.5 w-4 h-4 rounded cursor-pointer"
                    style={{ accentColor: 'var(--brand)' }}
                  />
                  <span className="text-xs leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
                    I agree to the{' '}
                    <span className="font-medium" style={{ color: 'var(--brand)' }}>Terms and Conditions</span>{' '}
                    and <span className="font-medium" style={{ color: 'var(--brand)' }}>Privacy Policy</span>.
                  </span>
                </label>
                {fieldErrors.agreed && (
                  <p id="reg-terms-error" role="alert" className="text-xs font-medium" style={{ color: 'var(--danger)' }}>
                    {fieldErrors.agreed}
                  </p>
                )}
              </div>

              <button type="submit" disabled={loading} className="btn btn-primary btn-block btn-lg">
                {loading ? 'Sending verification code…' : 'Create account'}
              </button>
            </form>
          )}

          <p className="text-sm pt-2 border-t" style={{ borderColor: 'var(--border-soft)', color: 'var(--ink-soft)' }}>
            Already have an account?{' '}
            <Link to="/login" className="font-semibold hover:underline" style={{ color: 'var(--brand)' }}>
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};

export default Register;
