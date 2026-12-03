import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Map as MapIcon,
  PlayCircle,
  RotateCcw,
  Route,
  ShieldCheck,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { useRastIQ } from '../context/RastIQContext';

export const GuidedDemoPage: React.FC = () => {
  const {
    reports,
    guidedDemoActive,
    guidedDemoStep,
    guidedDemoReportId,
    startGuidedDemo,
    setGuidedDemoStep,
    resetDemoData,
    switchDemoRole,
    isDemoMode,
  } = useRastIQ();
  const navigate = useNavigate();

  const targetReport =
    reports.find((r) => r.id === guidedDemoReportId) ??
    reports.find((r) => r.id === 'rep_demo_fc_ramp') ??
    reports[0];

  const steps = [
    {
      num: 1,
      title: 'Inspect the Pune Wheelchair Trip (FC Road → Deccan)',
      detail:
        'Start by comparing routes from Fergusson College Main Gate to Deccan Gymkhana PMPML Hub using the Wheelchair User profile. Notice how RastIQ explains barriers and unknown segments transparently.',
      ctaLabel: 'Open Route Comparison',
      icon: Route,
      action: () => {
        if (!guidedDemoActive) startGuidedDemo();
        setGuidedDemoStep(1);
        navigate('/routes');
      },
    },
    {
      num: 2,
      title: 'Scan a Blocked Curb Ramp with Gemini AI',
      detail:
        'Open the AI Accessibility Scanner, click "Load Blocked Ramp (FC Road)", and run live server-side Gemini multimodal analysis to inspect visible evidence, severity, and explicit unknowns before publishing.',
      ctaLabel: 'Launch AI Scanner',
      icon: Camera,
      action: () => {
        if (!guidedDemoActive) startGuidedDemo();
        setGuidedDemoStep(2);
        navigate('/scanner');
      },
    },
    {
      num: 3,
      title: 'View the Barrier on the Living Accessibility Map',
      detail:
        'Verify that the submitted barrier immediately updates the FC Road pedestrian segment on the interactive map with a clear color+text legend and inspection drawer.',
      ctaLabel: 'Inspect Map Segment',
      icon: MapIcon,
      action: () => {
        setGuidedDemoStep(3);
        navigate('/map');
      },
    },
    {
      num: 4,
      title: 'Verify as a Community Moderator (Auditable Consensus)',
      detail:
        'Switch the demo role to Community Moderator and confirm the observation in the Verification Queue so it moves from "awaiting verification" to "verified" with a permanent history entry.',
      ctaLabel: 'Switch to Moderator & Verify',
      icon: CheckCircle2,
      action: () => {
        if (isDemoMode) switchDemoRole('moderator');
        setGuidedDemoStep(4);
        navigate('/verify');
      },
    },
    {
      num: 5,
      title: 'See Route Comparison Reroute Around the Barrier',
      detail:
        'Return to Route Comparison for FC Road → Deccan. Observe how the Wheelchair User profile recommends the verified JM Road corridor and explains why the shorter FC Road path is penalized.',
      ctaLabel: 'Check Rerouted Paths',
      icon: Route,
      action: () => {
        setGuidedDemoStep(5);
        navigate('/routes');
      },
    },
    {
      num: 6,
      title: 'Upload Cleared Ramp Photo for Proof of Resolution',
      detail:
        'Open the blocked ramp report detail page, load the "Cleared Ramp Sample Photo", run Gemini before-and-after comparison, check Human Reviewer Confirmation, and watch the segment return to Verified Suitable.',
      ctaLabel: targetReport ? 'Open Report & Resolve' : 'Open Reports',
      icon: ShieldCheck,
      action: () => {
        setGuidedDemoStep(6);
        navigate(targetReport ? `/reports/${targetReport.id}` : '/map');
      },
    },
  ];

  return (
    <AppShell
      title="Guided End-to-End Walkthrough"
      subtitle="Step-by-step live evaluation scenario set in Pune, Maharashtra (FC Road → Deccan Gymkhana)."
      action={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={resetDemoData}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#252C67] bg-white border border-[#D6DCEB] hover:border-[#4778E8] rounded-lg whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Reset Demo Scenario
          </button>
          <button
            type="button"
            onClick={() => {
              startGuidedDemo();
              navigate('/routes');
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#252C67] hover:bg-[#1C2252] rounded-lg whitespace-nowrap"
          >
            <PlayCircle className="w-4 h-4" aria-hidden="true" />
            Start Step 1
          </button>
        </div>
      }
    >
      <div className="space-y-6">
        <div className="bg-white border border-[#E2E6F0] rounded-xl p-5 text-sm text-[#475069] leading-relaxed">
          <strong className="text-[#171B2D]">Transparent Demo Notice:</strong> Every seeded segment
          and street observation in this walkthrough is synthetic demonstration data clearly
          labelled <span className="font-medium text-[#9A630D]">&ldquo;Demo data – not a verified real-world condition&rdquo;</span>.
          All database mutations, Gemini multimodal image analyses, verification audit logs, and
          graph route calculations execute live.
        </div>

        <ol className="space-y-4">
          {steps.map((step) => {
            const Icon = step.icon;
            const isCompleted = guidedDemoStep > step.num;
            const isCurrent = guidedDemoStep === step.num;
            return (
              <li
                key={step.num}
                className={`bg-white rounded-xl border p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                  isCurrent ? 'border-[#4778E8]' : 'border-[#E2E6F0]'
                }`}
              >
                <div className="flex items-start gap-4">
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 font-mono text-sm font-bold ${
                      isCompleted
                        ? 'bg-[#32B89A]/15 text-[#1D7A65]'
                        : isCurrent
                          ? 'bg-[#252C67] text-white'
                          : 'bg-[#EEF1F8] text-[#252C67]'
                    }`}
                  >
                    {step.num}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <Icon className="w-4 h-4 text-[#2E5EC9]" aria-hidden="true" />
                      <h2 className="text-base font-bold text-[#171B2D]">{step.title}</h2>
                    </div>
                    <p className="text-sm text-[#5A627A] mt-1 leading-relaxed max-w-2xl">
                      {step.detail}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={step.action}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#252C67] hover:bg-[#1C2252] rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  {step.ctaLabel}
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ol>

        <div className="bg-white border border-[#E2E6F0] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs text-[#5A627A]">
            Want to inspect real database-driven charts and role governance?
          </div>
          <Link
            to="/admin"
            onClick={() => {
              if (isDemoMode) switchDemoRole('admin');
            }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2E5EC9] hover:underline"
          >
            Open Admin Console (Demo Admin Role) <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </AppShell>
  );
};
