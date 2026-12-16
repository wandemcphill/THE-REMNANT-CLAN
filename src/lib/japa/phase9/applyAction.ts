import { WORLD_TRAJECTORY_UPDATES } from './catalogues';
import {
  FeedbackEntry,
  PHASE9_PRODUCTION_SCHEMA,
  Phase9ActionRequest,
  Phase9ActionResult,
  ProductionState,
} from './types';

const MAX_RECENT_KEYS = 40;
const MAX_FEEDBACK_ENTRIES = 50;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function recordKey(existing: string[] | undefined, key: string): string[] {
  const next = [...(existing ?? []), key];
  return next.length > MAX_RECENT_KEYS ? next.slice(next.length - MAX_RECENT_KEYS) : next;
}

function sanitizeText(raw: string | undefined, maxLen: number): string {
  return (raw ?? '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

/**
 * Pure, deterministic Phase 9 reducer shared between local predictive play
 * and TRC authoritative server validation.
 */
export function applyPhase9ActionLocal(
  current: ProductionState,
  req: Phase9ActionRequest,
): Phase9ActionResult {
  const authorityMode = 'local_predictive' as const;

  if (!req || req.schema !== PHASE9_PRODUCTION_SCHEMA || !req.idempotencyKey) {
    return {
      ok: false,
      state: current,
      rejectCode: 'invalid_request',
      message: 'Invalid Phase 9 production request payload.',
      authorityMode,
    };
  }

  if (current.recentIdempotencyKeys?.includes(req.idempotencyKey)) {
    return {
      ok: true,
      state: current,
      appliedAction: req.actionType,
      rejectCode: 'idempotency_replay',
      message: 'Phase 9 action already applied (idempotent replay).',
      authorityMode,
    };
  }

  if (req.expectedRevision !== current.revision) {
    return {
      ok: false,
      state: current,
      rejectCode: 'revision_conflict',
      message: `Production revision mismatch: expected ${req.expectedRevision}, current ${current.revision}.`,
      authorityMode,
    };
  }

  const nowIso = req.clientAtIso || new Date().toISOString();

  if (req.actionType === 'tick') {
    const nextCharacters = current.worldCharacters.map((c) => ({
      ...c,
      fidelityTier:
        c.cityId === req.cityId
          ? ('active_district' as const)
          : ('distant_city_sim' as const),
    }));
    return {
      ok: true,
      state: {
        ...current,
        revision: current.revision + 1,
        cityId: req.cityId,
        worldCharacters: nextCharacters,
        lastUpdatedAtIso: nowIso,
        recentIdempotencyKeys: recordKey(current.recentIdempotencyKeys, req.idempotencyKey),
      },
      appliedAction: 'tick',
      message: 'Production preferences and directory synced.',
      authorityMode,
    };
  }

  if (req.actionType === 'update_settings') {
    const patch = req.settingsPatch ?? {};
    const nextSettings = {
      ...current.settings,
      audioVolume:
        typeof patch.audioVolume === 'number'
          ? clamp(Math.round(patch.audioVolume), 0, 100)
          : current.settings.audioVolume,
      audioMuted:
        typeof patch.audioMuted === 'boolean' ? patch.audioMuted : current.settings.audioMuted,
      graphicsQuality:
        patch.graphicsQuality === 'low' ||
        patch.graphicsQuality === 'medium' ||
        patch.graphicsQuality === 'high'
          ? patch.graphicsQuality
          : current.settings.graphicsQuality,
      reducedMotion:
        typeof patch.reducedMotion === 'boolean'
          ? patch.reducedMotion
          : current.settings.reducedMotion,
      highContrast:
        typeof patch.highContrast === 'boolean'
          ? patch.highContrast
          : current.settings.highContrast,
      fontScale:
        patch.fontScale === 'normal' || patch.fontScale === 'large'
          ? patch.fontScale
          : current.settings.fontScale,
      contentComfort: {
        ...current.settings.contentComfort,
        ...(patch.contentComfort ?? {}),
      },
    };

    return {
      ok: true,
      state: {
        ...current,
        revision: current.revision + 1,
        settings: nextSettings,
        lastUpdatedAtIso: nowIso,
        recentIdempotencyKeys: recordKey(current.recentIdempotencyKeys, req.idempotencyKey),
      },
      appliedAction: 'update_settings',
      message: 'Experience settings updated.',
      authorityMode,
    };
  }

  if (req.actionType === 'set_telemetry_consent') {
    if (typeof req.telemetryConsented !== 'boolean') {
      return {
        ok: false,
        state: current,
        rejectCode: 'invalid_request',
        message: 'Telemetry consent must be explicitly true or false.',
        authorityMode,
      };
    }

    return {
      ok: true,
      state: {
        ...current,
        revision: current.revision + 1,
        telemetry: {
          consented: req.telemetryConsented,
          promptDismissed: true,
          updatedAtIso: nowIso,
        },
        lastUpdatedAtIso: nowIso,
        recentIdempotencyKeys: recordKey(current.recentIdempotencyKeys, req.idempotencyKey),
      },
      appliedAction: 'set_telemetry_consent',
      message: req.telemetryConsented
        ? 'Opt-in performance telemetry enabled. You can turn it off anytime.'
        : 'Telemetry kept OFF. Zero optional analytics will be sent.',
      authorityMode,
    };
  }

  if (req.actionType === 'dismiss_telemetry_prompt') {
    return {
      ok: true,
      state: {
        ...current,
        revision: current.revision + 1,
        telemetry: {
          ...current.telemetry,
          promptDismissed: true,
          updatedAtIso: nowIso,
        },
        lastUpdatedAtIso: nowIso,
        recentIdempotencyKeys: recordKey(current.recentIdempotencyKeys, req.idempotencyKey),
      },
      appliedAction: 'dismiss_telemetry_prompt',
      message: 'Telemetry preference saved (remains OFF).',
      authorityMode,
    };
  }

  if (req.actionType === 'acknowledge_notice') {
    const notice = current.notices.find((n) => n.noticeId === req.noticeId);
    if (!notice) {
      return {
        ok: false,
        state: current,
        rejectCode: 'unknown_notice',
        message: 'District notice not found.',
        authorityMode,
      };
    }

    const nextNotices = current.notices.map((n) =>
      n.noticeId === notice.noticeId ? { ...n, acknowledged: true } : n,
    );

    return {
      ok: true,
      state: {
        ...current,
        revision: current.revision + 1,
        notices: nextNotices,
        lastUpdatedAtIso: nowIso,
        recentIdempotencyKeys: recordKey(current.recentIdempotencyKeys, req.idempotencyKey),
      },
      appliedAction: 'acknowledge_notice',
      message: `Marked "${notice.title}" as read.`,
      authorityMode,
    };
  }

  if (req.actionType === 'toggle_follow_character') {
    const target = current.worldCharacters.find(
      (c) => c.characterId === req.targetWorldCharacterId,
    );
    if (!target) {
      return {
        ok: false,
        state: current,
        rejectCode: 'unknown_world_character',
        message: 'World Character not found.',
        authorityMode,
      };
    }

    const nextFollowed = !target.followed;
    const nextCharacters = current.worldCharacters.map((c) =>
      c.characterId === target.characterId ? { ...c, followed: nextFollowed } : c,
    );

    return {
      ok: true,
      state: {
        ...current,
        revision: current.revision + 1,
        worldCharacters: nextCharacters,
        lastUpdatedAtIso: nowIso,
        recentIdempotencyKeys: recordKey(current.recentIdempotencyKeys, req.idempotencyKey),
      },
      appliedAction: 'toggle_follow_character',
      message: nextFollowed
        ? `Now following ${target.name}'s city updates.`
        : `Unfollowed ${target.name}.`,
      authorityMode,
    };
  }

  if (req.actionType === 'meet_world_character') {
    const target = current.worldCharacters.find(
      (c) => c.characterId === req.targetWorldCharacterId,
    );
    if (!target) {
      return {
        ok: false,
        state: current,
        rejectCode: 'unknown_world_character',
        message: 'World Character not found.',
        authorityMode,
      };
    }

    const nextCharacters = current.worldCharacters.map((c) =>
      c.characterId === target.characterId
        ? {
            ...c,
            metCount: c.metCount + 1,
            lastMetAtIso: nowIso,
            recentTrajectory: `Met you near ${target.districtSpot} and exchanged district tips.`,
          }
        : c,
    );

    return {
      ok: true,
      state: {
        ...current,
        revision: current.revision + 1,
        worldCharacters: nextCharacters,
        lastUpdatedAtIso: nowIso,
        recentIdempotencyKeys: recordKey(current.recentIdempotencyKeys, req.idempotencyKey),
      },
      appliedAction: 'meet_world_character',
      message: `Connected with ${target.name} (${target.roleTitle}).`,
      authorityMode,
    };
  }

  if (req.actionType === 'submit_feedback') {
    const summary = sanitizeText(req.feedbackPayload?.summary, 240);
    if (summary.length < 4) {
      return {
        ok: false,
        state: current,
        rejectCode: 'empty_feedback',
        message: 'Please enter at least 4 characters of feedback before submitting.',
        authorityMode,
      };
    }

    const category = req.feedbackPayload?.category ?? 'world_feel';
    const entry: FeedbackEntry = {
      entryId: `p9_fb_${current.revision + 1}`,
      atIso: nowIso,
      cityId: req.cityId,
      category,
      summary,
      status: 'logged_local',
    };

    const nextLog = [entry, ...current.feedbackLog].slice(0, MAX_FEEDBACK_ENTRIES);
    return {
      ok: true,
      state: {
        ...current,
        revision: current.revision + 1,
        feedbackLog: nextLog,
        lastUpdatedAtIso: nowIso,
        recentIdempotencyKeys: recordKey(current.recentIdempotencyKeys, req.idempotencyKey),
      },
      appliedAction: 'submit_feedback',
      message: 'Feedback recorded at the District Kiosk. Thank you!',
      authorityMode,
    };
  }

  if (req.actionType === 'advance_world_simulation') {
    const nextCycle = current.worldSimCycle + 1;
    const nextCharacters = current.worldCharacters.map((c, idx) => ({
      ...c,
      fidelityTier:
        c.cityId === req.cityId
          ? ('active_district' as const)
          : ('distant_city_sim' as const),
      recentTrajectory:
        WORLD_TRAJECTORY_UPDATES[(nextCycle + idx) % WORLD_TRAJECTORY_UPDATES.length],
    }));

    return {
      ok: true,
      state: {
        ...current,
        revision: current.revision + 1,
        worldSimCycle: nextCycle,
        worldCharacters: nextCharacters,
        lastUpdatedAtIso: nowIso,
        recentIdempotencyKeys: recordKey(current.recentIdempotencyKeys, req.idempotencyKey),
      },
      appliedAction: 'advance_world_simulation',
      message: `World Character trajectories refreshed across Lagos, London & Atlanta (cycle #${nextCycle}).`,
      authorityMode,
    };
  }

  return {
    ok: false,
    state: current,
    rejectCode: 'invalid_request',
    message: `Unsupported Phase 9 action: ${String(req.actionType)}.`,
    authorityMode,
  };
}
