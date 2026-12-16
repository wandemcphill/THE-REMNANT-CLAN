import {
  LIVING_LIFE_STAGE_SEQUENCE,
  getCivicCaseTemplate,
  getCommunityServiceById,
  getSafetyCourseById,
} from './catalogues';
import {
  ConsequenceAuditEntry,
  ConsequencesState,
  PHASE8_CONSEQUENCES_SCHEMA,
  Phase8ActionRequest,
  Phase8ActionResult,
} from './types';

const MAX_RECENT_KEYS = 40;
const MAX_AUDIT_ENTRIES = 80;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function recordKey(existing: string[] | undefined, key: string): string[] {
  const next = [...(existing ?? []), key];
  return next.length > MAX_RECENT_KEYS ? next.slice(next.length - MAX_RECENT_KEYS) : next;
}

function appendAudit(
  existing: ConsequenceAuditEntry[],
  entry: ConsequenceAuditEntry,
): ConsequenceAuditEntry[] {
  const next = [entry, ...existing];
  return next.length > MAX_AUDIT_ENTRIES ? next.slice(0, MAX_AUDIT_ENTRIES) : next;
}

function sanitizeText(raw: string | undefined, maxLen: number): string {
  return (raw ?? '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

/**
 * Pure, deterministic Phase 8 reducer shared between local predictive play
 * and TRC authoritative server validation.
 */
export function applyPhase8ActionLocal(
  current: ConsequencesState,
  req: Phase8ActionRequest,
): Phase8ActionResult {
  const authorityMode = 'local_predictive' as const;

  if (!req || req.schema !== PHASE8_CONSEQUENCES_SCHEMA || !req.idempotencyKey) {
    return {
      ok: false,
      state: current,
      rejectCode: 'invalid_request',
      message: 'Invalid Phase 8 civic/consequences request.',
      authorityMode,
    };
  }

  if (current.ageYears < 18) {
    return {
      ok: false,
      state: current,
      rejectCode: 'underage_character',
      message: 'JAPA civic, safety, and legacy actions are strictly adult-only (18+).',
      authorityMode,
    };
  }

  if (current.recentIdempotencyKeys?.includes(req.idempotencyKey)) {
    return {
      ok: true,
      state: current,
      appliedAction: req.actionType,
      rejectCode: 'idempotency_replay',
      message: 'Phase 8 action already applied (idempotent replay).',
      authorityMode,
    };
  }

  if (req.expectedRevision !== current.revision) {
    return {
      ok: false,
      state: current,
      rejectCode: 'revision_conflict',
      message: `Consequences revision mismatch: expected ${req.expectedRevision}, current ${current.revision}.`,
      authorityMode,
    };
  }

  const nowIso = req.clientAtIso || new Date().toISOString();

  if (req.actionType === 'tick') {
    return {
      ok: true,
      state: {
        ...current,
        revision: current.revision + 1,
        cityId: req.cityId,
        lastUpdatedAtIso: nowIso,
        recentIdempotencyKeys: recordKey(current.recentIdempotencyKeys, req.idempotencyKey),
      },
      appliedAction: 'tick',
      message: 'Civic record synchronized.',
      authorityMode,
    };
  }

  // Irreversible canonical lock once deceased: living mutations cannot undo or overwrite canonical death.
  if (current.isDeceased) {
    return {
      ok: false,
      state: current,
      rejectCode: 'character_deceased_locked',
      message:
        'This character has entered their permanent Canonical Legacy archive. Records are preserved and cannot be altered.',
      authorityMode,
    };
  }

  if (req.actionType === 'open_civic_case') {
    const template = req.caseTemplateId ? getCivicCaseTemplate(req.caseTemplateId) : undefined;
    if (!template) {
      return {
        ok: false,
        state: current,
        rejectCode: 'unknown_case',
        message: 'Civic dossier template not found.',
        authorityMode,
      };
    }

    const newCase = {
      caseId: `p8_case_${current.revision + 1}`,
      caseTemplateId: template.caseTemplateId,
      cityId: req.cityId,
      title: template.title,
      category: template.category,
      status: 'open' as const,
      summary: template.summary,
      outcomeNote: null,
      openedAtIso: nowIso,
      resolvedAtIso: null,
      serviceHoursAssigned: 0,
    };

    const auditEntry: ConsequenceAuditEntry = {
      entryId: `p8_aud_${current.revision + 1}`,
      atIso: nowIso,
      cityId: req.cityId,
      kind: 'case_opened',
      summary: `Opened civic hearing dossier: ${template.title}.`,
      permanent: false,
      idempotencyKey: req.idempotencyKey,
    };

    return {
      ok: true,
      state: {
        ...current,
        revision: current.revision + 1,
        cityId: req.cityId,
        cases: [newCase, ...current.cases],
        auditLog: appendAudit(current.auditLog, auditEntry),
        lastUpdatedAtIso: nowIso,
        recentIdempotencyKeys: recordKey(current.recentIdempotencyKeys, req.idempotencyKey),
      },
      appliedAction: 'open_civic_case',
      auditEntry,
      message: `Hearing scheduled for "${template.title}".`,
      authorityMode,
    };
  }

  if (req.actionType === 'attend_hearing') {
    const target = current.cases.find((c) => c.caseId === req.caseId);
    if (!target) {
      return {
        ok: false,
        state: current,
        rejectCode: 'unknown_case',
        message: 'Select an open civic case to attend the hearing.',
        authorityMode,
      };
    }
    if (target.status === 'resolved') {
      return {
        ok: false,
        state: current,
        rejectCode: 'case_already_resolved',
        message: `"${target.title}" is already resolved.`,
        authorityMode,
      };
    }

    const template = getCivicCaseTemplate(target.caseTemplateId);
    const responseMode = req.hearingResponse ?? 'mediate_amicably';
    const assignedHours =
      responseMode === 'accept_community_service'
        ? template?.recommendedServiceHours ?? 2
        : responseMode === 'mediate_amicably'
          ? 1
          : 0;
    const standingDelta =
      responseMode === 'submit_documentation'
        ? (template?.standingAwardOnResolution ?? 6)
        : responseMode === 'mediate_amicably'
          ? 5
          : 4;

    const outcomeNote =
      responseMode === 'submit_documentation'
        ? 'Documentation verified; resolved amicably with zero civic penalties.'
        : responseMode === 'mediate_amicably'
          ? 'Neighborhood accord reached with 1 hr voluntary district stewardship.'
          : `Agreed to complete ${assignedHours} hrs of non-monetary community service.`;

    const nextCases = current.cases.map((c) =>
      c.caseId === target.caseId
        ? {
            ...c,
            status: 'resolved' as const,
            outcomeNote,
            resolvedAtIso: nowIso,
            serviceHoursAssigned: assignedHours,
          }
        : c,
    );

    const auditEntry: ConsequenceAuditEntry = {
      entryId: `p8_aud_${current.revision + 1}`,
      atIso: nowIso,
      cityId: req.cityId,
      kind: 'hearing_attended',
      summary: `Resolved "${target.title}" via calm civic hearing (${outcomeNote})`,
      permanent: false,
      idempotencyKey: req.idempotencyKey,
    };

    return {
      ok: true,
      state: {
        ...current,
        revision: current.revision + 1,
        cityId: req.cityId,
        civicStanding: clamp(current.civicStanding + standingDelta, 0, 100),
        communityServiceHoursRequired: current.communityServiceHoursRequired + assignedHours,
        cases: nextCases,
        auditLog: appendAudit(current.auditLog, auditEntry),
        lastUpdatedAtIso: nowIso,
        recentIdempotencyKeys: recordKey(current.recentIdempotencyKeys, req.idempotencyKey),
      },
      appliedAction: 'attend_hearing',
      auditEntry,
      message: `Hearing resolved: ${outcomeNote}`,
      authorityMode,
    };
  }

  if (req.actionType === 'complete_community_service') {
    const task = req.serviceId ? getCommunityServiceById(req.serviceId) : undefined;
    if (!task) {
      return {
        ok: false,
        state: current,
        rejectCode: 'unknown_service',
        message: 'Selected community service activity was not found.',
        authorityMode,
      };
    }

    const auditEntry: ConsequenceAuditEntry = {
      entryId: `p8_aud_${current.revision + 1}`,
      atIso: nowIso,
      cityId: req.cityId,
      kind: 'service_completed',
      summary: `Completed ${task.hoursCredited} hrs community service: ${task.title} (+${task.civicStandingGain} Civic Standing).`,
      permanent: false,
      idempotencyKey: req.idempotencyKey,
    };

    return {
      ok: true,
      state: {
        ...current,
        revision: current.revision + 1,
        cityId: req.cityId,
        civicStanding: clamp(current.civicStanding + task.civicStandingGain, 0, 100),
        communityServiceHoursCompleted: current.communityServiceHoursCompleted + task.hoursCredited,
        auditLog: appendAudit(current.auditLog, auditEntry),
        lastUpdatedAtIso: nowIso,
        recentIdempotencyKeys: recordKey(current.recentIdempotencyKeys, req.idempotencyKey),
      },
      appliedAction: 'complete_community_service',
      auditEntry,
      message: `Logged ${task.hoursCredited} hrs at ${task.venueLabel} (+${task.civicStandingGain} Civic Standing).`,
      authorityMode,
    };
  }

  if (req.actionType === 'complete_safety_course') {
    const course = req.courseId ? getSafetyCourseById(req.courseId) : undefined;
    if (!course) {
      return {
        ok: false,
        state: current,
        rejectCode: 'unknown_safety_course',
        message: 'Lawful safety workshop not found.',
        authorityMode,
      };
    }
    if (current.completedSafetyCourseIds.includes(course.courseId)) {
      return {
        ok: false,
        state: current,
        rejectCode: 'course_already_completed',
        message: `You have already completed "${course.title}".`,
        authorityMode,
      };
    }

    const auditEntry: ConsequenceAuditEntry = {
      entryId: `p8_aud_${current.revision + 1}`,
      atIso: nowIso,
      cityId: req.cityId,
      kind: 'safety_trained',
      summary: `Completed lawful preparedness workshop: ${course.title} (+${course.preparednessGain} Preparedness).`,
      permanent: false,
      idempotencyKey: req.idempotencyKey,
    };

    return {
      ok: true,
      state: {
        ...current,
        revision: current.revision + 1,
        cityId: req.cityId,
        safetyPreparedness: clamp(current.safetyPreparedness + course.preparednessGain, 0, 100),
        completedSafetyCourseIds: [...current.completedSafetyCourseIds, course.courseId],
        auditLog: appendAudit(current.auditLog, auditEntry),
        lastUpdatedAtIso: nowIso,
        recentIdempotencyKeys: recordKey(current.recentIdempotencyKeys, req.idempotencyKey),
      },
      appliedAction: 'complete_safety_course',
      auditEntry,
      message: `Completed "${course.title}".`,
      authorityMode,
    };
  }

  if (req.actionType === 'advance_life_stage') {
    if (current.isRetired) {
      return {
        ok: false,
        state: current,
        rejectCode: 'already_retired',
        message: 'You are already in permanent retirement.',
        authorityMode,
      };
    }

    const idx = LIVING_LIFE_STAGE_SEQUENCE.findIndex((s) => s.stage === current.lifeStage);
    if (idx < 0 || idx >= LIVING_LIFE_STAGE_SEQUENCE.length - 1) {
      return {
        ok: false,
        state: current,
        rejectCode: 'max_living_stage_reached',
        message: 'You have reached the Elder chapter. Visit the Legacy Desk to plan retirement or succession.',
        authorityMode,
      };
    }

    const nextChapter = LIVING_LIFE_STAGE_SEQUENCE[idx + 1];
    const nextAge = Math.max(current.ageYears + 8, nextChapter.minAge);
    const auditEntry: ConsequenceAuditEntry = {
      entryId: `p8_aud_${current.revision + 1}`,
      atIso: nowIso,
      cityId: req.cityId,
      kind: 'life_stage_advanced',
      summary: `Entered ${nextChapter.stage.replace('_', ' ')} chapter at age ${nextAge}.`,
      permanent: false,
      idempotencyKey: req.idempotencyKey,
    };

    return {
      ok: true,
      state: {
        ...current,
        revision: current.revision + 1,
        ageYears: nextAge,
        lifeStage: nextChapter.stage,
        civicStanding: clamp(current.civicStanding + 4, 0, 100),
        auditLog: appendAudit(current.auditLog, auditEntry),
        lastUpdatedAtIso: nowIso,
        recentIdempotencyKeys: recordKey(current.recentIdempotencyKeys, req.idempotencyKey),
      },
      appliedAction: 'advance_life_stage',
      auditEntry,
      message: `Advanced to ${nextChapter.stage.replace('_', ' ')} (Age ${nextAge}).`,
      authorityMode,
    };
  }

  if (req.actionType === 'update_legacy_plan') {
    const beneficiaryName = sanitizeText(req.legacyPayload?.beneficiaryName, 60);
    const estateDirective = sanitizeText(req.legacyPayload?.estateDirective, 160);
    const memorialNote = sanitizeText(req.legacyPayload?.memorialNote, 200);

    if (!beneficiaryName || !estateDirective) {
      return {
        ok: false,
        state: current,
        rejectCode: 'invalid_request',
        message: 'Please enter a beneficiary name and estate directive to record your legacy plan.',
        authorityMode,
      };
    }

    const auditEntry: ConsequenceAuditEntry = {
      entryId: `p8_aud_${current.revision + 1}`,
      atIso: nowIso,
      cityId: req.cityId,
      kind: 'legacy_updated',
      summary: `Recorded estate succession directive naming ${beneficiaryName}.`,
      permanent: false,
      idempotencyKey: req.idempotencyKey,
    };

    return {
      ok: true,
      state: {
        ...current,
        revision: current.revision + 1,
        legacyPlan: {
          beneficiaryName,
          estateDirective,
          memorialNote: memorialNote || 'Remembered for warmth, craft, and community service.',
          updatedAtIso: nowIso,
        },
        auditLog: appendAudit(current.auditLog, auditEntry),
        lastUpdatedAtIso: nowIso,
        recentIdempotencyKeys: recordKey(current.recentIdempotencyKeys, req.idempotencyKey),
      },
      appliedAction: 'update_legacy_plan',
      auditEntry,
      message: `Legacy & succession plan recorded for ${beneficiaryName}.`,
      authorityMode,
    };
  }

  if (req.actionType === 'retire_permanently') {
    if (req.confirmPermanent !== true) {
      return {
        ok: false,
        state: current,
        rejectCode: 'permanent_confirmation_required',
        message: 'Permanent retirement requires explicit confirmation (confirmPermanent: true).',
        authorityMode,
      };
    }
    if (current.isRetired) {
      return {
        ok: false,
        state: current,
        rejectCode: 'already_retired',
        message: 'This character has already entered permanent retirement.',
        authorityMode,
      };
    }

    const note = sanitizeText(req.permanentNote, 160) || 'Stepped back gracefully into permanent elder retirement.';
    const auditEntry: ConsequenceAuditEntry = {
      entryId: `p8_aud_${current.revision + 1}`,
      atIso: nowIso,
      cityId: req.cityId,
      kind: 'permanent_retirement',
      summary: `Permanent Retirement recorded: ${note}`,
      permanent: true,
      idempotencyKey: req.idempotencyKey,
    };

    return {
      ok: true,
      state: {
        ...current,
        revision: current.revision + 1,
        ageYears: Math.max(current.ageYears, 65),
        lifeStage: 'retired',
        isRetired: true,
        auditLog: appendAudit(current.auditLog, auditEntry),
        lastUpdatedAtIso: nowIso,
        recentIdempotencyKeys: recordKey(current.recentIdempotencyKeys, req.idempotencyKey),
      },
      appliedAction: 'retire_permanently',
      auditEntry,
      message: 'Permanent retirement recorded in your canonical biography.',
      authorityMode,
    };
  }

  if (req.actionType === 'record_canonical_death') {
    if (req.confirmPermanent !== true) {
      return {
        ok: false,
        state: current,
        rejectCode: 'permanent_confirmation_required',
        message: 'Canonical estate handover & character end requires explicit confirmation (confirmPermanent: true).',
        authorityMode,
      };
    }

    const note =
      sanitizeText(req.permanentNote, 160) ||
      `Peaceful conclusion of chapter; estate honored for ${current.legacyPlan.beneficiaryName || 'designated heir'}.`;

    const auditEntry: ConsequenceAuditEntry = {
      entryId: `p8_aud_${current.revision + 1}`,
      atIso: nowIso,
      cityId: req.cityId,
      kind: 'canonical_death',
      summary: `Canonical Legacy Archived (Permanent): ${note}`,
      permanent: true,
      idempotencyKey: req.idempotencyKey,
    };

    return {
      ok: true,
      state: {
        ...current,
        revision: current.revision + 1,
        lifeStage: 'deceased',
        isRetired: true,
        isDeceased: true,
        canonicalEndedAtIso: nowIso,
        auditLog: appendAudit(current.auditLog, auditEntry),
        lastUpdatedAtIso: nowIso,
        recentIdempotencyKeys: recordKey(current.recentIdempotencyKeys, req.idempotencyKey),
      },
      appliedAction: 'record_canonical_death',
      auditEntry,
      message: 'Canonical Legacy permanently archived. Biography and estate plan are preserved.',
      authorityMode,
    };
  }

  return {
    ok: false,
    state: current,
    rejectCode: 'invalid_request',
    message: `Unsupported Phase 8 action: ${String(req.actionType)}.`,
    authorityMode,
  };
}
