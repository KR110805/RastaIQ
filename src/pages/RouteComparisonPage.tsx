import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Info,
  Route,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { AccessibilityMapCanvas } from '../components/AccessibilityMapCanvas';
import { useRastIQ } from '../context/RastIQContext';
import { computeCandidateRoutes } from '../domain/accessibilityGraph';
import type { AccessibilityPreferences, MobilityProfile } from '../types/rastiq';

const PROFILE_OPTIONS: Array<{
  id: MobilityProfile;
  label: string;
  desc: string;
  defaults: Partial<AccessibilityPreferences>;
}> = [
  {
    id: 'wheelchair_user',
    label: 'Wheelchair User',
    desc: 'Strictly avoids stairs, prioritizes curb ramps and clear width',
    defaults: {
      avoidStairs: true,
      preferRamps: true,
      avoidObstructions: true,
      preferVerifiedSegments: true,
      preferWiderPassages: true,
    },
  },
  {
    id: 'limited_mobility',
    label: 'Limited Mobility',
    desc: 'Avoids uneven paving, steep steps, and footpath barriers',
    defaults: {
      avoidStairs: true,
      preferRamps: true,
      avoidObstructions: true,
      preferVerifiedSegments: true,
      preferWiderPassages: false,
    },
  },
  {
    id: 'elderly_pedestrian',
    label: 'Elderly Pedestrian',
    desc: 'Prefers verified smooth sidewalks and safe crossings',
    defaults: {
      avoidStairs: false,
      preferRamps: true,
      avoidObstructions: true,
      preferVerifiedSegments: true,
      preferWiderPassages: false,
    },
  },
  {
    id: 'general_pedestrian',
    label: 'General Pedestrian',
    desc: 'Balances distance while flagging severe obstructions',
    defaults: {
      avoidStairs: false,
      preferRamps: false,
      avoidObstructions: true,
      preferVerifiedSegments: false,
      preferWiderPassages: false,
    },
  },
];

export const RouteComparisonPage: React.FC = () => {
  const { currentUser, graphNodes, routeSegments, reports } = useRastIQ();

  const [startNodeId, setStartNodeId] = useState<string>('node_fc_gate');
  const [endNodeId, setEndNodeId] = useState<string>('node_deccan_bus');
  const [preferences, setPreferences] = useState<AccessibilityPreferences>(
    currentUser?.accessibilityPreferences ?? {
      profile: 'wheelchair_user',
      avoidStairs: true,
      preferRamps: true,
      avoidObstructions: true,
      preferVerifiedSegments: true,
      preferWiderPassages: true,
    }
  );

  const candidateRoutes = useMemo(
    () =>
      computeCandidateRoutes(
        graphNodes,
        routeSegments,
        reports,
        startNodeId,
        endNodeId,
        preferences
      ),
    [graphNodes, routeSegments, reports, startNodeId, endNodeId, preferences]
  );

  const [activeRouteId, setActiveRouteId] = useState<string | null>(null);

  useEffect(() => {
    if (candidateRoutes.length > 0) {
      setActiveRouteId(candidateRoutes[0].id);
    } else {
      setActiveRouteId(null);
    }
  }, [candidateRoutes]);

  const handleProfileChange = (profile: MobilityProfile) => {
    const preset = PROFILE_OPTIONS.find((p) => p.id === profile);
    setPreferences((prev) => ({
      ...prev,
      profile,
      ...(preset?.defaults ?? {}),
    }));
  };

  const togglePref = (key: keyof Omit<AccessibilityPreferences, 'profile'>) => {
    setPreferences((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <AppShell
      title="Personalized Route Intelligence"
      subtitle="Compare Pune pedestrian corridors using the Living Accessibility Graph — transparent barrier reasons instead of arbitrary scores."
    >
      <div className="space-y-6">
        {/* Transparent Demo Graph Limitation Banner */}
        <div className="bg-white border border-[#E2E6F0] rounded-xl p-4 flex items-start gap-3 text-xs text-[#475069]">
          <Info className="w-4 h-4 text-[#2E5EC9] shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <strong className="text-[#171B2D]">Graph Routing Scope:</strong> Candidate routes are
            computed dynamically over RastIQ&apos;s connected Pune Living Accessibility Graph
            segments. Synthetic demo segments are labelled as demonstration data and are not
            real-world verified sidewalk audits. Any report created, verified, or resolved updates
            these route evaluations immediately.
          </div>
        </div>

        {/* Route Controls */}
        <section
          aria-label="Route comparison parameters"
          className="bg-white border border-[#E2E6F0] rounded-xl p-6 space-y-5"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="route-origin" className="block text-xs font-semibold text-[#171B2D] mb-1.5">
                Starting Point (Pune)
              </label>
              <select
                id="route-origin"
                value={startNodeId}
                onChange={(e) => setStartNodeId(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D6DCEB] rounded-lg"
              >
                {graphNodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name} — {n.locality}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="route-destination" className="block text-xs font-semibold text-[#171B2D] mb-1.5">
                Destination (Pune)
              </label>
              <select
                id="route-destination"
                value={endNodeId}
                onChange={(e) => setEndNodeId(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D6DCEB] rounded-lg"
              >
                {graphNodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name} — {n.locality}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Mobility Profiles */}
          <div>
            <span className="block text-xs font-semibold text-[#171B2D] mb-2">
              Accessibility Profile
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {PROFILE_OPTIONS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleProfileChange(p.id)}
                  className={`text-left p-3.5 rounded-lg border transition-colors ${
                    preferences.profile === p.id
                      ? 'border-[#252C67] bg-[#252C67] text-white'
                      : 'border-[#D6DCEB] bg-white text-[#171B2D] hover:border-[#4778E8]'
                  }`}
                >
                  <div className="text-sm font-semibold">{p.label}</div>
                  <div
                    className={`text-xs mt-0.5 ${
                      preferences.profile === p.id ? 'text-white/80' : 'text-[#5A627A]'
                    }`}
                  >
                    {p.desc}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Custom Preference Toggles */}
          <div className="pt-3 border-t border-[#E2E6F0]">
            <span className="block text-xs font-semibold text-[#171B2D] mb-2">
              Custom Route Constraints
            </span>
            <div className="flex flex-wrap gap-3">
              {[
                { key: 'avoidStairs', label: 'Avoid stairs' },
                { key: 'preferRamps', label: 'Prefer curb ramps' },
                { key: 'avoidObstructions', label: 'Avoid reported obstructions' },
                { key: 'preferVerifiedSegments', label: 'Prefer verified segments' },
                { key: 'preferWiderPassages', label: 'Prefer wider passages (where measured)' },
              ].map((item) => (
                <label
                  key={item.key}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#E2E6F0] bg-[#FAFBFD] text-xs font-medium text-[#171B2D]"
                >
                  <input
                    type="checkbox"
                    checked={
                      preferences[
                        item.key as keyof Omit<AccessibilityPreferences, 'profile'>
                      ]
                    }
                    onChange={() =>
                      togglePref(
                        item.key as keyof Omit<AccessibilityPreferences, 'profile'>
                      )
                    }
                    className="rounded border-[#D6DCEB]"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
          </div>
        </section>

        {/* Map + Candidate Routes Side-by-Side */}
        {startNodeId === endNodeId ? (
          <div className="bg-white border border-[#E2E6F0] rounded-xl p-8 text-center text-sm text-[#5A627A]">
            Please select two different Pune locations to compare candidate pedestrian routes.
          </div>
        ) : candidateRoutes.length === 0 ? (
          <div className="bg-white border border-[#E2E6F0] rounded-xl p-8 text-center text-sm text-[#5A627A]">
            No connected pedestrian graph paths found between the selected points.
          </div>
        ) : (
          <div className="space-y-4">
            {candidateRoutes.every(
              (r) => r.knownBarriers.length > 0 || r.verificationCoveragePct < 50
            ) && (
              <div
                role="status"
                className="p-4 rounded-xl bg-[#E8A43B]/15 border border-[#E8A43B]/40 text-xs text-[#9A630D] flex items-start gap-2.5"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  <strong>No fully verified barrier-free route confirmed:</strong> Every connected
                  corridor currently has active reported barriers, unknown segments, or limited
                  verification coverage. Inspect the cautions below before traveling.
                </span>
              </div>
            )}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Candidate Route Cards */}
            <div className="lg:col-span-6 space-y-4">
              {candidateRoutes.map((route) => {
                const isSelected = route.id === activeRouteId;
                return (
                  <article
                    key={route.id}
                    className={`bg-white rounded-xl border transition-colors p-5 space-y-4 ${
                      isSelected ? 'border-[#252C67]' : 'border-[#E2E6F0]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-xs font-semibold text-[#2E5EC9]">
                          {route.isRecommended
                            ? 'Recommended for Selected Profile'
                            : 'Alternative Corridor'}
                          {route.isSyntheticDemoRoute ? ' · Demo Route Data' : ''}
                        </div>
                        <h2 className="text-base font-bold text-[#171B2D] mt-0.5">
                          {route.label}
                        </h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveRouteId(route.id)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 ${
                          isSelected
                            ? 'bg-[#252C67] text-white'
                            : 'bg-[#EEF1F8] text-[#252C67] hover:bg-[#E1E6F3]'
                        }`}
                      >
                        {isSelected ? 'Highlighted on Map' : 'Show on Map'}
                      </button>
                    </div>

                    {/* Quantitative Metrics (tabular numerals) */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-[#E2E6F0] text-xs">
                      <div>
                        <div className="text-[#5A627A]">Distance</div>
                        <div className="font-mono font-bold text-sm text-[#171B2D] tabular-nums mt-0.5">
                          {route.totalDistanceMeters >= 1000
                            ? `${(route.totalDistanceMeters / 1000).toFixed(2)} km`
                            : `${route.totalDistanceMeters} m`}
                        </div>
                      </div>
                      <div>
                        <div className="text-[#5A627A]">Est. Time</div>
                        <div className="font-mono font-bold text-sm text-[#171B2D] tabular-nums mt-0.5">
                          ~{route.estimatedMinutes} min
                        </div>
                      </div>
                      <div>
                        <div className="text-[#5A627A]">Known Barriers</div>
                        <div
                          className={`font-mono font-bold text-sm tabular-nums mt-0.5 ${
                            route.knownBarriers.length === 0
                              ? 'text-[#1D7A65]'
                              : 'text-[#B5373D]'
                          }`}
                        >
                          {route.knownBarriers.length}
                        </div>
                      </div>
                      <div>
                        <div className="text-[#5A627A]">Verified Coverage</div>
                        <div className="font-mono font-bold text-sm text-[#252C67] tabular-nums mt-0.5">
                          {route.verificationCoveragePct}%
                        </div>
                      </div>
                    </div>

                    {/* Transparent Reasons for Recommendation */}
                    <div className="space-y-2 text-xs">
                      {route.recommendationReasons.map((reason, idx) => (
                        <div key={idx} className="flex items-start gap-2 text-[#1D7A65]">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                          <span>{reason}</span>
                        </div>
                      ))}
                      {route.cautions.map((caution, idx) => (
                        <div key={idx} className="flex items-start gap-2 text-[#9A630D]">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                          <span>{caution}</span>
                        </div>
                      ))}
                    </div>

                    {/* Known Barriers Breakdown */}
                    {route.knownBarriers.length > 0 && (
                      <div className="p-3 rounded-lg bg-[#DC5B61]/8 border border-[#DC5B61]/25 space-y-1.5">
                        <div className="text-xs font-bold text-[#96282D]">
                          Barriers Detected Along This Route
                        </div>
                        <ul className="space-y-1">
                          {route.knownBarriers.map((b, i) => (
                            <li
                              key={i}
                              className="text-xs text-[#475069] flex items-center justify-between gap-2"
                            >
                              <span>
                                <strong className="text-[#171B2D]">{b.streetName}:</strong>{' '}
                                {b.reason}
                              </span>
                              {b.reportId && (
                                <Link
                                  to={`/reports/${b.reportId}`}
                                  className="text-[#2E5EC9] font-semibold hover:underline whitespace-nowrap inline-flex items-center gap-0.5"
                                >
                                  Inspect <ArrowRight className="w-3 h-3" aria-hidden="true" />
                                </Link>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Segment Sequence Summary */}
                    <div className="pt-2 border-t border-[#E2E6F0] flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#5A627A]">
                      <Route className="w-3.5 h-3.5 text-[#2E5EC9]" aria-hidden="true" />
                      <span>
                        {route.segments.length} segments · {route.verifiedSegmentsCount} verified ·{' '}
                        {route.unknownSegmentsCount} unknown
                      </span>
                      {route.staleSegmentsCount > 0 && (
                        <span className="inline-flex items-center gap-1 text-[#9A630D]">
                          <Clock className="w-3 h-3" aria-hidden="true" />
                          {route.staleSegmentsCount} stale
                        </span>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Interactive Route Map */}
            <div className="lg:col-span-6 lg:sticky lg:top-6">
              <AccessibilityMapCanvas
                segments={routeSegments}
                reports={reports}
                highlightedRoutes={candidateRoutes}
                activeRouteId={activeRouteId}
                heightClass="h-[520px] lg:h-[640px]"
              />
            </div>
          </div>
          </div>
        )}
      </div>
    </AppShell>
  );
};
