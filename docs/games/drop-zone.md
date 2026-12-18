# TRC Arena — Drop Zone

Drop Zone is a coin pusher inside the existing Live Arena. The playable machine is the 3D studio from the Google AI Studio build. Roll & Drop still uses the older shelf in `src/lib/games/drop-zone.ts`.

## How a turn works

1. A signed-in member opens `/arena/drop-zone` and chooses multiplayer, a private room, or play against the computer.
2. The match is an arena row (`game_type = drop_zone`). The coin bed, scores, and turn live in `authoritative_state`. There is no separate coin table.
3. The browser sends a drop position. The server checks the active player, the turn, and the drop allowance, then runs `DeterministicSimulationController`.
4. The player scores the point value of each coin that enters the pit during that drop, including coins left by earlier players. A drop that collects nothing scores zero. The remaining coins stay where the solver left them.
5. The client replays the same seed to animate the drop. It cannot submit a score or a list of collected coins.
6. After the animation, the seated client acknowledges the simulation id. That acknowledgement is idempotent and moves the turn. A spectator cannot drop, release, or acknowledge.

Arcade points are match scores. They are not TRC wallet credits. Sponsor prize settlement still runs only for a ranked human match that already has prize funding, and a computer opponent is never a payout account.

## Entry

- `POST /api/arena/drop-zone` with `mode` of `solo`, `public`, `private`, `daily_tournament`, or `join`
- `GET /api/arena/drop-zone` lists public tables for Watch Live plus the live `dailyTournament` summary and real UTC standings. Private rooms are omitted and their snapshots require the invite code (`?invite=`).
- Friends can also challenge one another via `/challenge/[token]` (`game_type = drop_zone`, `drop_zone_1v1`).
- Daily Seeded Open gives every member 6 drops on the shared UTC seeded coin bed and coin queue (`daily_tournament`, unranked, best score per player per UTC day).
- Staff can still launch two members from the arena lobby. Staff may pass coin point values and drop allowances. Members cannot.

Default rules are 3 drops per turn, 3 turns each, coin values 1, 5, 10, and 25, and a moving drop indicator (Daily Seeded Open uses 6 drops in 1 turn). Set `TRC_DROP_ZONE_ENABLED=0` to refuse new entry without changing the rest of the arena.
