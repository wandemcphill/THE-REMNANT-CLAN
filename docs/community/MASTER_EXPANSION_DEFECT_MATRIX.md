# Master expansion defect / acceptance matrix

Legend: **Passed** | **Failed** | **Not run** | **Blocked**

| Area | Scenario | Status | Evidence |
|---|---|---|---|
| Phase 1 | Official display name exact MUMCY IMISI | Passed | unit `follows/rules.test.ts` |
| Phase 1 | Cannot unfollow platform | Passed | unit + SQL trigger/API guard |
| Phase 1 | Follow target type validation | Passed | unit |
| Phase 2 | Intro video 30–60s | Passed | unit + upload route |
| Phase 2 | Photo+text without video | Passed | unit |
| Phase 2 | Host page types only | Passed | unit |
| Phase 2 | Concurrent duplicate vote DB reject | Not run | needs live DB apply |
| Phase 3 | Non-financial actions ≠ gift | Passed | unit |
| Phase 3 | Notification idempotency | Not run | needs live DB |
| Phase 8.2 | Browser KYC e2e | Blocked | credentials/session |
| Phase 8.2 | Sandbox settlement | Blocked | sandbox secrets; keep paused |
| Phase 8.2 | Full concurrency harness | Not run | partial advisory locks only |
| Phase 4 | Gift/sell/convert classification rules | Passed | unit |
| Phase 4 | Concurrent conversion overspend | Not run | needs live DB |
| Phase 5 | 30/70 and 30/30/40 math | Passed | unit |
| Phase 5 | Gift idempotent double-submit | Not run | needs live DB |
| Phase 6 | Fee freeze + sponsorship attribution | Not run | needs live DB |
| Phase 7 | Daily claim rules + privacy | Passed | unit (privacy + amount) |
| Phase 7 | Simultaneous claim only one succeeds | Not run | needs live DB |
| Phase 7 | Admin-only campaign close | Not run | needs live DB |
| Raffles | Promo+Ordinary mixture buy | Not run | buy RPC still Ordinary-primary |
| Raffles | Winner → Withdrawable Prize | Not run | settle patched in SQL; needs apply |
| Payments | Live collection | Blocked | intentionally paused |

Never report Blocked/Not run as Passed.
