'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  JAPA_ACTION_PRIMARY,
  JAPA_ACTION_SECONDARY,
  JapaLoadingScreen,
  JapaMessageScreen,
} from './JapaStageScreens';
import { reportJapaEvent } from '@/lib/japa/telemetry';

type GateState = 'checking' | 'ready' | 'no_webgl2' | 'touch_only';

function supportsWebGl2(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return !!canvas.getContext('webgl2');
  } catch {
    return false;
  }
}

function isTouchOnlyDevice(): boolean {
  try {
    return window.matchMedia('(pointer: coarse) and (hover: none)').matches;
  } catch {
    return false;
  }
}

/**
 * Checks the two things JAPA cannot run without before any heavy bundle work:
 * WebGL 2 (renderer) and a keyboard-capable device (Studio has no touch controls yet).
 */
export function JapaDeviceGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<GateState>('checking');

  const runChecks = useCallback(() => {
    if (!supportsWebGl2()) {
      reportJapaEvent('webgl_unsupported');
      setState('no_webgl2');
      return;
    }
    setState(isTouchOnlyDevice() ? 'touch_only' : 'ready');
  }, []);

  useEffect(() => {
    runChecks();
  }, [runChecks]);

  if (state === 'checking') return <JapaLoadingScreen label="Checking your device" />;
  if (state === 'ready') return <>{children}</>;

  if (state === 'no_webgl2') {
    return (
      <JapaMessageScreen
        title="This browser can't run JAPA"
        actions={
          <>
            <button type="button" onClick={runChecks} className={JAPA_ACTION_PRIMARY}>
              Check again
            </button>
            <Link href="/" className={JAPA_ACTION_SECONDARY}>
              Back to HQ
            </Link>
          </>
        }
      >
        <p>JAPA draws its world with WebGL 2, and this browser isn&apos;t offering it.</p>
        <p>
          Turn on hardware acceleration in your browser settings, or open TRC in a recent Chrome, Edge, Safari or
          Firefox, then check again.
        </p>
      </JapaMessageScreen>
    );
  }

  return (
    <JapaMessageScreen
      role="status"
      title="JAPA is built for keyboard play"
      actions={
        <>
          <Link href="/" className={JAPA_ACTION_PRIMARY}>
            Back to HQ
          </Link>
          <button type="button" onClick={() => {
              reportJapaEvent('touch_only_opened_anyway');
              setState('ready');
            }} className={JAPA_ACTION_SECONDARY}>
            Open anyway
          </button>
        </>
      }
    >
      <p>You walk with W, A, S and D and interact with E. Touch controls aren&apos;t available yet.</p>
      <p>Open this page on a laptop or desktop to play. If this device has a keyboard attached, you can open it anyway.</p>
    </JapaMessageScreen>
  );
}
