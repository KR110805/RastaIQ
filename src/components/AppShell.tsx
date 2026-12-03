import React, { useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Camera,
  CheckCircle2,
  Compass,
  LayoutDashboard,
  LogOut,
  Map as MapIcon,
  Menu,
  PlayCircle,
  Route,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { useRastIQ } from '../context/RastIQContext';
import type { UserRole } from '../types/rastiq';

interface AppShellProps {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  fullBleed?: boolean;
  children: React.ReactNode;
}

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/map', label: 'Accessibility Map', icon: MapIcon },
  { to: '/scanner', label: 'Report Issue', icon: Camera },
  { to: '/routes', label: 'Route Comparison', icon: Route },
  { to: '/verify', label: 'Community Verify', icon: CheckCircle2 },
  { to: '/demo', label: 'Guided Demo', icon: PlayCircle },
  { to: '/profile', label: 'Profile & Settings', icon: Settings },
];

const GUIDED_STEP_LABELS = [
  '1. Inspect Pune Route',
  '2. Report Blocked Ramp',
  '3. Verify on Map',
  '4. Confirm Observation',
  '5. Compare Reroute',
  '6. Proof of Resolution',
];

export const AppShell: React.FC<AppShellProps> = ({
  title,
  subtitle,
  action,
  fullBleed = false,
  children,
}) => {
  const {
    currentUser,
    isDemoMode,
    switchDemoRole,
    logout,
    notifications,
    guidedDemoActive,
    guidedDemoStep,
    stopGuidedDemo,
    toasts,
    dismissToast,
  } = useRastIQ();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const unreadCount = notifications.filter((n) => !n.read).length;
  const canAccessAdmin =
    currentUser?.role === 'admin' || currentUser?.role === 'moderator';

  const handleLogout = async () => {
    await logout();
    navigate('/auth');
  };

  const renderSidebarLinks = (onItemClick?: () => void) => (
    <nav aria-label="Main workspace navigation" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
      {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          onClick={onItemClick}
          className={({ isActive }) =>
            `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
              isActive
                ? 'bg-[#252C67] text-white'
                : 'text-[#475069] hover:bg-[#EEF1F8] hover:text-[#171B2D]'
            }`
          }
        >
          <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{label}</span>
          {to === '/profile' && unreadCount > 0 && (
            <span className="ml-auto font-mono text-xs tabular-nums text-[#2E5EC9]">
              {unreadCount}
            </span>
          )}
        </NavLink>
      ))}

      {canAccessAdmin && (
        <NavLink
          to="/admin"
          onClick={onItemClick}
          className={({ isActive }) =>
            `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
              isActive
                ? 'bg-[#252C67] text-white'
                : 'text-[#475069] hover:bg-[#EEF1F8] hover:text-[#171B2D]'
            }`
          }
        >
          <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="truncate">Admin Console</span>
        </NavLink>
      )}
    </nav>
  );

  return (
    <div className="min-h-screen bg-[#F7F8FC] text-[#171B2D] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r border-[#E2E6F0] lg:sticky lg:top-0 lg:h-screen">
        <div className="h-16 px-5 flex items-center justify-between border-b border-[#E2E6F0]">
          <Link to="/" aria-label="RastIQ Home">
            <BrandLogo />
          </Link>
        </div>

        {renderSidebarLinks()}

        {/* Account / Demo Role Footer */}
        <div className="p-4 border-t border-[#E2E6F0] bg-[#FAFBFD] space-y-3">
          {isDemoMode ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#252C67]">Demo Workspace</span>
                <Link to="/auth" className="text-[#2E5EC9] hover:underline font-medium">
                  Sign in
                </Link>
              </div>
              <label className="block text-xs text-[#5A627A]">
                Preview role
                <select
                  aria-label="Switch demo preview role"
                  value={currentUser?.role ?? 'user'}
                  onChange={(e) => switchDemoRole(e.target.value as UserRole)}
                  className="mt-1 w-full bg-white border border-[#D6DCEB] rounded-md px-2.5 py-1.5 text-xs font-medium text-[#171B2D]"
                >
                  <option value="user">Citizen User (Demo)</option>
                  <option value="moderator">Community Moderator (Demo)</option>
                  <option value="admin">Civic Administrator (Demo)</option>
                </select>
              </label>
            </div>
          ) : currentUser ? (
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#171B2D] truncate">
                  {currentUser.name}
                </p>
                <p className="text-xs text-[#5A627A] capitalize">{currentUser.role}</p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                aria-label="Sign out"
                className="p-2 text-[#5A627A] hover:text-[#DC5B61] hover:bg-[#DC5B61]/10 rounded-lg transition-colors"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <Link
              to="/auth"
              className="block w-full text-center px-3 py-2 text-sm font-medium text-white bg-[#252C67] rounded-lg hover:bg-[#1E2455]"
            >
              Sign in to RastIQ
            </Link>
          )}
        </div>
      </aside>

      {/* Mobile Top Bar (compact <= 56px, well under 15% sticky viewport cap) */}
      <header className="lg:hidden sticky top-0 z-30 h-14 bg-white border-b border-[#E2E6F0] px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            className="p-2 -ml-2 text-[#171B2D] hover:bg-[#EEF1F8] rounded-lg"
          >
            <Menu className="w-5 h-5" />
          </button>
          <Link to="/" aria-label="RastIQ Home">
            <BrandLogo />
          </Link>
        </div>
        <Link
          to="/scanner"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#4778E8] rounded-lg whitespace-nowrap shrink-0"
        >
          <Camera className="w-3.5 h-3.5" aria-hidden="true" />
          Report
        </Link>
      </header>

      {/* Mobile Slide-Out Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-[#171B2D]/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[85vw] bg-white h-full flex flex-col border-r border-[#E2E6F0] z-10">
            <div className="h-14 px-4 flex items-center justify-between border-b border-[#E2E6F0]">
              <BrandLogo />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 text-[#5A627A] hover:text-[#171B2D] rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderSidebarLinks(() => setMobileMenuOpen(false))}
            <div className="p-4 border-t border-[#E2E6F0] bg-[#FAFBFD] space-y-2">
              {isDemoMode ? (
                <>
                  <div className="text-xs font-semibold text-[#252C67]">Demo Workspace</div>
                  <select
                    aria-label="Switch mobile demo role"
                    value={currentUser?.role ?? 'user'}
                    onChange={(e) => switchDemoRole(e.target.value as UserRole)}
                    className="w-full bg-white border border-[#D6DCEB] rounded-md px-2.5 py-2 text-xs font-medium"
                  >
                    <option value="user">Citizen User (Demo)</option>
                    <option value="moderator">Community Moderator (Demo)</option>
                    <option value="admin">Civic Administrator (Demo)</option>
                  </select>
                  <Link
                    to="/auth"
                    onClick={() => setMobileMenuOpen(false)}
                    className="block text-center text-xs font-medium text-[#2E5EC9] pt-1"
                  >
                    Sign in with Firebase Account
                  </Link>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    void handleLogout();
                  }}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 text-sm font-medium text-[#DC5B61] border border-[#DC5B61]/30 rounded-lg"
                >
                  <LogOut className="w-4 h-4" />
                  Sign out
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Guided Demo Tracker Strip (only when Guided Demo is active) */}
        {guidedDemoActive && (
          <div className="bg-[#252C67] text-white px-4 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3 flex-wrap">
              <span className="font-semibold text-[#32B89A]">Guided Demo Active</span>
              <span aria-hidden="true" className="text-white/40">·</span>
              <span>
                Step {Math.min(guidedDemoStep, GUIDED_STEP_LABELS.length)} of{' '}
                {GUIDED_STEP_LABELS.length}:{' '}
                <strong className="font-semibold">
                  {GUIDED_STEP_LABELS[Math.max(0, guidedDemoStep - 1)] || 'Complete'}
                </strong>
              </span>
            </div>
            <div className="flex items-center gap-4">
              {location.pathname !== '/demo' && (
                <Link to="/demo" className="underline hover:text-[#32B89A] whitespace-nowrap">
                  Open Walkthrough Guide
                </Link>
              )}
              <button
                type="button"
                onClick={stopGuidedDemo}
                className="text-white/80 hover:text-white whitespace-nowrap"
              >
                End Guide
              </button>
            </div>
          </div>
        )}

        {/* Workspace Header */}
        <div className="bg-white border-b border-[#E2E6F0] px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-[#5A627A] mb-0.5">
              <Compass className="w-3.5 h-3.5 text-[#2E5EC9]" aria-hidden="true" />
              <span>Pune, Maharashtra</span>
              <span aria-hidden="true">·</span>
              <span>{isDemoMode ? 'Demo Workspace (Synthetic Data)' : 'Live Firebase Workspace'}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#171B2D] tracking-tight truncate">
              {title}
            </h1>
            {subtitle && (
              <p className="text-sm text-[#5A627A] mt-0.5">{subtitle}</p>
            )}
          </div>
          {action && <div className="shrink-0 flex items-center gap-2">{action}</div>}
        </div>

        {/* Viewport Body */}
        <main className={fullBleed ? 'flex-1 min-h-0 flex flex-col' : 'flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1400px] w-full mx-auto'}>
          {children}
        </main>
      </div>

      {/* Toast Stack */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)]"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              className="bg-white border border-[#D6DCEB] shadow-md rounded-lg px-4 py-3 flex items-start justify-between gap-3 text-sm text-[#171B2D]"
            >
              <div>
                <span
                  className={`font-semibold mr-2 ${
                    t.type === 'error'
                      ? 'text-[#DC5B61]'
                      : t.type === 'success'
                        ? 'text-[#1D7A65]'
                        : t.type === 'warning'
                          ? 'text-[#9A630D]'
                          : 'text-[#2E5EC9]'
                  }`}
                >
                  {t.type === 'error'
                    ? 'Error'
                    : t.type === 'success'
                      ? 'Saved'
                      : t.type === 'warning'
                        ? 'Notice'
                        : 'Info'}
                </span>
                <span>{t.message}</span>
              </div>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                aria-label="Dismiss notification"
                className="text-[#5A627A] hover:text-[#171B2D] shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
