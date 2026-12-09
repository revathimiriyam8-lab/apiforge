import React, { useEffect, useState } from 'react';
import { Lock, LogIn, ShieldCheck, UserPlus, X } from 'lucide-react';
import type { AuthUser } from '../types/apiforge';
import { api } from '../utils/api';

interface LoginModalProps {
  open: boolean;
  hasUsers: boolean;
  promptLabel?: string;
  initialMode?: 'login' | 'register';
  onClose: () => void;
  onAuthenticated: (user: AuthUser, token: string) => void;
}

export const LoginModal: React.FC<LoginModalProps> = ({
  open,
  hasUsers,
  promptLabel,
  initialMode,
  onClose,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>(
    initialMode ?? (hasUsers ? 'login' : 'register')
  );
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setMode(initialMode ?? (hasUsers ? 'login' : 'register'));
      setError(null);
      setPassword('');
    }
  }, [open, hasUsers, initialMode]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Please enter your email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (mode === 'register' && name.trim().length < 2) {
      setError('Display name must be at least 2 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const res =
        mode === 'register'
          ? await api.authRegister(name.trim(), trimmedEmail, password)
          : await api.authLogin(trimmedEmail, password);
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#18161C]/75 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="apiforge-auth-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[#F8F7F5] dark:bg-[#25232A] text-[#25232A] dark:text-[#F8F7F5] border border-[#D8D2E1] dark:border-[#3A3644] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-[#ECE9EF] dark:border-[#34313B]">
          <div>
            <div className="flex items-center gap-2 text-xs uppercase tracking-[0.14em] text-[#7253A6] dark:text-[#C9B8E8] font-medium mb-1">
              <Lock className="w-3.5 h-3.5" />
              <span>Local Workspace Access</span>
            </div>
            <h2
              id="apiforge-auth-title"
              className="text-lg font-semibold tracking-tight font-display"
            >
              {mode === 'login' ? 'Sign in to APIForge' : 'Create Local Account'}
            </h2>
            {promptLabel && (
              <p className="text-xs text-[#6B6478] dark:text-[#B8B1C6] mt-1">
                {promptLabel}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close login dialog"
            className="p-1.5 text-[#6B6478] hover:text-[#25232A] dark:text-[#B8B1C6] dark:hover:text-[#F8F7F5] hover:bg-[#ECE9EF] dark:hover:bg-[#34313B] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 border-b border-[#ECE9EF] dark:border-[#34313B] bg-[#F2F0F5] dark:bg-[#1E1C22]">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`flex items-center justify-center gap-2 py-2.5 text-xs font-medium transition-colors cursor-pointer border-b-2 ${
              mode === 'login'
                ? 'border-[#7253A6] dark:border-[#C9B8E8] text-[#25232A] dark:text-[#F8F7F5] bg-[#F8F7F5] dark:bg-[#25232A]'
                : 'border-transparent text-[#6B6478] dark:text-[#9D96AC] hover:text-[#25232A] dark:hover:text-[#F8F7F5]'
            }`}
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Sign In</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`flex items-center justify-center gap-2 py-2.5 text-xs font-medium transition-colors cursor-pointer border-b-2 ${
              mode === 'register'
                ? 'border-[#7253A6] dark:border-[#C9B8E8] text-[#25232A] dark:text-[#F8F7F5] bg-[#F8F7F5] dark:bg-[#25232A]'
                : 'border-transparent text-[#6B6478] dark:text-[#9D96AC] hover:text-[#25232A] dark:hover:text-[#F8F7F5]'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Create Account</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {!hasUsers && mode === 'login' && (
            <div className="px-3.5 py-2.5 text-xs bg-[#ECE9EF] dark:bg-[#2E2B35] border border-[#D8D2E1] dark:border-[#3E394A] text-[#4C4558] dark:text-[#D5CEE3]">
              No local account exists in this workspace yet. Switch to{' '}
              <button
                type="button"
                onClick={() => setMode('register')}
                className="underline font-medium text-[#7253A6] dark:text-[#C9B8E8] cursor-pointer"
              >
                Create Account
              </button>{' '}
              to register your local credentials.
            </div>
          )}

          {mode === 'register' && (
            <div>
              <label
                htmlFor="apiforge-auth-name"
                className="block text-xs font-medium text-[#4C4558] dark:text-[#CFC8DC] mb-1.5"
              >
                Display Name
              </label>
              <input
                id="apiforge-auth-name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alex Rivera"
                required
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#1E1C22] border border-[#D8D2E1] dark:border-[#3E394A] focus:outline-none focus:border-[#7253A6] dark:focus:border-[#C9B8E8]"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="apiforge-auth-email"
              className="block text-xs font-medium text-[#4C4558] dark:text-[#CFC8DC] mb-1.5"
            >
              Email Address
            </label>
            <input
              id="apiforge-auth-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="engineer@company.local"
              required
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#1E1C22] border border-[#D8D2E1] dark:border-[#3E394A] focus:outline-none focus:border-[#7253A6] dark:focus:border-[#C9B8E8]"
            />
          </div>

          <div>
            <label
              htmlFor="apiforge-auth-password"
              className="block text-xs font-medium text-[#4C4558] dark:text-[#CFC8DC] mb-1.5"
            >
              Password
            </label>
            <input
              id="apiforge-auth-password"
              type="password"
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              required
              minLength={6}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#1E1C22] border border-[#D8D2E1] dark:border-[#3E394A] focus:outline-none focus:border-[#7253A6] dark:focus:border-[#C9B8E8]"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 text-xs bg-[#DDBBCB]/30 dark:bg-[#DDBBCB]/15 border border-[#DDBBCB] text-[#6E263D] dark:text-[#F2D6E0]"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 bg-[#7253A6] hover:bg-[#5F438E] disabled:opacity-60 text-[#F8F7F5] text-sm font-medium transition-colors cursor-pointer"
          >
            {submitting
              ? mode === 'register'
                ? 'Creating Local Account...'
                : 'Signing In...'
              : mode === 'register'
                ? 'Create Account & Continue'
                : 'Sign In & Continue'}
          </button>

          <div className="pt-2 border-t border-[#ECE9EF] dark:border-[#34313B] flex items-start gap-2 text-[11px] text-[#6B6478] dark:text-[#9D96AC]">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#7253A6] dark:text-[#C9B8E8]" />
            <span>
              Accounts are stored locally in <code className="font-mono">APIForgeProjects/auth/users.json</code>{' '}
              with salted cryptographic password hashes. No external database or cloud account is used.
            </span>
          </div>
        </form>
      </div>
    </div>
  );
};
