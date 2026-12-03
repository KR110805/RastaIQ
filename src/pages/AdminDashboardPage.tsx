import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CheckCircle2,
  Database,
  Lock,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { useRastIQ } from '../context/RastIQContext';
import {
  ISSUE_CATEGORY_LABELS,
  type ReportStatus,
  type UserRole,
} from '../types/rastiq';

export const AdminDashboardPage: React.FC = () => {
  const {
    currentUser,
    isDemoMode,
    switchDemoRole,
    reports,
    routeSegments,
    verifications,
    publicProfiles,
    moderateReport,
    deleteReport,
    updateUserRole,
    resetDemoData,
    seedDemoDataToFirestore,
  } = useRastIQ();

  const [busyId, setBusyId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  const isAuthorized =
    currentUser?.role === 'admin' || currentUser?.role === 'moderator';
  const isAdmin = currentUser?.role === 'admin';

  // Real database-derived analytics datasets
  const analytics = useMemo(() => {
    const byCategoryMap: Record<string, number> = {};
    const byStatusMap: Record<string, number> = {};
    const byDayMap: Record<string, number> = {};

    for (const r of reports) {
      const catLabel = ISSUE_CATEGORY_LABELS[r.category].split(' ').slice(0, 2).join(' ');
      byCategoryMap[catLabel] = (byCategoryMap[catLabel] || 0) + 1;

      const stLabel = r.reportStatus.replace(/_/g, ' ');
      byStatusMap[stLabel] = (byStatusMap[stLabel] || 0) + 1;

      const dayKey = new Date(r.createdAt).toLocaleDateString('en-IN', {
        month: 'short',
        day: 'numeric',
      });
      byDayMap[dayKey] = (byDayMap[dayKey] || 0) + 1;
    }

    const byCategory = Object.entries(byCategoryMap).map(([name, count]) => ({
      name,
      count,
    }));
    const byStatus = Object.entries(byStatusMap).map(([status, count]) => ({
      status,
      count,
    }));
    const overTime = Object.entries(byDayMap).map(([date, count]) => ({
      date,
      count,
    }));

    // Verification turnaround (hours between report creation and first verification)
    const turnaroundData = reports
      .map((r) => {
        const firstVer = verifications
          .filter((v) => v.reportId === r.id)
          .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))[0];
        if (!firstVer) return null;
        const hrs = Math.max(
          0.1,
          Number(
            ((Date.parse(firstVer.createdAt) - Date.parse(r.createdAt)) / 3600000).toFixed(1)
          )
        );
        return {
          name: r.locality.split(',')[0].slice(0, 16),
          hours: hrs,
        };
      })
      .filter((x): x is { name: string; hours: number } => x !== null);

    return { byCategory, byStatus, overTime, turnaroundData };
  }, [reports, verifications]);

  if (!isAuthorized) {
    return (
      <AppShell
        title="Admin & Moderation Console"
        subtitle="Role-protected governance workspace."
      >
        <div className="max-w-lg mx-auto bg-white border border-[#E2E6F0] rounded-xl p-8 text-center space-y-4">
          <Lock className="w-8 h-8 text-[#DC5B61] mx-auto" aria-hidden="true" />
          <h2 className="text-lg font-bold text-[#171B2D]">Administrator or Moderator Access Required</h2>
          <p className="text-sm text-[#5A627A] leading-relaxed">
            Your current account role (<strong className="capitalize">{currentUser?.role ?? 'guest'}</strong>)
            does not have permission to access moderation controls or role assignments.
          </p>
          {isDemoMode ? (
            <div className="pt-2 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => switchDemoRole('admin')}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#252C67] hover:bg-[#1C2252] rounded-lg"
              >
                Switch Demo Preview to Civic Admin
              </button>
              <button
                type="button"
                onClick={() => switchDemoRole('moderator')}
                className="px-4 py-2 text-xs font-semibold text-[#252C67] border border-[#D6DCEB] rounded-lg"
              >
                Switch Demo Preview to Moderator
              </button>
            </div>
          ) : (
            <Link
              to="/dashboard"
              className="inline-block px-4 py-2 text-xs font-semibold text-white bg-[#252C67] rounded-lg"
            >
              Return to Dashboard
            </Link>
          )}
        </div>
      </AppShell>
    );
  }

  const handleModerate = async (reportId: string, status: ReportStatus) => {
    setBusyId(reportId);
    try {
      await moderateReport(reportId, status, `Moderated to ${status} via Admin Console.`);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AppShell
      title="Civic Admin & Moderation Console"
      subtitle="Live database metrics, community moderation queue, role governance, and demo dataset controls."
      action={
        <div className="flex items-center gap-2">
          {isDemoMode ? (
            <button
              type="button"
              onClick={resetDemoData}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#252C67] bg-white border border-[#D6DCEB] hover:border-[#4778E8] rounded-lg whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Reset Demo Dataset
            </button>
          ) : (
            <button
              type="button"
              disabled={seeding}
              onClick={async () => {
                setSeeding(true);
                try {
                  await seedDemoDataToFirestore();
                } finally {
                  setSeeding(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#252C67] hover:bg-[#1C2252] rounded-lg whitespace-nowrap disabled:opacity-60"
            >
              <Database className="w-3.5 h-3.5" aria-hidden="true" />
              {seeding ? 'Seeding...' : 'Seed Synthetic Pune Data'}
            </button>
          )}
        </div>
      }
    >
      <div className="space-y-6">
        {/* Top Real Metrics Strip */}
        <section className="bg-white border border-[#E2E6F0] rounded-xl p-6">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-6">
            <div>
              <div className="text-xs text-[#5A627A]">Total Reports</div>
              <div className="font-mono text-2xl font-bold text-[#171B2D] tabular-nums mt-1">
                {reports.length}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#5A627A]">Verified Barriers</div>
              <div className="font-mono text-2xl font-bold text-[#2E5EC9] tabular-nums mt-1">
                {reports.filter((r) => r.verificationStatus === 'verified').length}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#5A627A]">Disputed</div>
              <div className="font-mono text-2xl font-bold text-[#DC5B61] tabular-nums mt-1">
                {reports.filter((r) => r.reportStatus === 'disputed').length}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#5A627A]">Resolved</div>
              <div className="font-mono text-2xl font-bold text-[#1D7A65] tabular-nums mt-1">
                {reports.filter((r) => r.reportStatus === 'resolved').length}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#5A627A]">Mapped Segments</div>
              <div className="font-mono text-2xl font-bold text-[#252C67] tabular-nums mt-1">
                {routeSegments.length}
              </div>
            </div>
          </div>
        </section>

        {/* Real Charts Grid (Recharts) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="bg-white border border-[#E2E6F0] rounded-xl p-6">
            <h2 className="text-sm font-bold text-[#171B2D] mb-4">Reports by Issue Category</h2>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.byCategory}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E6F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#5A627A' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#5A627A' }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#252C67" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="bg-white border border-[#E2E6F0] rounded-xl p-6">
            <h2 className="text-sm font-bold text-[#171B2D] mb-4">Reports by Lifecycle Status</h2>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.byStatus}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E6F0" />
                  <XAxis dataKey="status" tick={{ fontSize: 11, fill: '#5A627A' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#5A627A' }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#4778E8" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="bg-white border border-[#E2E6F0] rounded-xl p-6">
            <h2 className="text-sm font-bold text-[#171B2D] mb-4">Observations Over Time</h2>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={analytics.overTime}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E6F0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#5A627A' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#5A627A' }} />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="count"
                    stroke="#32B89A"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: '#32B89A' }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="bg-white border border-[#E2E6F0] rounded-xl p-6">
            <h2 className="text-sm font-bold text-[#171B2D] mb-4">
              Verification Turnaround (Hours to First Check)
            </h2>
            {analytics.turnaroundData.length === 0 ? (
              <div className="h-52 flex items-center justify-center text-xs text-[#5A627A]">
                No verified reports with turnaround timestamps yet.
              </div>
            ) : (
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.turnaroundData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E6F0" />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#5A627A' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#5A627A' }} />
                    <Tooltip />
                    <Bar dataKey="hours" fill="#32B89A" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>
        </div>

        {/* Report Moderation Table */}
        <section className="bg-white border border-[#E2E6F0] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E2E6F0] flex items-center justify-between">
            <h2 className="text-base font-bold text-[#171B2D]">Report Moderation Queue</h2>
            <span className="text-xs text-[#5A627A] font-mono tabular-nums">
              {reports.length} records
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#FAFBFD] border-b border-[#E2E6F0] text-[#5A627A]">
                  <th className="py-3 px-4 font-semibold">Location &amp; Issue</th>
                  <th className="py-3 px-4 font-semibold">Severity</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold">Source</th>
                  <th className="py-3 px-4 font-semibold text-right">Moderation Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E6F0]">
                {reports.map((rep) => (
                  <tr key={rep.id} className="hover:bg-[#FAFBFD]">
                    <td className="py-3 px-4">
                      <Link
                        to={`/reports/${rep.id}`}
                        className="font-semibold text-[#171B2D] hover:text-[#2E5EC9]"
                      >
                        {ISSUE_CATEGORY_LABELS[rep.category]}
                      </Link>
                      <div className="text-[#5A627A] truncate max-w-xs">{rep.locality}</div>
                    </td>
                    <td className="py-3 px-4 capitalize font-medium text-[#171B2D]">
                      {rep.severity}
                    </td>
                    <td className="py-3 px-4 capitalize text-[#475069]">
                      {rep.reportStatus.replace(/_/g, ' ')}
                    </td>
                    <td className="py-3 px-4 text-[#5A627A]">
                      {rep.isSynthetic ? 'Synthetic Demo' : 'Community'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === rep.id}
                          onClick={() => void handleModerate(rep.id, 'verified')}
                          className="px-2.5 py-1 font-semibold text-[#2E5EC9] border border-[#4778E8]/40 hover:bg-[#4778E8]/10 rounded-md"
                        >
                          Verify
                        </button>
                        <button
                          type="button"
                          disabled={busyId === rep.id}
                          onClick={() => void handleModerate(rep.id, 'resolved')}
                          className="px-2.5 py-1 font-semibold text-[#1D7A65] border border-[#32B89A]/50 hover:bg-[#32B89A]/10 rounded-md"
                        >
                          Resolve
                        </button>
                        <button
                          type="button"
                          disabled={busyId === rep.id}
                          onClick={() => void handleModerate(rep.id, 'disputed')}
                          className="px-2.5 py-1 font-semibold text-[#9A630D] border border-[#E8A43B]/50 hover:bg-[#E8A43B]/10 rounded-md"
                        >
                          Dispute
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            disabled={busyId === rep.id}
                            onClick={() => void deleteReport(rep.id)}
                            aria-label={`Delete report at ${rep.locality}`}
                            className="p-1.5 text-[#DC5B61] hover:bg-[#DC5B61]/10 rounded-md"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* User & Moderator Role Management (Admin-only write, privacy-preserving non-PII list) */}
        <section className="bg-white border border-[#E2E6F0] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E2E6F0] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#252C67]" aria-hidden="true" />
              <h2 className="text-base font-bold text-[#171B2D]">
                Community Contributors &amp; Role Governance
              </h2>
            </div>
            <span className="text-xs text-[#5A627A]">
              PII isolated — emails omitted from directory
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#FAFBFD] border-b border-[#E2E6F0] text-[#5A627A]">
                  <th className="py-3 px-4 font-semibold">Contributor</th>
                  <th className="py-3 px-4 font-semibold">Verified Contributions</th>
                  <th className="py-3 px-4 font-semibold">Current Role</th>
                  <th className="py-3 px-4 font-semibold text-right">Role Control</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E6F0]">
                {publicProfiles.map((prof) => (
                  <tr key={prof.id}>
                    <td className="py-3 px-4 font-semibold text-[#171B2D]">
                      {prof.displayName}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-[#5A627A]">
                      {prof.verifiedContributions}
                    </td>
                    <td className="py-3 px-4 capitalize font-medium text-[#252C67]">
                      {prof.role}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {isAdmin ? (
                        <select
                          aria-label={`Assign role for ${prof.displayName}`}
                          value={prof.role}
                          onChange={(e) =>
                            void updateUserRole(prof.id, e.target.value as UserRole)
                          }
                          className="px-2.5 py-1 bg-white border border-[#D6DCEB] rounded-md text-xs font-medium"
                        >
                          <option value="user">User</option>
                          <option value="moderator">Moderator</option>
                          <option value="admin">Administrator</option>
                        </select>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#5A627A]">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Admin-only
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AppShell>
  );
};
