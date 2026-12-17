/** PostgREST select fragment that joins a message's sticker through `sticker_id`. */
export const STICKER_JOIN_SELECT = "sticker:sticker_id(id, phrase, asset_url, animated_asset_url)";

/**
 * Runs a query that joins stickers and transparently retries without the join when the
 * `sticker_id` column has not been migrated yet, so chat keeps loading during rollout.
 */
export async function withStickerJoin<T extends { error: unknown | null }>(
  run: (select: string) => PromiseLike<T>,
  baseSelect: string,
): Promise<T> {
  const joined = await run(`${baseSelect}, ${STICKER_JOIN_SELECT}`);
  if (!joined.error) return joined;
  return run(baseSelect);
}
