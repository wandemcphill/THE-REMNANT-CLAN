'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { JAPA_ACTION_PRIMARY, JapaMessageScreen } from './JapaStageScreens';
import { CentralAgeAttestationForm } from '@/components/age/CentralAgeAttestationForm';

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

/** Shown when legacy Connections & JAPA DOB records disagree and await staff review. */
export function JapaAgeConflictScreen() {
  return (
    <JapaMessageScreen
      title="Age review pending"
      actions={
        <Link href="/help" className={JAPA_ACTION_PRIMARY}>
          Contact TRC Support
        </Link>
      }
    >
      <p>Your account has conflicting date-of-birth records across TRC features.</p>
      <p>JAPA gameplay is paused until a TRC admin completes a quick reconciliation review.</p>
    </JapaMessageScreen>
  );
}

/** One-time central TRC date of birth declaration reused across JAPA and Connections. */
export function JapaAgeGate() {
  const router = useRouter();
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-lg items-center justify-center px-4 py-10">
      <CentralAgeAttestationForm
        featureName="JAPA"
        source="japa"
        actionSummary="JAPA needs your date of birth to enforce adult character access. If you already confirmed 18+ on another TRC page, that declaration is saved; add your date of birth once here. It is stored privately and reused for Connections age-range matching."
        onConfirmedAdult={() => router.refresh()}
        onLockedUnderage={() => router.refresh()}
      />
    </div>
  );
}
