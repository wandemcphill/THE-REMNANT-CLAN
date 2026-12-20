import { formatScoreValue, formatSignedPoints } from './scoring';

export type AudienceChatCategory =
  | 'match-start'
  | 'perfect-speed'
  | 'correct-speed'
  | 'wrong-penalty'
  | 'streak'
  | 'lead-change'
  | 'skip-safe'
  | 'ladder-climb'
  | 'ladder-fall'
  | 'briefcase-claim';

export type AudienceAccentTone =
  | 'gold'
  | 'emerald'
  | 'coral'
  | 'sky'
  | 'violet'
  | 'slate';

export interface AudienceChatMessage {
  id: string;
  handle: string;
  seatLabel: string;
  text: string;
  category: AudienceChatCategory;
  accentTone: AudienceAccentTone;
  tagLabel: string;
  pointsDelta?: number;
  roundNumber?: number;
}

export type AudienceReactionEvent =
  | {
      type: 'match-start';
      modeLabel: string;
      playerName: string;
      contestantCount: number;
    }
  | {
      type: 'round-resolved';
      roundNumber: number;
      modeLabel: string;
      playerName: string;
      playerOutcome: 'correct' | 'wrong' | 'skipped' | 'timeout';
      playerPointsDelta: number;
      playerTotalScore: number;
      playerResponseMs: number | null;
      playerStreak: number;
      isPerfectSpeed: boolean;
      fastestCorrectName?: string | null;
      fastestCorrectMs?: number | null;
      previousLeaderName?: string | null;
      newLeaderName: string;
      newLeaderScore: number;
      notableRivalEvent?: {
        name: string;
        pointsDelta: number;
        totalScore: number;
        isPerfectSpeed?: boolean;
      } | null;
    }
  | {
      type: 'elada-outcome';
      stage: 1 | 2 | 3;
      outcomeType:
        | 'correct'
        | 'wrong'
        | 'skipped'
        | 'timeout'
        | 'failed-challenge'
        | 'simultaneous-resolved'
        | 'tiebreak-required'
        | 'briefcase-claimed';
      actorName: string;
      pointsDelta: number;
      totalScore: number;
      newRung: number;
      maxRungs: number;
      responseMs?: number | null;
      isPerfectSpeed?: boolean;
      leaderName?: string;
      leaderRung?: number;
      roundNumber?: number;
    };

interface AudienceMemberProfile {
  handle: string;
  seatLabel: string;
}

const AUDIENCE_MEMBERS: readonly AudienceMemberProfile[] = [
  { handle: '@LagosFrontRow', seatLabel: 'Row A' },
  { handle: '@AbujaStudioFan', seatLabel: 'VIP Box' },
  { handle: '@AccraQuizWatch', seatLabel: 'Gallery' },
  { handle: '@LondonStageView', seatLabel: 'Balcony' },
  { handle: '@EnuguSectionB', seatLabel: 'Row B' },
  { handle: '@NairobiTrivia', seatLabel: 'Front Row' },
  { handle: '@PortHarcourtLive', seatLabel: 'Row C' },
  { handle: '@TorontoTRC', seatLabel: 'Gallery' },
  { handle: '@KigaliWatch', seatLabel: 'Balcony' },
  { handle: '@IbadanCheering', seatLabel: 'Row A' },
  { handle: '@HoustonStudio', seatLabel: 'VIP Box' },
  { handle: '@CapeTownQuiz', seatLabel: 'Row D' },
] as const;

function nextSeededIndex(seed: number, salt: number, length: number): number {
  const mixed = Math.imul((seed ^ (salt * 2654435761)) >>> 0, 1597334677) >>> 0;
  return length > 0 ? mixed % length : 0;
}

function pickMember(seed: number, salt: number): AudienceMemberProfile {
  return AUDIENCE_MEMBERS[nextSeededIndex(seed, salt, AUDIENCE_MEMBERS.length)];
}

function pickTemplate(templates: readonly string[], seed: number, salt: number): string {
  return templates[nextSeededIndex(seed, salt, templates.length)];
}

function formatSec(ms: number | null | undefined): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return '0.0s';
  return `${(Math.max(0, ms) / 1000).toFixed(1)}s`;
}

export function createInitialAudienceFeed(params: {
  modeLabel: string;
  playerName: string;
  contestantCount: number;
  seed?: number;
}): AudienceChatMessage[] {
  const seed = params.seed ?? 101;
  const m1 = pickMember(seed, 11);
  const m2 = pickMember(seed, 29);

  return [
    {
      id: `aud-init-${seed}-1`,
      handle: m1.handle,
      seatLabel: m1.seatLabel,
      text: `Studio lights are up for ${params.modeLabel}! ${params.contestantCount} contestants on stage — let's go ${params.playerName}!`,
      category: 'match-start',
      accentTone: 'sky',
      tagLabel: 'STUDIO LIVE',
    },
    {
      id: `aud-init-${seed}-2`,
      handle: m2.handle,
      seatLabel: m2.seatLabel,
      text: 'Remember: answer within 5 seconds for the full +200 speed bonus, and watch out for that −150 miss!',
      category: 'match-start',
      accentTone: 'gold',
      tagLabel: 'TIP',
    },
  ];
}

export function generateAudienceReactions(
  event: AudienceReactionEvent,
  seed = 1
): AudienceChatMessage[] {
  if (event.type === 'match-start') {
    return createInitialAudienceFeed({
      modeLabel: event.modeLabel,
      playerName: event.playerName,
      contestantCount: event.contestantCount,
      seed,
    });
  }

  const out: AudienceChatMessage[] = [];

  if (event.type === 'round-resolved') {
    const scoreText = formatScoreValue(event.playerTotalScore);
    const deltaText = formatSignedPoints(event.playerPointsDelta);
    const secText = formatSec(event.playerResponseMs);
    const baseSalt = event.roundNumber * 37 + seed;

    // 1. Primary reaction to player's speed bonus, wrong deduction, skip, or timeout
    if (event.playerOutcome === 'correct') {
      if (event.isPerfectSpeed || event.playerPointsDelta >= 200) {
        const member = pickMember(baseSalt, 3);
        const text = pickTemplate(
          [
            `LIGHTNING REFLEXES! ${event.playerName} locked in at ${secText} for ${deltaText} — sitting on ${scoreText} pts!`,
            `Full +200 speed bonus in ${secText}! ${event.playerName} is flying on the studio floor (${scoreText} pts)!`,
            `Sub-5-second strike from ${event.playerName} (${secText})! ${deltaText} straight to the board — ${scoreText} pts!`,
          ],
          baseSalt,
          5
        );
        out.push({
          id: `aud-r${event.roundNumber}-perf-${baseSalt}`,
          handle: member.handle,
          seatLabel: member.seatLabel,
          text,
          category: 'perfect-speed',
          accentTone: 'gold',
          tagLabel: `${deltaText} SPEED`,
          pointsDelta: event.playerPointsDelta,
          roundNumber: event.roundNumber,
        });
      } else {
        const member = pickMember(baseSalt, 7);
        const text = pickTemplate(
          [
            `Clean hit by ${event.playerName} in ${secText} for ${deltaText}! Total climbs to ${scoreText} pts.`,
            `Solid read from ${event.playerName} (${secText}) — banks ${deltaText} to reach ${scoreText} pts!`,
            `Nice composure! ${event.playerName} scores ${deltaText} in ${secText} and moves to ${scoreText} pts.`,
          ],
          baseSalt,
          9
        );
        out.push({
          id: `aud-r${event.roundNumber}-corr-${baseSalt}`,
          handle: member.handle,
          seatLabel: member.seatLabel,
          text,
          category: 'correct-speed',
          accentTone: 'emerald',
          tagLabel: `${deltaText} PTS`,
          pointsDelta: event.playerPointsDelta,
          roundNumber: event.roundNumber,
        });
      }

      if (event.playerStreak >= 3) {
        const streakMember = pickMember(baseSalt, 13);
        out.push({
          id: `aud-r${event.roundNumber}-streak-${baseSalt}`,
          handle: streakMember.handle,
          seatLabel: streakMember.seatLabel,
          text: `${event.playerStreak} IN A ROW for ${event.playerName}! The front row is on its feet!`,
          category: 'streak',
          accentTone: 'violet',
          tagLabel: `${event.playerStreak}x STREAK`,
          roundNumber: event.roundNumber,
        });
      }
    } else if (event.playerOutcome === 'wrong') {
      const member = pickMember(baseSalt, 17);
      const negativeNote =
        event.playerTotalScore < 0
          ? `drops into negative territory at ${scoreText} pts!`
          : `slides back to ${scoreText} pts.`;
      const text = pickTemplate(
        [
          `Ooh, tough −150 hit for ${event.playerName} — ${negativeNote} Shake it off!`,
          `The crowd gasps! ${event.playerName} takes the −150 deduction and ${negativeNote}`,
          `Brutal swing! −150 off ${event.playerName}'s tally — ${negativeNote} Next question is yours!`,
        ],
        baseSalt,
        19
      );
      out.push({
        id: `aud-r${event.roundNumber}-wrong-${baseSalt}`,
        handle: member.handle,
        seatLabel: member.seatLabel,
        text,
        category: 'wrong-penalty',
        accentTone: 'coral',
        tagLabel: '−150 HIT',
        pointsDelta: event.playerPointsDelta,
        roundNumber: event.roundNumber,
      });
    } else if (event.playerOutcome === 'skipped') {
      const member = pickMember(baseSalt, 23);
      out.push({
        id: `aud-r${event.roundNumber}-skip-${baseSalt}`,
        handle: member.handle,
        seatLabel: member.seatLabel,
        text: `Smart discipline from ${event.playerName} — skips safely at 0 pts to protect ${scoreText} pts!`,
        category: 'skip-safe',
        accentTone: 'slate',
        tagLabel: 'SAFE SKIP',
        pointsDelta: 0,
        roundNumber: event.roundNumber,
      });
    } else {
      const member = pickMember(baseSalt, 25);
      out.push({
        id: `aud-r${event.roundNumber}-to-${baseSalt}`,
        handle: member.handle,
        seatLabel: member.seatLabel,
        text: `Clock ran out on ${event.playerName} — 0 pts awarded, holding at ${scoreText} pts.`,
        category: 'skip-safe',
        accentTone: 'slate',
        tagLabel: 'TIME UP',
        pointsDelta: 0,
        roundNumber: event.roundNumber,
      });
    }

    // 2. Lead change reaction
    if (
      event.previousLeaderName &&
      event.newLeaderName &&
      event.previousLeaderName !== event.newLeaderName
    ) {
      const leadMember = pickMember(baseSalt, 31);
      out.push({
        id: `aud-r${event.roundNumber}-lead-${baseSalt}`,
        handle: leadMember.handle,
        seatLabel: leadMember.seatLabel,
        text: `LEAD CHANGE! ${event.newLeaderName} overtakes ${event.previousLeaderName} for #1 with ${formatScoreValue(event.newLeaderScore)} pts!`,
        category: 'lead-change',
        accentTone: 'gold',
        tagLabel: 'NEW #1',
        roundNumber: event.roundNumber,
      });
    } else if (
      event.notableRivalEvent &&
      event.notableRivalEvent.name !== event.playerName
    ) {
      const rival = event.notableRivalEvent;
      const rivalMember = pickMember(baseSalt, 37);
      if (rival.pointsDelta >= 180) {
        out.push({
          id: `aud-r${event.roundNumber}-rival-${baseSalt}`,
          handle: rivalMember.handle,
          seatLabel: rivalMember.seatLabel,
          text: `Watch out — ${rival.name} just fired back with ${formatSignedPoints(rival.pointsDelta)} (${formatScoreValue(rival.totalScore)} pts)!`,
          category: rival.isPerfectSpeed ? 'perfect-speed' : 'correct-speed',
          accentTone: 'sky',
          tagLabel: `${rival.name.toUpperCase()}`,
          pointsDelta: rival.pointsDelta,
          roundNumber: event.roundNumber,
        });
      } else if (rival.pointsDelta <= -150) {
        out.push({
          id: `aud-r${event.roundNumber}-rivalmiss-${baseSalt}`,
          handle: rivalMember.handle,
          seatLabel: rivalMember.seatLabel,
          text: `Huge opening! ${rival.name} just lost −150 and slipped to ${formatScoreValue(rival.totalScore)} pts!`,
          category: 'wrong-penalty',
          accentTone: 'emerald',
          tagLabel: 'RIVAL MISS',
          pointsDelta: rival.pointsDelta,
          roundNumber: event.roundNumber,
        });
      }
    }

    return out;
  }

  // Elada Ladder Match outcomes
  const baseSalt = (event.roundNumber ?? 1) * 41 + event.stage * 17 + seed;
  const scoreText = formatScoreValue(event.totalScore);
  const deltaText = formatSignedPoints(event.pointsDelta);

  if (event.outcomeType === 'briefcase-claimed') {
    const member = pickMember(baseSalt, 3);
    out.push({
      id: `aud-elada-win-${baseSalt}`,
      handle: member.handle,
      seatLabel: member.seatLabel,
      text: `THE STUDIO ERUPTS! ${event.actorName} reaches Rung ${event.maxRungs} and claims the TRC Championship Briefcase!`,
      category: 'briefcase-claim',
      accentTone: 'gold',
      tagLabel: 'BRIEFCASE',
      pointsDelta: event.pointsDelta,
      roundNumber: event.roundNumber,
    });
    return out;
  }

  if (event.outcomeType === 'correct') {
    const member = pickMember(baseSalt, 7);
    const speedBit = event.isPerfectSpeed
      ? `blistering ${formatSec(event.responseMs)} (+200 speed!)`
      : `${deltaText} pts`;
    out.push({
      id: `aud-elada-up-${baseSalt}`,
      handle: member.handle,
      seatLabel: member.seatLabel,
      text: `CLIMB! ${event.actorName} steps up to Rung ${event.newRung}/${event.maxRungs} with ${speedBit} (${scoreText} pts)!`,
      category: event.isPerfectSpeed ? 'perfect-speed' : 'ladder-climb',
      accentTone: event.isPerfectSpeed ? 'gold' : 'emerald',
      tagLabel: `RUNG ${event.newRung}`,
      pointsDelta: event.pointsDelta,
      roundNumber: event.roundNumber,
    });
  } else if (
    event.outcomeType === 'wrong' ||
    event.outcomeType === 'failed-challenge'
  ) {
    const member = pickMember(baseSalt, 11);
    const reason =
      event.outcomeType === 'failed-challenge'
        ? 'failed the Stage 2 challenge'
        : 'missed the answer';
    out.push({
      id: `aud-elada-down-${baseSalt}`,
      handle: member.handle,
      seatLabel: member.seatLabel,
      text: `OUCH! ${event.actorName} ${reason} — −150 pts (${scoreText} total) and drops to Rung ${event.newRung}!`,
      category: 'ladder-fall',
      accentTone: 'coral',
      tagLabel: '−150 · RUNG −1',
      pointsDelta: event.pointsDelta,
      roundNumber: event.roundNumber,
    });
  } else if (event.outcomeType === 'skipped' || event.outcomeType === 'timeout') {
    const member = pickMember(baseSalt, 15);
    out.push({
      id: `aud-elada-hold-${baseSalt}`,
      handle: member.handle,
      seatLabel: member.seatLabel,
      text: `${event.actorName} holds position at Rung ${event.newRung}/${event.maxRungs} (${scoreText} pts) — zero deduction.`,
      category: 'skip-safe',
      accentTone: 'slate',
      tagLabel: event.outcomeType === 'skipped' ? 'SAFE SKIP' : 'TIME UP',
      pointsDelta: 0,
      roundNumber: event.roundNumber,
    });
  } else {
    const member = pickMember(baseSalt, 19);
    const leadNote =
      event.leaderName && typeof event.leaderRung === 'number'
        ? ` ${event.leaderName} leads at Rung ${event.leaderRung}/${event.maxRungs}!`
        : '';
    out.push({
      id: `aud-elada-s3-${baseSalt}`,
      handle: member.handle,
      seatLabel: member.seatLabel,
      text: `Stage 3 Simultaneous Sudden Death resolved — every ladder moved at once!${leadNote}`,
      category: 'lead-change',
      accentTone: 'violet',
      tagLabel: 'SUDDEN DEATH',
      roundNumber: event.roundNumber,
    });
  }

  return out;
}

export function appendAudienceMessages(
  existing: AudienceChatMessage[],
  incoming: AudienceChatMessage[],
  maxItems = 24
): AudienceChatMessage[] {
  if (incoming.length === 0) return existing;
  const seen = new Set(existing.map((m) => m.id));
  const uniqueIncoming = incoming.filter((m) => !seen.has(m.id));
  if (uniqueIncoming.length === 0) return existing;
  const merged = [...existing, ...uniqueIncoming];
  return merged.length > maxItems ? merged.slice(merged.length - maxItems) : merged;
}
