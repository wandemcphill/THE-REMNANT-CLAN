'use client';

import Link from 'next/link';
import { JAPA_ACTION_PRIMARY, JAPA_ACTION_SECONDARY, JapaMessageScreen } from '@/components/japa/JapaStageScreens';

export default function JapaRouteError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <JapaMessageScreen
      title="JAPA couldn't open"
      actions={
        <>
          <button type="button" onClick={reset} className={JAPA_ACTION_PRIMARY}>
            Try again
          </button>
          <Link href="/" className={JAPA_ACTION_SECONDARY}>
            Back to HQ
          </Link>
        </>
      }
    >
      <p>TRC couldn&apos;t load your JAPA session. This is usually a brief connection problem.</p>
    </JapaMessageScreen>
  );
}
