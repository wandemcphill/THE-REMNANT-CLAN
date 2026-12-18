export type PremiumSquareType = 'NONE' | 'DL' | 'TL' | 'DW' | 'TW' | 'CENTER';

export interface ScrabbleTile {
  id: string;
  letter: string; // 'A'-'Z' or '' for unassigned blank
  points: number; // 0 for blank tiles
  isBlank: boolean;
  assignedLetter?: string; // 'A'-'Z' when blank is placed on board
}

export interface PlacedTile {
  row: number;
  col: number;
  tile: ScrabbleTile;
}

export interface ScrabbleBoardCell {
  row: number;
  col: number;
  premium: PremiumSquareType;
  tile: ScrabbleTile | null;
  locked: boolean; // true once committed in a completed turn
}

export interface FormedWord {
  word: string;
  score: number;
  direction: 'H' | 'V';
  cells: Array<{ row: number; col: number; letter: string }>;
}

export interface MoveValidationResult {
  valid: boolean;
  error?: string;
  formedWords: FormedWord[];
  totalScore: number;
  isBingo: boolean; // 7 tiles placed in a single turn (+50 pts)
  invalidWords: string[];
}

export type ScrabbleValidationMode = 'strict_auto' | 'challenge_enabled';

export interface ScrabbleMoveRecord {
  turnNumber: number;
  playerId: string;
  playerName: string;
  action: 'play' | 'exchange' | 'pass' | 'challenge_success' | 'challenge_failed' | 'resign';
  words?: string[];
  pointsAwarded: number;
  placements?: Array<{
    row: number;
    col: number;
    letter: string;
    points: number;
    isBlank: boolean;
  }>;
  exchangedCount?: number;
  challengeTargetTurn?: number;
  timestamp: string;
}

export interface ScrabblePlayerState {
  id: string;
  displayName: string;
  avatarInitials: string;
  avatarColor: string;
  rating: number;
  score: number;
  rack: ScrabbleTile[];
  rackCount: number; // Always safe to show publicly
  isBot?: boolean;
  botDifficulty?: 'beginner' | 'intermediate' | 'expert';
  connected: boolean;
  timeRemainingSeconds: number;
}

export interface PendingChallengeWindow {
  turnNumber: number;
  playerId: string;
  placements: PlacedTile[];
  drawnTileIds: string[];
  pointsAwarded: number;
  formedWords: string[];
  resolved: boolean;
}

export interface ScrabbleGameState {
  matchId: string;
  ruleset: string;
  dictionaryVersion: string;
  validationMode: ScrabbleValidationMode;
  board: ScrabbleBoardCell[][];
  tileBag: ScrabbleTile[];
  tileBagCount: number;
  players: ScrabblePlayerState[];
  currentTurnIndex: number;
  turnNumber: number;
  consecutivePasses: number;
  status: 'active' | 'completed';
  winnerIds: string[];
  isDraw: boolean;
  endReason?: string;
  history: ScrabbleMoveRecord[];
  lastTurnPlacements: Array<{ row: number; col: number }>;
  pendingChallenge: PendingChallengeWindow | null;
}

export interface DictionaryExtensionPack {
  id: string;
  name: string;
  version: string;
  description: string;
  enabled: boolean;
  wordCount: number;
}

export interface IDictionaryAdapter {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly license: string;
  isValidWord(word: string): boolean;
  getExtensionPacks(): DictionaryExtensionPack[];
  setExtensionPackEnabled(packId: string, enabled: boolean): void;
  getWordsByLength(minLen: number, maxLen: number): string[];
  getWordCount(): number;
}
