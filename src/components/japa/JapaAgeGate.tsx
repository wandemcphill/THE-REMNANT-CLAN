'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { JAPA_ACTION_PRIMARY, JAPA_ACTION_SECONDARY, JapaMessageScreen } from './JapaStageScreens';

const ERROR_COPY: Record<string, string> = {
  invalid_format: 'Enter your date of birth as day, month and year.',
  invalid_date: 'That date does not exist. Check it and try again.',
  in_future: 'That date is in the future. Check it and try again.',
  too_old: 'That date looks wrong. Check it and try again.',
  AGE_LOCKED: 'Your date of birth is already confirmed. Reloading.',
};

/** Shown to members who turned away or who are under 18. Nothing here can be retried. */
export function JapaUnderageScreen() {
  return (
    <JapaMessageScreen
      title="JAPA is for adults"
      actions={
        <Link href="/" className={JAPA_ACTION_PRIMARY}>
          Back to HQ
        </Link>
      }
    >
      <p>JAPA is only open to members aged 18 or over, and your confirmed date of birth is under that.</p>
      <p>The rest of The Remnant Clan is all yours.</p>
    </JapaMessageScreen>
  );
}

/** Shown while a staff suspension is active. Shows the end date only, never the internal reason. */
export function JapaSuspendedScreen({ until }: { until: string }) {
  const date = new Date(until).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  return (
    <JapaMessageScreen
      title="Your JAPA access is paused"
      actions={
        <Link href="/" className={JAPA_ACTION_PRIMARY}>
          Back to HQ
        </Link>
      }
    >
      <p>JAPA is closed to your account until {date}.</p>
      <p>The rest of The Remnant Clan is unaffected. If you think this is a mistake, contact the clan team.</p>
    </JapaMessageScreen>
  );
}

/** One-time, self-declared date of birth. Stored server-side and locked once confirmed. */
export function JapaAgeGate() {
  const router = useRouter();
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [underage, setUnderage] = useState(false);

  if (underage) return <JapaUnderageScreen />;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/japa/age', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dateOfBirth }),
      });
      const json = (await res.json().catch(() => ({}))) as { code?: string };
      if (res.ok || json.code === 'AGE_LOCKED') {
        router.refresh();
        return;
      }
      if (json.code === 'UNDERAGE') {
        setUnderage(true);
        return;
      }
      setError(ERROR_COPY[json.code ?? ''] ?? 'We could not save that. Check your connection and try again.');
    } catch {
      setError('We could not save that. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <JapaMessageScreen title="Confirm you are 18 or over" role="status">
      <p>JAPA is an adult life-sim. Enter your date of birth once to continue.</p>
      <p>It is stored securely and cannot be changed afterwards, so enter it carefully.</p>
      <form onSubmit={onSubmit} className="space-y-4 pt-3" noValidate>
        <div className="space-y-2">
          <label htmlFor="japa-dob" className="block text-sm font-semibold text-[#f1f2f4]">
            Date of birth
          </label>
          <input
            id="japa-dob"
            name="dateOfBirth"
            type="date"
            required
            autoComplete="bday"
            value={dateOfBirth}
            max={new Date().toISOString().slice(0, 10)}
            min="1900-01-01"
            onChange={(e) => setDateOfBirth(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'japa-dob-error' : undefined}
            className="min-h-11 w-full max-w-xs rounded-xl border border-white/25 bg-white/5 px-4 text-base text-[#f1f2f4] [color-scheme:dark] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2ceaa3]"
          />
          {error ? (
            <p id="japa-dob-error" role="alert" className="text-sm font-semibold text-[#ffb4a3]">
              {error}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={busy || !dateOfBirth} className={`${JAPA_ACTION_PRIMARY} disabled:cursor-not-allowed disabled:opacity-50`}>
            {busy ? 'Saving…' : 'Confirm and enter'}
          </button>
          <Link href="/" className={JAPA_ACTION_SECONDARY}>
            Back to HQ
          </Link>
        </div>
      </form>
    </JapaMessageScreen>
  );
}
