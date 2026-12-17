# Gifts and stickers: integration contract

One presentation engine (`src/lib/gift-engine`) and one money path serve every TRC surface. This
document is the contract future modules (including group chat) must follow.

## 1. Rules that never change

1. **Money moves once, on the server.** Gifts are sent with `POST /api/gifts/simple`, which calls the
   `trc_send_simple_gift` RPC. The price is read from the active catalogue row, never from the
   client. Idempotency is the caller's `idempotencyKey`; a replay returns `{ idempotent: true }`.
   There is no recipient payout: the spend posts to `platform:trc_coin:fee`.
2. **Animations follow persisted events.** Nothing animates before the RPC succeeded. The browser
   only ever sees a gift through (a) the verified `match_gift` broadcast, (b) the replay endpoint,
   or (c) the persisted `gift_notice` DM message. All three derive the same event id
   `room-gift-<trc_gifts.id>`, so duplicates collapse.
3. **Queues are per context.** `GiftQueueManager` keys controllers by `contextType:contextId`. Two
   stages never share a queue; unmounting a stage clears its queue and cancels the active gift.
4. **Stickers are structured messages.** A sticker is `sticker_id` plus a text fallback (`body`),
   never raw HTML or an uploaded image. Allowed = approved sticker, published pack, pack free or
   owned. `resolveSendableSticker` (API routes) and the `trc_guard_chat_sticker` trigger (direct
   browser inserts) enforce the same rule. SVG and untrusted URLs are rejected at upload/admin time.

## 2. Surfaces

| Surface | Gift presentation | Stickers |
| --- | --- | --- |
| Direct messages | `GiftStageOverlayHost contextType="dm"`; fed by the persisted `gift_notice` (`dmGiftMessageToEvent`) | `/api/messages/threads/:id/send` with `stickerId`; message metadata keeps asset URLs |
| Live lounge (`/live`) | Host over the Box Game card, context `box_games:<event id>`; picker sends to contestants | `live_chat_messages.sticker_id` |
| Arena spectator shell | Host with `giftContextType={stage.gameType}` | Reaction bar stickers |
| Property Tycoon | Host in the Godot stage, plus `GIFT_CUE` to the game | `POST /api/property-tycoon/matches/:id/chat` with `stickerId` |
| Recap comments | n/a | `trc_recap_comments.sticker_id` |
| Post comments | n/a | `post_comments.sticker_id` |
| Group chat | **Not built.** See section 5. | |

Shared UI: `ChatStickerComposer` (button + picker popover), `ChatStickerBubble` (renders a joined
sticker), `TrcEmojiStickerPicker` (packs, search, Recent, Favourites).

## 3. Event and API contracts

### 3.1 `match_gift` broadcast (`arena:<contextId>:public`)

```ts
interface RoomGiftPayload {
  id: string;                 // trc_gifts.id
  senderName: string; recipientName: string;
  kind: "simple_appreciation" | "sticker_pack_gift";
  title: string; priceTrc: number;   // charged price (gross_amount)
  assetUrl: string | null;
  giftSlug?: string;          // catalogue slug, preferred for animation lookup
  comboIndex?: number; comboCount?: number; quantity?: number;  // server-built from persisted gifts
  sentAtMs?: number;
}
```

Allowed context types are in `ROOM_GIFT_CONTEXT_TYPES` (`src/lib/gifts/gift-context.ts`). Arena
types must reference an existing non-cancelled `trc_arena_matches` row.

Browser code never opens its own channel for this topic. It calls
`subscribeArenaPublic(matchId, event, listener, onStatus)` from
`src/lib/realtime/arena-public-hub.ts`, which reference-counts a single shared channel.

### 3.2 Replay

`GET /api/gifts/events?contextType=&contextId=&since=&limit=` returns the same payload shape from
persisted `trc_gifts` rows (delivered only; anonymous senders redacted). Used for reconnect
catch-up. DM contexts require thread membership.

### 3.3 Catalogue

`GET /api/gifts/catalog?context=<type>` returns active gifts available in that context
(`availability` column). Admin actions in `/api/admin/stickers`: `create_gift_item`,
`update_gift_item`, `reorder_gift_items`. Price changes write `trc_simple_gift_price_history` and
never touch historical `trc_gifts.gross_amount`. Admin-created gifts are capped at tier 3; tier 4
apex scenes are code-defined.

### 3.4 Stickers

- `GET/POST /api/stickers/favourites` (`{ stickerId, favourite }`, cap 200)
- `GET/POST /api/stickers/recents` (`{ stickerId }`, keeps 24)
- Send: pass `stickerId` to the surface's own send route, or insert `sticker_id` directly on the
  guarded tables listed above.

## 4. Godot bridge (Property Tycoon)

Protocol `trc.property-tycoon.bridge/1`. Both sides must keep their lists identical
(`bridge-host.ts` and `scripts/core/bridge_protocol.gd`; a parity test enforces it).

- **Host to game `GIFT_CUE`** (cosmetic, additive, no identity):
  `{ senderName, giftName, recipientName, giftId, tier, comboIndex, comboCount, quantity, contextType, contextId, priceDisplay? }`.
  Older game builds read only `senderName` and `giftName`.
- **Game to host `UI_REQUEST` `OPEN_GIFT_PICKER`** (no payload): the host opens the web
  `GiftPickerModal` for the seated players. Gifts are never sent from inside the game.
- Gift cues never reach the game engine, and no wallet data crosses the bridge.

The prebuilt Godot export under `public/games/lagos-property-tycoon` predates `OPEN_GIFT_PICKER`;
the host accepts the request already, and the game can emit it after the next export.

## 5. Future modules

### Group chat (not implemented)

Group chat is out of scope for this release. When it is built it must:

1. Add a `group` context to `ROOM_GIFT_CONTEXT_TYPES` with a membership authoriser in
   `gift-context-auth.ts` (same pattern as the DM thread check).
2. Guard its message table with `trc_guard_chat_sticker('<author column>')` and add `sticker_id`.
3. Mount `GiftStageOverlayHost contextType="group" contextId={groupId}` and feed it the persisted
   notice the way `dmGiftMessageToEvent` does.
4. Reuse `ChatStickerComposer` and `ChatStickerBubble` unchanged.

### Any new surface

1. Pick (or add) a context type and authoriser.
2. Mount `GiftStageOverlayHost` inside a `relative` container; never import the engine renderer
   directly.
3. For stickers add `sticker_id`, the guard trigger, and the shared composer/bubble.
4. Add a test for queue isolation and for the guard rule.

## 6. Preferences

`useGiftEnginePreferences()` exposes mute, volume, voice-overs, low-data, reduced-motion and
animation quality (stored locally; Data Saver forces low-data). Hosts merge their own overrides on
top. `GiftEnginePreferenceControls` renders the toggles.
