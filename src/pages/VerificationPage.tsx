import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, HelpCircle, ShieldAlert } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { SafeImage } from '../components/SafeImage';
import { useRastIQ } from '../context/RastIQContext';
import { evaluateVerificationOutcome } from '../domain/accessibilityGraph';
import {
  ISSUE_CATEGORY_LABELS,
  type VerificationDecision,
} from '../types/rastiq';

const DECISION_OPTIONS: Array<{
  id: VerificationDecision;
  label: string;
  requiresNote: boolean;
}> = [
  { id: 'confirmed', label: 'Confirmed', requiresNote: false },
  { id: 'partially_correct', label: 'Partially correct', requiresNote: true },
  { id: 'condition_changed', label: 'Condition has changed', requiresNote: true },
  { id: 'more_info_needed', label: 'More information needed', requiresNote: true },
  { id: 'incorrect', label: 'Incorrect', requiresNote: true },
];

export const VerificationPage: React.FC = () => {
  const {
    reports,
    verifications,
    submitVerification,
    guidedDemoActive,
    setGuidedDemoStep,
    notify,
  } = useRastIQ();

  const [queueFilter, setQueueFilter] = useState<'pending' | 'disputed' | 'all'>('pending');
  const [selectedDecision, setSelectedDecision] = useState<
    Record<string, VerificationDecision>
  >({});
  const [explanations, setExplanations] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const filteredReports = useMemo(() => {
    return reports.filter((r) => {
      if (queueFilter === 'pending') {
        return (
          r.verificationStatus === 'unverified' ||
          r.verificationStatus === 'under_verification'
        );
      }
      if (queueFilter === 'disputed') {
        return r.verificationStatus === 'disputed' || r.reportStatus === 'disputed';
      }
      return r.reportStatus !== 'rejected';
    });
  }, [reports, queueFilter]);

  const handleVote = async (reportId: string) => {
    const decision = selectedDecision[reportId] ?? 'confirmed';
    const note = (explanations[reportId] ?? '').trim();
    const opt = DECISION_OPTIONS.find((d) => d.id === decision);
    if (opt?.requiresNote && note.length < 6) {
      notify(
        'warning',
        `Please include a brief explanation (at least 6 characters) when marking "${opt.label}".`
      );
      return;
    }

    setBusyId(reportId);
    try {
      await submitVerification(
        reportId,
        decision,
        note || 'Confirmed observation matches visible street evidence.'
      );
      setExplanations((prev) => ({ ...prev, [reportId]: '' }));
      if (guidedDemoActive) {
        setGuidedDemoStep(4, reportId);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AppShell
      title="Community Verification Queue"
      subtitle="Auditable human review of accessibility reports. Single unqualified votes never count as definitive proof."
    >
      <div className="space-y-6">
        {/* Consensus Policy Notice + Filter Tabs */}
        <div className="bg-white border border-[#E2E6F0] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-2.5 text-xs text-[#475069] max-w-2xl">
            <ShieldAlert className="w-4 h-4 text-[#2E5EC9] shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              <strong className="text-[#171B2D]">Verification Rule:</strong> Reports transition to
              Verified only after <strong>2+ independent community confirmations</strong> or a{' '}
              <strong>Moderator/Admin review</strong>. Every decision is appended to the permanent
              audit timeline.
            </span>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#F1F3F9] rounded-lg shrink-0">
            {[
              { id: 'pending', label: 'Awaiting Check' },
              { id: 'disputed', label: 'Disputed' },
              { id: 'all', label: 'All Observations' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setQueueFilter(tab.id as 'pending' | 'disputed' | 'all')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  queueFilter === tab.id
                    ? 'bg-white text-[#171B2D] shadow-xs'
                    : 'text-[#5A627A] hover:text-[#171B2D]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Queue Cards */}
        {filteredReports.length === 0 ? (
          <div className="bg-white border border-[#E2E6F0] rounded-xl p-10 text-center space-y-2">
            <CheckCircle2 className="w-6 h-6 text-[#32B89A] mx-auto" aria-hidden="true" />
            <p className="text-sm font-semibold text-[#171B2D]">
              No reports in this verification filter right now.
            </p>
            <p className="text-xs text-[#5A627A]">
              Switch to &ldquo;All Observations&rdquo; or submit a new street scan.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {filteredReports.map((rep) => {
              const repVers = verifications.filter((v) => v.reportId === rep.id);
              const consensus = evaluateVerificationOutcome(repVers);
              const activeDecision = selectedDecision[rep.id] ?? 'confirmed';

              return (
                <article
                  key={rep.id}
                  className="bg-white border border-[#E2E6F0] rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12"
                >
                  <div className="lg:col-span-4 bg-[#FAFBFD] border-b lg:border-b-0 lg:border-r border-[#E2E6F0]">
                    <SafeImage
                      src={rep.imageURL}
                      alt={`Street barrier evidence at ${rep.locality}`}
                      className="w-full h-56 lg:h-full object-cover"
                    />
                  </div>

                  <div className="lg:col-span-8 p-5 sm:p-6 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="text-xs font-medium text-[#2E5EC9]">
                          {ISSUE_CATEGORY_LABELS[rep.category]} ·{' '}
                          <span className="capitalize">{rep.severity} severity</span>
                          {rep.isSynthetic ? ' · Demo data – not a verified real-world condition' : ''}
                        </div>
                        <h2 className="text-base font-bold text-[#171B2D] mt-0.5">
                          {rep.locality}
                        </h2>
                      </div>
                      <Link
                        to={`/reports/${rep.id}`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#252C67] hover:text-[#2E5EC9] whitespace-nowrap"
                      >
                        Full Details <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </Link>
                    </div>

                    <p className="text-sm text-[#475069] leading-relaxed">{rep.description}</p>

                    {/* Consensus Progress */}
                    <div className="p-3 rounded-lg bg-[#F7F8FC] border border-[#E2E6F0] text-xs flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[#171B2D] font-medium">{consensus.summary}</span>
                      <span className="font-mono tabular-nums text-[#5A627A]">
                        {consensus.confirmCount} confirmed · {consensus.disputeCount} disputed
                      </span>
                    </div>

                    {/* Structured Decision Controls */}
                    <div className="space-y-3 pt-2 border-t border-[#E2E6F0]">
                      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={`Verification decision for ${rep.locality}`}>
                        {DECISION_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              setSelectedDecision((prev) => ({ ...prev, [rep.id]: opt.id }))
                            }
                            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                              activeDecision === opt.id
                                ? 'bg-[#252C67] text-white border-[#252C67]'
                                : 'bg-white text-[#475069] border-[#D6DCEB] hover:border-[#4778E8]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2">
                        <label htmlFor={`verify-note-${rep.id}`} className="sr-only">
                          Verification explanation for {rep.locality}
                        </label>
                        <input
                          id={`verify-note-${rep.id}`}
                          type="text"
                          value={explanations[rep.id] ?? ''}
                          onChange={(e) =>
                            setExplanations((prev) => ({ ...prev, [rep.id]: e.target.value }))
                          }
                          placeholder="Add on-site verification note (required for disputes or changes)..."
                          maxLength={500}
                          className="flex-1 px-3.5 py-2 text-sm bg-white border border-[#D6DCEB] rounded-lg"
                        />
                        <button
                          type="button"
                          disabled={busyId === rep.id}
                          onClick={() => void handleVote(rep.id)}
                          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#4778E8] hover:bg-[#3566D6] rounded-lg disabled:opacity-50 whitespace-nowrap"
                        >
                          <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          {busyId === rep.id ? 'Recording...' : 'Submit Verification'}
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
};
