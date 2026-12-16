import { getSocialVenue } from './catalogues';
import {
  EmotionKey,
  EmotionMap,
  PHASE4_MIN_ADULT_AGE,
  PHASE4_RELATIONSHIPS_SCHEMA,
  Phase4ActionRejectCode,
  Phase4ActionRequest,
  Phase4ActionResult,
  RelationshipBond,
  RelationshipMemory,
  RelationshipMemoryCategory,
  RelationshipStage,
  RelationshipsState,
} from './types';

function clampStat(v: number): number {
  return Math.max(0, Math.min(100, Math.round(v)));
}

function applyEmotionDeltas(
  emotions: EmotionMap,
  deltas: Partial<EmotionMap>,
): EmotionMap {
  const next: EmotionMap = { ...emotions };
  for (const [k, d] of Object.entries(deltas) as [EmotionKey, number | undefined][]) {
    if (typeof d === 'number' && d !== 0) {
      next[k] = clampStat((next[k] ?? 50) + d);
    }
  }
  return next;
}

export function deriveDominantMoodLabel(emotions: EmotionMap): string {
  if (emotions.stress >= 72) return 'Overwhelmed';
  if (emotions.connection >= 74 && emotions.belonging >= 65) return 'Deeply Connected';
  if (emotions.mood >= 72 && emotions.confidence >= 68) return 'Uplifted';
  if (emotions.connection <= 32) return 'Lonely';
  if (emotions.trust >= 70) return 'Supported';
  return 'Steady';
}

function reject(
  state: RelationshipsState,
  rejectCode: Phase4ActionRejectCode,
  message: string,
): Phase4ActionResult {
  return {
    ok: false,
    state,
    rejectCode,
    message,
    authorityMode: 'local_predictive',
  };
}

function makeMemory(
  req: Phase4ActionRequest,
  revision: number,
  subjectId: string | null,
  subjectName: string,
  category: RelationshipMemoryCategory,
  title: string,
  detail: string,
  venueId?: string,
): RelationshipMemory {
  return {
    memoryId: `p4_mem_${revision}_${req.actionType}_${req.idempotencyKey.slice(-6)}`,
    atIso: req.clientAtIso,
    cityId: req.cityId,
    subjectId,
    subjectName,
    venueId,
    category,
    title,
    detail,
  };
}

const ROMANTIC_STAGES: ReadonlySet<RelationshipStage> = new Set([
  'dating',
  'exclusive',
  'married',
]);

/**
 * Pure reference implementer for Phase 4 (`japa.phase4.relationships.v1`).
 * Used by `LocalPredictivePhase4HostPort` until TRC's authoritative
 * `/api/japa/relationships` endpoints ship.
 */
export function applyPhase4ActionLocal(
  current: RelationshipsState,
  req: Phase4ActionRequest,
): Phase4ActionResult {
  if (
    !req ||
    req.schema !== PHASE4_RELATIONSHIPS_SCHEMA ||
    !req.idempotencyKey ||
    !req.clientAtIso
  ) {
    return reject(current, 'invalid_request', 'Invalid Phase 4 relationships payload.');
  }

  // Adult-only safeguarding gate
  const effectivePlayerAge = req.playerAgeYears ?? current.playerAgeYears;
  if (!Number.isFinite(effectivePlayerAge) || effectivePlayerAge < PHASE4_MIN_ADULT_AGE) {
    return reject(
      current,
      'underage',
      `Phase 4 relationship interactions are restricted to adults (${PHASE4_MIN_ADULT_AGE}+).`,
    );
  }

  // Idempotency replay protection
  if (current.recentIdempotencyKeys?.includes(req.idempotencyKey)) {
    return reject(current, 'idempotency_replay', 'Relationship action already recorded.');
  }

  // Optimistic concurrency check
  if (req.expectedRevision !== current.revision) {
    return reject(
      current,
      'revision_conflict',
      `Relationships revision mismatch (expected ${req.expectedRevision}, current ${current.revision}).`,
    );
  }

  const nextRevision = current.revision + 1;
  const nextKeys = [...(current.recentIdempotencyKeys ?? []), req.idempotencyKey].slice(-32);

  const commit = (
    partial: Partial<RelationshipsState>,
    message: string,
    memory?: RelationshipMemory,
  ): Phase4ActionResult => {
    const nextMemories = memory ? [...current.memories, memory] : current.memories;
    const nextState: RelationshipsState = {
      ...current,
      ...partial,
      cityId: req.cityId,
      playerAgeYears: effectivePlayerAge,
      revision: nextRevision,
      lastUpdatedAtIso: req.clientAtIso,
      memories: nextMemories,
      recentIdempotencyKeys: nextKeys,
    };
    return {
      ok: true,
      state: nextState,
      appliedAction: req.actionType,
      message,
      memory,
      authorityMode: 'local_predictive',
    };
  };

  switch (req.actionType) {
    case 'tick': {
      // Gentle emotional settling toward baseline
      const nextEmotions = applyEmotionDeltas(current.emotions, {
        stress: current.emotions.stress > 30 ? -1 : 0,
      });
      return commit({ emotions: nextEmotions }, 'Emotional state synced.');
    }

    case 'update_boundaries': {
      const patch = req.boundaryPatch;
      if (!patch) {
        return reject(current, 'invalid_request', 'Missing consent or boundary settings.');
      }
      const nextBoundaries = {
        ...current.boundaries,
        ...patch,
      };
      const mem = makeMemory(
        req,
        nextRevision,
        null,
        'Personal Boundaries',
        'boundary',
        'Updated consent & privacy boundaries',
        `Romance invites ${nextBoundaries.allowRomanceInvites ? 'enabled' : 'paused'} · Location sharing: ${nextBoundaries.locationBoundary.replace('_', ' ')}.`,
      );
      return commit(
        { boundaries: nextBoundaries },
        'Consent and boundary preferences updated.',
        mem,
      );
    }

    case 'add_bond': {
      const profile = req.subjectProfile;
      if (!profile || !profile.subjectId || !profile.displayName.trim()) {
        return reject(current, 'invalid_request', 'Missing adult contact profile.');
      }
      if (!Number.isFinite(profile.ageYears) || profile.ageYears < PHASE4_MIN_ADULT_AGE) {
        return reject(
          current,
          'underage',
          `Cannot form a bond with an under-${PHASE4_MIN_ADULT_AGE} subject.`,
        );
      }
      if (current.bonds.some((b) => b.subjectId === profile.subjectId)) {
        return commit({}, `${profile.displayName} is already in your bond circle.`);
      }
      const newBond: RelationshipBond = {
        subjectId: profile.subjectId,
        displayName: profile.displayName.trim().slice(0, 48),
        ageYears: Math.floor(profile.ageYears),
        occupation: profile.occupation.trim().slice(0, 48) || 'District Neighbor',
        cityId: profile.cityId,
        stage: 'acquaintance',
        familyRole: 'none',
        affinity: 38,
        trust: 42,
        compatibility: 68,
        satisfaction: 56,
        romanticConsent: 'not_discussed',
        subjectOpenToRomance: profile.subjectOpenToRomance ?? false,
        blocked: false,
        reported: false,
        sharedMemoryCount: 1,
        lastInteractionAtIso: req.clientAtIso,
      };
      const mem = makeMemory(
        req,
        nextRevision,
        newBond.subjectId,
        newBond.displayName,
        'greeting',
        `Met ${newBond.displayName}`,
        `Connected in ${newBond.cityId} (${newBond.occupation}).`,
      );
      return commit(
        {
          bonds: [...current.bonds, newBond],
          emotions: applyEmotionDeltas(current.emotions, { connection: 4, belonging: 3 }),
        },
        `Added ${newBond.displayName} to your bonds.`,
        mem,
      );
    }

    case 'social_interact': {
      if (!req.subjectId) {
        return reject(current, 'unknown_subject', 'Choose a person to interact with.');
      }
      const bond = current.bonds.find((b) => b.subjectId === req.subjectId);
      if (!bond) {
        return reject(current, 'unknown_subject', 'Person not found in your relationship circle.');
      }
      if (bond.ageYears < PHASE4_MIN_ADULT_AGE) {
        return reject(current, 'underage', 'Adult-only relationship interaction guard triggered.');
      }
      if (bond.blocked || current.boundaries.blockedSubjectIds.includes(bond.subjectId)) {
        return reject(
          current,
          'blocked',
          `${bond.displayName} is blocked. Unblock them in Boundaries to reconnect.`,
        );
      }

      const kind = req.interactionKind ?? 'converse';
      let emotionDeltas: Partial<EmotionMap> = { connection: 5, mood: 4, stress: -3 };
      let affDelta = 5;
      let trustDelta = 4;
      let satDelta = 5;
      let memCategory: RelationshipMemoryCategory = 'conversation';
      let title = `Caught up with ${bond.displayName}`;
      let detail = 'Shared stories about city life and plans.';
      let venueId: string | undefined;

      if (kind === 'greet') {
        emotionDeltas = { connection: 3, mood: 3, belonging: 2 };
        affDelta = 3;
        trustDelta = 2;
        satDelta = 3;
        memCategory = 'greeting';
        title = `Greeted ${bond.displayName}`;
        detail = 'Exchanged a warm greeting on the district promenade.';
      } else if (kind === 'deep_talk') {
        emotionDeltas = { connection: 8, trust: 7, stress: -5, belonging: 5 };
        affDelta = 7;
        trustDelta = 9;
        satDelta = 7;
        title = `Heart-to-heart with ${bond.displayName}`;
        detail = 'Talked candidly about goals, pressures, and trust.';
      } else if (kind === 'celebrate') {
        emotionDeltas = { connection: 7, mood: 10, confidence: 6, stress: -6 };
        affDelta = 8;
        trustDelta = 5;
        satDelta = 9;
        memCategory = 'milestone';
        title = `Celebrated with ${bond.displayName}`;
        detail = 'Marked a recent personal win together.';
      } else if (kind === 'apologize') {
        emotionDeltas = { trust: 5, stress: -4, confidence: 3 };
        affDelta = 4;
        trustDelta = 8;
        satDelta = 6;
        memCategory = 'boundary';
        title = `Cleared the air with ${bond.displayName}`;
        detail = 'Acknowledged boundaries and restored mutual respect.';
      } else if (kind === 'venue_hangout') {
        const venue = req.venueId ? getSocialVenue(req.venueId) : undefined;
        if (!venue) {
          return reject(current, 'unknown_venue', 'Selected social venue was not found.');
        }
        venueId = venue.venueId;
        emotionDeltas = venue.emotionDeltas;
        affDelta = venue.bondDeltas.affinity;
        trustDelta = venue.bondDeltas.trust;
        satDelta = venue.bondDeltas.satisfaction;
        memCategory = 'venue_hangout';
        title = `Spent time at ${venue.name}`;
        detail = `Met ${bond.displayName} for a social hangout (${venue.name}).`;
      }

      const nextBonds = current.bonds.map((b) =>
        b.subjectId === bond.subjectId
          ? {
              ...b,
              affinity: clampStat(b.affinity + affDelta),
              trust: clampStat(b.trust + trustDelta),
              satisfaction: clampStat(b.satisfaction + satDelta),
              sharedMemoryCount: b.sharedMemoryCount + 1,
              lastInteractionAtIso: req.clientAtIso,
            }
          : b,
      );

      const nextEmotions = applyEmotionDeltas(current.emotions, emotionDeltas);
      const mem = makeMemory(
        req,
        nextRevision,
        bond.subjectId,
        bond.displayName,
        memCategory,
        title,
        detail,
        venueId,
      );

      return commit(
        { bonds: nextBonds, emotions: nextEmotions },
        `${title} · Trust +${trustDelta}, Connection improved.`,
        mem,
      );
    }

    case 'propose_stage': {
      if (!req.subjectId || !req.targetStage) {
        return reject(current, 'invalid_request', 'Select a person and relationship milestone.');
      }
      const bond = current.bonds.find((b) => b.subjectId === req.subjectId);
      if (!bond) {
        return reject(current, 'unknown_subject', 'Person not found in your bonds.');
      }
      if (bond.ageYears < PHASE4_MIN_ADULT_AGE) {
        return reject(current, 'underage', 'Adult-only relationship gate enforced.');
      }
      if (bond.blocked || current.boundaries.blockedSubjectIds.includes(bond.subjectId)) {
        return reject(current, 'blocked', `${bond.displayName} is blocked.`);
      }

      const target = req.targetStage;

      // Separating / stepping back is always honored immediately (exit control)
      if (target === 'estranged' || target === 'friend') {
        if (target === 'estranged' || ROMANTIC_STAGES.has(bond.stage)) {
          const nextBonds = current.bonds.map((b) =>
            b.subjectId === bond.subjectId
              ? {
                  ...b,
                  stage: target,
                  familyRole: target === 'estranged' ? ('none' as const) : b.familyRole === 'spouse' || b.familyRole === 'partner' ? ('none' as const) : b.familyRole,
                  romanticConsent: target === 'estranged' ? ('declined' as const) : b.romanticConsent,
                  satisfaction: clampStat(b.satisfaction - 6),
                  lastInteractionAtIso: req.clientAtIso,
                }
              : b,
          );
          const mem = makeMemory(
            req,
            nextRevision,
            bond.subjectId,
            bond.displayName,
            'boundary',
            target === 'estranged'
              ? `Stepped back from ${bond.displayName}`
              : `Transitioned to friends with ${bond.displayName}`,
            'Honored personal boundaries and changed relationship status.',
          );
          return commit(
            {
              bonds: nextBonds,
              emotions: applyEmotionDeltas(current.emotions, { stress: 4, mood: -4 }),
            },
            `Relationship with ${bond.displayName} updated to ${target.replace('_', ' ')}.`,
            mem,
          );
        }
      }

      // Romantic stages require explicit boundary opt-in AND mutual adult consent
      if (ROMANTIC_STAGES.has(target)) {
        if (!current.boundaries.allowRomanceInvites) {
          return reject(
            current,
            'boundaries_disabled',
            'Your Consent & Boundaries settings currently pause romantic proposals.',
          );
        }
        if (bond.romanticConsent === 'declined') {
          return reject(
            current,
            'consent_declined',
            `${bond.displayName} previously declined romance. Their boundary remains respected.`,
          );
        }
        // Subject agency: if they are not open to romance, record declined consent durably
        if (!bond.subjectOpenToRomance) {
          const nextBonds = current.bonds.map((b) =>
            b.subjectId === bond.subjectId
              ? {
                  ...b,
                  romanticConsent: 'declined' as const,
                  lastInteractionAtIso: req.clientAtIso,
                }
              : b,
          );
          const mem = makeMemory(
            req,
            nextRevision,
            bond.subjectId,
            bond.displayName,
            'boundary',
            `${bond.displayName} prefers to keep things platonic`,
            'Romantic invitation respectfully declined; boundary recorded.',
          );
          return commit(
            {
              bonds: nextBonds,
              emotions: applyEmotionDeltas(current.emotions, { mood: -3, stress: 3 }),
            },
            `${bond.displayName} gently declined romance and prefers staying friends.`,
            mem,
          );
        }
      }

      // Threshold checks so milestones reflect real trust & history
      if (target === 'close_friend' && (bond.affinity < 60 || bond.trust < 60)) {
        return reject(
          current,
          'stage_requirements_unmet',
          `Build Affinity and Trust to at least 60 with ${bond.displayName} first.`,
        );
      }
      if (target === 'dating' && (bond.affinity < 65 || bond.trust < 60)) {
        return reject(
          current,
          'stage_requirements_unmet',
          `Deepen your connection with ${bond.displayName} (Affinity >= 65, Trust >= 60) before dating.`,
        );
      }
      if (target === 'exclusive' && (bond.stage !== 'dating' || bond.trust < 72)) {
        return reject(
          current,
          'stage_requirements_unmet',
          `Date ${bond.displayName} and reach Trust >= 72 before proposing exclusivity.`,
        );
      }
      if (target === 'married' && (bond.stage !== 'exclusive' || bond.trust < 84)) {
        return reject(
          current,
          'stage_requirements_unmet',
          `Become exclusive partners and reach Trust >= 84 before proposing marriage.`,
        );
      }

      const nextFamilyRole =
        target === 'married'
          ? ('spouse' as const)
          : target === 'exclusive'
            ? ('partner' as const)
            : target === 'close_friend'
              ? ('chosen_family' as const)
              : bond.familyRole;

      const nextBonds = current.bonds.map((b) =>
        b.subjectId === bond.subjectId
          ? {
              ...b,
              stage: target,
              familyRole: nextFamilyRole,
              romanticConsent: ROMANTIC_STAGES.has(target) ? ('mutual' as const) : b.romanticConsent,
              satisfaction: clampStat(b.satisfaction + 10),
              trust: clampStat(b.trust + 6),
              sharedMemoryCount: b.sharedMemoryCount + 1,
              lastInteractionAtIso: req.clientAtIso,
            }
          : b,
      );

      const stageLabel = target.replace('_', ' ');
      const mem = makeMemory(
        req,
        nextRevision,
        bond.subjectId,
        bond.displayName,
        'milestone',
        `Milestone: ${stageLabel} with ${bond.displayName}`,
        `Both sides agreed to move forward to ${stageLabel}.`,
      );

      return commit(
        {
          bonds: nextBonds,
          emotions: applyEmotionDeltas(current.emotions, {
            connection: 10,
            trust: 8,
            mood: 10,
            belonging: 8,
            confidence: 6,
            stress: -5,
          }),
        },
        `${bond.displayName} accepted — relationship is now ${stageLabel}!`,
        mem,
      );
    }

    case 'toggle_block': {
      if (!req.subjectId) {
        return reject(current, 'unknown_subject', 'Specify a contact to block or unblock.');
      }
      const bond = current.bonds.find((b) => b.subjectId === req.subjectId);
      if (!bond) {
        return reject(current, 'unknown_subject', 'Contact not found.');
      }
      const nextBlocked = typeof req.blocked === 'boolean' ? req.blocked : !bond.blocked;
      const blockedSet = new Set(current.boundaries.blockedSubjectIds);
      if (nextBlocked) {
        blockedSet.add(bond.subjectId);
      } else {
        blockedSet.delete(bond.subjectId);
      }
      const nextBonds = current.bonds.map((b) =>
        b.subjectId === bond.subjectId ? { ...b, blocked: nextBlocked } : b,
      );
      const mem = makeMemory(
        req,
        nextRevision,
        bond.subjectId,
        bond.displayName,
        'boundary',
        nextBlocked ? `Blocked ${bond.displayName}` : `Unblocked ${bond.displayName}`,
        nextBlocked
          ? 'Contact muted and blocked from social or romantic invitations.'
          : 'Removed block; normal boundary preferences apply.',
      );
      return commit(
        {
          bonds: nextBonds,
          boundaries: {
            ...current.boundaries,
            blockedSubjectIds: Array.from(blockedSet),
          },
        },
        nextBlocked ? `Blocked ${bond.displayName}.` : `Unblocked ${bond.displayName}.`,
        mem,
      );
    }

    case 'report_subject': {
      if (!req.subjectId) {
        return reject(current, 'unknown_subject', 'Specify a contact to report.');
      }
      const bond = current.bonds.find((b) => b.subjectId === req.subjectId);
      if (!bond) {
        return reject(current, 'unknown_subject', 'Contact not found.');
      }
      const blockedSet = new Set(current.boundaries.blockedSubjectIds);
      blockedSet.add(bond.subjectId);
      const reportedSet = new Set(current.boundaries.reportedSubjectIds);
      reportedSet.add(bond.subjectId);
      const nextBonds = current.bonds.map((b) =>
        b.subjectId === bond.subjectId ? { ...b, blocked: true, reported: true } : b,
      );
      const reason = req.reportReason?.trim().slice(0, 120) || 'Boundary or safety concern';
      const mem = makeMemory(
        req,
        nextRevision,
        bond.subjectId,
        bond.displayName,
        'boundary',
        `Reported & blocked ${bond.displayName}`,
        `Logged safety report (${reason}) and blocked further contact.`,
      );
      return commit(
        {
          bonds: nextBonds,
          boundaries: {
            ...current.boundaries,
            blockedSubjectIds: Array.from(blockedSet),
            reportedSubjectIds: Array.from(reportedSet),
          },
        },
        `Safety report logged and ${bond.displayName} blocked.`,
        mem,
      );
    }

    default:
      return reject(current, 'invalid_request', 'Unsupported Phase 4 action.');
  }
}
