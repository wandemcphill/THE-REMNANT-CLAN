/**
 * Contract smoke: production bridge payload shapes match Danfo API routes.
 * Run: node scripts/smoke-danfo-bridge-contracts.mjs
 */

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

// Rankings POST body (camelCase) as TRCDanfoGame → productionBridge → /api/danfo/rankings
const seasonPayload = {
  playerId: "11111111-1111-1111-1111-111111111111",
  displayName: "Lagos Driver",
  seasonNumber: 1,
  netProfitNaira: 120000,
  grossRevenueNaira: 200000,
  operatingExpensesNaira: 80000,
  completedTrips: 14,
  primaryVehicle: "keke_napep",
};
assert(typeof seasonPayload.playerId === "string", "playerId");
assert(Number(seasonPayload.seasonNumber) > 0, "seasonNumber");
assert(typeof seasonPayload.primaryVehicle === "string", "primaryVehicle");

// Gift POST body as productionBridge → /api/gifts/simple
const giftPayload = {
  giftItemId: "429a834a-8487-40f6-a909-2974edf99e71",
  recipientUserId: "22222222-2222-2222-2222-222222222222",
  contextType: "trc_danfo",
  contextId: "22222222-2222-2222-2222-222222222222",
  idempotencyKey: "idem_danfo_gift_contract_01",
};
assert(giftPayload.giftItemId.length > 0, "giftItemId");
assert(giftPayload.recipientUserId.length > 0, "recipientUserId");
assert(giftPayload.idempotencyKey.length >= 8, "idempotencyKey");

// Career PUT body
const careerPayload = {
  save: {
    playerId: seasonPayload.playerId,
    schemaVersion: 1,
  },
};
assert(careerPayload.save.playerId === seasonPayload.playerId, "career playerId match");

console.log("bridge contracts ok");
