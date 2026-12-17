'use client';

import Link from 'next/link';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { reportJapaEvent } from '@/lib/japa/telemetry';
import { JAPA_ACTION_PRIMARY, JAPA_ACTION_SECONDARY, JapaMessageScreen } from './JapaStageScreens';

interface Props {
  children: ReactNode;
}

interface State {
  failed: boolean;
  attempt: number;
}

/**
 * Keeps a render failure inside the JAPA module from taking down the whole TRC shell,
 * and gives the player a recovery path.
 */
export class JapaErrorBoundary extends Component<Props, State> {
  state: State = { failed: false, attempt: 0 };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[JAPA] module crashed', error, info.componentStack);
    // Only the error type is sent, never its message or stack.
    const loadFailure = error.name === 'ChunkLoadError' || /loading (css )?chunk/i.test(error.message);
    reportJapaEvent(loadFailure ? 'module_load_failed' : 'module_crashed', { errorName: error.name.slice(0, 60) });
  }

  private retry = () => {
    reportJapaEvent('module_reopened');
    this.setState((s) => ({ failed: false, attempt: s.attempt + 1 }));
  };

  render() {
    if (this.state.failed) {
      return (
        <JapaMessageScreen
          title="JAPA stopped unexpectedly"
          actions={
            <>
              <button type="button" onClick={this.retry} className={JAPA_ACTION_PRIMARY}>
                Reopen JAPA
              </button>
              <Link href="/" className={JAPA_ACTION_SECONDARY}>
                Back to HQ
              </Link>
            </>
          }
        >
          <p>Something went wrong while running the world. Your progress is saved on this device.</p>
          <p>Reopening usually fixes it. If it keeps happening, reload the page.</p>
        </JapaMessageScreen>
      );
    }
    return <div key={this.state.attempt} className="h-full w-full">{this.props.children}</div>;
  }
}
