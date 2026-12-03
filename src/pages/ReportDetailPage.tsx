import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { SafeImage } from '../components/SafeImage';
import { useRastIQ } from '../context/RastIQContext';
import {
  compareResolutionWithGemini,
  fetchHealthStatus,
  fetchImageUrlAsDataUrl,
  readFileAsDataUrl,
  uploadImageToServer,
} from '../services/api';
import { DEMO_IMAGES } from '../domain/seedData';
import {
  AFFECTED_USER_LABELS,
  ISSUE_CATEGORY_LABELS,
  type ResolutionComparisonResult,
} from '../types/rastiq';

export const ReportDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const {
    currentUser,
    isDemoMode,
    reports,
    verifications,
    issueHistory,
    comments,
    addComment,
    submitResolution,
    deleteReport,
    flagAbuse,
    guidedDemoActive,
    setGuidedDemoStep,
    notify,
  } = useRastIQ();

  const report = useMemo(() => reports.find((r) => r.id === id), [reports, id]);

  const reportVerifications = useMemo(
    () => verifications.filter((v) => v.reportId === id),
    [verifications, id]
  );
  const reportHistory = useMemo(
    () =>
      issueHistory
        .filter((h) => h.reportId === id)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
    [issueHistory, id]
  );
  const reportComments = useMemo(
    () => comments.filter((c) => c.reportId === id),
    [comments, id]
  );

  // Comment state
  const [commentText, setCommentText] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  // Proof of Resolution state
  const [afterPreview, setAfterPreview] = useState<string>('');
  const [afterDataUrl, setAfterDataUrl] = useState<string>('');
  const [afterLocalAsset, setAfterLocalAsset] = useState<string | null>(null);
  const [backendAvailable, setBackendAvailable] = useState<boolean | null>(null);
  const [geminiAvailable, setGeminiAvailable] = useState<boolean | null>(null);
  const [comparing, setComparing] = useState(false);

  useEffect(() => {
    void fetchHealthStatus().then((h) => {
      if (h) {
        setBackendAvailable(true);
        setGeminiAvailable(h.capabilities.geminiConfigured);
      } else {
        setBackendAvailable(false);
        setGeminiAvailable(false);
      }
    });
  }, []);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [comparison, setComparison] = useState<ResolutionComparisonResult | null>(
    report?.resolutionComparison ?? null
  );
  const [humanConfirmed, setHumanConfirmed] = useState(false);
  const [reviewerNote, setReviewerNote] = useState('');
  const [savingResolution, setSavingResolution] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [abuseOpen, setAbuseOpen] = useState(false);
  const [abuseReason, setAbuseReason] = useState('');
  const [submittingAbuse, setSubmittingAbuse] = useState(false);

  if (!report) {
    return (
      <AppShell title="Report Not Found">
        <div className="bg-white border border-[#E2E6F0] rounded-xl p-10 text-center space-y-4">
          <p className="text-sm text-[#5A627A]">
            This accessibility report could not be found or may have been deleted.
          </p>
          <Link
            to="/map"
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#252C67] rounded-lg"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Return to Accessibility Map
          </Link>
        </div>
      </AppShell>
    );
  }

  const canDelete =
    currentUser && (currentUser.id === report.userId || currentUser.role === 'admin');
  const canConfirmResolution =
    currentUser?.role === 'moderator' || currentUser?.role === 'admin';

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    setPostingComment(true);
    try {
      await addComment(report.id, commentText);
      setCommentText('');
    } finally {
      setPostingComment(false);
    }
  };

  const handleAfterFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCompareError(null);
    setComparison(null);
    setHumanConfirmed(false);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setAfterPreview(dataUrl);
      setAfterDataUrl(dataUrl);
      setAfterLocalAsset(null);
    } catch (err) {
      setCompareError(err instanceof Error ? err.message : 'Invalid file upload.');
    }
  };

  const handleLoadClearedSample = async () => {
    setCompareError(null);
    setComparison(null);
    setHumanConfirmed(false);
    setAfterPreview(DEMO_IMAGES.clearedRamp);
    setAfterLocalAsset(DEMO_IMAGES.clearedRamp);
    try {
      const dataUrl = await fetchImageUrlAsDataUrl(DEMO_IMAGES.clearedRamp);
      setAfterDataUrl(dataUrl);
    } catch (err) {
      setCompareError(err instanceof Error ? err.message : 'Could not load cleared photo.');
    }
  };

  const handleRunComparison = async () => {
    if (!afterDataUrl) {
      setCompareError('Please upload or load an after-resolution photograph first.');
      return;
    }
    setComparing(true);
    setCompareError(null);
    try {
      let beforeDataUrl: string | undefined;
      if (report.imageURL) {
        try {
          beforeDataUrl = await fetchImageUrlAsDataUrl(report.imageURL);
        } catch {
          beforeDataUrl = undefined;
        }
      }
      const res = await compareResolutionWithGemini({
        beforeImageBase64: beforeDataUrl,
        afterImageBase64: afterDataUrl,
        issueSummary: `${ISSUE_CATEGORY_LABELS[report.category]} — ${report.description}`,
      });
      setComparison(res);
      notify('success', 'Gemini before-and-after comparison complete. Human confirmation required.');
    } catch (err) {
      setCompareError(err instanceof Error ? err.message : 'Comparison failed.');
    } finally {
      setComparing(false);
    }
  };

  const handleSaveResolution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!afterPreview && !report.resolutionImageURL) {
      setCompareError('Please upload a follow-up photograph as resolution evidence.');
      return;
    }
    setSavingResolution(true);
    try {
      let finalUrl = afterLocalAsset || report.resolutionImageURL || '';
      if (!finalUrl && afterDataUrl) {
        if (isDemoMode) {
          finalUrl = afterDataUrl;
        } else {
          const uploaded = await uploadImageToServer(afterDataUrl);
          finalUrl = uploaded.url;
        }
      }
      await submitResolution(
        report.id,
        finalUrl,
        comparison ?? undefined,
        humanConfirmed,
        reviewerNote
      );
      if (guidedDemoActive && humanConfirmed) {
        setGuidedDemoStep(6, report.id);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not save resolution.');
    } finally {
      setSavingResolution(false);
    }
  };

  const handleConfirmDelete = async () => {
    await deleteReport(report.id);
    navigate('/map');
  };

  return (
    <AppShell
      title={`${ISSUE_CATEGORY_LABELS[report.category]}`}
      subtitle={report.locality}
      action={
        <div className="flex items-center gap-2">
          <Link
            to="/map"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#252C67] bg-white border border-[#D6DCEB] hover:border-[#4778E8] rounded-lg whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Map
          </Link>
          {canDelete && (
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#DC5B61] bg-white border border-[#DC5B61]/40 hover:bg-[#DC5B61]/5 rounded-lg whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              Delete
            </button>
          )}
          <button
            type="button"
            onClick={() => setAbuseOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#5A627A] bg-white border border-[#D6DCEB] hover:border-[#4778E8] rounded-lg whitespace-nowrap"
          >
            Flag Issue
          </button>
        </div>
      }
    >
      <div className="space-y-6">
        {report.isSynthetic && (
          <div className="p-3.5 rounded-xl bg-[#E8A43B]/15 border border-[#E8A43B]/35 text-xs font-semibold text-[#9A630D]">
            Demo data – not a verified real-world condition.
          </div>
        )}

        {abuseOpen && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSubmittingAbuse(true);
              try {
                await flagAbuse('report', report.id, abuseReason);
                setAbuseReason('');
                setAbuseOpen(false);
              } catch (err) {
                notify('error', err instanceof Error ? err.message : 'Unable to submit flag.');
              } finally {
                setSubmittingAbuse(false);
              }
            }}
            className="bg-white border border-[#E2E6F0] rounded-xl p-4 flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center"
          >
            <label htmlFor="abuse-reason" className="sr-only">
              Reason for flagging this report
            </label>
            <input
              id="abuse-reason"
              type="text"
              required
              minLength={5}
              maxLength={500}
              value={abuseReason}
              onChange={(e) => setAbuseReason(e.target.value)}
              placeholder="Describe spam, privacy concern (e.g. bystander face), or abuse..."
              className="flex-1 px-3 py-2 text-xs bg-white border border-[#D6DCEB] rounded-lg"
            />
            <button
              type="submit"
              disabled={submittingAbuse}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-[#252C67] rounded-lg disabled:opacity-50 whitespace-nowrap"
            >
              {submittingAbuse ? 'Sending...' : 'Submit Flag'}
            </button>
          </form>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 7 Columns: Evidence + Proof of Resolution + Comments */}
          <div className="lg:col-span-7 space-y-6">
            {/* Primary Evidence & Metadata */}
            <section className="bg-white border border-[#E2E6F0] rounded-xl overflow-hidden">
              <SafeImage
                src={report.imageURL}
                alt={`Original reported barrier at ${report.locality}`}
                className="w-full h-72 object-cover"
              />
              <div className="p-6 space-y-4">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5A627A]">
                  <span className="font-semibold text-[#171B2D] capitalize">
                    Status: {report.reportStatus.replace(/_/g, ' ')}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">
                    Verification: {report.verificationStatus.replace(/_/g, ' ')}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">{report.severity} severity</span>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">{report.temporaryOrPermanent}</span>
                </div>

                <p className="text-sm text-[#171B2D] leading-relaxed">{report.description}</p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-[#E2E6F0] text-xs text-[#5A627A]">
                  <div>
                    <span className="font-semibold text-[#171B2D]">Reported by:</span>{' '}
                    {report.reporterName}
                  </div>
                  <div>
                    <span className="font-semibold text-[#171B2D]">Coordinates:</span>{' '}
                    <span className="font-mono tabular-nums">
                      {report.latitude.toFixed(5)}, {report.longitude.toFixed(5)}
                    </span>
                  </div>
                  <div>
                    <span className="font-semibold text-[#171B2D]">Submitted:</span>{' '}
                    <span className="font-mono tabular-nums">
                      {new Date(report.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <div>
                    <span className="font-semibold text-[#171B2D]">Affected users:</span>{' '}
                    {report.affectedUsers.map((u) => AFFECTED_USER_LABELS[u] ?? u).join(', ')}
                  </div>
                </div>

                {report.aiAnalysis && (
                  <div className="pt-4 border-t border-[#E2E6F0] space-y-2.5">
                    <h2 className="text-xs font-bold text-[#2E5EC9]">
                      Gemini Multimodal Evidence Log ({report.aiAnalysis.model_used || 'gemini-4-hydrogen'})
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                      <div>
                        <div className="font-semibold text-[#171B2D] mb-1">Visible Evidence</div>
                        <ul className="list-disc pl-4 space-y-1 text-[#475069]">
                          {report.aiAnalysis.visible_evidence.map((item, i) => (
                            <li key={i}>{item}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <div className="font-semibold text-[#171B2D] mb-1">Stated Unknowns</div>
                        <ul className="list-disc pl-4 space-y-1 text-[#5A627A]">
                          {report.aiAnalysis.unknowns.map((item, i) => (
                            <li key={i}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* Proof of Resolution Module */}
            <section
              aria-labelledby="resolution-heading"
              className="bg-white border border-[#E2E6F0] rounded-xl p-6 space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 id="resolution-heading" className="text-base font-bold text-[#171B2D]">
                    Proof of Resolution (Before &amp; After Verification)
                  </h2>
                  <p className="text-xs text-[#5A627A] mt-0.5">
                    Upload a follow-up street photo to compare visible changes. Issues are never
                    auto-resolved by AI alone — explicit human confirmation is required.
                  </p>
                </div>
                {report.reportStatus === 'resolved' && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D7A65]">
                    <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                    Confirmed Resolved
                  </span>
                )}
              </div>

              {/* Before and After Side-by-Side */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="text-xs font-semibold text-[#5A627A] mb-1.5">
                    Before (Original Barrier)
                  </div>
                  <div className="rounded-lg overflow-hidden border border-[#E2E6F0]">
                    <SafeImage
                      src={report.imageURL}
                      alt="Before resolution street photo"
                      className="w-full h-44 object-cover"
                    />
                  </div>
                </div>
                <div>
                  <div className="text-xs font-semibold text-[#5A627A] mb-1.5">
                    After (Follow-Up Evidence)
                  </div>
                  {afterPreview || report.resolutionImageURL ? (
                    <div className="rounded-lg overflow-hidden border border-[#E2E6F0]">
                      <SafeImage
                        src={afterPreview || report.resolutionImageURL}
                        alt="After resolution follow-up street photo"
                        className="w-full h-44 object-cover"
                      />
                    </div>
                  ) : (
                    <div className="h-44 rounded-lg border-2 border-dashed border-[#D6DCEB] flex flex-col items-center justify-center p-4 text-center bg-[#FAFBFD]">
                      <Upload className="w-5 h-5 text-[#747B91] mb-1.5" aria-hidden="true" />
                      <span className="text-xs text-[#5A627A]">No follow-up photo uploaded yet</span>
                    </div>
                  )}
                </div>
              </div>

              {report.reportStatus !== 'resolved' && (
                <form onSubmit={handleSaveResolution} className="space-y-4 pt-2 border-t border-[#E2E6F0]">
                  <div className="flex flex-wrap items-center gap-3">
                    <label
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border rounded-lg ${
                        backendAvailable === false && !isDemoMode
                          ? 'text-[#747B91] bg-[#FAFBFD] border-[#E2E6F0] cursor-not-allowed'
                          : 'text-[#252C67] bg-white border-[#D6DCEB] hover:border-[#4778E8] cursor-pointer'
                      }`}
                    >
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      {backendAvailable === false && !isDemoMode
                        ? 'Upload Unavailable (Frontend Preview)'
                        : 'Upload After Photo'}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={backendAvailable === false && !isDemoMode}
                        onChange={handleAfterFileChange}
                        className="sr-only"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={handleLoadClearedSample}
                      className="px-3.5 py-2 text-xs font-semibold text-[#252C67] bg-[#EEF1F8] hover:bg-[#E1E6F3] rounded-lg"
                    >
                      Load Cleared Ramp Sample Photo
                    </button>
                    <button
                      type="button"
                      disabled={!afterDataUrl || comparing || backendAvailable === false}
                      onClick={handleRunComparison}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#4778E8] hover:bg-[#3566D6] rounded-lg disabled:opacity-50"
                    >
                      {comparing ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          Comparing with Gemini...
                        </>
                      ) : backendAvailable === false ? (
                        <>
                          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                          Gemini Unavailable (Frontend Preview)
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                          Compare Before &amp; After with Gemini
                        </>
                      )}
                    </button>
                  </div>

                  {backendAvailable === false ? (
                    <div
                      role="status"
                      className="p-3 rounded-lg bg-[#E8A43B]/15 border border-[#E8A43B]/35 text-xs text-[#9A630D]"
                    >
                      <strong>Frontend-only preview:</strong> Server image uploads and Gemini
                      before/after comparison are unavailable without the Express backend. Human
                      moderators can still inspect existing evidence directly.
                    </div>
                  ) : (
                    geminiAvailable === false && (
                      <div
                        role="status"
                        className="p-3 rounded-lg bg-[#EEF1F8] border border-[#D6DCEB] text-xs text-[#475069]"
                      >
                        <strong>Optional AI comparison offline:</strong>{' '}
                        <code>GEMINI_API_KEY</code> is not set. Reviewers can inspect
                        before-and-after photos directly without AI.
                      </div>
                    )
                  )}

                  {compareError && (
                    <div
                      role="alert"
                      className="p-3 rounded-lg bg-[#DC5B61]/10 border border-[#DC5B61]/30 text-xs text-[#96282D]"
                    >
                      {compareError}
                    </div>
                  )}

                  {comparison && (
                    <div className="p-4 rounded-lg bg-[#F7F8FC] border border-[#D6DCEB] space-y-2.5 text-xs">
                      <div className="font-bold text-[#252C67]">
                        Gemini Change Assessment — Outcome:{' '}
                        <span className="capitalize">
                          {comparison.recommended_review_outcome.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <p className="text-[#171B2D] leading-relaxed">{comparison.summary}</p>
                      <div>
                        <strong className="text-[#171B2D]">Visible Differences:</strong>
                        <ul className="list-disc pl-4 mt-1 space-y-0.5 text-[#475069]">
                          {comparison.visible_differences.map((d, i) => (
                            <li key={i}>{d}</li>
                          ))}
                        </ul>
                      </div>
                      {comparison.unknowns.length > 0 && (
                        <div>
                          <strong className="text-[#171B2D]">Remaining Unknowns:</strong>
                          <ul className="list-disc pl-4 mt-1 space-y-0.5 text-[#5A627A]">
                            {comparison.unknowns.map((u, i) => (
                              <li key={i}>{u}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}

                  <div>
                    <label htmlFor="reviewer-note" className="block text-xs font-semibold text-[#171B2D] mb-1">
                      Human Reviewer Notes
                    </label>
                    <input
                      id="reviewer-note"
                      type="text"
                      value={reviewerNote}
                      onChange={(e) => setReviewerNote(e.target.value)}
                      placeholder="e.g., Confirmed ramp throat and tactile tiles are clear on follow-up visit"
                      className="w-full px-3.5 py-2 text-sm bg-white border border-[#D6DCEB] rounded-lg"
                    />
                  </div>

                  {canConfirmResolution ? (
                    <label className="flex items-start gap-2.5 p-3 rounded-lg bg-[#32B89A]/10 border border-[#32B89A]/30 text-xs text-[#171B2D]">
                      <input
                        type="checkbox"
                        checked={humanConfirmed}
                        onChange={(e) => setHumanConfirmed(e.target.checked)}
                        className="mt-0.5 rounded border-[#32B89A]"
                      />
                      <span>
                        <strong>Moderator Resolution Confirmation:</strong> I have personally
                        inspected the before-and-after evidence and confirm this accessibility
                        barrier is resolved (updates linked route segment status).
                      </span>
                    </label>
                  ) : (
                    <div className="p-3 rounded-lg bg-[#EEF1F8] border border-[#D6DCEB] text-xs text-[#475069]">
                      Community members can attach follow-up photos and AI comparisons. Final
                      resolution confirmation requires a Community Moderator or Administrator.
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={savingResolution || (!afterPreview && !report.resolutionImageURL)}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#252C67] hover:bg-[#1C2252] rounded-lg disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                      {savingResolution
                        ? 'Saving...'
                        : humanConfirmed
                          ? 'Confirm Resolution & Update Route Graph'
                          : 'Attach Follow-Up Photo for Review'}
                    </button>
                  </div>
                </form>
              )}

              {report.reportStatus === 'resolved' && report.resolutionComparison && (
                <div className="p-4 rounded-lg bg-[#32B89A]/10 border border-[#32B89A]/30 text-xs space-y-1.5">
                  <div className="font-bold text-[#1D7A65]">Verified Resolution Summary</div>
                  <p className="text-[#171B2D]">{report.resolutionComparison.summary}</p>
                </div>
              )}
            </section>

            {/* Community Comments */}
            <section
              aria-labelledby="comments-heading"
              className="bg-white border border-[#E2E6F0] rounded-xl p-6 space-y-4"
            >
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[#2E5EC9]" aria-hidden="true" />
                <h2 id="comments-heading" className="text-base font-bold text-[#171B2D]">
                  Community Discussion ({reportComments.length})
                </h2>
              </div>

              {reportComments.length === 0 ? (
                <p className="text-xs text-[#5A627A]">
                  No community notes yet. Share workaround tips or on-site updates below.
                </p>
              ) : (
                <ul className="divide-y divide-[#E2E6F0]">
                  {reportComments.map((c) => (
                    <li key={c.id} className="py-3 first:pt-0">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#171B2D]">{c.authorName}</span>
                        <span className="font-mono text-[#5A627A] tabular-nums">
                          {new Date(c.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-sm text-[#475069] mt-1">{c.message}</p>
                    </li>
                  ))}
                </ul>
              )}

              <form onSubmit={handlePostComment} className="flex gap-2 pt-2">
                <label htmlFor="comment-input" className="sr-only">
                  Add a community comment
                </label>
                <input
                  id="comment-input"
                  type="text"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Share an on-site update or accessible detour..."
                  maxLength={1000}
                  className="flex-1 px-3.5 py-2 text-sm bg-white border border-[#D6DCEB] rounded-lg"
                />
                <button
                  type="submit"
                  disabled={postingComment || !commentText.trim()}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#252C67] hover:bg-[#1C2252] rounded-lg disabled:opacity-50 whitespace-nowrap"
                >
                  Post Comment
                </button>
              </form>
            </section>
          </div>

          {/* Right 5 Columns: Auditable History + Verifications */}
          <div className="lg:col-span-5 space-y-6">
            <section
              aria-labelledby="verifications-heading"
              className="bg-white border border-[#E2E6F0] rounded-xl p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 id="verifications-heading" className="text-base font-bold text-[#171B2D]">
                  Verification Records ({reportVerifications.length})
                </h2>
                <Link to="/verify" className="text-xs font-semibold text-[#2E5EC9] hover:underline">
                  Add Verification
                </Link>
              </div>

              {reportVerifications.length === 0 ? (
                <p className="text-xs text-[#5A627A]">
                  No community verification votes recorded yet. A single unverified submission is
                  never treated as definitive proof.
                </p>
              ) : (
                <ul className="divide-y divide-[#E2E6F0]">
                  {reportVerifications.map((v) => (
                    <li key={v.id} className="py-3 first:pt-0">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#171B2D]">
                          {v.reviewerName} ({v.reviewerRole})
                        </span>
                        <span className="font-semibold capitalize text-[#2E5EC9]">
                          {v.decision.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <p className="text-xs text-[#475069] mt-1">{v.explanation}</p>
                      <div className="font-mono text-[11px] text-[#747B91] mt-1 tabular-nums">
                        {new Date(v.createdAt).toLocaleString()}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section
              aria-labelledby="history-heading"
              className="bg-white border border-[#E2E6F0] rounded-xl p-6 space-y-4"
            >
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#2E5EC9]" aria-hidden="true" />
                <h2 id="history-heading" className="text-base font-bold text-[#171B2D]">
                  Segment &amp; Issue Timeline
                </h2>
              </div>

              {reportHistory.length === 0 ? (
                <p className="text-xs text-[#5A627A]">No history events recorded yet.</p>
              ) : (
                <ol className="space-y-4">
                  {reportHistory.map((h) => (
                    <li key={h.id} className="pb-3 border-b border-[#E2E6F0] last:border-b-0 last:pb-0">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#171B2D] capitalize">
                          {h.previousStatus.replace(/_/g, ' ')} → {h.newStatus.replace(/_/g, ' ')}
                        </span>
                        <span className="font-mono text-[#747B91] tabular-nums">
                          {new Date(h.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      {h.note && <p className="text-xs text-[#475069] mt-1">{h.note}</p>}
                      <div className="text-[11px] text-[#747B91] mt-1">
                        Updated by {h.updatedByName} · {new Date(h.createdAt).toLocaleDateString()}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {confirmDeleteOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm report deletion"
          className="fixed inset-0 z-50 bg-[#171B2D]/50 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-[#E2E6F0] rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-[#171B2D]">Delete this report?</h3>
            <p className="text-sm text-[#5A627A]">
              This permanently removes your report from the workspace. This action cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-[#475069] border border-[#D6DCEB] rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#DC5B61] hover:bg-[#B5373D] rounded-lg"
              >
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
};
