/**
 * Browser client for TRC-authoritative JAPA phases (7-9).
 * The server owns the state; this only asks for it and requests actions.
 */

interface AuthorityState {
  revision: number;
}

interface AuthorityResult<S> {
  ok: boolean;
  state: S;
  rejectCode?: string;
  message: string;
  authorityMode: 'local_predictive' | 'trc_authoritative';
}

export const AUTHORITY_UNREACHABLE_MESSAGE = 'JAPA could not reach the server, so that was not saved. Try again.';

export class JapaAuthorityClient<S extends AuthorityState, Res extends AuthorityResult<S>> {
  private lastState: S | null = null;

  constructor(
    private readonly endpoint: string,
    private readonly createFallbackState: () => S,
    private readonly fetchImpl: typeof fetch = (...args) => fetch(...args),
    /** Start values suggested on the first load only (for example the chosen character preset). */
    private readonly loadParams: Record<string, string> = {},
  ) {}

  async load(): Promise<S> {
    try {
      const query = new URLSearchParams(this.loadParams).toString();
      const res = await this.fetchImpl(query ? `?` : this.endpoint, {
        method: 'GET',
        cache: 'no-store',
      });
      if (res.ok) {
        const json = (await res.json()) as { state?: S };
        if (json.state) {
          this.lastState = json.state;
          return structuredClone(json.state);
        }
      }
    } catch {
      /* fall through to the read-only fallback */
    }
    // Show a fresh read-only world rather than crashing; actions will report that nothing was saved.
    const fallback = this.lastState ?? this.createFallbackState();
    return structuredClone(fallback);
  }

  async apply(request: unknown): Promise<Res> {
    try {
      const res = await this.fetchImpl(this.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      });
      const json = (await res.json().catch(() => ({}))) as { result?: Res; error?: string };
      if (res.ok && json.result) {
        this.lastState = json.result.state;
        return structuredClone(json.result);
      }
      return this.unsaved(json.error ?? AUTHORITY_UNREACHABLE_MESSAGE);
    } catch {
      return this.unsaved(AUTHORITY_UNREACHABLE_MESSAGE);
    }
  }

  private unsaved(message: string): Res {
    const state = structuredClone(this.lastState ?? this.createFallbackState());
    return {
      ok: false,
      state,
      rejectCode: 'invalid_request',
      message,
      authorityMode: 'trc_authoritative',
    } as unknown as Res;
  }
}
