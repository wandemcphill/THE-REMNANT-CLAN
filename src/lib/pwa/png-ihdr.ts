/**
 * Read PNG IHDR width/height without a native image dependency.
 * Spec: https://www.w3.org/TR/PNG/#11IHDR
 */
export function unpackIHDR(bytes: Uint8Array | Buffer): {
  width: number;
  height: number;
} {
  if (bytes.length < 24) {
    throw new Error("PNG too small to contain IHDR");
  }
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < signature.length; i += 1) {
    if (bytes[i] !== signature[i]) {
      throw new Error("Not a PNG file");
    }
  }
  const width =
    (bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19];
  const height =
    (bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23];
  return { width: width >>> 0, height: height >>> 0 };
}
