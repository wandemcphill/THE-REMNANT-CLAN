import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC_DIR = join(ROOT, "node_modules", "emojibase-data", "en");
const DEST_DIR = join(ROOT, "public", "emoji-data", "en");

const FILES = ["data.json", "compact.json", "messages.json"];

mkdirSync(DEST_DIR, { recursive: true });
for (const file of FILES) {
  const src = join(SRC_DIR, file);
  if (!existsSync(src)) {
    throw new Error(`Missing emojibase-data asset at ${src}. Run npm install first.`);
  }
  copyFileSync(src, join(DEST_DIR, file));
}
console.log(`Copied ${FILES.length} self-hosted emoji JSON files to public/emoji-data/en`);
