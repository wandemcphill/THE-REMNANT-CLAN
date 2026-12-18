export type CheckersColor = 'dark' | 'light';

export type CheckersRulesetId = 'english_american' | 'international_draughts' | string;

export interface CheckersRulesetConfig {
  id: CheckersRulesetId;
  name: string;
  shortLabel: string;
  description: string;
  boardSize: 8 | 10;
  piecesPerPlayer: 12 | 20;
  menCaptureBackward: boolean;
  flyingKings: boolean;
  mandatoryCapture: boolean;
  mandatoryMaxCapture: boolean; // International Draughts majority-capture law
  promoteOnlyOnStop: boolean; // International Draughts: passing through king row mid-jump does not promote
  isAdminConfigurableProfile?: boolean;
  enabled: boolean;
}

export interface CheckersPiece {
  id: string;
  color: CheckersColor;
  isKing: boolean;
}

export interface BoardCoord {
  row: number;
  col: number;
}

export interface CheckersMove {
  from: BoardCoord;
  to: BoardCoord;
  path: BoardCoord[]; // Full landing path including intermediate multi-jump stops
  captured: BoardCoord[]; // All opponent squares captured in this turn
  promotes: boolean;
  notation: string;
}

export interface CheckersMoveRecord {
  turnNumber: number;
  color: CheckersColor;
  playerId: string;
  playerName: string;
  from: BoardCoord;
  to: BoardCoord;
  path: BoardCoord[];
  captured: BoardCoord[];
  promoted: boolean;
  notation: string;
  timestamp: string;
}

export interface CheckersPlayerState {
  id: string;
  displayName: string;
  avatarInitials: string;
  avatarColor: string;
  rating: number;
  color: CheckersColor;
  piecesRemaining: number;
  kingsCount: number;
  capturesMade: number;
  kingsCreated: number;
  isBot?: boolean;
  botDifficulty?: 'beginner' | 'intermediate' | 'expert';
  connected: boolean;
  timeRemainingSeconds: number;
}

export interface CheckersGameState {
  matchId: string;
  rulesetId: CheckersRulesetId;
  boardSize: 8 | 10;
  board: Array<Array<CheckersPiece | null>>;
  players: [CheckersPlayerState, CheckersPlayerState]; // [0] = dark (moves first), [1] = light
  currentTurn: CheckersColor;
  turnNumber: number;
  quietMovesCount: number; // Moves without capture or man advance (40-move draw rule)
  positionCounts: Record<string, number>; // Threefold repetition detection
  status: 'active' | 'completed';
  winnerColor: CheckersColor | null;
  winnerId: string | null;
  isDraw: boolean;
  endReason?: string;
  drawOfferedBy: CheckersColor | null;
  allowUndo: boolean; // True only in solo mode or custom free rooms where permitted
  history: CheckersMoveRecord[];
  lastMove: CheckersMove | null;
}
