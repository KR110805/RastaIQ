import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  MapPin,
  PlayCircle,
  Route,
  ShieldCheck,
  X,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { SafeImage } from '../components/SafeImage';
import { useRastIQ } from '../context/RastIQContext';
import { DEMO_IMAGES } from '../domain/seedData';

type LegalModalType = 'about' | 'privacy' | 'accessibility' | 'terms' | 'contact' | null;

export const LandingPage: React.FC = () => {
  const { reports, routeSegments, startGuidedDemo, enterDemoMode, isDemoMode } = useRastIQ();
  const navigate = useNavigate();
  const [legalModal, setLegalModal] = useState<LegalModalType>(null);

  const metrics = useMemo(() => {
    const totalReports = reports.length;
    const verifiedReports = reports.filter((r) => r.verificationStatus === 'verified').length;
    const resolvedReports = reports.filter((r) => r.reportStatus === 'resolved').length;
    const totalSegments = routeSegments.length;
    const hasSynthetic =
      reports.some((r) => r.isSynthetic) || routeSegments.some((s) => s.isSynthetic);
    return { totalReports, verifiedReports, resolvedReports, totalSegments, hasSynthetic };
  }, [reports, routeSegments]);

  const handleLaunchDemo = () => {
    startGuidedDemo();
    navigate('/demo');
  };

  const handleExploreMap = () => {
    if (!isDemoMode) {
      enterDemoMode('user');
    }
    navigate('/map');
  };

  return (
    <div className="min-h-screen bg-[#F7F8FC] text-[#171B2D] flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-[#E2E6F0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <Link to="/" aria-label="RastIQ Home" className="shrink-0">
            <BrandLogo />
          </Link>

          <nav
            aria-label="Primary landing navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#475069]"
          >
            <a
              href="#how-it-works"
              className="hover:text-[#171B2D] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              How It Works
            </a>
            <a
              href="#capabilities"
              className="hover:text-[#171B2D] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Capabilities
            </a>
            <Link
              to="/map"
              className="hover:text-[#171B2D] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Accessibility Map
            </Link>
            <Link
              to="/demo"
              className="hover:text-[#171B2D] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Guided Demo
            </Link>
          </nav>

          <div className="shrink-0">
            <Link
              to="/dashboard"
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#252C67] hover:bg-[#1C2252] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Open Workspace
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Section */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-16 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-medium text-[#2E5EC9] tracking-wide mb-4">
                Pune, Maharashtra · Living Accessibility Intelligence
              </p>
              <h1
                className="font-display font-extrabold text-[#171B2D] tracking-tight leading-[1.08]"
                style={{ fontSize: 'clamp(2.35rem, 4.2vw, 3.65rem)' }}
              >
                Your city. Your route. Your freedom.
              </h1>
              <p className="mt-5 text-base sm:text-lg text-[#5A627A] leading-relaxed max-w-xl">
                Know whether your journey is accessible before you leave. RastIQ combines AI,
                real-world evidence and community intelligence to make urban mobility more
                inclusive.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <button
                  type="button"
                  onClick={handleExploreMap}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#252C67] hover:bg-[#1C2252] rounded-lg transition-colors whitespace-nowrap"
                >
                  Explore Accessibility Map
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <Link
                  to="/scanner"
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-[#252C67] bg-white border border-[#D6DCEB] hover:border-[#4778E8] rounded-lg transition-colors whitespace-nowrap"
                >
                  Report an Accessibility Issue
                </Link>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#5A627A]">
                <button
                  type="button"
                  onClick={handleLaunchDemo}
                  className="inline-flex items-center gap-1.5 text-[#2E5EC9] font-semibold hover:underline"
                >
                  <PlayCircle className="w-4 h-4" aria-hidden="true" />
                  Run Interactive Guided Demo (FC Road → Deccan)
                </button>
                <span aria-hidden="true">·</span>
                <Link to="/auth" className="hover:text-[#171B2D] underline-offset-2 hover:underline">
                  Sign in with Firebase
                </Link>
              </div>
            </div>

            {/* Dominant Hero Visual with Measured Scrim & Live Corridor Overlay */}
            <div className="lg:col-span-6 relative rounded-xl overflow-hidden border border-[#E2E6F0] bg-white min-h-[340px] lg:min-h-[440px]">
              <SafeImage
                src={DEMO_IMAGES.hero}
                alt="Accessible wide pedestrian walkway with yellow tactile paving and wheelchair curb ramp in Pune"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#171B2D]/90 via-[#171B2D]/30 to-transparent" />

              {/* Overlaid Pedestrian Segment Graph Card */}
              <div className="absolute bottom-0 left-0 right-0 p-6 text-white">
                <div className="text-xs text-white/80 mb-1.5">
                  Living Accessibility Graph · FC Road to Deccan Corridor
                  {metrics.hasSynthetic ? ' · Demonstration Data' : ''}
                </div>
                <p className="text-sm sm:text-base font-semibold leading-snug max-w-lg">
                  Segment-level visibility distinguishes verified ramps, temporary obstructions,
                  and unmapped sidewalks — never assuming unknown streets are accessible.
                </p>
                <div className="mt-4 pt-3 border-t border-white/20 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs font-mono tabular-nums text-white/90">
                  <span>{metrics.totalSegments} mapped segments</span>
                  <span aria-hidden="true">·</span>
                  <span>{metrics.totalReports} observations</span>
                  <span aria-hidden="true">·</span>
                  <span>{metrics.resolvedReports} resolved with proof</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How RastIQ Works */}
        <section id="how-it-works" className="bg-white border-y border-[#E2E6F0] py-16 lg:py-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl mb-12">
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#171B2D] tracking-tight">
                How RastIQ Works
              </h2>
              <p className="mt-2.5 text-base text-[#5A627A]">
                Every street condition moves through an honest, human-verified evidence pipeline
                before shaping route recommendations.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
              {[
                {
                  num: '01.',
                  title: 'Capture a street condition',
                  body: 'Photograph a blocked curb ramp, broken footpath, or missing crossing and attach its exact pedestrian segment location.',
                },
                {
                  num: '02.',
                  title: 'Let Gemini analyse the observation',
                  body: 'Server-side Gemini multimodal vision extracts visible evidence, severity, affected profiles, and explicit unknowns.',
                },
                {
                  num: '03.',
                  title: 'Verify with the community',
                  body: 'Local pedestrians and moderators corroborate or dispute reports through an auditable verification timeline.',
                },
                {
                  num: '04.',
                  title: 'Discover better-informed routes',
                  body: 'Compare personalized Pune corridors based on real barriers, verification coverage, and observation freshness.',
                },
              ].map((step) => (
                <div key={step.num} className="pt-4 border-t border-[#E2E6F0]">
                  <div className="font-mono text-sm font-semibold text-[#2E5EC9] mb-2">
                    {step.num}
                  </div>
                  <h3 className="text-base font-bold text-[#171B2D] mb-2">{step.title}</h3>
                  <p className="text-sm text-[#5A627A] leading-relaxed">{step.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Core Capabilities — Asymmetric Bento Layout */}
        <section id="capabilities" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-20">
          <div className="max-w-2xl mb-12">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#171B2D] tracking-tight">
              Built for real-world street uncertainty
            </h2>
            <p className="mt-2.5 text-base text-[#5A627A]">
              Accessible destinations mean little when the last 200 meters of footpath are impassable.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Marquee Feature spanning 2 columns */}
            <div className="lg:col-span-2 bg-white border border-[#E2E6F0] rounded-xl p-7 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-[#2E5EC9] mb-3">
                  <MapPin className="w-4 h-4" aria-hidden="true" />
                  <span>Core Architecture</span>
                </div>
                <h3 className="text-xl font-bold text-[#171B2D]">
                  Living Accessibility Graph
                </h3>
                <p className="mt-2 text-sm text-[#5A627A] leading-relaxed max-w-2xl">
                  Rather than labelling whole roads passable or impassable, RastIQ models individual
                  pedestrian segments with ramp status, surface quality, measured passage width,
                  temporal freshness windows, and linked photo evidence. Unknown segments always
                  stay visibly marked unknown.
                </p>
              </div>
              <div className="mt-6 pt-5 border-t border-[#E2E6F0] flex flex-wrap items-center justify-between gap-4">
                <div className="text-xs text-[#5A627A] flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-semibold text-[#1D7A65]">Verified suitable</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-[#B5373D]">Reported barrier</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-[#9A630D]">Temp. obstructed</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-[#52586B]">Unknown</span>
                </div>
                <Link
                  to="/map"
                  className="text-sm font-semibold text-[#252C67] hover:text-[#2E5EC9] inline-flex items-center gap-1 whitespace-nowrap"
                >
                  Inspect Pune Graph <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <div className="bg-white border border-[#E2E6F0] rounded-xl p-7 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-[#2E5EC9] mb-3">
                  <Camera className="w-4 h-4" aria-hidden="true" />
                  <span>Multimodal Vision</span>
                </div>
                <h3 className="text-xl font-bold text-[#171B2D]">AI Accessibility Scanner</h3>
                <p className="mt-2 text-sm text-[#5A627A] leading-relaxed">
                  Gemini inspects uploaded street photos for blocked ramps, steps, or cracked
                  paving, separating visible evidence from unmeasurable unknowns.
                </p>
              </div>
              <Link
                to="/scanner"
                className="mt-6 text-sm font-semibold text-[#252C67] hover:text-[#2E5EC9] inline-flex items-center gap-1"
              >
                Open AI Scanner <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="bg-white border border-[#E2E6F0] rounded-xl p-7 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-[#2E5EC9] mb-3">
                  <Route className="w-4 h-4" aria-hidden="true" />
                  <span>Mobility Profiles</span>
                </div>
                <h3 className="text-xl font-bold text-[#171B2D]">
                  Personalized Route Intelligence
                </h3>
                <p className="mt-2 text-sm text-[#5A627A] leading-relaxed">
                  Compare candidate routes for wheelchair, limited mobility, elderly, or general
                  pedestrians with transparent barrier explanations instead of opaque scores.
                </p>
              </div>
              <Link
                to="/routes"
                className="mt-6 text-sm font-semibold text-[#252C67] hover:text-[#2E5EC9] inline-flex items-center gap-1"
              >
                Compare Routes <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="bg-white border border-[#E2E6F0] rounded-xl p-7 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-[#2E5EC9] mb-3">
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>Auditable Consensus</span>
                </div>
                <h3 className="text-xl font-bold text-[#171B2D]">Community Verification</h3>
                <p className="mt-2 text-sm text-[#5A627A] leading-relaxed">
                  Single votes never count as definitive proof. Multiple confirmations or moderator
                  review govern every status transition with a permanent audit log.
                </p>
              </div>
              <Link
                to="/verify"
                className="mt-6 text-sm font-semibold text-[#252C67] hover:text-[#2E5EC9] inline-flex items-center gap-1"
              >
                Review Queue <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="bg-white border border-[#E2E6F0] rounded-xl p-7 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-[#1D7A65] mb-3">
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  <span>Before &amp; After Evidence</span>
                </div>
                <h3 className="text-xl font-bold text-[#171B2D]">Proof of Resolution</h3>
                <p className="mt-2 text-sm text-[#5A627A] leading-relaxed">
                  Upload follow-up street photos so Gemini summarizes visible changes side by side,
                  requiring explicit human confirmation before marking barriers resolved.
                </p>
              </div>
              <Link
                to="/demo"
                className="mt-6 text-sm font-semibold text-[#252C67] hover:text-[#2E5EC9] inline-flex items-center gap-1"
              >
                Try End-to-End Flow <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>

        {/* Honest Database Impact Metrics */}
        <section className="bg-white border-t border-[#E2E6F0] py-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
              <div>
                <h2 className="font-display text-2xl font-bold text-[#171B2D]">
                  Live Workspace Records
                </h2>
                <p className="text-sm text-[#5A627A] mt-1">
                  Every number below is calculated directly from stored records — zero fabricated
                  adoption statistics.
                </p>
              </div>
              {metrics.hasSynthetic && (
                <p className="text-xs font-medium text-[#9A630D] bg-[#E8A43B]/15 px-3 py-1.5 rounded-md">
                  Demonstration Data — Synthetic Pune records shown for evaluation
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 border-t border-[#E2E6F0] pt-8">
              <div>
                <div className="font-mono text-3xl sm:text-4xl font-bold text-[#252C67] tabular-nums">
                  {metrics.totalSegments}
                </div>
                <div className="text-sm text-[#5A627A] mt-1">Pedestrian Route Segments</div>
              </div>
              <div>
                <div className="font-mono text-3xl sm:text-4xl font-bold text-[#171B2D] tabular-nums">
                  {metrics.totalReports}
                </div>
                <div className="text-sm text-[#5A627A] mt-1">Stored Observations</div>
              </div>
              <div>
                <div className="font-mono text-3xl sm:text-4xl font-bold text-[#2E5EC9] tabular-nums">
                  {metrics.verifiedReports}
                </div>
                <div className="text-sm text-[#5A627A] mt-1">Community Verified Barriers</div>
              </div>
              <div>
                <div className="font-mono text-3xl sm:text-4xl font-bold text-[#1D7A65] tabular-nums">
                  {metrics.resolvedReports}
                </div>
                <div className="text-sm text-[#5A627A] mt-1">Resolved with Photo Proof</div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="bg-[#171B2D] text-white/80 py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <BrandLogo inverted />
            <p className="text-xs text-white/60 mt-2 max-w-md">
              Know Before You Go. Civic accessibility intelligence focused on Pune, Maharashtra.
            </p>
          </div>
          <nav aria-label="Footer links" className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
            <button
              type="button"
              onClick={() => setLegalModal('about')}
              className="hover:text-white transition-colors"
            >
              About RastIQ
            </button>
            <button
              type="button"
              onClick={() => setLegalModal('privacy')}
              className="hover:text-white transition-colors"
            >
              Privacy
            </button>
            <button
              type="button"
              onClick={() => setLegalModal('accessibility')}
              className="hover:text-white transition-colors"
            >
              Accessibility
            </button>
            <button
              type="button"
              onClick={() => setLegalModal('contact')}
              className="hover:text-white transition-colors"
            >
              Contact
            </button>
            <a
              href="https://github.com"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-white transition-colors"
            >
              GitHub
            </a>
            <button
              type="button"
              onClick={() => setLegalModal('terms')}
              className="hover:text-white transition-colors"
            >
              Terms of Use
            </button>
          </nav>
        </div>
      </footer>

      {/* Footer Information Dialog */}
      {legalModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${legalModal} details`}
          className="fixed inset-0 z-50 bg-[#171B2D]/50 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-[#E2E6F0] rounded-xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#171B2D] capitalize">
                {legalModal === 'about'
                  ? 'About RastIQ'
                  : legalModal === 'terms'
                    ? 'Terms of Use'
                    : legalModal === 'accessibility'
                      ? 'Accessibility Commitment'
                      : legalModal === 'privacy'
                        ? 'Privacy & Location Ethics'
                        : 'Contact RastIQ'}
              </h3>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                aria-label="Close dialog"
                className="p-1.5 text-[#5A627A] hover:text-[#171B2D] rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="text-sm text-[#5A627A] leading-relaxed space-y-3">
              {legalModal === 'about' && (
                <p>
                  RastIQ is a civic urban mobility platform designed to help wheelchair users,
                  elderly pedestrians, caregivers, and urban planners evaluate street-segment
                  accessibility before leaving home.
                </p>
              )}
              {legalModal === 'privacy' && (
                <p>
                  Email addresses and private profile preferences are isolated from public
                  contributor records. Device geolocation is strictly opt-in, AI analysis never
                  identifies people in street photographs, and users can delete their own reports
                  from Profile &amp; Settings.
                </p>
              )}
              {legalModal === 'accessibility' && (
                <p>
                  RastIQ is built with semantic HTML landmarks, visible keyboard focus rings,
                  WCAG AA color contrast, non-color-only state indicators, and reduced-motion
                  support.
                </p>
              )}
              {legalModal === 'contact' && (
                <p>
                  For Pune civic accessibility partnerships, municipal data sharing, or community
                  moderation onboarding, reach out via your workspace administrator or GitHub
                  issue tracker.
                </p>
              )}
              {legalModal === 'terms' && (
                <p>
                  RastIQ provides community-sourced and AI-assisted observations for informational
                  route planning only. Unknown segments are never guaranteed accessible, and users
                  should always exercise judgment on site. Map features powered by Google Maps
                  Platform are subject to the Google Maps End User Additional Terms of Service.
                </p>
              )}
            </div>
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="px-4 py-2 text-sm font-semibold text-white bg-[#252C67] rounded-lg hover:bg-[#1C2252]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
