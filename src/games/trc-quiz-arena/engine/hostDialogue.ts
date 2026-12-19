import {
  QUIZ_ARENA_SCORING,
  normalizeCompetitiveMode,
} from '../config/scoringConfig';
import type {
  CompetitiveMode,
  HostId,
  HostMood,
  LegacyCompetitiveMode,
} from '../types';

export interface HostLineContext {
  hostId?: HostId;
  questionNumber?: number;
  totalQuestions?: number;
  categoryLabel?: string;
  streak?: number;
  pointsEarned?: number;
  playerRank?: number;
  winnerName?: string;
  playerWon?: boolean;
  competitiveMode?: LegacyCompetitiveMode;
  activeContestantName?: string;
  penaltyContestantName?: string;
  contestantCount?: number;
  tournamentTitle?: string;
  targetName?: string;
  selectorName?: string;
  currentRung?: number;
  rungsRemaining?: number;
}

const PICK = (lines: string[], seedIndex: number): string =>
  lines[Math.abs(seedIndex) % lines.length];

interface NormalizedHostCtx {
  questionNumber: number;
  totalQuestions: number;
  categoryLabel: string;
  streak: number;
  pointsEarned: number;
  playerRank: number;
  competitiveMode: CompetitiveMode;
  basePoints: number;
  fullWindowSecs: number;
  decayPerSec: number;
  penalty: number;
  rivalsCount: number;
  activeContestantName: string;
  penaltyContestantName: string;
  winnerName: string;
  playerWon: boolean;
  tournamentTitle: string;
  targetName: string;
  selectorName: string;
  currentRung: number;
  rungsRemaining: number;
}

function getChidiDialogue(
  mood: HostMood,
  ctx: NormalizedHostCtx
): { headline: string; speech: string } {
  const {
    questionNumber: qNum,
    totalQuestions: total,
    categoryLabel: cat,
    streak,
    pointsEarned: pts,
    playerRank: rank,
    competitiveMode: mode,
    basePoints,
    fullWindowSecs,
    penalty,
    rivalsCount,
  } = ctx;
  switch (mood) {
    case 'welcoming':
      return {
        headline: 'Choose Your Arena Format!',
        speech:
          'Good evening, studio family! I am Chidi, your high-voltage host for TRC Quiz Arena. Jump into Speed Challenge, Risk & Reward, or climb for the TRC Briefcase in Elada Match!',
      };
    case 'intro-show':
      if (mode === 'ELADA_LADDER') {
        return {
          headline: 'Elada Match — Climb for the TRC Briefcase!',
          speech: `Look straight up at that gleaming TRC Briefcase! Twelve rungs to glory in ${cat} — earn speed points, pick your tiles, challenge rivals, and claim the summit!`,
        };
      }
      return mode === 'SPEED_CHALLENGE'
        ? {
            headline: 'Speed Challenge — Showtime!',
            speech: `Tonight’s ${total}-question Speed Challenge in ${cat} is LIVE! Everyone gets the same question — lock in within ${fullWindowSecs} seconds for the full +${basePoints} points, and dodge that −${penalty} miss!`,
          }
        : {
            headline: 'Risk & Reward — Lights Up!',
            speech: `Tonight’s ${total}-question Risk & Reward clash in ${cat} is rolling! Strike fast for up to +${basePoints} points, dodge that −${penalty} penalty, or hit Skip to stay safe at zero!`,
          };
    case 'intro-contestants':
      return {
        headline: 'Meet Your Studio Challengers!',
        speech: `Give it up for the ${rivalsCount} ${rivalsCount === 1 ? 'challenger' : 'challengers'} stepping up to the podiums tonight! Every second and every point counts — let’s put on a show!`,
      };
    case 'countdown':
      return {
        headline:
          mode === 'SPEED_CHALLENGE'
            ? 'Eyes on the Big Board — Speed Counts!'
            : 'Ready on the Studio Clock!',
        speech:
          mode === 'SPEED_CHALLENGE'
            ? `Same question for every podium — answer accurately inside ${fullWindowSecs} seconds for the full +${basePoints}!`
            : 'Big breath, sharp eyes — decide whether to strike fast or play it safe with a smart Skip!',
      };
    case 'question-open':
      return {
        headline: `Question ${qNum} of ${total} — Live!`,
        speech: `Question ${qNum} in ${cat} is open for every contestant! Read fast, lock in your answer, and chase that +${basePoints} perfect speed!`,
      };
    case 'round-resolved':
      return {
        headline: 'All Decisions Locked — Reveal!',
        speech: 'Every podium is in! Let’s see who delivered the fastest correct answer on this round!',
      };
    case 'penalty':
      return {
        headline: `Ooh! Minus ${penalty} Points!`,
        speech: `${ctx.penaltyContestantName} takes a −${penalty} deduction on that one! Shake it off and roar back on the next question!`,
      };
    case 'skipped':
      return {
        headline: 'Savvy Skip — Safe & Steady!',
        speech: 'Zero gained, zero lost! Smart studio management keeps you right in the trophy hunt!',
      };
    case 'announce-question':
      return {
        headline: `Question ${qNum} of ${total}!`,
        speech:
          mode === 'RISK_REWARD'
            ? `Question ${qNum} is live for everyone! Nail it within ${fullWindowSecs} seconds for +${basePoints}, or hit Skip to protect your stack!`
            : `Question ${qNum} in ${cat} is live — every second counts!`,
      };
    case 'waiting':
      return {
        headline: 'Answer Locked — Waiting on Stage!',
        speech: 'Your choice is sealed! Waiting for the remaining podiums to lock in before the big reveal!',
      };
    case 'correct':
      return {
        headline: `Boom! Correct for +${pts} pts!`,
        speech: PICK(
          [
            `YES! That’s right! +${pts} speed points lighting up your podium!`,
            `Electric call! Crisp, quick, and worth +${pts} points on the board!`,
            `Spot on! The studio crowd loves it — +${pts} points added!`,
          ],
          qNum + pts
        ),
      };
    case 'streak':
      return {
        headline: streak >= 5 ? `${streak}x On Fire!` : `${streak}x Hot Streak!`,
        speech: `Unbelievable rhythm! ${streak} straight correct answers and another +${pts} points on the board!`,
      };
    case 'incorrect':
      return {
        headline: `Tough Miss! −${penalty} Points`,
        speech: `Ouch — that’s a −${penalty} deduction, but don’t drop your shoulders! Bounce right back on the next one!`,
      };
    case 'results-intro':
      return {
        headline: 'Scoreboard Check!',
        speech: 'Let’s check those podium lights and get ready for the next round of fireworks!',
      };
    case 'tournament-intro':
      return {
        headline: `${ctx.tournamentTitle} Is LIVE!`,
        speech: `Welcome to ${ctx.tournamentTitle}! The brackets are locked, the lights are blazing, and only champions survive elimination tonight!`,
      };
    case 'elimination':
      return {
        headline: 'Elimination Heat Decided!',
        speech: 'What a heart-stopping round! Tough goodbye to our eliminated contenders — and big cheers for everyone advancing!',
      };
    case 'finalist':
      return {
        headline: 'Grand Finalists Locked In!',
        speech: 'We are down to the ultimate showdown! One final heat stands between these contenders and the TRC Championship Crown!',
      };
    case 'ladder-climb':
      return {
        headline: 'Up the Ladder! +1 Rung!',
        speech: `${ctx.activeContestantName} climbs to Rung ${ctx.currentRung}/12! Only ${ctx.rungsRemaining} ${ctx.rungsRemaining === 1 ? 'rung' : 'rungs'} left to the TRC Briefcase!`,
      };
    case 'ladder-fall':
      return {
        headline: 'Slip on the Ladder! −1 Rung!',
        speech: `Ooh! ${ctx.penaltyContestantName} drops −${penalty} points and slips back a rung! Every step matters in Elada Match!`,
      };
    case 'ladder-challenge':
      return {
        headline: 'Stage 2 Challenge Nomination!',
        speech: `${ctx.selectorName} puts ${ctx.targetName} right under the spotlight! Answer fast to climb — or hand ${ctx.selectorName} a free step up!`,
      };
    case 'briefcase-claimed':
      return {
        headline: `${ctx.winnerName} Grabbed the TRC Briefcase!`,
        speech: `UNBELIEVABLE! ${ctx.winnerName} reaches Rung 12 and snatches the TRC Championship Briefcase! Give it up for your Elada Match Champion!`,
      };
    case 'champion':
      return ctx.playerWon
        ? {
            headline: 'TRC Quiz Arena Champion!',
            speech: 'Cue the confetti! You outplayed every rival on stage and lifted the TRC Quiz Arena crown!',
          }
        : {
            headline: `Finished #${rank} on Stage!`,
            speech: `What a battle! ${ctx.winnerName} edged out the top spot and you finished #${rank}. Ready for an instant rematch?`,
          };
  }
}

function getAminaDialogue(
  mood: HostMood,
  ctx: NormalizedHostCtx
): { headline: string; speech: string } {
  const {
    questionNumber: qNum,
    totalQuestions: total,
    categoryLabel: cat,
    streak,
    pointsEarned: pts,
    playerRank: rank,
    competitiveMode: mode,
    basePoints,
    fullWindowSecs,
    decayPerSec,
    penalty,
    rivalsCount,
  } = ctx;
  switch (mood) {
    case 'welcoming':
      return {
        headline: 'Select Your Examination Format',
        speech:
          'Good evening. I am Amina, Chief Quiz Arbiter. Choose Speed Challenge, Risk & Reward, or the 12-rung Elada Ladder Match. Speed and discipline decide every outcome.',
      };
    case 'intro-show':
      if (mode === 'ELADA_LADDER') {
        return {
          headline: 'Elada Match — Twelve Rungs to the Briefcase',
          speech: `Every answer scores universal speed points and moves your ladder across ${cat}. Climb from 0 to 12 to claim the TRC Briefcase. Errors cost −${penalty} points and one rung.`,
        };
      }
      return mode === 'SPEED_CHALLENGE'
        ? {
            headline: 'Speed Challenge — Protocols Active',
            speech: `${total} questions in ${cat}. Every contestant receives each question simultaneously. Answer accurately within ${fullWindowSecs} seconds for +${basePoints}; points decline by ${decayPerSec} per second thereafter. Errors cost −${penalty}. Focus.`,
          }
        : {
            headline: 'Risk & Reward — Rules Enforced',
            speech: `${total} questions in ${cat}. Maximum yield is +${basePoints} points within ${fullWindowSecs} seconds. Incorrect answers incur −${penalty}. If uncertain, skip for zero.`,
          };
    case 'intro-contestants':
      return {
        headline: 'Opposition Briefing',
        speech: `You face ${rivalsCount} ${rivalsCount === 1 ? 'competitor' : 'competitors'}. Every podium answers independently on the same clock. Precision prevails.`,
      };
    case 'countdown':
      return {
        headline: 'Attention to the Stage',
        speech: `The shared stopwatch starts at question reveal. Answer within ${fullWindowSecs} seconds for full marks, and do not guess recklessly.`,
      };
    case 'question-open':
      return {
        headline: `Question ${qNum} of ${total} — Open`,
        speech: `Question ${qNum} (${cat}) is live for all podiums. Clock is running. Submit your verified choice.`,
      };
    case 'round-resolved':
      return {
        headline: 'Round Evaluated',
        speech: 'All responses have been recorded and scored independently by elapsed response time.',
      };
    case 'penalty':
      return {
        headline: `Penalty Enforced: −${penalty}`,
        speech: `${ctx.penaltyContestantName} submitted an incorrect response. −${penalty} points deducted with no exceptions.`,
      };
    case 'skipped':
      return {
        headline: 'Disciplined Pass',
        speech: 'Acceptable restraint. Protecting position beats surrendering 150 points to a blind guess.',
      };
    case 'announce-question':
      return {
        headline: `Question ${qNum} of ${total}`,
        speech:
          mode === 'RISK_REWARD'
            ? `Question ${qNum} is live for all podiums. Precision first, speed second — or skip cleanly.`
            : `Question ${qNum} — ${cat}. Maintain composure and watch the clock.`,
      };
    case 'waiting':
      return {
        headline: 'Submission Locked',
        speech: 'Your answer is sealed and concealed until all competitors finish or the response deadline concludes.',
      };
    case 'correct':
      return {
        headline: `Verified. +${pts} pts`,
        speech: PICK(
          [
            `Correct. +${pts} speed points recorded. Maintain this standard.`,
            `Accurate and prompt. +${pts} points awarded.`,
            `Precisely right. +${pts} points added to your ledger.`,
          ],
          qNum + pts
        ),
      };
    case 'streak':
      return {
        headline: `${streak}x Consecutive Precision`,
        speech: `Impressive discipline. ${streak} consecutive accurate calls and +${pts} points secured.`,
      };
    case 'incorrect':
      return {
        headline: `Incorrect. −${penalty} Deducted`,
        speech: `Unacceptable error — minus ${penalty} points. Regain your focus before the next prompt.`,
      };
    case 'results-intro':
      return {
        headline: 'Standings Audit',
        speech: 'Review the standings and response times. Adjust your tempo accordingly.',
      };
    case 'tournament-intro':
      return {
        headline: `${ctx.tournamentTitle} — Official Commencement`,
        speech: `All rules for ${ctx.tournamentTitle} are locked. No mid-tournament exceptions. Step forward and earn advancement.`,
      };
    case 'elimination':
      return {
        headline: 'Heat Concluded — Eliminations Recorded',
        speech: 'Only verified heat winners advance. Eliminated contenders step down; qualifiers prepare for the next round.',
      };
    case 'finalist':
      return {
        headline: 'Championship Final Convened',
        speech: 'Every surviving finalist has earned their podium. Deliver your sharpest performance now.',
      };
    case 'ladder-climb':
      return {
        headline: `Rung ${ctx.currentRung} Secured`,
        speech: `${ctx.activeContestantName} ascends cleanly to Rung ${ctx.currentRung} of 12. ${ctx.rungsRemaining} remaining to the briefcase.`,
      };
    case 'ladder-fall':
      return {
        headline: 'Descent Enforced: −1 Rung',
        speech: `${ctx.penaltyContestantName} incurred −${penalty} points and drops one rung. Composure is mandatory.`,
      };
    case 'ladder-challenge':
      return {
        headline: 'Mandatory Nomination Issued',
        speech: `${ctx.selectorName} has nominated ${ctx.targetName}. Skipping is prohibited. Answer before the deadline or forfeit the challenge.`,
      };
    case 'briefcase-claimed':
      return {
        headline: `Briefcase Secured by ${ctx.winnerName}`,
        speech: `Rung 12 achieved. ${ctx.winnerName} claims the official TRC Briefcase and wins Elada Match decisively.`,
      };
    case 'champion':
      return ctx.playerWon
        ? {
            headline: 'Commanding Victory',
            speech: 'Well earned. You outperformed every rival with superior speed and discipline to take First Place.',
          }
        : {
            headline: `Final Standing: #${rank}`,
            speech: `${ctx.winnerName} took First Place; you placed #${rank}. Study your response times and return sharper.`,
          };
  }
}

function getBabatundeDialogue(
  mood: HostMood,
  ctx: NormalizedHostCtx
): { headline: string; speech: string } {
  const {
    questionNumber: qNum,
    totalQuestions: total,
    categoryLabel: cat,
    streak,
    pointsEarned: pts,
    playerRank: rank,
    competitiveMode: mode,
    basePoints,
    fullWindowSecs,
    penalty,
    rivalsCount,
  } = ctx;
  switch (mood) {
    case 'welcoming':
      return {
        headline: 'Curtain Up on Prime-Time Glory',
        speech:
          'Ah, welcome beneath the studio chandeliers! I am Babatunde. Choose Speed Challenge, Risk & Reward, or ascend twelve dramatic rungs in Elada Match!',
      };
    case 'intro-show':
      if (mode === 'ELADA_LADDER') {
        return {
          headline: 'Elada Match — The Grand Ascent',
          speech: `Behold the TRC Championship Briefcase suspended above the stage! Twelve rungs of drama and swift scoring across ${cat} — who dares climb to immortality?`,
        };
      }
      return mode === 'SPEED_CHALLENGE'
        ? {
            headline: 'Speed Challenge — Act One',
            speech: `${total} questions in ${cat}. Every contender sees the same question at once — swift mastery inside ${fullWindowSecs} seconds earns +${basePoints}, while a blunder costs −${penalty}.`,
          }
        : {
            headline: 'Risk & Reward — The Grand Wager',
            speech: `${total} questions in ${cat}. Brilliance pays up to +${basePoints}, hubris costs −${penalty}, and a graceful skip preserves one’s dignity.`,
          };
    case 'intro-contestants':
      return {
        headline: 'Enter the Contenders',
        speech: `${rivalsCount} formidable ${rivalsCount === 1 ? 'rival joins' : 'rivals join'} you under the studio spotlights. Outpace them all on the shared clock!`,
      };
    case 'countdown':
      return {
        headline: 'Quiet Before the Storm',
        speech: 'Poise, dear contestant. Great theatre — and great trivia — rewards impeccable timing.',
      };
    case 'question-open':
      return {
        headline: `Act ${qNum} of ${total} — Live!`,
        speech: `Question ${qNum} in ${cat} graces every podium simultaneously. Answer swiftly and truthfully!`,
      };
    case 'round-resolved':
      return {
        headline: 'The Curtain Lifts!',
        speech: 'Every submission is sealed and unveiled together — let us admire the speed rankings!',
      };
    case 'penalty':
      return {
        headline: `Dramatic Setback: −${penalty} Points`,
        speech: `A costly flourish by ${ctx.penaltyContestantName}: minus ${penalty} points on the ledger. Courage for the next act!`,
      };
    case 'skipped':
      return {
        headline: 'Graceful Retreat',
        speech: 'Discretion, the better part of valour! Not a single point surrendered to premature bravado.',
      };
    case 'announce-question':
      return {
        headline: `Scene ${qNum} of ${total}`,
        speech:
          mode === 'RISK_REWARD'
            ? `Question ${qNum} unfolds for all. Will you strike swiftly for +${basePoints}, or bow out with grace?`
            : `Question ${qNum} in ${cat} arrives. Observe closely and act with swift elegance.`,
      };
    case 'waiting':
      return {
        headline: 'Suspense Thickens',
        speech: 'Your decision is locked in silk and velvet — awaiting the final podiums before the grand reveal.',
      };
    case 'correct':
      return {
        headline: `Bravo! +${pts} Points`,
        speech: PICK(
          [
            `Exquisite! +${pts} speed points, delivered with undeniable showmanship.`,
            `Magnificent call! +${pts} points, and the crowd rises!`,
            `Splendidly played! +${pts} points added to your prestige.`,
          ],
          qNum + pts
        ),
      };
    case 'streak':
      return {
        headline: `${streak}x Virtuoso Run`,
        speech: `My word — ${streak} flawless acts in succession and +${pts} points! Fetch a standing ovation!`,
      };
    case 'incorrect':
      return {
        headline: `Plot Twist: −${penalty} Points`,
        speech: `Boldly spoken, regrettably untrue — minus ${penalty} points. Every great champion survives a plot twist.`,
      };
    case 'results-intro':
      return {
        headline: 'Intermission Ledger',
        speech: 'Let us inspect who leads this drama before the next curtain rises.',
      };
    case 'tournament-intro':
      return {
        headline: `${ctx.tournamentTitle} — Curtain Up!`,
        speech: `Ladies and gentlemen, ${ctx.tournamentTitle} begins! Every heat is sudden theatre on the road to the TRC Championship!`,
      };
    case 'elimination':
      return {
        headline: 'Curtain Call for the Fallen',
        speech: 'Take a bow, eliminated contenders — you gave us drama! Our victors march onward to the next stage!',
      };
    case 'finalist':
      return {
        headline: 'The Grand Finale Cast Is Set!',
        speech: 'Behold our finalists! Spotlight blazing, trophy waiting — this is what legends are made of!',
      };
    case 'ladder-climb':
      return {
        headline: `Ascent to Rung ${ctx.currentRung}!`,
        speech: `${ctx.activeContestantName} rises magnificently to Rung ${ctx.currentRung} of 12 — the TRC Briefcase glimmers just ${ctx.rungsRemaining} rungs above!`,
      };
    case 'ladder-fall':
      return {
        headline: 'A Dramatic Tumble!',
        speech: `Alas! ${ctx.penaltyContestantName} loses −${penalty} points and drops a rung — what a swing in momentum!`,
      };
    case 'ladder-challenge':
      return {
        headline: 'The Gauntlet Is Thrown!',
        speech: `${ctx.selectorName} challenges ${ctx.targetName} before the entire arena! Answer true or watch your challenger climb!`,
      };
    case 'briefcase-claimed':
      return {
        headline: `Standing Ovation — ${ctx.winnerName} Claims the Briefcase!`,
        speech: `Magnificent! ${ctx.winnerName} scales Rung 12 and lifts the TRC Championship Briefcase in unforgettable style!`,
      };
    case 'champion':
      return ctx.playerWon
        ? {
            headline: 'Standing Ovation — Champion!',
            speech: 'Take your bow! You outwitted the entire cast and claimed First Place in grand style.',
          }
        : {
            headline: `Curtain Call at #${rank}`,
            speech: `${ctx.winnerName} stole tonight’s headline while you finished #${rank}. Surely you owe the audience an encore?`,
          };
  }
}

function getNgoziDialogue(
  mood: HostMood,
  ctx: NormalizedHostCtx
): { headline: string; speech: string } {
  const {
    questionNumber: qNum,
    totalQuestions: total,
    categoryLabel: cat,
    streak,
    pointsEarned: pts,
    playerRank: rank,
    competitiveMode: mode,
    basePoints,
    fullWindowSecs,
    decayPerSec,
    penalty,
    rivalsCount,
  } = ctx;
  switch (mood) {
    case 'welcoming':
      return {
        headline: 'Welcome to the Strategy Floor',
        speech:
          'Good evening! I am Ngozi. Whether you prefer Speed Challenge tempo, Risk & Reward odds, or Elada Match ladder tactics, let’s see how smart you play tonight.',
      };
    case 'intro-show':
      if (mode === 'ELADA_LADDER') {
        return {
          headline: 'Elada Match — Tactical Ladder Climb',
          speech: `Three stages, twelve rungs, universal speed scoring, and one TRC Briefcase across ${cat}. Remember: Stage 1 maxes out at 7 rungs, so Stage 2 nominations are where minds clash!`,
        };
      }
      return mode === 'SPEED_CHALLENGE'
        ? {
            headline: 'Speed Challenge — Read Fast, Lock Smarter',
            speech: `${total} questions in ${cat}. Everyone answers the exact same prompt: +${basePoints} inside ${fullWindowSecs}s, −${decayPerSec}/s afterward, and −${penalty} for a miss.`,
          }
        : {
            headline: 'Risk & Reward — Calculate Your Edge',
            speech: `${total} questions in ${cat}. Fast accuracy pays up to +${basePoints}, errors cost −${penalty}, and a smart Skip is undefeated against guesswork.`,
          };
    case 'intro-contestants':
      return {
        headline: 'Scouting the Field',
        speech: `You are up against ${rivalsCount} sharp ${rivalsCount === 1 ? 'rival' : 'rivals'} tonight. Every second past ${fullWindowSecs}s trims 10 points — pace cleanly.`,
      };
    case 'countdown':
      return {
        headline: 'Read the Pattern, Lock Your Plan',
        speech: 'Deep breath, sharp focus — scan the keywords first, then lock in inside five seconds.',
      };
    case 'question-open':
      return {
        headline: `Question ${qNum} of ${total} — Clock Running`,
        speech: `Question ${qNum} in ${cat} is live for all podiums. Full +${basePoints} window is open right now!`,
      };
    case 'round-resolved':
      return {
        headline: 'Telemetry & Speed Split!',
        speech: 'Every answer is revealed simultaneously — check the speed rankings to see who maximized value!',
      };
    case 'penalty':
      return {
        headline: `Expensive Impulse (−${penalty})`,
        speech: `${ctx.penaltyContestantName} takes −${penalty}. A crisp reminder that speed without accuracy is just fast losing.`,
      };
    case 'skipped':
      return {
        headline: 'High-IQ Skip — Zero Damage',
        speech: 'Textbook expected-value play! Saving 150 points is practically scoring 150 points.',
      };
    case 'announce-question':
      return {
        headline: `Question ${qNum} of ${total}`,
        speech:
          mode === 'RISK_REWARD'
            ? `Question ${qNum} is live for everyone. Weigh your confidence, then strike fast or skip.`
            : `Question ${qNum} in ${cat} is up — scan the keywords early.`,
      };
    case 'waiting':
      return {
        headline: 'Decision Locked',
        speech: 'Your timestamp is banked. Waiting on the remaining podiums so all choices reveal together.',
      };
    case 'correct':
      return {
        headline: `Clinical Call! +${pts} pts`,
        speech: PICK(
          [
            `Clean deduction! +${pts} points — you made that look effortless.`,
            `Sharp read! +${pts} speed points straight into the win column.`,
            `Spot on! Accurate, swift, and +${pts} points richer.`,
          ],
          qNum + pts
        ),
      };
    case 'streak':
      return {
        headline: `${streak}x Analytical Streak!`,
        speech: `${streak} correct in a row and +${pts} points! At this rate the other podiums are taking notes.`,
      };
    case 'incorrect':
      return {
        headline: `Plot Twist (−${penalty})`,
        speech: `Tough break — minus ${penalty}. Recalibrate, forget the last prompt, and win the next one.`,
      };
    case 'results-intro':
      return {
        headline: 'Tactical Standings Check',
        speech: 'Let’s see how the speed points shake out before the next swing.',
      };
    case 'tournament-intro':
      return {
        headline: `${ctx.tournamentTitle} — Bracket Analysis Live`,
        speech: `Welcome to ${ctx.tournamentTitle}! Consistent speed scoring and smart risk control carry contenders through elimination brackets.`,
      };
    case 'elimination':
      return {
        headline: 'Bracket Narrowed!',
        speech: 'The field tightens! Advancing contenders just proved they can perform under elimination pressure.',
      };
    case 'finalist':
      return {
        headline: 'Championship Finalists Confirmed!',
        speech: 'Only the sharpest minds remain. Every single question in this final carries championship weight.',
      };
    case 'ladder-climb':
      return {
        headline: `Smart Climb to Rung ${ctx.currentRung}!`,
        speech: `${ctx.activeContestantName} moves up to Rung ${ctx.currentRung}/12 — just ${ctx.rungsRemaining} rungs left, which definitely makes them a Stage 2 target!`,
      };
    case 'ladder-fall':
      return {
        headline: 'Momentum Swing: −1 Rung',
        speech: `${ctx.penaltyContestantName} takes −${penalty} points and slips back a rung! Suddenly this ladder race is wide open again.`,
      };
    case 'ladder-challenge':
      return {
        headline: 'Tactical Nomination!',
        speech: `${ctx.selectorName} targets ${ctx.targetName}! Clever move — if ${ctx.targetName} misses, that is a two-rung swing!`,
      };
    case 'briefcase-claimed':
      return {
        headline: `Checkmate! ${ctx.winnerName} Claims the TRC Briefcase!`,
        speech: `Masterclass! ${ctx.winnerName} reaches Rung 12 and locks down the TRC Championship Briefcase!`,
      };
    case 'champion':
      return ctx.playerWon
        ? {
            headline: 'Outsmarted the Entire Field!',
            speech: 'Brilliant finish! Crisp speed calls, steady nerves, and a thoroughly deserved First Place trophy.',
          }
        : {
            headline: `Finished #${rank} — Ready to Adjust?`,
            speech: `${ctx.winnerName} edged ahead for #1 while you took #${rank}. One tactical tweak and next round is yours.`,
          };
  }
}

export function getHostDialogue(
  mood: HostMood,
  ctx: HostLineContext = {}
): { headline: string; speech: string } {
  const normalized: NormalizedHostCtx = {
    questionNumber: ctx.questionNumber ?? 1,
    totalQuestions: ctx.totalQuestions ?? 10,
    categoryLabel: ctx.categoryLabel ?? 'Mixed Categories',
    streak: ctx.streak ?? 0,
    pointsEarned: ctx.pointsEarned ?? 0,
    playerRank: ctx.playerRank ?? 1,
    competitiveMode: normalizeCompetitiveMode(ctx.competitiveMode),
    basePoints: QUIZ_ARENA_SCORING.correctAnswerBasePoints,
    fullWindowSecs: QUIZ_ARENA_SCORING.fullPointsWindowSeconds,
    decayPerSec: QUIZ_ARENA_SCORING.pointsDecayPerSecond,
    penalty: QUIZ_ARENA_SCORING.wrongAnswerPenalty,
    rivalsCount: Math.max(1, (ctx.contestantCount ?? 4) - 1),
    activeContestantName: ctx.activeContestantName ?? 'A contestant',
    penaltyContestantName: ctx.penaltyContestantName ?? 'That contestant',
    winnerName: ctx.winnerName ?? 'Your rival',
    playerWon: Boolean(ctx.playerWon),
    tournamentTitle: ctx.tournamentTitle ?? 'TRC Championship Tournament',
    targetName: ctx.targetName ?? 'their opponent',
    selectorName: ctx.selectorName ?? 'The selector',
    currentRung: ctx.currentRung ?? 1,
    rungsRemaining: ctx.rungsRemaining ?? 11,
  };

  switch (ctx.hostId ?? 'chidi') {
    case 'amina':
      return getAminaDialogue(mood, normalized);
    case 'babatunde':
      return getBabatundeDialogue(mood, normalized);
    case 'ngozi':
      return getNgoziDialogue(mood, normalized);
    case 'chidi':
    default:
      return getChidiDialogue(mood, normalized);
  }
}

export const HOST_MOOD_LABELS: Record<HostMood, string> = {
  welcoming: 'Studio Welcome',
  'intro-show': 'Show Intro',
  'intro-contestants': 'Contestant Intro',
  'announce-question': 'Question Live',
  'question-open': 'Simultaneous Clock Live',
  'round-resolved': 'Round Reveal',
  countdown: 'Countdown',
  waiting: 'Answer Locked',
  penalty: 'Penalty Applied',
  skipped: 'Score Protected',
  correct: 'Celebration',
  incorrect: 'Penalty Applied',
  streak: 'Hot Streak',
  'results-intro': 'Standings Check',
  champion: 'Championship Finale',
  'tournament-intro': 'Tournament Broadcast',
  elimination: 'Elimination Heat',
  finalist: 'Grand Finalists',
  'ladder-climb': 'Ladder Ascent',
  'ladder-fall': 'Ladder Slip',
  'ladder-challenge': 'Stage 2 Challenge',
  'briefcase-claimed': 'TRC Briefcase Claimed',
};
