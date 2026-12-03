import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  LocateFixed,
  Search,
  X,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { AccessibilityMapCanvas } from '../components/AccessibilityMapCanvas';
import { SafeImage } from '../components/SafeImage';
import { useRastIQ } from '../context/RastIQContext';
import { evaluateSegmentFreshness, haversineMeters } from '../domain/accessibilityGraph';
import {
  AFFECTED_USER_LABELS,
  ISSUE_CATEGORY_LABELS,
  SEGMENT_STATUS_META,
  type AccessibilityReport,
  type IssueCategory,
  type RouteSegment,
  type SeverityLevel,
} from '../types/rastiq';

export const AccessibilityMapPage: React.FC = () => {
  const { reports, routeSegments, comments, issueHistory } = useRastIQ();

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<'all' | '24h' | '7d' | '30d'>('all');
  const [nearbyOnly, setNearbyOnly] = useState(false);
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);

  const [selectedReport, setSelectedReport] = useState<AccessibilityReport | null>(
    reports[0] ?? null
  );
  const [selectedSegment, setSelectedSegment] = useState<RouteSegment | null>(null);

  const filteredReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const now = Date.now();
    return reports.filter((r) => {
      if (q) {
        const hay = `${r.locality} ${r.description} ${ISSUE_CATEGORY_LABELS[r.category]}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (categoryFilter !== 'all' && r.category !== categoryFilter) return false;
      if (severityFilter !== 'all' && r.severity !== severityFilter) return false;
      if (statusFilter !== 'all') {
        if (statusFilter === 'verified' && r.verificationStatus !== 'verified') return false;
        if (
          statusFilter === 'unverified' &&
          r.verificationStatus !== 'unverified' &&
          r.verificationStatus !== 'under_verification'
        ) {
          return false;
        }
        if (statusFilter === 'resolved' && r.reportStatus !== 'resolved') return false;
        if (statusFilter === 'temporary' && r.temporaryOrPermanent !== 'temporary') return false;
      }
      if (dateFilter !== 'all') {
        const ageHours = (now - Date.parse(r.createdAt)) / 3600000;
        if (dateFilter === '24h' && ageHours > 24) return false;
        if (dateFilter === '7d' && ageHours > 24 * 7) return false;
        if (dateFilter === '30d' && ageHours > 24 * 30) return false;
      }
      if (nearbyOnly && userCoords) {
        const dist = haversineMeters(userCoords.lat, userCoords.lng, r.latitude, r.longitude);
        if (dist > 1500) return false;
      }
      return true;
    });
  }, [reports, searchQuery, categoryFilter, severityFilter, statusFilter, dateFilter, nearbyOnly, userCoords]);

  const filteredSegments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return routeSegments;
    return routeSegments.filter((s) =>
      `${s.streetName} ${s.locality}`.toLowerCase().includes(q)
    );
  }, [routeSegments, searchQuery]);

  const handleUseLocation = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setNearbyOnly(true);
      },
      () => {
        setNearbyOnly(false);
      }
    );
  };

  const selectedReportComments = useMemo(
    () => (selectedReport ? comments.filter((c) => c.reportId === selectedReport.id) : []),
    [comments, selectedReport]
  );

  const selectedReportHistory = useMemo(
    () => (selectedReport ? issueHistory.filter((h) => h.reportId === selectedReport.id) : []),
    [issueHistory, selectedReport]
  );

  const selectedSegmentFreshness = useMemo(
    () => (selectedSegment ? evaluateSegmentFreshness(selectedSegment) : null),
    [selectedSegment]
  );

  return (
    <AppShell
      title="Living Accessibility Map"
      subtitle="Segment-level pedestrian accessibility and community observations across Pune."
      action={
        <Link
          to="/scanner"
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#252C67] hover:bg-[#1C2252] rounded-lg whitespace-nowrap"
        >
          <Camera className="w-4 h-4" aria-hidden="true" />
          Report Barrier
        </Link>
      }
    >
      <div className="space-y-4">
        {/* Filter Toolbar */}
        <section
          aria-label="Map filters"
          className="bg-white border border-[#E2E6F0] rounded-xl p-4 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="lg:col-span-2 relative">
              <Search
                className="w-4 h-4 text-[#747B91] absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search Pune street or locality"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search FC Road, JM Road, Deccan..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#D6DCEB] rounded-lg"
              />
            </div>

            <select
              aria-label="Filter by issue type"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-2 text-sm bg-white border border-[#D6DCEB] rounded-lg"
            >
              <option value="all">All issue types</option>
              {(Object.keys(ISSUE_CATEGORY_LABELS) as IssueCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {ISSUE_CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by severity"
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className="px-3 py-2 text-sm bg-white border border-[#D6DCEB] rounded-lg"
            >
              <option value="all">All severities</option>
              {(['critical', 'high', 'medium', 'low'] as SeverityLevel[]).map((sev) => (
                <option key={sev} value={sev}>
                  {sev.charAt(0).toUpperCase() + sev.slice(1)} severity
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by date range"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value as 'all' | '24h' | '7d' | '30d')}
              className="px-3 py-2 text-sm bg-white border border-[#D6DCEB] rounded-lg"
            >
              <option value="all">Any date</option>
              <option value="24h">Last 24 hours</option>
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
            </select>

            <button
              type="button"
              onClick={nearbyOnly ? () => setNearbyOnly(false) : handleUseLocation}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                nearbyOnly
                  ? 'bg-[#4778E8] text-white border-[#4778E8]'
                  : 'bg-white text-[#171B2D] border-[#D6DCEB] hover:border-[#4778E8]'
              }`}
            >
              <LocateFixed className="w-3.5 h-3.5" aria-hidden="true" />
              {nearbyOnly ? 'Nearby (1.5km)' : 'Nearby Reports'}
            </button>
          </div>

          {/* Segmented Verification Status Filter + Legend */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E2E6F0]">
            <div className="flex items-center gap-1 p-1 bg-[#F1F3F9] rounded-lg overflow-x-auto">
              {[
                { id: 'all', label: 'All' },
                { id: 'verified', label: 'Verified' },
                { id: 'unverified', label: 'Under Verification' },
                { id: 'temporary', label: 'Temporary' },
                { id: 'resolved', label: 'Resolved' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    statusFilter === tab.id
                      ? 'bg-white text-[#171B2D] shadow-xs'
                      : 'text-[#5A627A] hover:text-[#171B2D]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Accessible Legend (color + line style + text label) */}
            <div
              aria-label="Map legend"
              className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#475069]"
            >
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-1 rounded-xs bg-[#32B89A] inline-block" aria-hidden="true" />
                Verified suitable
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-1 rounded-xs bg-[#DC5B61] inline-block" aria-hidden="true" />
                Reported barrier
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-1 rounded-xs bg-[#E8A43B] inline-block" aria-hidden="true" />
                Temporary obstruction
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-0.5 border-t-2 border-dashed border-[#4778E8] inline-block" aria-hidden="true" />
                Under verification
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-0.5 border-t-2 border-dashed border-[#747B91] inline-block" aria-hidden="true" />
                Unknown
              </span>
            </div>
          </div>
        </section>

        {/* Map + Side Detail Panel */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-8 space-y-3">
            <AccessibilityMapCanvas
              segments={filteredSegments}
              reports={filteredReports}
              selectedReportId={selectedReport?.id ?? null}
              selectedSegmentId={selectedSegment?.id ?? null}
              onSelectReport={(rep) => {
                setSelectedSegment(null);
                setSelectedReport(rep);
              }}
              onSelectSegment={(seg) => {
                setSelectedReport(null);
                setSelectedSegment(seg);
              }}
              heightClass="h-[520px] lg:h-[600px]"
            />

            {/* Accessible Keyboard-Navigable Segment & Report Directory underneath Map */}
            <div className="bg-white border border-[#E2E6F0] rounded-xl p-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-bold text-[#171B2D]">
                  Visible Observations ({filteredReports.length}) &amp; Segments (
                  {filteredSegments.length})
                </h2>
                <span className="text-xs text-[#5A627A]">
                  Click any map pin, segment line, or row to inspect
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {filteredReports.map((rep) => (
                  <button
                    key={rep.id}
                    type="button"
                    onClick={() => {
                      setSelectedSegment(null);
                      setSelectedReport(rep);
                    }}
                    className={`text-left p-3 rounded-lg border transition-colors ${
                      selectedReport?.id === rep.id
                        ? 'border-[#4778E8] bg-[#4778E8]/5'
                        : 'border-[#E2E6F0] hover:border-[#4778E8]/60'
                    }`}
                  >
                    <div className="text-xs font-semibold text-[#171B2D] truncate">
                      {ISSUE_CATEGORY_LABELS[rep.category]}
                    </div>
                    <div className="text-xs text-[#5A627A] truncate mt-0.5">{rep.locality}</div>
                    <div className="text-[11px] text-[#5A627A] mt-1 capitalize">
                      {rep.verificationStatus.replace(/_/g, ' ')} · {rep.severity}
                      {rep.isSynthetic ? ' · Demo data' : ''}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right Inspection Panel */}
          <aside
            aria-label="Selected accessibility item details"
            className="lg:col-span-4 bg-white border border-[#E2E6F0] rounded-xl overflow-hidden"
          >
            {selectedReport ? (
              <div>
                <div className="px-5 py-4 border-b border-[#E2E6F0] flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-[#171B2D] truncate">
                    Observation Details
                  </h2>
                  <button
                    type="button"
                    onClick={() => setSelectedReport(null)}
                    aria-label="Close observation panel"
                    className="p-1 text-[#5A627A] hover:text-[#171B2D]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {selectedReport.isSynthetic && (
                  <div className="px-5 py-2.5 bg-[#E8A43B]/15 text-xs font-medium text-[#9A630D] border-b border-[#E8A43B]/30">
                    Demo data – not a verified real-world condition.
                  </div>
                )}

                <SafeImage
                  src={selectedReport.imageURL}
                  alt={`Evidence photo for ${selectedReport.locality}`}
                  className="w-full h-48 object-cover"
                />

                <div className="p-5 space-y-4">
                  <div>
                    <div className="text-xs font-medium text-[#2E5EC9]">
                      {ISSUE_CATEGORY_LABELS[selectedReport.category]}
                    </div>
                    <h3 className="text-base font-bold text-[#171B2D] mt-0.5">
                      {selectedReport.locality}
                    </h3>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5A627A]">
                      <span className="capitalize font-semibold text-[#171B2D]">
                        {selectedReport.verificationStatus.replace(/_/g, ' ')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{selectedReport.severity} severity</span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{selectedReport.temporaryOrPermanent}</span>
                    </div>
                  </div>

                  <p className="text-sm text-[#475069] leading-relaxed">
                    {selectedReport.description}
                  </p>

                  <div className="text-xs text-[#5A627A] space-y-1 pt-2 border-t border-[#E2E6F0]">
                    <div>
                      <span className="font-semibold text-[#171B2D]">Reported:</span>{' '}
                      <span className="font-mono tabular-nums">
                        {new Date(selectedReport.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <div>
                      <span className="font-semibold text-[#171B2D]">Coordinates:</span>{' '}
                      <span className="font-mono tabular-nums">
                        {selectedReport.latitude.toFixed(5)}, {selectedReport.longitude.toFixed(5)}
                      </span>
                    </div>
                    <div>
                      <span className="font-semibold text-[#171B2D]">Affected users:</span>{' '}
                      {selectedReport.affectedUsers
                        .map((u) => AFFECTED_USER_LABELS[u] ?? u)
                        .join(', ')}
                    </div>
                  </div>

                  {selectedReportHistory.length > 0 && (
                    <div className="pt-3 border-t border-[#E2E6F0]">
                      <h4 className="text-xs font-bold text-[#171B2D] mb-2">Report History</h4>
                      <ul className="space-y-2">
                        {selectedReportHistory.slice(0, 3).map((h) => (
                          <li key={h.id} className="text-xs text-[#5A627A]">
                            <span className="font-semibold text-[#171B2D] capitalize">
                              {h.newStatus.replace(/_/g, ' ')}
                            </span>{' '}
                            — {h.note || 'Status updated'}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {selectedReportComments.length > 0 && (
                    <div className="pt-3 border-t border-[#E2E6F0]">
                      <h4 className="text-xs font-bold text-[#171B2D] mb-1.5">
                        Recent Comments ({selectedReportComments.length})
                      </h4>
                      <p className="text-xs text-[#5A627A]">
                        <strong className="text-[#171B2D]">
                          {selectedReportComments[selectedReportComments.length - 1].authorName}:
                        </strong>{' '}
                        {selectedReportComments[selectedReportComments.length - 1].message}
                      </p>
                    </div>
                  )}

                  <div className="pt-3 border-t border-[#E2E6F0] flex flex-col sm:flex-row gap-2">
                    <Link
                      to={`/reports/${selectedReport.id}`}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-white bg-[#252C67] hover:bg-[#1C2252] rounded-lg whitespace-nowrap"
                    >
                      Open Report &amp; Resolution
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </Link>
                    <Link
                      to="/verify"
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-[#252C67] border border-[#D6DCEB] hover:border-[#4778E8] rounded-lg whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Verify
                    </Link>
                  </div>
                </div>
              </div>
            ) : selectedSegment ? (
              <div className="p-5 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-medium text-[#2E5EC9]">
                      Pedestrian Route Segment
                    </div>
                    <h2 className="text-base font-bold text-[#171B2D] mt-0.5">
                      {selectedSegment.streetName}
                    </h2>
                    <p className="text-xs text-[#5A627A]">{selectedSegment.locality}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedSegment(null)}
                    aria-label="Close segment panel"
                    className="p-1 text-[#5A627A]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {selectedSegment.isSynthetic && (
                  <div className="p-2.5 rounded-md bg-[#E8A43B]/15 text-xs font-medium text-[#9A630D]">
                    Demo data – not a verified real-world condition.
                  </div>
                )}

                <div className="p-3 rounded-lg bg-[#F7F8FC] border border-[#E2E6F0] text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[#5A627A]">Segment Status</span>
                    <span
                      className={`font-semibold ${
                        SEGMENT_STATUS_META[selectedSegment.accessibilityStatus].textClass
                      }`}
                    >
                      {SEGMENT_STATUS_META[selectedSegment.accessibilityStatus].label}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#5A627A]">Length</span>
                    <span className="font-mono tabular-nums font-medium text-[#171B2D]">
                      {selectedSegment.distanceMeters} m
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#5A627A]">Surface Condition</span>
                    <span className="capitalize font-medium text-[#171B2D]">
                      {selectedSegment.accessibilityAttributes.surfaceCondition}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#5A627A]">Curb Ramp</span>
                    <span className="font-medium text-[#171B2D]">
                      {selectedSegment.accessibilityAttributes.hasRamp === null
                        ? 'Unknown'
                        : selectedSegment.accessibilityAttributes.hasRamp
                          ? 'Available'
                          : 'Missing'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#5A627A]">Clear Passage Width</span>
                    <span className="font-mono tabular-nums font-medium text-[#171B2D]">
                      {selectedSegment.accessibilityAttributes.clearPassageWidthCm !== null
                        ? `~${selectedSegment.accessibilityAttributes.clearPassageWidthCm} cm`
                        : 'Not measured'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#5A627A]">Stairs on Path</span>
                    <span className="font-medium text-[#171B2D]">
                      {selectedSegment.accessibilityAttributes.hasStairs === null
                        ? 'Unknown'
                        : selectedSegment.accessibilityAttributes.hasStairs
                          ? 'Yes'
                          : 'No'}
                    </span>
                  </div>
                </div>

                {selectedSegmentFreshness && (
                  <div className="pt-3 border-t border-[#E2E6F0] text-xs space-y-1">
                    <div className="flex items-center gap-1.5 font-semibold text-[#171B2D]">
                      <Clock className="w-3.5 h-3.5 text-[#2E5EC9]" aria-hidden="true" />
                      Temporal Freshness: <span className="capitalize">{selectedSegmentFreshness.status}</span>
                    </div>
                    <p className="text-[#5A627A] leading-relaxed">
                      {selectedSegmentFreshness.ruleNote}
                    </p>
                  </div>
                )}

                <Link
                  to="/scanner"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-white bg-[#252C67] hover:bg-[#1C2252] rounded-lg"
                >
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                  Submit New Observation on Segment
                </Link>
              </div>
            ) : (
              <div className="p-8 text-center text-sm text-[#5A627A] space-y-2">
                <p className="font-semibold text-[#171B2D]">Select a marker or route segment</p>
                <p className="text-xs">
                  Click any colored pedestrian segment or barrier pin on the map to view evidence
                  photos, temporal freshness, and verification history.
                </p>
              </div>
            )}
          </aside>
        </div>
      </div>
    </AppShell>
  );
};
