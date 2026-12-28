import type {
  AttributeGroupKey,
  BoxerBodyType,
  BoxerGender,
  BoxerStance,
  CareerStage,
  CompetitionFormat,
  FighterAppearance,
  FighterCosmetics,
  FightingStyle,
  LockedFighterSnapshot,
  MatchMethod,
  MatchOutcome,
  MatchSummary,
} from "./types";

export interface BoxerCompetitiveMetrics {
  fighterId: string;
  name: string;
  nickname: string;
  gender: BoxerGender;
  division: string;
  fightingStyle: FightingStyle;
  stance: BoxerStance;
  rating: number;
  rd: number;
  volatility: number;
  overallRank: number;
  divisionRank: number;
  proFights: number;
  proWins: number;
  proLosses: number;
  proDraws: number;
  proKos: number;
  proTkos: number;
  proDecisionWins: number;
  knockoutPercentage: number;
  currentWinStreak: number;
  bestWinStreak: number;
  practiceWins: number;
  practiceLosses: number;
  practiceDraws: number;
  practiceKos: number;
  practiceRounds: number;
  practiceSeconds: number;
  followersCount: number;
  likesCount: number;
  giftsReceivedCount: number;
  giftsReceivedTrc: number;
  championshipsWon: number;
  championshipDefences: number;
  inGoodStanding: boolean;
  lastProMatchAt: string | null;
}

export interface ExtendedPublicBoxerProfile {
  id: string;
  name: string;
  nickname: string;
  gender: BoxerGender;
  heightCm: number;
  bodyType: BoxerBodyType;
  fightingStyle: FightingStyle;
  stance: BoxerStance;
  appearance: FighterAppearance;
  equippedCosmetics: FighterCosmetics;
  equippedTechniques: string[];
  attributeGroups: Record<AttributeGroupKey, number>;
  overallAttributeRating: number;
  level: number;
  careerStage: CareerStage;
  division: string;
  metrics: BoxerCompetitiveMetrics;
  recentMatches: MatchSummary[];
  upcomingRooms: Array<{
    roomId: string;
    opponentName: string;
    roomMode: BoxingRoomMode;
    status: BoxingRoomStatus;
    scheduledAt: string | null;
  }>;
  recentGifts: Array<{
    id: string;
    grossAmount: number;
    beneficiaryAmount: number;
    publicAnonymous: boolean;
    createdAt: string;
  }>;
  achievements: string[];
}

export type FightRequestKind = "ranked_professional" | "tournament_entry";
export type FightRequestStatus = "open" | "accepted" | "withdrawn" | "expired";

export interface FightRequestRecord {
  id: string;
  requestKind: FightRequestKind;
  fighterId: string;
  fighterName: string;
  division: string;
  minRating: number;
  maxRating: number;
  minRank: number | null;
  maxRank: number | null;
  preferredRounds: number;
  preferredSchedule: string;
  description: string;
  tournamentId: string | null;
  requesterRatingSnapshot: number;
  requesterRankSnapshot: number | null;
  isPublic: boolean;
  status: FightRequestStatus;
  acceptedByFighterId: string | null;
  acceptedRoomId: string | null;
  createdAt: string;
}

export type ChallengeStatus =
  | "pending"
  | "accepted"
  | "declined"
  | "withdrawn"
  | "expired"
  | "completed";

export interface DirectChallengeRecord {
  id: string;
  challengerFighterId: string;
  challengerFighterName: string;
  targetFighterId: string;
  targetFighterName: string;
  division: string;
  roundsScheduled: number;
  isRanked: boolean;
  message: string;
  roomId: string | null;
  status: ChallengeStatus;
  expiresAt: string;
  createdAt: string;
}

export type BoxingRoomMode =
  | "practice"
  | "professional"
  | "tournament"
  | "heavyweight_championship";

export type BoxingRoomStatus =
  | "waiting"
  | "scheduled"
  | "live"
  | "completed"
  | "cancelled";

export interface AuthoritativeBoxerCorner {
  fighterId: string;
  name: string;
  style: FightingStyle;
  stance: BoxerStance;
  hp: number;
  stamina: number;
  guard: number;
  x: number;
  z: number;
  knockdownsTotal: number;
  knockdownsRound: number;
  thrownTotal: number;
  landedTotal: number;
  lastAction: string;
  actionCooldownUntilMs: number;
  invulnerableUntilMs: number;
  counterWindowUntilMs: number;
}

export interface AuthoritativeBoutState {
  phase: "waiting" | "live" | "knockdown" | "round_break" | "completed";
  round: number;
  roundsScheduled: number;
  roundDurationSec: number;
  clockSec: number;
  tickSeq: number;
  red: AuthoritativeBoxerCorner;
  blue: AuthoritativeBoxerCorner;
  countNumber: number;
  whoIsDown: "red" | "blue" | null;
  outcome?: {
    winnerCorner: "red" | "blue" | "draw";
    outcomeForRed: MatchOutcome;
    method: MatchMethod;
    judgeScores: [string, string, string];
  };
  events: MatchTimelineEvent[];
}

export interface BoxingRoomRecord {
  id: string;
  roomMode: BoxingRoomMode;
  visibility: "public" | "private";
  status: BoxingRoomStatus;
  division: string;
  roundsScheduled: number;
  redFighterId: string;
  redSnapshot: LockedFighterSnapshot;
  blueFighterId: string | null;
  blueSnapshot: LockedFighterSnapshot | null;
  sourceRequestId: string | null;
  sourceChallengeId: string | null;
  tournamentId: string | null;
  championshipId: string | null;
  winnerFighterId: string | null;
  spectatorsCount: number;
  combatState: AuthoritativeBoutState;
  scheduledAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface MatchTimelineEvent {
  id: number;
  roundNumber: number;
  timestampSec: number;
  eventType:
    | "knockdown"
    | "knockout"
    | "combo_exchange"
    | "body_rip"
    | "clean_slip"
    | "round_end"
    | "championship_win";
  actorCorner: "red" | "blue";
  summary: string;
}

export type MatchHighlightAspectRatio = "9:16" | "4:5" | "1:1" | "16:9";

export interface MatchHighlightRecord {
  id: string;
  roomId: string | null;
  matchId: string | null;
  fighterId: string;
  title: string;
  aspectRatio: MatchHighlightAspectRatio;
  durationSec: number;
  eventsIncluded: MatchTimelineEvent[];
  isPublic: boolean;
  shareCount: number;
  createdAt: string;
}

export type ChampionshipLifecycleStatus =
  | "qualification_announced"
  | "registration_open"
  | "qualifying"
  | "finalists_confirmed"
  | "in_progress"
  | "completed";

export interface OfficialChampionshipRecord {
  id: string;
  seasonName: string;
  division: "Heavyweight";
  status: ChampionshipLifecycleStatus;
  minProWins: number;
  minRating: number;
  championFighterId: string | null;
  scheduledAt: string | null;
  createdAt: string;
}

export interface ChampionshipQualificationRecord {
  id: string;
  championshipId: string;
  fighterId: string;
  fighterName: string;
  division: string;
  rating: number;
  proWins: number;
  seed: number | null;
  status: "pending" | "approved" | "rejected" | "finalist" | "eliminated";
  notes: string;
}

export interface TitleHistoryRecord {
  id: string;
  championshipId: string;
  championFighterId: string;
  championNameSnapshot: string;
  defeatedFighterId: string | null;
  defeatedNameSnapshot: string | null;
  isTitleDefence: boolean;
  method: string;
  endedRound: number;
  awardedAt: string;
}

export type LeaderboardCategory =
  | "pound_for_pound"
  | "division"
  | "most_wins"
  | "most_kos"
  | "ko_percentage"
  | "best_streak"
  | "most_championships"
  | "most_title_defences";

export interface BoxingLeaderboardEntry {
  rankPosition: number;
  fighterId: string;
  name: string;
  division: string;
  fightingStyle: FightingStyle;
  rating: number;
  rd: number;
  proRecord: string;
  proWins: number;
  proKos: number;
  knockoutPercentage: number;
  bestWinStreak: number;
  championshipsWon: number;
  championshipDefences: number;
  qualified: boolean;
}

export interface BoxingTournamentFixtureRecord {
  id: string;
  tournamentId: string;
  roundNumber: number;
  matchIndex: number;
  redFighterId: string | null;
  blueFighterId: string | null;
  redCheckedIn: boolean;
  blueCheckedIn: boolean;
  roomId: string | null;
  winnerFighterId: string | null;
  status: "pending" | "ready" | "live" | "completed";
}
