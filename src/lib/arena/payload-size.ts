/** Client-safe helper (no server imports) so UI code can measure payloads without pulling in server-service. */
export function measureSerializedBytes(payload: unknown): number {
  const json = JSON.stringify(payload);
  return new TextEncoder().encode(json).byteLength;
}
