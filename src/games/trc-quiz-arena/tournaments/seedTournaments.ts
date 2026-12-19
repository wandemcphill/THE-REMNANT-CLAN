import type { AvatarId } from '../types';
import { getPresetPrizeTiers } from './prizePool';
import {
  generateInitialBracket,
  simulateFullTournamentToChampion,
  simulatePendingMatchesInCurrentRound,
} from './bracketEngine';
import type { Tournament, TournamentContestant } from './types';

const DEMO_CONTESTANT_NAMES: readonly string[] = [
  'Adaeze O.', 'Tunde B.', 'Zuri M.', 'Kemi A.', 'Emeka N.', 'Chisom E.',
  'Damilola S.', 'Yusuf K.', 'Ngozi U.', 'Ibrahim D.', 'Tobi F.', 'Amaka I.',
  'Seyi R.', 'Femi W.', 'Hauwa Z.', 'Kelechi C.', 'Bola G.', 'Nneka P.',
  'Uche J.', 'Rukayat L.', 'Obinna V.', 'Simi T.', 'Wale H.', 'Chidinma O.',
  'Sadiq A.', 'Efe M.', 'Kofi A.', 'Ama B.', 'Kwame D.', 'Abena S.',
  'Lerato N.', 'Thabo M.', 'Zanele K.', 'Wanjiku W.', 'Kamau O.', 'Amina H.',
  'Bramwell C.', 'Nadia B.', 'Yemi K.', 'Folake D.', 'Chuka I.', 'Lola A.',
  'Sola P.', 'Jide O.', 'Mofe R.', 'Aisha M.', 'Timi B.', 'Tope E.',
  'Gideon S.', 'Esther N.', 'Caleb O.', 'Grace A.', 'Samuel T.', 'Hannah K.',
  'Daniel P.', 'Precious U.', 'Victor E.', 'Peace I.', 'David M.', 'Miracle C.',
];

const AVATAR_CYCLE: readonly AvatarId[] = [
  'adaeze',
  'tunde',
  'zuri',
  'kemi',
  'emeka',
  'player',
];

export function generateSimulatedContestants(params: {
  count: number;
  startSeed?: number;
  excludeNames?: Set<string>;
  idPrefix?: string;
}): TournamentContestant[] {
  const {
    count,
    startSeed = 1,
    excludeNames = new Set<string>(),
    idPrefix = 'bot',
  } = params;

  const list: TournamentContestant[] = [];
  const now = Date.now();
  let nameCursor = 0;

  for (let i = 0; i < count; i += 1) {
    let base = DEMO_CONTESTANT_NAMES[nameCursor % DEMO_CONTESTANT_NAMES.length];
    nameCursor += 1;
    let tries = 0;
    while (excludeNames.has(base.toLowerCase()) && tries < 70) {
      base = DEMO_CONTESTANT_NAMES[nameCursor % DEMO_CONTESTANT_NAMES.length];
      nameCursor += 1;
      tries += 1;
    }
    const suffix = i >= DEMO_CONTESTANT_NAMES.length ? ` #${i + 1}` : '';
    const displayName = `${base}${suffix}`;
    excludeNames.add(displayName.toLowerCase());

    list.push({
      id: `${idPrefix}-${startSeed + i}`,
      displayName,
      avatarId: AVATAR_CYCLE[(startSeed + i - 1) % AVATAR_CYCLE.length],
      isHuman: false,
      isOrganizer: false,
      isSimulated: true,
      seed: startSeed + i,
      registeredAtIso: new Date(now - (count - i) * 60_000).toISOString(),
      checkedIn: i < Math.ceil(count * 0.85),
      eliminatedInRound: null,
      finalPlacement: null,
      cumulativeScore: 0,
      matchesPlayed: 0,
      matchesWon: 0,
    });
  }

  return list;
}

export function createSeededDemoTournaments(): Tournament[] {
  const now = Date.now();
  const inMinutes = (m: number) => new Date(now + m * 60_000).toISOString();
  const agoMinutes = (m: number) => new Date(now - m * 60_000).toISOString();

  // 1. 60-Player Grand Championship (Speed Challenge · 6-player heats · Top 2 advance · Coin Entry Demo)
  const grandEntrants = generateSimulatedContestants({
    count: 59,
    startSeed: 1,
    idPrefix: 'grand60-bot',
  });
  const grandChampionship: Tournament = {
    id: 'trc-grand-60',
    createdAtIso: agoMinutes(180),
    startedAtIso: null,
    completedAtIso: null,
    organizerId: 'host-studio-1',
    organizerName: 'TRC Broadcast Desk',
    organizerAvatarId: 'kemi',
    status: 'UPCOMING',
    rulesLocked: false,
    settings: {
      title: 'TRC 60-Player Grand Championship',
      description:
        'Flagship 60-competitor Speed Challenge championship! Six-player studio heats where everyone answers the same question simultaneously for speed points (+200 max in 0–5s) with Top 2 advancing.',
      category: 'mixed',
      officialHostId: 'chidi',
      artworkTheme: 'royal-gold',
      competitiveMode: 'SPEED_CHALLENGE',
      matchFormat: 6,
      advancingPerMatch: 2,
      maxCapacity: 60,
      difficulty: 'standard',
      questionsPerMatch: 5,
      responseDeadlineSeconds: 30,
      aiLevel: 'contender',
      launchMode: 'MANUAL',
      scheduledStartIso: inMinutes(35),
      registrationDeadlineIso: inMinutes(25),
      checkInWindowMinutes: 15,
      visibility: 'PUBLIC',
      isRoomLocked: false,
      roomCode: null,
      allowSpectators: true,
      allowSpectatorsWithoutCode: true,
      entryType: 'COIN_ENTRY',
      entryFeeCoins: 250,
      prizeDistribution: {
        preset: 'TOP_3',
        tiers: getPresetPrizeTiers('TOP_3'),
      },
    },
    contestants: grandEntrants,
    spectators: [
      { id: 'spec-1', displayName: 'Chinedu (Spectator)', joinedAtIso: agoMinutes(12), watchingMatchId: null },
      { id: 'spec-2', displayName: 'Bisi (Spectator)', joinedAtIso: agoMinutes(8), watchingMatchId: null },
    ],
    bracket: null,
    result: null,
    inviteSlug: 'trc-grand-60',
    spectatorSlug: 'watch-trc-grand-60',
    isSeededDemo: true,
  };

  // 2. Discoverable LOCKED 4-Player Coin Invitational (6-digit leading-zero code "042819", Spectators allowed WITHOUT code!)
  const lockedEntrants = generateSimulatedContestants({
    count: 11,
    startSeed: 1,
    idPrefix: 'vip-bot',
  });
  const lockedInvitational: Tournament = {
    id: 'trc-locked-capitals',
    createdAtIso: agoMinutes(120),
    startedAtIso: null,
    completedAtIso: null,
    organizerId: 'host-adaeze',
    organizerName: 'Adaeze Studio League',
    organizerAvatarId: 'adaeze',
    status: 'UPCOMING',
    rulesLocked: false,
    settings: {
      title: 'World Capitals VIP Invitational',
      description:
        'Locked 4-player Speed Challenge room testing Countries mastery — capitals, official languages, and world flags. Competitors need the organizer’s 6-digit access code; spectators may watch live without a code.',
      category: 'countries',
      artworkTheme: 'electric-cyan',
      competitiveMode: 'SPEED_CHALLENGE',
      matchFormat: 4,
      advancingPerMatch: 2,
      maxCapacity: 16,
      difficulty: 'standard',
      questionsPerMatch: 5,
      responseDeadlineSeconds: 30,
      aiLevel: 'champion',
      launchMode: 'SCHEDULED',
      scheduledStartIso: inMinutes(45),
      registrationDeadlineIso: inMinutes(30),
      checkInWindowMinutes: 10,
      visibility: 'PUBLIC',
      isRoomLocked: true,
      roomCode: '042819',
      allowSpectators: true,
      allowSpectatorsWithoutCode: true,
      entryType: 'COIN_ENTRY',
      entryFeeCoins: 500,
      prizeDistribution: {
        preset: 'TOP_2',
        tiers: getPresetPrizeTiers('TOP_2'),
      },
    },
    contestants: lockedEntrants,
    spectators: [
      { id: 'spec-3', displayName: 'Niyi (Spectator)', joinedAtIso: agoMinutes(5), watchingMatchId: null },
    ],
    bracket: null,
    result: null,
    inviteSlug: 'vip-capitals-042',
    spectatorSlug: 'watch-vip-capitals',
    isSeededDemo: true,
  };

  // 3. Risk & Reward 1v1 Football Cup (Open, Free, 7/8 so user completes the 8-player bracket!)
  const footballEntrants = generateSimulatedContestants({
    count: 7,
    startSeed: 1,
    idPrefix: 'fb1v1-bot',
  });
  const footballCup: Tournament = {
    id: 'trc-football-1v1',
    createdAtIso: agoMinutes(90),
    startedAtIso: null,
    completedAtIso: null,
    organizerId: 'host-emeka',
    organizerName: 'Emeka Matchday Arena',
    organizerAvatarId: 'emeka',
    status: 'UPCOMING',
    rulesLocked: false,
    settings: {
      title: 'Matchday Football 1v1 Knockout',
      description:
        'Pure Risk & Reward head-to-head football duels! Answer fast for max points, skip safely to avoid −150 penalties, and advance through knockout rounds.',
      category: 'football',
      artworkTheme: 'emerald-pitch',
      competitiveMode: 'RISK_REWARD',
      matchFormat: 2,
      advancingPerMatch: 1,
      maxCapacity: 8,
      difficulty: 'standard',
      questionsPerMatch: 5,
      responseDeadlineSeconds: 30,
      aiLevel: 'contender',
      launchMode: 'MANUAL',
      scheduledStartIso: inMinutes(20),
      registrationDeadlineIso: inMinutes(15),
      checkInWindowMinutes: 10,
      visibility: 'PUBLIC',
      isRoomLocked: false,
      roomCode: null,
      allowSpectators: true,
      allowSpectatorsWithoutCode: true,
      entryType: 'FREE',
      entryFeeCoins: 0,
      prizeDistribution: {
        preset: 'WINNER_TAKES_ALL',
        tiers: getPresetPrizeTiers('WINNER_TAKES_ALL'),
      },
    },
    contestants: footballEntrants,
    spectators: [],
    bracket: null,
    result: null,
    inviteSlug: 'football-1v1-cup',
    spectatorSlug: 'watch-football-1v1',
    isSeededDemo: true,
  };

  // 4. LIVE Broadcast 3-Player Showdown (Bible Quiz · Risk & Reward · Locked Room Watchable by Spectators!)
  const bibleEntrants = generateSimulatedContestants({
    count: 9,
    startSeed: 1,
    idPrefix: 'bible-bot',
  });
  let liveBibleShowdown: Tournament = {
    id: 'trc-live-bible-3p',
    createdAtIso: agoMinutes(150),
    startedAtIso: agoMinutes(18),
    completedAtIso: null,
    organizerId: 'host-zuri',
    organizerName: 'Zuri Studio Classics',
    organizerAvatarId: 'zuri',
    status: 'LIVE',
    rulesLocked: true,
    settings: {
      title: 'Live Bible Quiz 3-Player Cup',
      description:
        'Currently live on Studio One! Three-player Risk & Reward heats with 1 advancing from each heat into the Grand Final. Tune in via Spectator View.',
      category: 'bible-quiz',
      artworkTheme: 'violet-prime',
      competitiveMode: 'RISK_REWARD',
      matchFormat: 3,
      advancingPerMatch: 1,
      maxCapacity: 9,
      difficulty: 'standard',
      questionsPerMatch: 5,
      responseDeadlineSeconds: 30,
      aiLevel: 'contender',
      launchMode: 'MANUAL',
      scheduledStartIso: agoMinutes(20),
      registrationDeadlineIso: agoMinutes(25),
      checkInWindowMinutes: 10,
      visibility: 'PUBLIC',
      isRoomLocked: true,
      roomCode: '007316',
      allowSpectators: true,
      allowSpectatorsWithoutCode: true,
      entryType: 'FREE',
      entryFeeCoins: 0,
      prizeDistribution: {
        preset: 'WINNER_TAKES_ALL',
        tiers: getPresetPrizeTiers('WINNER_TAKES_ALL'),
      },
    },
    contestants: bibleEntrants,
    spectators: [
      { id: 'spec-10', displayName: 'Grace (Spectator)', joinedAtIso: agoMinutes(10), watchingMatchId: null },
      { id: 'spec-11', displayName: 'Tunde (Spectator)', joinedAtIso: agoMinutes(6), watchingMatchId: null },
      { id: 'spec-12', displayName: 'Kola (Spectator)', joinedAtIso: agoMinutes(3), watchingMatchId: null },
    ],
    bracket: null,
    result: null,
    inviteSlug: 'bible-live-3p',
    spectatorSlug: 'watch-bible-live-3p',
    isSeededDemo: true,
  };
  liveBibleShowdown = {
    ...liveBibleShowdown,
    bracket: generateInitialBracket(liveBibleShowdown, 44019),
  };
  // Complete Round 1 automatically so Semifinals/Final is LIVE & watchable right away!
  liveBibleShowdown = simulatePendingMatchesInCurrentRound(liveBibleShowdown, true);

  // 5. COMPLETED Inaugural Languages Championship (shows finished bracket, Champion & Prize Preview)
  const langEntrants = generateSimulatedContestants({
    count: 12,
    startSeed: 1,
    idPrefix: 'lang-bot',
  });
  let completedLanguagesCup: Tournament = {
    id: 'trc-completed-languages',
    createdAtIso: agoMinutes(420),
    startedAtIso: agoMinutes(320),
    completedAtIso: null,
    organizerId: 'host-tunde',
    organizerName: 'Tunde Global Trivia',
    organizerAvatarId: 'tunde',
    status: 'UPCOMING',
    rulesLocked: false,
    settings: {
      title: 'World Languages Masters Cup',
      description:
        'Completed 12-player 4-man Speed Challenge championship celebrating national capitals, languages, and flags across every continent.',
      category: 'countries',
      artworkTheme: 'crimson-stage',
      competitiveMode: 'SPEED_CHALLENGE',
      matchFormat: 4,
      advancingPerMatch: 1,
      maxCapacity: 12,
      difficulty: 'challenge',
      questionsPerMatch: 5,
      responseDeadlineSeconds: 30,
      aiLevel: 'champion',
      launchMode: 'MANUAL',
      scheduledStartIso: agoMinutes(330),
      registrationDeadlineIso: agoMinutes(340),
      checkInWindowMinutes: 10,
      visibility: 'PUBLIC',
      isRoomLocked: false,
      roomCode: null,
      allowSpectators: true,
      allowSpectatorsWithoutCode: true,
      entryType: 'COIN_ENTRY',
      entryFeeCoins: 200,
      prizeDistribution: {
        preset: 'TOP_3',
        tiers: getPresetPrizeTiers('TOP_3'),
      },
    },
    contestants: langEntrants,
    spectators: [
      { id: 'spec-20', displayName: 'Olu (Spectator)', joinedAtIso: agoMinutes(300), watchingMatchId: null },
    ],
    bracket: null,
    result: null,
    inviteSlug: 'languages-masters',
    spectatorSlug: 'watch-languages-masters',
    isSeededDemo: true,
  };
  completedLanguagesCup = simulateFullTournamentToChampion(completedLanguagesCup);

  // 6. Discoverable ELADA MATCH — LADDER MATCH Championship (4-Player Heats, Winner-Only Briefcase Climb)
  const eladaEntrants = generateSimulatedContestants({
    count: 11,
    startSeed: 1,
    idPrefix: 'elada-bot',
  });
  const eladaLadderCup: Tournament = {
    id: 'trc-elada-briefcase-cup',
    createdAtIso: agoMinutes(45),
    startedAtIso: null,
    completedAtIso: null,
    organizerId: 'host-studio-elada',
    organizerName: 'TRC Elada Studio',
    organizerAvatarId: 'emeka',
    status: 'UPCOMING',
    rulesLocked: false,
    settings: {
      title: 'TRC Elada Briefcase Ladder Cup',
      description:
        'Official 12-rung Elada Match elimination tournament! Climb through Stage 1 individual tiles, Stage 2 rival challenges, and Stage 3 Simultaneous Sudden Death with universal speed scoring. Winner of each heat advances!',
      category: 'mixed',
      officialHostId: 'babatunde',
      artworkTheme: 'royal-gold',
      competitiveMode: 'ELADA_LADDER',
      matchFormat: 4,
      advancingPerMatch: 1,
      maxCapacity: 16,
      difficulty: 'standard',
      questionsPerMatch: 10,
      responseDeadlineSeconds: 30,
      aiLevel: 'contender',
      launchMode: 'MANUAL',
      scheduledStartIso: inMinutes(20),
      registrationDeadlineIso: inMinutes(15),
      checkInWindowMinutes: 10,
      visibility: 'PUBLIC',
      isRoomLocked: false,
      roomCode: null,
      allowSpectators: true,
      allowSpectatorsWithoutCode: true,
      entryType: 'FREE',
      entryFeeCoins: 0,
      prizeDistribution: {
        preset: 'WINNER_TAKES_ALL',
        tiers: getPresetPrizeTiers('WINNER_TAKES_ALL'),
      },
    },
    contestants: eladaEntrants,
    spectators: [
      { id: 'spec-elada-1', displayName: 'Tolu (Spectator)', joinedAtIso: agoMinutes(6), watchingMatchId: null },
    ],
    bracket: null,
    result: null,
    inviteSlug: 'trc-elada-briefcase-cup',
    spectatorSlug: 'watch-trc-elada-briefcase-cup',
    isSeededDemo: true,
  };

  return [
    grandChampionship,
    eladaLadderCup,
    lockedInvitational,
    footballCup,
    liveBibleShowdown,
    completedLanguagesCup,
  ];
}
