export interface TRCPlayerProfile {
  playerId: string;
  displayName: string;
  avatarUrl?: string;
  initials: string;
  accentColor: string;
  orderIndex: number;
  score: number;
  totalCoinsCollected: number;
  turnsCompleted: number;
  isComputer?: boolean;
  difficulty?: 'easy' | 'normal' | 'hard';
  tagline?: string;
}
