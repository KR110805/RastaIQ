import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  CheckCircle2,
  LocateFixed,
  Map as MapIcon,
  PlayCircle,
  Route,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { useRastIQ } from '../context/RastIQContext';
import { haversineMeters } from '../domain/accessibilityGraph';
import { ISSUE_CATEGORY_LABELS } from '../types/rastiq';

const PUNE_LOCALITIES: Array<{ label: string; lat: number; lng: number }> = [
  { label: 'FC Road / Shivajinagar', lat: 18.5229, lng: 73.8414 },
  { label: 'Deccan Gymkhana', lat: 18.5153, lng: 73.8427 },
  { label: 'JM Road / Sambhaji Park', lat: 18.5208, lng: 73.8473 },
  { label: 'Bhandarkar Road / Erandwane', lat: 18.5162, lng: 73.8371 },
  { label: 'Law College Road', lat: 18.5178, lng: 73.8312 },
];

function getTimeGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good morning';
  if (hr < 17) return 'Good afternoon';
  return 'Good evening';
}

function formatAge(iso: string): string {
  const diffMs = Math.max(0, Date.now() - Date.parse(iso));
  const mins = Math.round(diffMs / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 48) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  return `${days}d ago`;
}

export const DashboardPage: React.FC = () => {
  const { currentUser, reports, routeSegments, isDemoMode, startGuidedDemo } = useRastIQ();

  const [selectedLocality, setSelectedLocality] = useState(PUNE_LOCALITIES[0]);
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [geoStatus, setGeoStatus] = useState<string | null>(null);

  const overview = useMemo(() => {
    const total = reports.length;
    const verified = reports.filter((r) => r.verificationStatus === 'verified').length;
    const pending = reports.filter(
      (r) =>
        r.verificationStatus === 'unverified' ||
        r.verificationStatus === 'under_verification'
    ).length;
    const resolved = reports.filter((r) => r.reportStatus === 'resolved').length;
    const unknownSegments = routeSegments.filter(
      (s) => s.accessibilityStatus === 'unknown'
    ).length;
    return { total, verified, pending, resolved, unknownSegments };
  }, [reports, routeSegments]);

  const activeReferenceCoords = userCoords ?? {
    lat: selectedLocality.lat,
    lng: selectedLocality.lng,
  };

  const nearbyObservations = useMemo(() => {
    return reports
      .map((r) => ({
        report: r,
        distanceMeters: haversineMeters(
          activeReferenceCoords.lat,
          activeReferenceCoords.lng,
          r.latitude,
          r.longitude
        ),
      }))
      .sort((a, b) => a.distanceMeters - b.distanceMeters)
      .slice(0, 4);
  }, [reports, activeReferenceCoords]);

  const activeAlerts = useMemo(() => {
    const severityOrder = { critical: 0, high: 1, medium: 2, low: 3 };
    return reports
      .filter((r) => r.reportStatus !== 'resolved' && r.reportStatus !== 'rejected')
      .sort(
        (a, b) =>
          severityOrder[a.severity] - severityOrder[b.severity] ||
          Date.parse(b.createdAt) - Date.parse(a.createdAt)
      )
      .slice(0, 4);
  }, [reports]);

  const requestGeolocation = () => {
    if (!navigator.geolocation) {
      setGeoStatus('Geolocation is not supported by this browser. Use the locality selector.');
      return;
    }
    setGeoStatus('Requesting location permission...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        });
        setGeoStatus('Using your device location.');
      },
      () => {
        setGeoStatus('Location permission declined. Showing selected Pune locality instead.');
      },
      { timeout: 8000 }
    );
  };

  const displayName = currentUser?.name?.split(' ')[0] || 'Explorer';
  const greeting = `${getTimeGreeting()}, ${displayName}`;

  return (
    <AppShell
      title={greeting}
      subtitle="Let's make your next journey easier."
      action={
        <Link
          to="/scanner"
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#252C67] hover:bg-[#1C2252] rounded-lg transition-colors whitespace-nowrap"
        >
          <Camera className="w-4 h-4" aria-hidden="true" />
          Scan a Street
        </Link>
      }
    >
      <div className="space-y-8">
        {isDemoMode && (
          <div className="bg-white border border-[#E2E6F0] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-sm text-[#171B2D]">
              <strong className="font-semibold text-[#9A630D]">Demo Mode:</strong> Seeded Pune
              observations are clearly labelled as synthetic demonstration data and are not
              verified real-world street audits.
            </div>
            <Link
              to="/demo"
              onClick={startGuidedDemo}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2E5EC9] hover:underline whitespace-nowrap shrink-0"
            >
              <PlayCircle className="w-4 h-4" aria-hidden="true" />
              Open Guided Walkthrough
            </Link>
          </div>
        )}

        {/* Quick Actions */}
        <section aria-labelledby="quick-actions-heading">
          <h2 id="quick-actions-heading" className="text-sm font-semibold text-[#5A627A] mb-3">
            Quick Actions
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                to: '/scanner',
                title: 'Report an Issue',
                desc: 'Upload a street photo and pin barrier conditions',
                icon: Camera,
                accent: 'text-[#2E5EC9]',
              },
              {
                to: '/map',
                title: 'Explore Map',
                desc: 'Inspect Pune pedestrian segments & barriers',
                icon: MapIcon,
                accent: 'text-[#252C67]',
              },
              {
                to: '/verify',
                title: 'Verify Reports',
                desc: 'Review community observations awaiting checks',
                icon: CheckCircle2,
                accent: 'text-[#1D7A65]',
              },
              {
                to: '/routes',
                title: 'Compare Routes',
                desc: 'Evaluate wheelchair & mobility-friendly paths',
                icon: Route,
                accent: 'text-[#252C67]',
              },
            ].map(({ to, title, desc, icon: Icon, accent }) => (
              <Link
                key={to}
                to={to}
                className="bg-white border border-[#E2E6F0] hover:border-[#4778E8] rounded-xl p-5 transition-colors flex flex-col justify-between gap-3 group"
              >
                <div className="flex items-center justify-between">
                  <Icon className={`w-5 h-5 ${accent}`} aria-hidden="true" />
                  <ArrowRight
                    className="w-4 h-4 text-[#747B91] group-hover:text-[#2E5EC9] transition-colors"
                    aria-hidden="true"
                  />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#171B2D]">{title}</h3>
                  <p className="text-xs text-[#5A627A] mt-1">{desc}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* Accessibility Overview (real stored counts) */}
        <section
          aria-labelledby="overview-heading"
          className="bg-white border border-[#E2E6F0] rounded-xl p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
            <h2 id="overview-heading" className="text-base font-bold text-[#171B2D]">
              Accessibility Overview
            </h2>
            <span className="text-xs text-[#5A627A]">
              Calculated from stored records · {overview.unknownSegments} unknown segments remain
              unverified
            </span>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 pt-2 border-t border-[#E2E6F0]">
            <div>
              <div className="font-mono text-3xl font-bold text-[#171B2D] tabular-nums">
                {overview.total}
              </div>
              <div className="text-xs text-[#5A627A] mt-1">Total Observations</div>
            </div>
            <div>
              <div className="font-mono text-3xl font-bold text-[#2E5EC9] tabular-nums">
                {overview.verified}
              </div>
              <div className="text-xs text-[#5A627A] mt-1">Verified Reports</div>
            </div>
            <div>
              <div className="font-mono text-3xl font-bold text-[#9A630D] tabular-nums">
                {overview.pending}
              </div>
              <div className="text-xs text-[#5A627A] mt-1">Pending Verification</div>
            </div>
            <div>
              <div className="font-mono text-3xl font-bold text-[#1D7A65] tabular-nums">
                {overview.resolved}
              </div>
              <div className="text-xs text-[#5A627A] mt-1">Recently Resolved</div>
            </div>
          </div>
        </section>

        {/* Two-column Workspace Details: Recent Activity + Nearby & Alerts */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Recent Activity */}
          <section
            aria-labelledby="recent-activity-heading"
            className="lg:col-span-7 bg-white border border-[#E2E6F0] rounded-xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-[#E2E6F0] flex items-center justify-between">
              <h2 id="recent-activity-heading" className="text-base font-bold text-[#171B2D]">
                Recent Activity
              </h2>
              <Link to="/map" className="text-xs font-semibold text-[#2E5EC9] hover:underline">
                View all on map
              </Link>
            </div>

            {reports.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm text-[#5A627A]">No observations recorded yet.</p>
                <Link
                  to="/scanner"
                  className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-[#2E5EC9]"
                >
                  Submit your first observation
                </Link>
              </div>
            ) : (
              <ul className="divide-y divide-[#E2E6F0]">
                {reports.slice(0, 6).map((rep) => (
                  <li key={rep.id} className="px-6 py-4 hover:bg-[#FAFBFD] transition-colors">
                    <Link to={`/reports/${rep.id}`} className="block">
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-[#171B2D] truncate">
                            {ISSUE_CATEGORY_LABELS[rep.category]} — {rep.locality}
                          </h3>
                          <p className="text-xs text-[#5A627A] mt-1 line-clamp-2">
                            {rep.description}
                          </p>
                          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5A627A]">
                            <span className="capitalize font-medium text-[#171B2D]">
                              {rep.reportStatus.replace(/_/g, ' ')}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="capitalize">{rep.severity} severity</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{formatAge(rep.createdAt)}</span>
                            {rep.isSynthetic && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-[#9A630D]">
                                  Demo data – not a verified real-world condition
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-[#747B91] shrink-0 mt-1" aria-hidden="true" />
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Right Column: Nearby Insights + Accessibility Alerts */}
          <div className="lg:col-span-5 space-y-6">
            {/* Nearby Accessibility Insights */}
            <section
              aria-labelledby="nearby-heading"
              className="bg-white border border-[#E2E6F0] rounded-xl p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 id="nearby-heading" className="text-base font-bold text-[#171B2D]">
                  Nearby Accessibility Insights
                </h2>
                <button
                  type="button"
                  onClick={requestGeolocation}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2E5EC9] hover:underline whitespace-nowrap"
                >
                  <LocateFixed className="w-3.5 h-3.5" aria-hidden="true" />
                  Use GPS
                </button>
              </div>

              <div>
                <label htmlFor="locality-select" className="block text-xs text-[#5A627A] mb-1">
                  Or select a Pune corridor manually
                </label>
                <select
                  id="locality-select"
                  value={selectedLocality.label}
                  onChange={(e) => {
                    const found = PUNE_LOCALITIES.find((l) => l.label === e.target.value);
                    if (found) {
                      setUserCoords(null);
                      setSelectedLocality(found);
                      setGeoStatus(null);
                    }
                  }}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D6DCEB] rounded-lg"
                >
                  {PUNE_LOCALITIES.map((loc) => (
                    <option key={loc.label} value={loc.label}>
                      {loc.label}
                    </option>
                  ))}
                </select>
                {geoStatus && <p className="text-xs text-[#5A627A] mt-1.5">{geoStatus}</p>}
              </div>

              <ul className="divide-y divide-[#E2E6F0]">
                {nearbyObservations.map(({ report, distanceMeters }) => (
                  <li key={report.id} className="py-3 first:pt-1 last:pb-0">
                    <Link
                      to={`/reports/${report.id}`}
                      className="flex items-start justify-between gap-3 group"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#171B2D] group-hover:text-[#2E5EC9] truncate">
                          {report.locality}
                        </p>
                        <p className="text-xs text-[#5A627A] mt-0.5">
                          {ISSUE_CATEGORY_LABELS[report.category]} ·{' '}
                          {report.verificationStatus.replace(/_/g, ' ')}
                        </p>
                      </div>
                      <span className="font-mono text-xs text-[#5A627A] tabular-nums whitespace-nowrap shrink-0">
                        {distanceMeters < 1000
                          ? `${distanceMeters} m`
                          : `${(distanceMeters / 1000).toFixed(1)} km`}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>

            {/* Accessibility Alerts */}
            <section
              aria-labelledby="alerts-heading"
              className="bg-white border border-[#E2E6F0] rounded-xl p-6 space-y-3"
            >
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#DC5B61]" aria-hidden="true" />
                <h2 id="alerts-heading" className="text-base font-bold text-[#171B2D]">
                  Active Accessibility Alerts
                </h2>
              </div>

              {activeAlerts.length === 0 ? (
                <p className="text-sm text-[#5A627A]">No open barriers reported right now.</p>
              ) : (
                <ul className="divide-y divide-[#E2E6F0]">
                  {activeAlerts.map((alert) => (
                    <li key={alert.id} className="py-3 first:pt-1 last:pb-0">
                      <Link to={`/reports/${alert.id}`} className="block group">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span
                            className={`font-semibold capitalize ${
                              alert.severity === 'critical' || alert.severity === 'high'
                                ? 'text-[#B5373D]'
                                : 'text-[#9A630D]'
                            }`}
                          >
                            {alert.severity} · {alert.temporaryOrPermanent}
                          </span>
                          <span className="font-mono text-[#5A627A] tabular-nums">
                            {formatAge(alert.createdAt)}
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-[#171B2D] group-hover:text-[#2E5EC9] mt-1">
                          {ISSUE_CATEGORY_LABELS[alert.category]}
                        </p>
                        <p className="text-xs text-[#5A627A] truncate">{alert.locality}</p>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      </div>
    </AppShell>
  );
};
