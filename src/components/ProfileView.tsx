import { useState } from 'react';
import { Check, LogOut, ShieldCheck, Trash2 } from 'lucide-react';
import { authFetch, logOut } from '../lib/firebase.ts';
import {
  NARRATOR_VOICES,
  type UserProfileRecord,
  type UserRecord,
} from '../types.ts';

interface ProfileViewProps {
  user: UserRecord;
  profile: UserProfileRecord | null;
  onRefresh: () => Promise<void>;
}

export function ProfileView({ user, profile, onRefresh }: ProfileViewProps) {
  const [displayName, setDisplayName] = useState(user.displayName);
  const [birthYear, setBirthYear] = useState(profile?.birthYear || '');
  const [hometown, setHometown] = useState(profile?.hometown || '');
  const [bio, setBio] = useState(profile?.bio || '');
  const [familyLegacyNote, setFamilyLegacyNote] = useState(
    profile?.familyLegacyNote || '',
  );
  const [preferredVoice, setPreferredVoice] = useState(
    profile?.preferredVoice || 'Kore',
  );

  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setErrorMsg(null);
    try {
      const res = await authFetch('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({
          displayName,
          birthYear,
          hometown,
          bio,
          familyLegacyNote,
          preferredVoice,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to update profile.');
      setSaved(true);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAccount = async () => {
    setDeleting(true);
    setErrorMsg(null);
    try {
      const res = await authFetch('/api/account', { method: 'DELETE' });
      if (!res.ok) throw new Error('Failed to delete account.');
      await logOut();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Account deletion failed.',
      );
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5DDD0] pb-6">
        <div>
          <p className="text-xs font-medium tracking-widest uppercase text-[#78716C]">
            Personal Archive Settings
          </p>
          <h1 className="font-serif-display mt-2 text-3xl font-semibold text-[#1C1917]">
            Profile &amp; Privacy
          </h1>
          <p className="mt-1 text-sm text-[#57534E]">{user.email}</p>
        </div>

        <button
          type="button"
          onClick={() => logOut()}
          className="inline-flex items-center gap-2 rounded-lg border border-[#D6CEBE] bg-white px-4 py-2 text-sm font-medium text-[#1C1917] hover:bg-[#F2EDE4]"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>Sign Out</span>
        </button>
      </div>

      <form
        onSubmit={handleSave}
        className="space-y-5 rounded-xl border border-[#E5DDD0] bg-white p-6 sm:p-8"
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-medium text-[#57534E]">
              Display Name
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#57534E]">
              Birth Year
            </label>
            <input
              type="text"
              value={birthYear}
              onChange={(e) => setBirthYear(e.target.value)}
              placeholder="e.g., 1995"
              className="font-mono-tabular mt-1.5 w-full rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#57534E]">
              Hometown
            </label>
            <input
              type="text"
              value={hometown}
              onChange={(e) => setHometown(e.target.value)}
              placeholder="e.g., Bengaluru"
              className="mt-1.5 w-full rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917]"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#57534E]">
            About You
          </label>
          <textarea
            rows={3}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] p-3 text-sm text-[#1C1917]"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#57534E]">
            Legacy Letter to Children &amp; Future Generations
          </label>
          <textarea
            rows={4}
            value={familyLegacyNote}
            onChange={(e) => setFamilyLegacyNote(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] p-3 text-sm text-[#1C1917]"
          />
        </div>

        <div className="max-w-sm">
          <label className="block text-xs font-medium text-[#57534E]">
            Default Video Narrator Voice
          </label>
          <select
            value={preferredVoice}
            onChange={(e) => setPreferredVoice(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917]"
          >
            {NARRATOR_VOICES.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
        </div>

        {errorMsg && (
          <p className="text-xs font-medium text-[#991B1B]">{errorMsg}</p>
        )}

        <div className="flex items-center gap-4 pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-[#9A4D21] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#7C3A16] disabled:opacity-60"
          >
            {saved ? (
              <>
                <Check className="h-4 w-4" aria-hidden="true" />
                <span>Profile Saved</span>
              </>
            ) : (
              <span>{saving ? 'Saving...' : 'Save Profile'}</span>
            )}
          </button>
        </div>
      </form>

      {/* Privacy & Data Ownership */}
      <section className="rounded-xl border border-[#E5DDD0] bg-white p-6 sm:p-8">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 text-[#3F6248]" aria-hidden="true" />
          <div>
            <h2 className="font-serif-display text-lg font-semibold text-[#1C1917]">
              Privacy &amp; Account Deletion
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-[#57534E]">
              Your voice recordings, photographs, diary entries, and rendered videos are private by default and never used to train external AI models. You may permanently delete your account and all stored files below.
            </p>
          </div>
        </div>

        <div className="mt-6 border-t border-[#E5DDD0] pt-5">
          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-[#B91C1C]/40 px-4 py-2 text-xs font-medium text-[#991B1B] hover:bg-[#FEF2F2]"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>Delete Account &amp; All Memories</span>
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[#B91C1C]/30 bg-[#FEF2F2] p-4">
              <p className="text-xs font-medium text-[#991B1B]">
                This permanently deletes all your voice recordings, diaries, photos, and videos from PostgreSQL and storage.
              </p>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteAccount}
                className="rounded-lg bg-[#991B1B] px-4 py-2 text-xs font-medium text-white hover:bg-[#7F1D1D]"
              >
                {deleting ? 'Deleting...' : 'Confirm Permanent Deletion'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="rounded-lg border border-[#D6CEBE] bg-white px-3 py-2 text-xs font-medium text-[#1C1917]"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
