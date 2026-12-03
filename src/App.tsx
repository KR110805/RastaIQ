import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { RastIQProvider } from './context/RastIQContext';
import { LandingPage } from './pages/LandingPage';

const AuthPage = lazy(() => import('./pages/AuthPage').then((m) => ({ default: m.AuthPage })));
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const AccessibilityMapPage = lazy(() =>
  import('./pages/AccessibilityMapPage').then((m) => ({ default: m.AccessibilityMapPage }))
);
const ScannerPage = lazy(() =>
  import('./pages/ScannerPage').then((m) => ({ default: m.ScannerPage }))
);
const ReportDetailPage = lazy(() =>
  import('./pages/ReportDetailPage').then((m) => ({ default: m.ReportDetailPage }))
);
const RouteComparisonPage = lazy(() =>
  import('./pages/RouteComparisonPage').then((m) => ({ default: m.RouteComparisonPage }))
);
const VerificationPage = lazy(() =>
  import('./pages/VerificationPage').then((m) => ({ default: m.VerificationPage }))
);
const ProfileSettingsPage = lazy(() =>
  import('./pages/ProfileSettingsPage').then((m) => ({ default: m.ProfileSettingsPage }))
);
const AdminDashboardPage = lazy(() =>
  import('./pages/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);
const GuidedDemoPage = lazy(() =>
  import('./pages/GuidedDemoPage').then((m) => ({ default: m.GuidedDemoPage }))
);

const PageLoader: React.FC = () => (
  <div className="min-h-screen bg-[#F7F8FC] flex items-center justify-center p-6">
    <div className="text-sm font-medium text-[#5A627A]">Loading RastIQ workspace...</div>
  </div>
);

export default function App() {
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  useEffect(() => {
    const handleQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuota);
  }, []);

  return (
    <ErrorBoundary>
      <RastIQProvider>
        {mapsQuotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account. (OpenStreetMap fallback is active.)
            </span>
          </div>
        )}
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/auth" element={<AuthPage />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/map" element={<AccessibilityMapPage />} />
            <Route path="/scanner" element={<ScannerPage />} />
            <Route path="/reports/:id" element={<ReportDetailPage />} />
            <Route path="/routes" element={<RouteComparisonPage />} />
            <Route path="/verify" element={<VerificationPage />} />
            <Route path="/profile" element={<ProfileSettingsPage />} />
            <Route path="/admin" element={<AdminDashboardPage />} />
            <Route path="/demo" element={<GuidedDemoPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </RastIQProvider>
    </ErrorBoundary>
  );
}
