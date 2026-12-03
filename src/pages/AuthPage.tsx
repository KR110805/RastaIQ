import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, KeyRound, PlayCircle, ShieldCheck } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { useRastIQ } from '../context/RastIQContext';
import type { UserRole } from '../types/rastiq';

export const AuthPage: React.FC = () => {
  const {
    signInWithGoogle,
    loginWithEmail,
    registerWithEmail,
    sendResetPassword,
    enterDemoMode,
    firebaseUser,
  } = useRastIQ();

  const navigate = useNavigate();
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      await signInWithGoogle();
      navigate('/dashboard');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!email.trim() || !email.includes('@')) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'reset') {
        await sendResetPassword(email.trim());
        setInfoMsg('Password reset link sent. Please check your inbox.');
        return;
      }

      if (password.length < 6) {
        setErrorMsg('Password must be at least 6 characters.');
        return;
      }

      if (mode === 'register') {
        if (!name.trim()) {
          setErrorMsg('Please enter your full name.');
          return;
        }
        await registerWithEmail(name.trim(), email.trim(), password);
        navigate('/dashboard');
      } else {
        await loginWithEmail(email.trim(), password);
        navigate('/dashboard');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('operation-not-allowed')) {
        setErrorMsg(
          'Email/Password sign-in is not yet enabled in this Firebase project. Use Google Sign-In above, enable Email/Password in Firebase Console > Authentication, or continue with Demo Mode.'
        );
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleEnterDemo = (role: UserRole) => {
    enterDemoMode(role);
    navigate('/dashboard');
  };

  return (
    <div className="min-h-screen bg-[#F7F8FC] flex flex-col">
      <header className="bg-white border-b border-[#E2E6F0] px-4 sm:px-8 h-16 flex items-center justify-between">
        <Link to="/" aria-label="Back to RastIQ homepage">
          <BrandLogo />
        </Link>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5A627A] hover:text-[#171B2D]"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to Home
        </Link>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Firebase Authenticated Account Panel */}
        <section className="lg:col-span-7 bg-white border border-[#E2E6F0] rounded-xl p-6 sm:p-8">
          <h1 className="text-2xl font-bold text-[#171B2D]">
            {mode === 'login'
              ? 'Sign in to RastIQ'
              : mode === 'register'
                ? 'Create your RastIQ account'
                : 'Reset your password'}
          </h1>
          <p className="text-sm text-[#5A627A] mt-1">
            Authenticated accounts persist reports, verifications, and profile preferences directly
            to Cloud Firestore. New accounts start as standard community users.
          </p>

          {firebaseUser && (
            <div className="mt-4 p-3.5 rounded-lg bg-[#32B89A]/10 border border-[#32B89A]/30 text-sm text-[#171B2D] flex items-center justify-between gap-3">
              <span>Signed in as {firebaseUser.email}</span>
              <Link to="/dashboard" className="font-semibold text-[#252C67] underline">
                Go to Dashboard
              </Link>
            </div>
          )}

          {/* Mode Tabs */}
          <div className="mt-6 flex items-center gap-1 p-1 bg-[#F1F3F9] rounded-lg">
            {(['login', 'register', 'reset'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setMode(tab);
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                className={`flex-1 py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  mode === tab
                    ? 'bg-white text-[#171B2D] shadow-xs'
                    : 'text-[#5A627A] hover:text-[#171B2D]'
                }`}
              >
                {tab === 'login' ? 'Sign In' : tab === 'register' ? 'Register' : 'Reset Password'}
              </button>
            ))}
          </div>

          {/* Primary Google Sign-In */}
          {mode !== 'reset' && (
            <div className="mt-6">
              <button
                type="button"
                disabled={busy}
                onClick={handleGoogleSignIn}
                className="w-full py-2.5 px-4 text-sm font-semibold text-[#171B2D] bg-white border border-[#D6DCEB] hover:border-[#4778E8] rounded-lg transition-colors flex items-center justify-center gap-2.5 disabled:opacity-60"
              >
                <ShieldCheck className="w-4 h-4 text-[#2E5EC9]" aria-hidden="true" />
                Continue with Google (Firebase Auth)
              </button>
              <div className="relative my-5 flex items-center justify-center">
                <div className="border-t border-[#E2E6F0] w-full" />
                <span className="bg-white px-3 text-xs text-[#5A627A] whitespace-nowrap">
                  or with email
                </span>
                <div className="border-t border-[#E2E6F0] w-full" />
              </div>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="mb-4 p-3.5 rounded-lg bg-[#DC5B61]/10 border border-[#DC5B61]/30 text-xs text-[#96282D]"
            >
              {errorMsg}
            </div>
          )}
          {infoMsg && (
            <div
              role="status"
              className="mb-4 p-3.5 rounded-lg bg-[#32B89A]/12 border border-[#32B89A]/30 text-xs text-[#1D7A65]"
            >
              {infoMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label htmlFor="auth-name" className="block text-xs font-semibold text-[#171B2D] mb-1.5">
                  Full Name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Aarav Kulkarni"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D6DCEB] rounded-lg focus:border-[#4778E8]"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-semibold text-[#171B2D] mb-1.5">
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D6DCEB] rounded-lg focus:border-[#4778E8]"
              />
            </div>

            {mode !== 'reset' && (
              <div>
                <label htmlFor="auth-password" className="block text-xs font-semibold text-[#171B2D] mb-1.5">
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D6DCEB] rounded-lg focus:border-[#4778E8]"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#252C67] hover:bg-[#1C2252] rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <KeyRound className="w-4 h-4" aria-hidden="true" />
              {busy
                ? 'Please wait...'
                : mode === 'login'
                  ? 'Sign In'
                  : mode === 'register'
                    ? 'Create Community Account'
                    : 'Send Password Reset Email'}
            </button>
          </form>
        </section>

        {/* Clearly Distinguished Demo Access Panel */}
        <aside className="lg:col-span-5 bg-white border border-[#E2E6F0] rounded-xl p-6 sm:p-7 space-y-5">
          <div>
            <p className="text-xs font-semibold text-[#2E5EC9]">Evaluation &amp; Judging</p>
            <h2 className="text-lg font-bold text-[#171B2D] mt-1">
              Instant Demo Workspace
            </h2>
            <p className="text-sm text-[#5A627A] mt-1.5 leading-relaxed">
              Test every workflow immediately without creating an account. Demo access is clearly
              separated from authenticated Firebase accounts and uses synthetic Pune data marked
              with a visible demonstration notice.
            </p>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => handleEnterDemo('user')}
              className="w-full text-left p-3.5 rounded-lg border border-[#D6DCEB] hover:border-[#4778E8] transition-colors flex items-center justify-between gap-3"
            >
              <div>
                <div className="text-sm font-semibold text-[#171B2D]">Citizen User (Demo)</div>
                <div className="text-xs text-[#5A627A]">
                  Scan barriers, submit reports, compare wheelchair routes
                </div>
              </div>
              <PlayCircle className="w-4 h-4 text-[#2E5EC9] shrink-0" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => handleEnterDemo('moderator')}
              className="w-full text-left p-3.5 rounded-lg border border-[#D6DCEB] hover:border-[#4778E8] transition-colors flex items-center justify-between gap-3"
            >
              <div>
                <div className="text-sm font-semibold text-[#171B2D]">
                  Community Moderator (Demo)
                </div>
                <div className="text-xs text-[#5A627A]">
                  Verify reports, confirm Proof of Resolution, review disputes
                </div>
              </div>
              <PlayCircle className="w-4 h-4 text-[#2E5EC9] shrink-0" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => handleEnterDemo('admin')}
              className="w-full text-left p-3.5 rounded-lg border border-[#D6DCEB] hover:border-[#4778E8] transition-colors flex items-center justify-between gap-3"
            >
              <div>
                <div className="text-sm font-semibold text-[#171B2D]">
                  Civic Administrator (Demo)
                </div>
                <div className="text-xs text-[#5A627A]">
                  Full Admin Console, analytics charts, moderation &amp; role tables
                </div>
              </div>
              <PlayCircle className="w-4 h-4 text-[#2E5EC9] shrink-0" aria-hidden="true" />
            </button>
          </div>

          <p className="text-xs text-[#5A627A] pt-2 border-t border-[#E2E6F0]">
            Role security note: Standard Firebase users can never elevate themselves to
            Administrator. Admin roles are enforced via Firestore security rules.
          </p>
        </aside>
      </main>
    </div>
  );
};
