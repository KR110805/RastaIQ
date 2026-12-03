import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  LocateFixed,
  Send,
  Upload,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { AccessibilityMapCanvas } from '../components/AccessibilityMapCanvas';
import { SafeImage } from '../components/SafeImage';
import { useRastIQ } from '../context/RastIQContext';
import {
  fetchHealthStatus,
  fetchImageUrlAsDataUrl,
  readFileAsDataUrl,
  uploadImageToServer,
} from '../services/api';
import { detectPotentialDuplicates, findNearestSegment } from '../domain/accessibilityGraph';
import { DEMO_IMAGES } from '../domain/seedData';
import {
  AFFECTED_USER_LABELS,
  ISSUE_CATEGORY_LABELS,
  type IssueCategory,
  type SeverityLevel,
} from '../types/rastiq';

export const ScannerPage: React.FC = () => {
  const {
    reports,
    routeSegments,
    createReport,
    isDemoMode,
    guidedDemoActive,
    setGuidedDemoStep,
    notify,
  } = useRastIQ();
  const navigate = useNavigate();

  // Image state
  const [imagePreview, setImagePreview] = useState<string>('');
  const [imageDataUrl, setImageDataUrl] = useState<string>('');
  const [usingLocalAssetUrl, setUsingLocalAssetUrl] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Location & segment state
  const [selectedSegmentId, setSelectedSegmentId] = useState<string>('seg_fc_goodluck');
  const [locality, setLocality] = useState<string>(
    'Fergusson College Road (West Footpath), Shivajinagar, Pune'
  );
  const [coords, setCoords] = useState<{ lat: number; lng: number }>({
    lat: 18.5201,
    lng: 73.8416,
  });
  const [userNote, setUserNote] = useState<string>('');

  // Backend availability state
  const [backendAvailable, setBackendAvailable] = useState<boolean | null>(null);

  useEffect(() => {
    void fetchHealthStatus().then((h) => {
      setBackendAvailable(Boolean(h));
    });
  }, []);

  // Editable report form fields
  const [category, setCategory] = useState<IssueCategory>('blocked_ramp');
  const [severity, setSeverity] = useState<SeverityLevel>('high');
  const [temporaryOrPermanent, setTemporaryOrPermanent] = useState<'temporary' | 'permanent'>(
    'temporary'
  );
  const [description, setDescription] = useState<string>('');
  const [affectedUsers, setAffectedUsers] = useState<string[]>([
    'wheelchair_users',
    'limited_mobility',
  ]);
  const [submitting, setSubmitting] = useState(false);

  const duplicateSuggestions = useMemo(() => {
    return detectPotentialDuplicates(
      {
        latitude: coords.lat,
        longitude: coords.lng,
        category,
      },
      reports
    );
  }, [coords, category, reports]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);

    try {
      const dataUrl = await readFileAsDataUrl(file);
      setImagePreview(dataUrl);
      setImageDataUrl(dataUrl);
      setUsingLocalAssetUrl(null);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Invalid file upload.');
    }
  };

  const handleLoadSamplePhoto = async (
    sampleUrl: string,
    defaultSegmentId: string,
    defaultLocality: string,
    defaultCoords: { lat: number; lng: number },
    presetCategory: IssueCategory,
    presetSeverity: SeverityLevel,
    presetDuration: 'temporary' | 'permanent',
    presetDescription: string
  ) => {
    setUploadError(null);
    setImagePreview(sampleUrl);
    setUsingLocalAssetUrl(sampleUrl);
    setSelectedSegmentId(defaultSegmentId);
    setLocality(defaultLocality);
    setCoords(defaultCoords);
    setCategory(presetCategory);
    setSeverity(presetSeverity);
    setTemporaryOrPermanent(presetDuration);
    if (!description.trim()) {
      setDescription(presetDescription);
    }
    try {
      const dataUrl = await fetchImageUrlAsDataUrl(sampleUrl);
      setImageDataUrl(dataUrl);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Could not load sample photo.');
    }
  };

  const handleSelectSegment = (segId: string) => {
    setSelectedSegmentId(segId);
    const seg = routeSegments.find((s) => s.id === segId);
    if (seg) {
      setLocality(`${seg.streetName}, ${seg.locality}, Pune`);
      setCoords({
        lat: Number(((seg.startLatitude + seg.endLatitude) / 2).toFixed(5)),
        lng: Number(((seg.startLongitude + seg.endLongitude) / 2).toFixed(5)),
      });
    }
  };

  const handleCoordsUpdate = (nextCoords: { lat: number; lng: number }) => {
    setCoords(nextCoords);
    const snapped = findNearestSegment(nextCoords.lat, nextCoords.lng, routeSegments, 45);
    if (snapped) {
      setSelectedSegmentId(snapped.segment.id);
      setLocality(`${snapped.segment.streetName}, ${snapped.segment.locality}, Pune`);
      notify(
        'info',
        `Matched nearest segment (${snapped.segment.streetName}, ~${snapped.distanceMeters}m away).`
      );
    } else {
      setSelectedSegmentId('');
      notify(
        'info',
        'No mapped segment within 45m — report will be saved as an unlinked street point.'
      );
    }
  };

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      notify('warning', 'Browser geolocation unavailable. Select a Pune segment or click the map.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        handleCoordsUpdate({
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        });
      },
      () => {
        notify('warning', 'Location permission denied. Click on the map to set coordinates.');
      }
    );
  };

  const toggleAffectedUser = (key: string) => {
    setAffectedUsers((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!locality.trim()) {
      notify('error', 'Please enter a street or locality name.');
      return;
    }
    if (!description.trim() || description.trim().length < 8) {
      notify('error', 'Please provide a clear description (at least 8 characters).');
      return;
    }

    setSubmitting(true);
    try {
      let finalImageUrl = usingLocalAssetUrl ?? undefined;
      if (!finalImageUrl && imageDataUrl) {
        if (isDemoMode) {
          finalImageUrl = imageDataUrl;
        } else {
          const uploaded = await uploadImageToServer(imageDataUrl);
          finalImageUrl = uploaded.url;
        }
      }

      const enrichedDescription = userNote.trim()
        ? `${description.trim()} (Note: ${userNote.trim()})`
        : description.trim();

      const created = await createReport({
        locality: locality.trim(),
        category,
        description: enrichedDescription,
        latitude: coords.lat,
        longitude: coords.lng,
        imageURL: finalImageUrl,
        severity,
        temporaryOrPermanent,
        affectedUsers: affectedUsers.length > 0 ? affectedUsers : ['wheelchair_users'],
        segmentId: selectedSegmentId || undefined,
        isSynthetic: Boolean(isDemoMode || usingLocalAssetUrl),
      });

      if (guidedDemoActive) {
        setGuidedDemoStep(3, created.id);
      }

      navigate(`/reports/${created.id}`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell
      title="Community Issue Reporter"
      subtitle="Upload a street evidence photograph, pin the exact route segment location, and publish to the Living Accessibility Graph."
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Photo Capture + Location Selection */}
        <div className="lg:col-span-6 space-y-6">
          <section className="bg-white border border-[#E2E6F0] rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-[#171B2D]">
              1. Capture or Upload Street Evidence
            </h2>
            <p className="text-xs text-[#5A627A]">
              Accepted formats: JPEG, PNG, WebP up to 5 MB. EXIF GPS/device metadata is stripped on
              upload. Do not include identifiable close-ups of bystanders.
            </p>

            <label
              htmlFor="scanner-file-input"
              className={`flex flex-col items-center justify-center border-2 border-dashed rounded-xl p-6 text-center transition-colors bg-[#FAFBFD] ${
                backendAvailable === false && !isDemoMode
                  ? 'border-[#E2E6F0] opacity-60 cursor-not-allowed'
                  : 'border-[#D6DCEB] hover:border-[#4778E8] cursor-pointer'
              }`}
            >
              <Upload className="w-6 h-6 text-[#2E5EC9] mb-2" aria-hidden="true" />
              <span className="text-sm font-semibold text-[#171B2D]">
                {backendAvailable === false && !isDemoMode
                  ? 'Server image upload unavailable in frontend-only preview'
                  : 'Click to choose a photograph or use mobile camera'}
              </span>
              <span className="text-xs text-[#5A627A] mt-1">
                {backendAvailable === false && !isDemoMode
                  ? 'Use sample photos below or submit a text-only observation'
                  : 'JPEG, PNG, or WebP · max 5 MB'}
              </span>
              <input
                id="scanner-file-input"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                disabled={backendAvailable === false && !isDemoMode}
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>

            {/* Quick Sample Photos for Community Testing */}
            <div className="pt-2">
              <div className="text-xs font-semibold text-[#5A627A] mb-2">
                Or test with a synthetic Pune street photograph:
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void handleLoadSamplePhoto(
                      DEMO_IMAGES.blockedRamp,
                      'seg_fc_goodluck',
                      'FC Road West Footpath (Near Goodluck Chowk), Pune',
                      { lat: 18.5204, lng: 73.8417 },
                      'blocked_ramp',
                      'high',
                      'temporary',
                      'Curb ramp apron blocked by parked two-wheelers, preventing step-free wheelchair entry.'
                    )
                  }
                  className="px-3 py-1.5 text-xs font-medium text-[#252C67] bg-[#EEF1F8] hover:bg-[#E1E6F3] rounded-md transition-colors"
                >
                  Load Blocked Ramp (FC Road)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleLoadSamplePhoto(
                      DEMO_IMAGES.unevenFootpath,
                      'seg_fc_bhandarkar',
                      'Tukaram Paduka Link Footpath, Deccan, Pune',
                      { lat: 18.5194, lng: 73.8391 },
                      'broken_footpath',
                      'medium',
                      'permanent',
                      'Cracked paving slabs and missing tactile continuity along footpath edge.'
                    )
                  }
                  className="px-3 py-1.5 text-xs font-medium text-[#252C67] bg-[#EEF1F8] hover:bg-[#E1E6F3] rounded-md transition-colors"
                >
                  Load Broken Footpath (Deccan)
                </button>
              </div>
            </div>

            {uploadError && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-[#DC5B61]/10 border border-[#DC5B61]/30 text-xs text-[#96282D]"
              >
                {uploadError}
              </div>
            )}

            {imagePreview && (
              <div className="rounded-lg overflow-hidden border border-[#E2E6F0]">
                <SafeImage
                  src={imagePreview}
                  alt="Uploaded street condition preview"
                  className="w-full h-56 object-cover"
                />
              </div>
            )}

            <div>
              <label htmlFor="scanner-note" className="block text-xs font-semibold text-[#171B2D] mb-1">
                Optional Landmark or Field Note
              </label>
              <input
                id="scanner-note"
                type="text"
                value={userNote}
                onChange={(e) => setUserNote(e.target.value)}
                placeholder="e.g., Curb ramp outside café entrance blocked by parked scooter"
                maxLength={400}
                className="w-full px-3.5 py-2 text-sm bg-white border border-[#D6DCEB] rounded-lg"
              />
            </div>

            {backendAvailable === false ? (
              <div
                role="status"
                className="p-3 rounded-lg bg-[#E8A43B]/15 border border-[#E8A43B]/35 text-xs text-[#9A630D]"
              >
                <strong>Frontend-only preview mode:</strong> Persistent server image uploads are
                unavailable without a running backend. Community reporting, duplicate detection,
                and map pinning remain active.
              </div>
            ) : (
              backendAvailable === true && (
                <div
                  role="status"
                  className="p-3 rounded-lg bg-[#EEF1F8] border border-[#D6DCEB] text-xs text-[#475069]"
                >
                  <strong>Community reporting ready:</strong> Uploaded photos are sanitized (EXIF
                  GPS/device metadata stripped) and stored securely upon submission.
                </div>
              )
            )}
          </section>

          {/* Location & Segment Picker */}
          <section className="bg-white border border-[#E2E6F0] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#171B2D]">
                2. Pin Location &amp; Route Segment
              </h2>
              <button
                type="button"
                onClick={handleUseGps}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2E5EC9] hover:underline"
              >
                <LocateFixed className="w-3.5 h-3.5" aria-hidden="true" />
                Use My GPS
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="scanner-segment" className="block text-xs font-semibold text-[#171B2D] mb-1">
                  Linked Graph Segment
                </label>
                <select
                  id="scanner-segment"
                  value={selectedSegmentId}
                  onChange={(e) => handleSelectSegment(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D6DCEB] rounded-lg"
                >
                  <option value="">Unlinked street point</option>
                  {routeSegments.map((seg) => (
                    <option key={seg.id} value={seg.id}>
                      {seg.streetName} ({seg.locality})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="scanner-locality" className="block text-xs font-semibold text-[#171B2D] mb-1">
                  Street / Locality Name
                </label>
                <input
                  id="scanner-locality"
                  type="text"
                  required
                  value={locality}
                  onChange={(e) => setLocality(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D6DCEB] rounded-lg"
                />
              </div>
            </div>

            <div className="text-xs font-mono tabular-nums text-[#5A627A]">
              Selected coordinates: {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)} (click map
              below to adjust pin)
            </div>

            <AccessibilityMapCanvas
              segments={routeSegments}
              reports={reports}
              pickMode
              pickedCoords={coords}
              onPickCoords={handleCoordsUpdate}
              center={coords}
              zoom={16}
              heightClass="h-[240px]"
            />
          </section>
        </div>

        {/* Right Column: Duplicate Check + Review Form */}
        <div className="lg:col-span-6 space-y-6">

          {/* Duplicate Detection Warning */}
          {duplicateSuggestions.length > 0 && (
            <div
              role="status"
              className="bg-white border border-[#E8A43B] rounded-xl p-4 space-y-2"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-[#9A630D]">
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                Possible Duplicate Observation Nearby
              </div>
              <p className="text-xs text-[#5A627A]">
                An open report with the same category exists within 75 meters. Rather than
                auto-merging, you can review and corroborate it instead of filing a duplicate:
              </p>
              <ul className="space-y-1.5">
                {duplicateSuggestions.map((dup) => (
                  <li
                    key={dup.report.id}
                    className="flex items-center justify-between gap-2 text-xs bg-[#FAFBFD] p-2.5 rounded-md border border-[#E2E6F0]"
                  >
                    <span className="truncate font-medium text-[#171B2D]">
                      {dup.report.locality} ({dup.distanceMeters}m away · {dup.ageHours}h old)
                    </span>
                    <Link
                      to={`/reports/${dup.report.id}`}
                      className="font-semibold text-[#2E5EC9] hover:underline whitespace-nowrap"
                    >
                      Inspect Existing
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Review & Submit Form */}
          <form
            onSubmit={handleSubmitReport}
            className="bg-white border border-[#E2E6F0] rounded-xl p-6 space-y-4"
          >
            <h2 className="text-base font-bold text-[#171B2D]">
              3. Review, Edit &amp; Publish Report
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="report-category" className="block text-xs font-semibold text-[#171B2D] mb-1">
                  Issue Category
                </label>
                <select
                  id="report-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as IssueCategory)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D6DCEB] rounded-lg"
                >
                  {(Object.keys(ISSUE_CATEGORY_LABELS) as IssueCategory[]).map((cat) => (
                    <option key={cat} value={cat}>
                      {ISSUE_CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="report-severity" className="block text-xs font-semibold text-[#171B2D] mb-1">
                  Severity Level
                </label>
                <select
                  id="report-severity"
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value as SeverityLevel)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D6DCEB] rounded-lg"
                >
                  <option value="low">Low — Minor inconvenience</option>
                  <option value="medium">Medium — Difficult passage</option>
                  <option value="high">High — Blocks mobility aids</option>
                  <option value="critical">Critical — Impassable / unsafe</option>
                </select>
              </div>
            </div>

            <div>
              <span className="block text-xs font-semibold text-[#171B2D] mb-1.5">
                Condition Duration Type (controls temporal revalidation window)
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setTemporaryOrPermanent('temporary')}
                  className={`py-2 px-3 text-xs font-semibold rounded-lg border transition-colors ${
                    temporaryOrPermanent === 'temporary'
                      ? 'bg-[#252C67] text-white border-[#252C67]'
                      : 'bg-white text-[#475069] border-[#D6DCEB]'
                  }`}
                >
                  Temporary (24–72h window)
                </button>
                <button
                  type="button"
                  onClick={() => setTemporaryOrPermanent('permanent')}
                  className={`py-2 px-3 text-xs font-semibold rounded-lg border transition-colors ${
                    temporaryOrPermanent === 'permanent'
                      ? 'bg-[#252C67] text-white border-[#252C67]'
                      : 'bg-white text-[#475069] border-[#D6DCEB]'
                  }`}
                >
                  Permanent Infrastructure (30–90d)
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="report-description" className="block text-xs font-semibold text-[#171B2D] mb-1">
                Observation Description
              </label>
              <textarea
                id="report-description"
                rows={4}
                required
                minLength={8}
                maxLength={2000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe what is visibly obstructing or affecting accessibility on this pedestrian segment..."
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D6DCEB] rounded-lg"
              />
            </div>

            <div>
              <span className="block text-xs font-semibold text-[#171B2D] mb-1.5">
                Affected Mobility Profiles
              </span>
              <div className="grid grid-cols-2 gap-2">
                {Object.entries(AFFECTED_USER_LABELS).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex items-center gap-2 text-xs text-[#475069] p-2 rounded-md border border-[#E2E6F0] hover:bg-[#FAFBFD]"
                  >
                    <input
                      type="checkbox"
                      checked={affectedUsers.includes(key)}
                      onChange={() => toggleAffectedUser(key)}
                      className="rounded border-[#D6DCEB]"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 text-xs text-[#5A627A]">
                <CheckCircle2 className="w-4 h-4 text-[#32B89A]" aria-hidden="true" />
                <span>Report will enter Community Verification queue</span>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#252C67] hover:bg-[#1C2252] rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                {submitting ? 'Publishing...' : 'Submit Accessibility Report'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </AppShell>
  );
};
