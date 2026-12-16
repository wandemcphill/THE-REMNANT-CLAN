# JAPA Phase 5 — Phone / Discovery / District Presence Contracts

**Status:** ACCEPTED / MOUNTED (Studio `0.9.0-phase4-6-social-favor`)  
**Schema:** `japa.phase5.social.v1`  
**Source:** `src/lib/japa/phase5/` (Studio-aligned)  
**Isolation:** Virtual handle/code only (no real phone numbers). No Coin/wallet. Adult-only discovery.

Phone apps, contacts/messages, discover, invitations, presence + lobby check-in (`local_predictive` until TRC realtime).  
Host: `JapaPhase5HostPort` / `TrcPhase5HostPort` · Planned HTTP: `/api/japa/social`

```bash
npx vitest run src/lib/japa/phase5/phase5.test.ts
```
