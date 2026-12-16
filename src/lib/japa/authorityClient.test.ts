import { describe, expect, it } from 'vitest';
import { AUTHORITY_UNREACHABLE_MESSAGE, JapaAuthorityClient } from './authorityClient';

type State = { revision: number; label: string };
type Result = {
  ok: boolean;
  state: State;
  rejectCode?: string;
  message: string;
  authorityMode: 'local_predictive' | 'trc_authoritative';
};

const fallback = (): State => ({ revision: 1, label: 'fallback' });

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('JapaAuthorityClient', () => {
  it('returns the server state and remembers it', async () => {
    const client = new JapaAuthorityClient<State, Result>('/x', fallback, async () =>
      jsonResponse({ state: { revision: 5, label: 'server' } }),
    );
    expect((await client.load()).label).toBe('server');
  });

  it('shows a read-only fallback when the server cannot be reached', async () => {
    const client = new JapaAuthorityClient<State, Result>('/x', fallback, async () => {
      throw new Error('offline');
    });
    expect((await client.load()).label).toBe('fallback');
    const result = await client.apply({ actionType: 'tick' });
    expect(result.ok).toBe(false);
    expect(result.message).toBe(AUTHORITY_UNREACHABLE_MESSAGE);
    expect(result.authorityMode).toBe('trc_authoritative');
  });

  it('passes server errors through as an unsaved rejection', async () => {
    const client = new JapaAuthorityClient<State, Result>('/x', fallback, async () =>
      jsonResponse({ error: 'Confirm your date of birth to enter JAPA', code: 'AGE_REQUIRED' }, 403),
    );
    const result = await client.apply({ actionType: 'tick' });
    expect(result.ok).toBe(false);
    expect(result.message).toBe('Confirm your date of birth to enter JAPA');
  });

  it('keeps the last server state for later rejections', async () => {
    let call = 0;
    const client = new JapaAuthorityClient<State, Result>('/x', fallback, async () => {
      call += 1;
      if (call === 1) {
        return jsonResponse({
          result: { ok: true, state: { revision: 9, label: 'applied' }, message: 'ok', authorityMode: 'trc_authoritative' },
        });
      }
      throw new Error('offline');
    });
    await client.apply({ actionType: 'tick' });
    const failed = await client.apply({ actionType: 'tick' });
    expect(failed.state.label).toBe('applied');
  });
});
