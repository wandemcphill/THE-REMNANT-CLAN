# JAPA Phase 7 — Property, Ventures, Migration & Remittances

**Schema:** `japa.phase7.ventures.v1` · **Path:** `src/lib/japa/phase7/` · **Status:** ACCEPTED / MOUNTED (Studio `c03f5ed`)

The package is Studio's implementation (it supersedes TRC's initial draft, which used `secure_housing` / `open_venture`). TRC's contract intent is retained.

## Isolation
No TRC Coin, wallet, raffle, salary, tuition, prices or payment rails. Soft ledgers only: `Venture Equity` and `Support Units` (immutable soft ledger). Adult-only (>= 18).

## Actions
`tick`, `lease_property`, `acquire_property`, `maintain_property`, `launch_venture`, `run_venture_cycle`, `hire_staff`, `apply_migration_permit`, `relocate_city`, `send_remittance`.

## Cross-phase context
Requests carry `context: { careerStanding, credentialIds, favorBalance }` from Phase 3 / Phase 6. Studio sends it from live state; **TRC must re-derive it server-side** when the HTTP port ships.

## Host port
`JapaPhase7HostPort`: `loadVenturesState`, `applyPhase7Action`, `listProperties(cityId)`, `listVentures(cityId)`, `getJurisdiction(cityId)`, `listRemittanceChannels()`.
TRC wrapper: `src/lib/japa/trcPhase7HostPort.ts` (`local_predictive`, mirrors to saveBlob `phase7Ventures`; HTTP route `/api/japa/ventures` pending).

## Studio UI
`VenturesPanel` (key `U`), 3D east-promenade Venture & Travel Terminal. Interactions: `japa:{city}:{district}:ventures:property_board | venture_counter | travel_terminal`.
