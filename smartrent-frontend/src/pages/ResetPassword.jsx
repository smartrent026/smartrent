import React, { useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Lock, Loader2, CheckCircle } from 'lucide-react';
import { MAX_PASSWORD_BYTES, validateStrongPassword } from '../utils/passwordPolicy';
import { API_BASE } from '../utils/apiConfig';

const ResetPassword = () => {
  const { token } = useParams();
  const navigate = useNavigate();
  
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (password !== confirmPassword) {
      return setError('Passwords do not match');
    }

    const passwordCheck = validateStrongPassword(password);
    if (!passwordCheck.valid) {
      return setError(passwordCheck.message);
    }

    setIsLoading(true);

    try {
      const res = await fetch(`${API_BASE}/auth/reset-password/${token}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ password })
      });

      const data = await res.json();
      
      if (res.ok) {
        setSuccess(true);
        setTimeout(() => navigate('/login'), 3000);
      } else {
        setError(data.message || 'Failed to reset password');
      }
    } catch (err) {
      setError('Network error. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-[80vh] flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-6 surface p-7 sm:p-8 shadow-xl">
        <div className="text-center">
          <h2 className="text-2xl font-semibold" style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}>
            Reset Password
          </h2>
          <p className="mt-1.5 text-sm" style={{ color: 'var(--ink-soft)' }}>
            Enter your new password below.
          </p>
        </div>

        {success ? (
          <div className="text-center space-y-4">
            <div
              className="mx-auto flex items-center justify-center h-12 w-12 rounded-full"
              style={{ background: 'var(--success-soft)', color: 'var(--success)' }}
            >
              <CheckCircle className="h-6 w-6" />
            </div>
            <h3 className="text-lg font-medium" style={{ color: 'var(--ink)' }}>Password Reset Successful</h3>
            <p className="text-sm" style={{ color: 'var(--ink-soft)' }}>
              You will be redirected to the login page shortly...
            </p>
            <Link to="/login" className="inline-block mt-4 font-semibold hover:underline" style={{ color: 'var(--brand)' }}>
              Go to Login Now
            </Link>
          </div>
        ) : (
          <>
            {error && (
              <div
                className="px-4 py-3 rounded-xl text-xs font-medium text-center"
                style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}
              >
                {error}
              </div>
            )}

            <form className="space-y-4" onSubmit={handleSubmit}>
              <div className="space-y-4">
                <div>
                  <label className="field-label">
                    New Password
                  </label>
                  <div className="mt-1 relative flex items-center">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <Lock className="h-4 w-4" style={{ color: 'var(--ink-faint)' }} />
                    </div>
                    <input
                      type="password"
                      required
                      maxLength={MAX_PASSWORD_BYTES}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="input has-icon-left pl-10"
                      placeholder="••••••••"
                    />
                  </div>
                </div>

                <div>
                  <label className="field-label">
                    Confirm New Password
                  </label>
                  <div className="mt-1 relative flex items-center">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <Lock className="h-4 w-4" style={{ color: 'var(--ink-faint)' }} />
                    </div>
                    <input
                      type="password"
                      required
                      maxLength={MAX_PASSWORD_BYTES}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="input has-icon-left pl-10"
                      placeholder="••••••••"
                    />
                  </div>
                </div>
              </div>

              <div>
                <button
                  type="submit"
                  disabled={isLoading}
                  className="btn btn-primary btn-block btn-lg"
                >
                  {isLoading ? (
                    <Loader2 className="animate-spin h-5 w-5" />
                  ) : (
                    'Reset Password'
                  )}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
};

export default ResetPassword;
