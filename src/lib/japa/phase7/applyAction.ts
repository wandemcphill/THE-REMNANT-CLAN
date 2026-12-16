import {
  JURISDICTION_PROFILES,
  getPropertyById,
  getRemittanceChannelById,
  getVentureById,
} from './catalogues';
import {
  PHASE7_MAX_SOFT_UNIT_CAP,
  PHASE7_VENTURES_SCHEMA,
  Phase7ActionRequest,
  Phase7ActionResult,
  VentureLedgerEntry,
  VenturesState,
} from './types';

const MAX_RECENT_KEYS = 40;
const MAX_LEDGER_ENTRIES = 80;
const MAX_REMITTANCES = 60;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function recordKey(existing: string[] | undefined, key: string): string[] {
  const next = [...(existing ?? []), key];
  return next.length > MAX_RECENT_KEYS ? next.slice(next.length - MAX_RECENT_KEYS) : next;
}

function appendLedger(
  existing: VentureLedgerEntry[],
  entry: VentureLedgerEntry,
): VentureLedgerEntry[] {
  const next = [entry, ...existing];
  return next.length > MAX_LEDGER_ENTRIES ? next.slice(0, MAX_LEDGER_ENTRIES) : next;
}

function sanitizeText(raw: string | undefined, maxLen: number): string {
  return (raw ?? '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

/**
 * Pure, deterministic Phase 7 reducer shared between local predictive play
 * and TRC authoritative server validation.
 */
export function applyPhase7ActionLocal(
  current: VenturesState,
  req: Phase7ActionRequest,
): Phase7ActionResult {
  const authorityMode = 'local_predictive' as const;

  if (!req || req.schema !== PHASE7_VENTURES_SCHEMA || !req.idempotencyKey || !req.context) {
    return {
      ok: false,
      state: current,
      rejectCode: 'invalid_request',
      message: 'Invalid Phase 7 ventures request payload or missing cross-phase context.',
      authorityMode,
    };
  }

  if (current.ageYears < 18) {
    return {
      ok: false,
      state: current,
      rejectCode: 'underage_character',
      message: 'JAPA property, venture, and migration actions are strictly adult-only (18+).',
      authorityMode,
    };
  }

  if (current.recentIdempotencyKeys?.includes(req.idempotencyKey)) {
    return {
      ok: true,
      state: current,
      appliedAction: req.actionType,
      rejectCode: 'idempotency_replay',
      message: 'Ventures action already applied (idempotent replay).',
      authorityMode,
    };
  }

  if (req.expectedRevision !== current.revision) {
    return {
      ok: false,
      state: current,
      rejectCode: 'revision_conflict',
      message: `Ventures revision mismatch: expected ${req.expectedRevision}, current ${current.revision}.`,
      authorityMode,
    };
  }

  const nowIso = req.clientAtIso || new Date().toISOString();
  const safeContext = {
    careerStanding: Math.max(0, Math.round(req.context.careerStanding ?? 0)),
    credentialIds: Array.isArray(req.context.credentialIds) ? [...req.context.credentialIds] : [],
    favorBalance: Math.max(0, Math.round(req.context.favorBalance ?? 0)),
  };

  if (req.actionType === 'tick') {
    const nextState: VenturesState = {
      ...current,
      revision: current.revision + 1,
      currentCityId: req.cityId,
      lastContextSnapshot: safeContext,
      lastUpdatedAtIso: nowIso,
      recentIdempotencyKeys: recordKey(current.recentIdempotencyKeys, req.idempotencyKey),
    };
    return {
      ok: true,
      state: nextState,
      appliedAction: 'tick',
      message: 'Ventures state synchronized.',
      authorityMode,
    };
  }

  if (req.actionType === 'lease_property' || req.actionType === 'acquire_property') {
    const listing = req.propertyId ? getPropertyById(req.propertyId) : undefined;
    if (!listing) {
      return {
        ok: false,
        state: current,
        rejectCode: 'unknown_property',
        message: 'Selected property listing was not found.',
        authorityMode,
      };
    }
    if (listing.cityId !== req.cityId) {
      return {
        ok: false,
        state: current,
        rejectCode: 'wrong_city',
        message: `Visit ${listing.cityId.toUpperCase()} to sign for ${listing.name}.`,
        authorityMode,
      };
    }
    const existing = current.properties.find((p) => p.propertyId === listing.propertyId);
    if (existing && (req.actionType === 'lease_property' || existing.tenure === 'owned')) {
      return {
        ok: false,
        state: current,
        rejectCode: 'already_held_property',
        message: `You already hold ${listing.name} (${existing.tenure}).`,
        authorityMode,
      };
    }
    if (safeContext.careerStanding < listing.minCareerStanding) {
      return {
        ok: false,
        state: current,
        rejectCode: 'insufficient_career_standing',
        message: `Requires Career Standing ${listing.minCareerStanding}+ (currently ${safeContext.careerStanding}).`,
        authorityMode,
      };
    }
    if (safeContext.favorBalance < listing.minFavorBalance) {
      return {
        ok: false,
        state: current,
        rejectCode: 'insufficient_favor',
        message: `Requires ${listing.minFavorBalance}+ Favor for local resident references (currently ${safeContext.favorBalance}).`,
        authorityMode,
      };
    }

    const cost =
      req.actionType === 'acquire_property'
        ? existing?.tenure === 'leased'
          ? Math.max(4, listing.acquireEquityCost - listing.leaseEquityCost)
          : listing.acquireEquityCost
        : listing.leaseEquityCost;

    if (current.ventureEquity < cost) {
      return {
        ok: false,
        state: current,
        rejectCode: 'insufficient_equity',
        message: `Need ${cost} Venture Equity (currently ${current.ventureEquity}). Run a venture cycle to build standing.`,
        authorityMode,
      };
    }

    const nextEquity = clamp(current.ventureEquity - cost, 0, PHASE7_MAX_SOFT_UNIT_CAP);
    const tenure: 'owned' | 'leased' =
      req.actionType === 'acquire_property' ? 'owned' : 'leased';
    const nextProperties = existing
      ? current.properties.map((p) =>
          p.propertyId === listing.propertyId
            ? { ...p, tenure: 'owned' as const, condition: 100, lastMaintainedAtIso: nowIso }
            : p,
        )
      : [
          ...current.properties,
          {
            propertyId: listing.propertyId,
            cityId: listing.cityId,
            name: listing.name,
            districtLabel: listing.districtLabel,
            kind: listing.kind,
            tenure,
            condition: 96,
            acquiredAtIso: nowIso,
            lastMaintainedAtIso: nowIso,
            maintenanceCount: 0,
          },
        ];

    const ledgerEntry: VentureLedgerEntry = {
      entryId: `p7_led_${current.revision + 1}`,
      atIso: nowIso,
      cityId: req.cityId,
      kind: req.actionType,
      deltaEquity: -cost,
      resultingEquity: nextEquity,
      deltaSupportUnits: 0,
      resultingSupportUnits: current.supportUnits,
      summary: `${tenure === 'owned' ? 'Acquired deed for' : 'Signed lease on'} ${listing.name} (-${cost} Venture Equity).`,
      idempotencyKey: req.idempotencyKey,
    };

    const nextState: VenturesState = {
      ...current,
      revision: current.revision + 1,
      currentCityId: req.cityId,
      ventureEquity: nextEquity,
      properties: nextProperties,
      ledger: appendLedger(current.ledger, ledgerEntry),
      lastContextSnapshot: safeContext,
      lastUpdatedAtIso: nowIso,
      recentIdempotencyKeys: recordKey(current.recentIdempotencyKeys, req.idempotencyKey),
    };

    return {
      ok: true,
      state: nextState,
      appliedAction: req.actionType,
      ledgerEntry,
      message: `${tenure === 'owned' ? 'Acquired' : 'Leased'} ${listing.name}.`,
      authorityMode,
    };
  }

  if (req.actionType === 'maintain_property') {
    const held = current.properties.find((p) => p.propertyId === req.propertyId);
    if (!held) {
      return {
        ok: false,
        state: current,
        rejectCode: 'property_not_held',
        message: 'Select a property you currently lease or own to schedule upkeep.',
        authorityMode,
      };
    }

    const maintenanceCost = 2;
    if (current.ventureEquity < maintenanceCost) {
      return {
        ok: false,
        state: current,
        rejectCode: 'insufficient_equity',
        message: `Upkeep requires ${maintenanceCost} Venture Equity.`,
        authorityMode,
      };
    }

    const nextEquity = clamp(current.ventureEquity - maintenanceCost, 0, PHASE7_MAX_SOFT_UNIT_CAP);
    const nextProperties = current.properties.map((p) =>
      p.propertyId === held.propertyId
        ? {
            ...p,
            condition: clamp(p.condition + 16, 0, 100),
            lastMaintainedAtIso: nowIso,
            maintenanceCount: p.maintenanceCount + 1,
          }
        : p,
    );

    const ledgerEntry: VentureLedgerEntry = {
      entryId: `p7_led_${current.revision + 1}`,
      atIso: nowIso,
      cityId: held.cityId,
      kind: 'maintain_property',
      deltaEquity: -maintenanceCost,
      resultingEquity: nextEquity,
      deltaSupportUnits: 0,
      resultingSupportUnits: current.supportUnits,
      summary: `Completed upkeep & inspection on ${held.name}.`,
      idempotencyKey: req.idempotencyKey,
    };

    const nextState: VenturesState = {
      ...current,
      revision: current.revision + 1,
      ventureEquity: nextEquity,
      properties: nextProperties,
      ledger: appendLedger(current.ledger, ledgerEntry),
      lastContextSnapshot: safeContext,
      lastUpdatedAtIso: nowIso,
      recentIdempotencyKeys: recordKey(current.recentIdempotencyKeys, req.idempotencyKey),
    };

    return {
      ok: true,
      state: nextState,
      appliedAction: 'maintain_property',
      ledgerEntry,
      message: `${held.name} inspected and refreshed.`,
      authorityMode,
    };
  }

  if (req.actionType === 'launch_venture') {
    const blueprint = req.ventureId ? getVentureById(req.ventureId) : undefined;
    if (!blueprint) {
      return {
        ok: false,
        state: current,
        rejectCode: 'unknown_venture',
        message: 'Venture blueprint not found.',
        authorityMode,
      };
    }
    if (blueprint.cityId !== req.cityId) {
      return {
        ok: false,
        state: current,
        rejectCode: 'wrong_city',
        message: `Travel to ${blueprint.cityId.toUpperCase()} to register ${blueprint.name}.`,
        authorityMode,
      };
    }
    if (current.ventures.some((v) => v.ventureId === blueprint.ventureId)) {
      return {
        ok: false,
        state: current,
        rejectCode: 'already_launched_venture',
        message: `${blueprint.name} is already operating.`,
        authorityMode,
      };
    }
    if (safeContext.careerStanding < blueprint.minCareerStanding) {
      return {
        ok: false,
        state: current,
        rejectCode: 'insufficient_career_standing',
        message: `Requires Career Standing ${blueprint.minCareerStanding}+ (currently ${safeContext.careerStanding}).`,
        authorityMode,
      };
    }
    if (safeContext.favorBalance < blueprint.minFavorBalance) {
      return {
        ok: false,
        state: current,
        rejectCode: 'insufficient_favor',
        message: `Requires ${blueprint.minFavorBalance}+ Favor for neighborhood endorsements.`,
        authorityMode,
      };
    }
    for (const credId of blueprint.requiredCredentialIds) {
      if (!safeContext.credentialIds.includes(credId)) {
        return {
          ok: false,
          state: current,
          rejectCode: 'missing_credential',
          message: `Requires credential ${credId} from Phase 3 Education.`,
          authorityMode,
        };
      }
    }
    if (current.ventureEquity < blueprint.launchEquityCost) {
      return {
        ok: false,
        state: current,
        rejectCode: 'insufficient_equity',
        message: `Requires ${blueprint.launchEquityCost} Venture Equity to launch.`,
        authorityMode,
      };
    }

    const nextEquity = clamp(
      current.ventureEquity - blueprint.launchEquityCost,
      0,
      PHASE7_MAX_SOFT_UNIT_CAP,
    );
    const ledgerEntry: VentureLedgerEntry = {
      entryId: `p7_led_${current.revision + 1}`,
      atIso: nowIso,
      cityId: req.cityId,
      kind: 'launch_venture',
      deltaEquity: -blueprint.launchEquityCost,
      resultingEquity: nextEquity,
      deltaSupportUnits: 0,
      resultingSupportUnits: current.supportUnits,
      summary: `Founded ${blueprint.name} (-${blueprint.launchEquityCost} Venture Equity).`,
      idempotencyKey: req.idempotencyKey,
    };

    const nextState: VenturesState = {
      ...current,
      revision: current.revision + 1,
      currentCityId: req.cityId,
      ventureEquity: nextEquity,
      ventures: [
        ...current.ventures,
        {
          ventureId: blueprint.ventureId,
          cityId: blueprint.cityId,
          name: blueprint.name,
          category: blueprint.category,
          status: 'active',
          standing: 64,
          staffCount: 1,
          cyclesCompleted: 0,
          foundedAtIso: nowIso,
          lastCycleAtIso: null,
          activeMilestone: 'Opening week neighborhood welcome',
        },
      ],
      ledger: appendLedger(current.ledger, ledgerEntry),
      lastContextSnapshot: safeContext,
      lastUpdatedAtIso: nowIso,
      recentIdempotencyKeys: recordKey(current.recentIdempotencyKeys, req.idempotencyKey),
    };

    return {
      ok: true,
      state: nextState,
      appliedAction: 'launch_venture',
      ledgerEntry,
      message: `${blueprint.name} is now open!`,
      authorityMode,
    };
  }

  if (req.actionType === 'run_venture_cycle') {
    const active = current.ventures.find((v) => v.ventureId === req.ventureId);
    const blueprint = req.ventureId ? getVentureById(req.ventureId) : undefined;
    if (!active || !blueprint) {
      return {
        ok: false,
        state: current,
        rejectCode: 'venture_not_found',
        message: 'Choose an active venture to run an operating cycle.',
        authorityMode,
      };
    }

    const staffBonus = Math.min(4, Math.max(0, active.staffCount - 1));
    const equityGain = blueprint.cycleEquityYield + staffBonus;
    const supportGain = blueprint.cycleSupportYield;
    const nextEquity = clamp(current.ventureEquity + equityGain, 0, PHASE7_MAX_SOFT_UNIT_CAP);
    const nextSupport = clamp(current.supportUnits + supportGain, 0, PHASE7_MAX_SOFT_UNIT_CAP);
    const nextCycles = active.cyclesCompleted + 1;

    const milestoneLabel =
      nextCycles >= 4
        ? 'Cross-district flagship reputation'
        : nextCycles >= 2
          ? 'Steady regular clientele & community trust'
          : 'First profitable soft-standing quarter';

    const nextVentures = current.ventures.map((v) =>
      v.ventureId === active.ventureId
        ? {
            ...v,
            cyclesCompleted: nextCycles,
            standing: clamp(v.standing + 6, 0, 100),
            lastCycleAtIso: nowIso,
            activeMilestone: milestoneLabel,
          }
        : v,
    );

    const ledgerEntry: VentureLedgerEntry = {
      entryId: `p7_led_${current.revision + 1}`,
      atIso: nowIso,
      cityId: active.cityId,
      kind: 'venture_cycle',
      deltaEquity: equityGain,
      resultingEquity: nextEquity,
      deltaSupportUnits: supportGain,
      resultingSupportUnits: nextSupport,
      summary: `${active.name} completed cycle #${nextCycles} (+${equityGain} Venture Equity, +${supportGain} Support Units).`,
      idempotencyKey: req.idempotencyKey,
    };

    const nextState: VenturesState = {
      ...current,
      revision: current.revision + 1,
      ventureEquity: nextEquity,
      supportUnits: nextSupport,
      ventures: nextVentures,
      ledger: appendLedger(current.ledger, ledgerEntry),
      lastContextSnapshot: safeContext,
      lastUpdatedAtIso: nowIso,
      recentIdempotencyKeys: recordKey(current.recentIdempotencyKeys, req.idempotencyKey),
    };

    return {
      ok: true,
      state: nextState,
      appliedAction: 'run_venture_cycle',
      ledgerEntry,
      message: `${active.name} cycle #${nextCycles}: +${equityGain} Equity, +${supportGain} Support Units.`,
      authorityMode,
    };
  }

  if (req.actionType === 'hire_staff') {
    const active = current.ventures.find((v) => v.ventureId === req.ventureId);
    if (!active) {
      return {
        ok: false,
        state: current,
        rejectCode: 'venture_not_found',
        message: 'Select an active venture before onboarding a team member.',
        authorityMode,
      };
    }

    const hireCost = 4;
    if (current.ventureEquity < hireCost) {
      return {
        ok: false,
        state: current,
        rejectCode: 'insufficient_equity',
        message: `Onboarding a team member requires ${hireCost} Venture Equity.`,
        authorityMode,
      };
    }

    const nextEquity = clamp(current.ventureEquity - hireCost, 0, PHASE7_MAX_SOFT_UNIT_CAP);
    const nextVentures = current.ventures.map((v) =>
      v.ventureId === active.ventureId
        ? { ...v, staffCount: Math.min(8, v.staffCount + 1), standing: clamp(v.standing + 4, 0, 100) }
        : v,
    );

    const ledgerEntry: VentureLedgerEntry = {
      entryId: `p7_led_${current.revision + 1}`,
      atIso: nowIso,
      cityId: active.cityId,
      kind: 'hire_staff',
      deltaEquity: -hireCost,
      resultingEquity: nextEquity,
      deltaSupportUnits: 0,
      resultingSupportUnits: current.supportUnits,
      summary: `Onboarded local team member at ${active.name}.`,
      idempotencyKey: req.idempotencyKey,
    };

    const nextState: VenturesState = {
      ...current,
      revision: current.revision + 1,
      ventureEquity: nextEquity,
      ventures: nextVentures,
      ledger: appendLedger(current.ledger, ledgerEntry),
      lastContextSnapshot: safeContext,
      lastUpdatedAtIso: nowIso,
      recentIdempotencyKeys: recordKey(current.recentIdempotencyKeys, req.idempotencyKey),
    };

    return {
      ok: true,
      state: nextState,
      appliedAction: 'hire_staff',
      ledgerEntry,
      message: `Team expanded at ${active.name}.`,
      authorityMode,
    };
  }

  if (req.actionType === 'apply_migration_permit') {
    const targetCityId = req.targetCityId;
    if (!targetCityId || !JURISDICTION_PROFILES[targetCityId]) {
      return {
        ok: false,
        state: current,
        rejectCode: 'invalid_request',
        message: 'Choose a valid destination city jurisdiction.',
        authorityMode,
      };
    }

    if (current.permits.some((p) => p.targetCityId === targetCityId && p.status === 'approved')) {
      return {
        ok: false,
        state: current,
        rejectCode: 'permit_already_approved',
        message: `You already hold an approved residency permit for ${targetCityId.toUpperCase()}.`,
        authorityMode,
      };
    }

    const rule = JURISDICTION_PROFILES[targetCityId];
    if (safeContext.careerStanding < rule.minCareerStanding) {
      return {
        ok: false,
        state: current,
        rejectCode: 'insufficient_career_standing',
        message: `${rule.jurisdictionName} requires Career Standing ${rule.minCareerStanding}+ (currently ${safeContext.careerStanding}).`,
        authorityMode,
      };
    }
    if (safeContext.favorBalance < rule.minFavorBalance) {
      return {
        ok: false,
        state: current,
        rejectCode: 'insufficient_favor',
        message: `${rule.jurisdictionName} requires ${rule.minFavorBalance}+ Favor references (currently ${safeContext.favorBalance}).`,
        authorityMode,
      };
    }
    if (current.ventureEquity < rule.filingEquityCost) {
      return {
        ok: false,
        state: current,
        rejectCode: 'insufficient_equity',
        message: `Permit dossier requires ${rule.filingEquityCost} Venture Equity.`,
        authorityMode,
      };
    }

    const nextEquity = clamp(
      current.ventureEquity - rule.filingEquityCost,
      0,
      PHASE7_MAX_SOFT_UNIT_CAP,
    );
    const permit = {
      permitId: `p7_permit_${targetCityId}_${current.revision + 1}`,
      targetCityId,
      permitTrackName: rule.permitTrackName,
      status: 'approved' as const,
      issuedAtIso: nowIso,
      verifiedCareerStanding: safeContext.careerStanding,
      verifiedFavorBalance: safeContext.favorBalance,
      verifiedCredentialCount: safeContext.credentialIds.length,
    };

    const ledgerEntry: VentureLedgerEntry = {
      entryId: `p7_led_${current.revision + 1}`,
      atIso: nowIso,
      cityId: req.cityId,
      kind: 'migration_filing',
      deltaEquity: -rule.filingEquityCost,
      resultingEquity: nextEquity,
      deltaSupportUnits: 0,
      resultingSupportUnits: current.supportUnits,
      summary: `Approved ${rule.permitTrackName} (${targetCityId.toUpperCase()}).`,
      idempotencyKey: req.idempotencyKey,
    };

    const nextState: VenturesState = {
      ...current,
      revision: current.revision + 1,
      ventureEquity: nextEquity,
      permits: [...current.permits, permit],
      ledger: appendLedger(current.ledger, ledgerEntry),
      lastContextSnapshot: safeContext,
      lastUpdatedAtIso: nowIso,
      recentIdempotencyKeys: recordKey(current.recentIdempotencyKeys, req.idempotencyKey),
    };

    return {
      ok: true,
      state: nextState,
      appliedAction: 'apply_migration_permit',
      ledgerEntry,
      message: `${rule.permitTrackName} approved for ${targetCityId.toUpperCase()}!`,
      authorityMode,
    };
  }

  if (req.actionType === 'relocate_city') {
    const targetCityId = req.targetCityId;
    if (!targetCityId || !JURISDICTION_PROFILES[targetCityId]) {
      return {
        ok: false,
        state: current,
        rejectCode: 'invalid_request',
        message: 'Choose a valid destination city to relocate.',
        authorityMode,
      };
    }
    const hasPermit =
      targetCityId === current.homeCityId ||
      current.permits.some((p) => p.targetCityId === targetCityId && p.status === 'approved');
    if (!hasPermit) {
      return {
        ok: false,
        state: current,
        rejectCode: 'permit_required',
        message: `Apply for the ${JURISDICTION_PROFILES[targetCityId].permitTrackName} before relocating home base to ${targetCityId.toUpperCase()}.`,
        authorityMode,
      };
    }

    const ledgerEntry: VentureLedgerEntry = {
      entryId: `p7_led_${current.revision + 1}`,
      atIso: nowIso,
      cityId: targetCityId,
      kind: 'relocate_city',
      deltaEquity: 0,
      resultingEquity: current.ventureEquity,
      deltaSupportUnits: 0,
      resultingSupportUnits: current.supportUnits,
      summary: `Relocated official home district to ${targetCityId.toUpperCase()}.`,
      idempotencyKey: req.idempotencyKey,
    };

    const nextState: VenturesState = {
      ...current,
      revision: current.revision + 1,
      homeCityId: targetCityId,
      currentCityId: targetCityId,
      ledger: appendLedger(current.ledger, ledgerEntry),
      lastContextSnapshot: safeContext,
      lastUpdatedAtIso: nowIso,
      recentIdempotencyKeys: recordKey(current.recentIdempotencyKeys, req.idempotencyKey),
    };

    return {
      ok: true,
      state: nextState,
      appliedAction: 'relocate_city',
      ledgerEntry,
      relocatedToCityId: targetCityId,
      message: `Home base relocated to ${targetCityId.toUpperCase()}.`,
      authorityMode,
    };
  }

  if (req.actionType === 'send_remittance') {
    const channel = req.channelId ? getRemittanceChannelById(req.channelId) : undefined;
    if (!channel) {
      return {
        ok: false,
        state: current,
        rejectCode: 'unknown_channel',
        message: 'Select a valid diaspora support channel.',
        authorityMode,
      };
    }
    if (current.supportUnits < channel.supportUnitsCost) {
      return {
        ok: false,
        state: current,
        rejectCode: 'insufficient_support_units',
        message: `Need ${channel.supportUnitsCost} Support Units (currently ${current.supportUnits}). Run a venture cycle to earn more.`,
        authorityMode,
      };
    }

    const recipientLabel = sanitizeText(req.recipientLabel, 48) || channel.destinationLabel;
    const note = sanitizeText(req.remittanceNote, 120) || 'Sent with warmth across the diaspora.';
    const nextSupport = clamp(
      current.supportUnits - channel.supportUnitsCost,
      0,
      PHASE7_MAX_SOFT_UNIT_CAP,
    );

    const record = {
      recordId: `p7_remit_${current.revision + 1}`,
      atIso: nowIso,
      fromCityId: req.cityId,
      destinationLabel: channel.destinationLabel,
      recipientLabel,
      channelId: channel.channelId,
      supportUnitsSent: channel.supportUnitsCost,
      note,
    };

    const ledgerEntry: VentureLedgerEntry = {
      entryId: `p7_led_${current.revision + 1}`,
      atIso: nowIso,
      cityId: req.cityId,
      kind: 'diaspora_remittance',
      deltaEquity: 0,
      resultingEquity: current.ventureEquity,
      deltaSupportUnits: -channel.supportUnitsCost,
      resultingSupportUnits: nextSupport,
      summary: `Sent ${channel.label} (-${channel.supportUnitsCost} Support Units) to ${recipientLabel}.`,
      idempotencyKey: req.idempotencyKey,
    };

    const nextRemittances = [record, ...current.remittances].slice(0, MAX_REMITTANCES);
    const nextState: VenturesState = {
      ...current,
      revision: current.revision + 1,
      supportUnits: nextSupport,
      remittances: nextRemittances,
      ledger: appendLedger(current.ledger, ledgerEntry),
      lastContextSnapshot: safeContext,
      lastUpdatedAtIso: nowIso,
      recentIdempotencyKeys: recordKey(current.recentIdempotencyKeys, req.idempotencyKey),
    };

    return {
      ok: true,
      state: nextState,
      appliedAction: 'send_remittance',
      ledgerEntry,
      message: `${channel.label} delivered to ${recipientLabel}.`,
      authorityMode,
    };
  }

  return {
    ok: false,
    state: current,
    rejectCode: 'invalid_request',
    message: `Unsupported Phase 7 action: ${String(req.actionType)}.`,
    authorityMode,
  };
}
