import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ARENA_ROOT = path.join(process.cwd(), 'src', 'games', 'trc-quiz-arena');

function collectSourceFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const results: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(fullPath));
    } else if (
      /\.(ts|tsx|css)$/.test(entry.name) &&
      !entry.name.endsWith('.test.ts')
    ) {
      results.push(fullPath);
    }
  }
  return results;
}

const FORBIDDEN_SYMBOLS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /\bBuzzerController\b/, label: 'BuzzerController' },
  { pattern: /\bFastestFingerEngine\b/, label: 'FastestFingerEngine' },
  { pattern: /\bFastestFingerState\b/, label: 'FastestFingerState' },
  { pattern: /\bFastestFingerStage\b/, label: 'FastestFingerStage' },
  { pattern: /\bsubmitBuzzer\b/, label: 'submitBuzzer' },
  { pattern: /\bplayBuzzer\b/, label: 'playBuzzer' },
  { pattern: /\bregisterStage3Buzz\b/, label: 'registerStage3Buzz' },
  { pattern: /contestant-buzzed/, label: 'contestant-buzzed mood' },
  { pattern: /buzzer-reopened/, label: 'buzzer-reopened mood' },
  { pattern: /buzzer-open/, label: 'buzzer-open mood' },
  { pattern: /trc-buzzer/, label: 'trc-buzzer CSS class' },
  { pattern: /\bBUZZ_IN\b/, label: 'BUZZ_IN action' },
  { pattern: /\bSUBMIT_FF_ANSWER\b/, label: 'SUBMIT_FF_ANSWER action' },
  { pattern: /Fastest Finger/i, label: 'Fastest Finger public label' },
];

const LEGACY_ID_ALLOWED_FILES = new Set([
  'types.ts',
  'config/scoringConfig.ts',
  'engine/storage.ts',
  'TrcQuizArena.tsx',
  'tournaments/MockTournamentService.ts',
]);

test('Buzzer Removal Regression: zero active buzzer symbols, files, CSS classes, or Fastest Finger labels remain in production code', () => {
  const files = collectSourceFiles(ARENA_ROOT);
  assert.ok(files.length > 30, 'Expected full TRC Quiz Arena source tree');

  // Legacy buzzer files must be completely deleted
  const deletedLegacyPaths = [
    path.join(ARENA_ROOT, 'modes', 'fastest-finger', 'BuzzerController.ts'),
    path.join(ARENA_ROOT, 'modes', 'fastest-finger', 'FastestFingerEngine.ts'),
    path.join(ARENA_ROOT, 'modes', 'fastest-finger', 'FastestFingerState.ts'),
    path.join(ARENA_ROOT, 'components', 'FastestFingerStage.tsx'),
  ];
  for (const legacyPath of deletedLegacyPaths) {
    assert.equal(
      fs.existsSync(legacyPath),
      false,
      `Legacy buzzer file still exists: ${legacyPath}`
    );
  }

  for (const absFile of files) {
    const relFile = path.relative(ARENA_ROOT, absFile).replace(/\\/g, '/');
    const content = fs.readFileSync(absFile, 'utf8');

    for (const { pattern, label } of FORBIDDEN_SYMBOLS) {
      assert.equal(
        pattern.test(content),
        false,
        `Forbidden buzzer artifact "${label}" found in ${relFile}`
      );
    }

    // Legacy 'FASTEST_FINGER' identifier may appear ONLY in approved migration files
    if (/FASTEST_FINGER/.test(content) && !LEGACY_ID_ALLOWED_FILES.has(relFile)) {
      assert.fail(
        `Legacy identifier FASTEST_FINGER leaked outside migration adapters in ${relFile}`
      );
    }

    // Check line-by-line for stray "buzz" tokens outside comments and the single legacy migration reader in MockTournamentService.ts
    const lines = content.split('\n');
    for (let i = 0; i < lines.length; i += 1) {
      const trimmed = lines[i].trim();
      if (!/buzz/i.test(trimmed)) continue;
      if (
        trimmed.startsWith('//') ||
        trimmed.startsWith('*') ||
        trimmed.startsWith('/*') ||
        trimmed.startsWith('{/*')
      ) {
        continue;
      }
      if (relFile.startsWith('data/') && /Buzz Aldrin/i.test(trimmed)) {
        continue;
      }
      if (relFile === 'tournaments/MockTournamentService.ts' && /buzzerWins/.test(trimmed)) {
        continue;
      }
      assert.fail(
        `Unexpected active buzzer reference in ${relFile}:${i + 1}: ${trimmed}`
      );
    }
  }
});
