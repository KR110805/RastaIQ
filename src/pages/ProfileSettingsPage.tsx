import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, Check, Save, Shield, Trash2 } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { useRastIQ } from '../context/RastIQContext';
import type {
  AccessibilityPreferences,
  LanguageCode,
  MobilityProfile,
} from '../types/rastiq';

export const ProfileSettingsPage: React.FC = () => {
  const {
    currentUser,
    isDemoMode,
    notifications,
    reports,
    updateUserProfile,
    markNotificationRead,
    deleteOwnReports,
  } = useRastIQ();

  const [name, setName] = useState(currentUser?.name ?? '');
  const [language, setLanguage] = useState<LanguageCode>(currentUser?.language ?? 'en');
  const [prefs, setPrefs] = useState<AccessibilityPreferences>(
    currentUser?.accessibilityPreferences ?? {
      profile: 'wheelchair_user',
      avoidStairs: true,
      preferRamps: true,
      avoidObstructions: true,
      preferVerifiedSegments: true,
      preferWiderPassages: true,
    }
  );
  const [saving, setSaving] = useState(false);
  const [confirmClearOwn, setConfirmClearOwn] = useState(false);

  const ownReportsCount = reports.filter((r) => r.userId === currentUser?.id).length;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await updateUserProfile({
        name: name.trim(),
        language,
        accessibilityPreferences: prefs,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell
      title="Profile & Accessibility Settings"
      subtitle="Manage your mobility profile, language preference, notifications, and personal data controls."
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Profile & Accessibility Form */}
        <form
          onSubmit={handleSave}
          className="lg:col-span-7 bg-white border border-[#E2E6F0] rounded-xl p-6 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-[#E2E6F0] pb-4">
            <div>
              <h2 className="text-base font-bold text-[#171B2D]">Account &amp; Mobility Profile</h2>
              <p className="text-xs text-[#5A627A] mt-0.5">
                {isDemoMode
                  ? 'Demo Mode profile (stored locally in this browser)'
                  : 'Private profile synced to Cloud Firestore (owner-only PII isolation)'}
              </p>
            </div>
            <div className="text-right">
              <div className="text-[11px] text-[#5A627A]">Account Role</div>
              <div className="text-xs font-bold text-[#252C67] capitalize">
                {currentUser?.role ?? 'user'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="profile-name" className="block text-xs font-semibold text-[#171B2D] mb-1">
                Display Name
              </label>
              <input
                id="profile-name"
                type="text"
                required
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-white border border-[#D6DCEB] rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="profile-language" className="block text-xs font-semibold text-[#171B2D] mb-1">
                Preferred Language
              </label>
              <select
                id="profile-language"
                value={language}
                onChange={(e) => setLanguage(e.target.value as LanguageCode)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#D6DCEB] rounded-lg"
              >
                <option value="en">English</option>
                <option value="mr">Marathi (मराठी)</option>
                <option value="hi">Hindi (हिन्दी)</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="profile-mobility" className="block text-xs font-semibold text-[#171B2D] mb-1">
              Default Mobility Profile
            </label>
            <select
              id="profile-mobility"
              value={prefs.profile}
              onChange={(e) =>
                setPrefs((prev) => ({ ...prev, profile: e.target.value as MobilityProfile }))
              }
              className="w-full px-3 py-2 text-sm bg-white border border-[#D6DCEB] rounded-lg"
            >
              <option value="wheelchair_user">Wheelchair User</option>
              <option value="limited_mobility">Limited Mobility Pedestrian</option>
              <option value="elderly_pedestrian">Elderly Pedestrian</option>
              <option value="general_pedestrian">General Pedestrian</option>
            </select>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-semibold text-[#171B2D]">
              Default Route Preferences
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {[
                { key: 'avoidStairs', label: 'Avoid stairs on footpaths' },
                { key: 'preferRamps', label: 'Prefer curb ramps' },
                { key: 'avoidObstructions', label: 'Avoid reported obstructions' },
                { key: 'preferVerifiedSegments', label: 'Prefer verified segments' },
                { key: 'preferWiderPassages', label: 'Prefer wider passages' },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-center gap-2 text-xs text-[#475069] p-2.5 rounded-lg border border-[#E2E6F0]"
                >
                  <input
                    type="checkbox"
                    checked={
                      prefs[item.key as keyof Omit<AccessibilityPreferences, 'profile'>]
                    }
                    onChange={() =>
                      setPrefs((prev) => ({
                        ...prev,
                        [item.key]:
                          !prev[item.key as keyof Omit<AccessibilityPreferences, 'profile'>],
                      }))
                    }
                    className="rounded border-[#D6DCEB]"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-[#F7F8FC] border border-[#E2E6F0] flex items-start gap-2.5 text-xs text-[#5A627A]">
            <Shield className="w-4 h-4 text-[#252C67] shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Role changes are restricted to verified Administrators via Firestore rules — standard
              users cannot self-assign moderator or administrator privileges.
            </span>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#252C67] hover:bg-[#1C2252] rounded-lg disabled:opacity-60"
            >
              <Save className="w-4 h-4" aria-hidden="true" />
              {saving ? 'Saving...' : 'Save Preferences'}
            </button>
          </div>
        </form>

        {/* Right Column: Notifications + Privacy Controls */}
        <div className="lg:col-span-5 space-y-6">
          <section className="bg-white border border-[#E2E6F0] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#2E5EC9]" aria-hidden="true" />
                <h2 className="text-base font-bold text-[#171B2D]">Notifications</h2>
              </div>
              <span className="font-mono text-xs text-[#5A627A] tabular-nums">
                {notifications.filter((n) => !n.read).length} unread
              </span>
            </div>

            {notifications.length === 0 ? (
              <p className="text-xs text-[#5A627A]">No notifications right now.</p>
            ) : (
              <ul className="divide-y divide-[#E2E6F0]">
                {notifications.slice(0, 8).map((n) => (
                  <li key={n.id} className="py-3 first:pt-0 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p
                        className={`text-xs leading-relaxed ${
                          n.read ? 'text-[#5A627A]' : 'text-[#171B2D] font-medium'
                        }`}
                      >
                        {n.message}
                      </p>
                      <div className="mt-1 flex items-center gap-2 text-[11px] text-[#747B91]">
                        <span className="font-mono tabular-nums">
                          {new Date(n.createdAt).toLocaleString()}
                        </span>
                        {n.reportId && (
                          <>
                            <span aria-hidden="true">·</span>
                            <Link
                              to={`/reports/${n.reportId}`}
                              className="text-[#2E5EC9] font-medium hover:underline"
                            >
                              View report
                            </Link>
                          </>
                        )}
                      </div>
                    </div>
                    {!n.read && (
                      <button
                        type="button"
                        onClick={() => void markNotificationRead(n.id)}
                        aria-label="Mark notification read"
                        className="p-1.5 text-[#2E5EC9] hover:bg-[#4778E8]/10 rounded-md shrink-0"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="bg-white border border-[#E2E6F0] rounded-xl p-6 space-y-3">
            <h2 className="text-base font-bold text-[#171B2D]">Privacy &amp; Data Controls</h2>
            <p className="text-xs text-[#5A627A] leading-relaxed">
              You currently have{' '}
              <strong className="text-[#171B2D] font-mono tabular-nums">{ownReportsCount}</strong>{' '}
              report(s) attributed to your account. You can remove your own submissions at any
              time.
            </p>
            {!confirmClearOwn ? (
              <button
                type="button"
                disabled={ownReportsCount === 0}
                onClick={() => setConfirmClearOwn(true)}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#DC5B61] border border-[#DC5B61]/40 hover:bg-[#DC5B61]/5 rounded-lg disabled:opacity-40"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Delete My Submitted Reports
              </button>
            ) : (
              <div className="p-3 rounded-lg bg-[#DC5B61]/10 border border-[#DC5B61]/30 space-y-2">
                <p className="text-xs text-[#96282D] font-medium">
                  Confirm permanent deletion of your {ownReportsCount} submitted report(s)?
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteOwnReports();
                      setConfirmClearOwn(false);
                    }}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-[#DC5B61] rounded-md"
                  >
                    Confirm Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearOwn(false)}
                    className="px-3 py-1.5 text-xs font-semibold text-[#475069] bg-white border border-[#D6DCEB] rounded-md"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </AppShell>
  );
};
