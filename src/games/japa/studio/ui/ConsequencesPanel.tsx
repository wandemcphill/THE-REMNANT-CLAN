import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Gavel,
  HeartHandshake,
  Hourglass,
  Landmark,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  ConsequencesState,
  LIFE_STAGE_LABELS,
  listCivicCasesForCity,
  listCommunityServicesForCity,
  SAFETY_COURSES_CATALOGUE,
} from '@/lib/japa/phase8';
import { CityId, Phase8HubTab } from '../contracts/types';

interface ConsequencesPanelProps {
  open: boolean;
  activeTab: Phase8HubTab;
  onChangeTab: (tab: Phase8HubTab) => void;
  onClose: () => void;
  cityId: CityId;
  cityName: string;
  consequencesState: ConsequencesState;
  onOpenCase: (caseTemplateId: string) => void;
  onAttendHearing: (
    caseId: string,
    response: 'mediate_amicably' | 'submit_documentation' | 'accept_community_service',
  ) => void;
  onCompleteService: (serviceId: string) => void;
  onCompleteSafetyCourse: (courseId: string) => void;
  onAdvanceLifeStage: () => void;
  onUpdateLegacyPlan: (payload: {
    beneficiaryName: string;
    estateDirective: string;
    memorialNote: string;
  }) => void;
  onRetirePermanently: (confirmPermanent: boolean, note?: string) => void;
  onRecordCanonicalDeath: (confirmPermanent: boolean, note?: string) => void;
}

type PendingPermanentAction = null | 'retire_permanently' | 'record_canonical_death';

export const ConsequencesPanel: React.FC<ConsequencesPanelProps> = ({
  open,
  activeTab,
  onChangeTab,
  onClose,
  cityId,
  cityName,
  consequencesState,
  onOpenCase,
  onAttendHearing,
  onCompleteService,
  onCompleteSafetyCourse,
  onAdvanceLifeStage,
  onUpdateLegacyPlan,
  onRetirePermanently,
  onRecordCanonicalDeath,
}) => {
  const [beneficiaryName, setBeneficiaryName] = useState(
    consequencesState.legacyPlan.beneficiaryName,
  );
  const [estateDirective, setEstateDirective] = useState(
    consequencesState.legacyPlan.estateDirective,
  );
  const [memorialNote, setMemorialNote] = useState(
    consequencesState.legacyPlan.memorialNote,
  );
  const [pendingPermanent, setPendingPermanent] = useState<PendingPermanentAction>(null);
  const [permanentChecked, setPermanentChecked] = useState(false);
  const [permanentNote, setPermanentNote] = useState('');

  const caseTemplates = useMemo(() => listCivicCasesForCity(cityId), [cityId]);
  const serviceTasks = useMemo(() => listCommunityServicesForCity(cityId), [cityId]);

  if (!open) return null;

  const tabs: { id: Phase8HubTab; label: string; icon: React.ReactNode }[] = [
    { id: 'civic', label: 'Civic Desk', icon: <Landmark className="h-3.5 w-3.5" /> },
    { id: 'hearings', label: 'Hearing Room', icon: <Gavel className="h-3.5 w-3.5" /> },
    { id: 'service', label: 'Service Board', icon: <HeartHandshake className="h-3.5 w-3.5" /> },
    { id: 'safety', label: 'Safety Kiosk', icon: <ShieldCheck className="h-3.5 w-3.5" /> },
    { id: 'legacy', label: 'Legacy Desk', icon: <Hourglass className="h-3.5 w-3.5" /> },
  ];

  const serviceRemaining = Math.max(
    0,
    consequencesState.communityServiceHoursRequired -
      consequencesState.communityServiceHoursCompleted,
  );

  const handleConfirmPermanentSubmit = () => {
    if (!permanentChecked || !pendingPermanent) return;
    if (pendingPermanent === 'retire_permanently') {
      onRetirePermanently(true, permanentNote);
    } else {
      onRecordCanonicalDeath(true, permanentNote);
    }
    setPendingPermanent(null);
    setPermanentChecked(false);
    setPermanentNote('');
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-3 sm:p-5 pointer-events-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Civic Standing, Safety & Legacy Desk"
    >
      <div className="relative flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-white/15 bg-[#0d1016]/96 text-[#f3f1eb] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#d99b43]">
              Phase 8 · {cityName} Civic Pavilion
            </p>
            <h2 className="font-display text-lg font-bold tracking-tight text-white">
              Civic Standing, Safety &amp; Legacy Desk
            </h2>
          </div>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onClose();
            }}
            aria-label="Close Civic & Legacy Hub"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-white/80 hover:bg-white/12 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Life-Stage & Civic Summary Strip */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-white/10 bg-[#12161f] px-5 py-2.5 text-xs text-white/80">
          <span>
            Life Stage:{' '}
            <strong className="text-[#e6b365]">
              {LIFE_STAGE_LABELS[consequencesState.lifeStage]}
            </strong>
          </span>
          <span className="text-white/25">·</span>
          <span>
            Age: <strong className="font-mono-num text-white">{consequencesState.ageYears}</strong>
          </span>
          <span className="text-white/25">·</span>
          <span>
            Civic Standing:{' '}
            <strong className="font-mono-num text-emerald-300">
              {consequencesState.civicStanding}/100
            </strong>
          </span>
          <span className="text-white/25">·</span>
          <span>
            Safety Readiness:{' '}
            <strong className="font-mono-num text-sky-300">
              {consequencesState.safetyPreparedness}/100
            </strong>
          </span>
          <span className="text-white/25">·</span>
          <span>
            Service Due: <strong className="font-mono-num text-white">{serviceRemaining} hrs</strong>
          </span>
        </div>

        {/* Canonical Deceased Archive Banner */}
        {consequencesState.isDeceased && (
          <div className="border-b border-amber-400/30 bg-amber-950/35 px-5 py-2.5 text-xs text-amber-100">
            <strong>Canonical Legacy Archived:</strong> This character&apos;s biography, civic standing,
            and estate directive for{' '}
            <strong>{consequencesState.legacyPlan.beneficiaryName}</strong> are permanently preserved
            and locked against reversal.
          </div>
        )}

        {/* Tabs */}
        <div className="flex flex-wrap gap-1 border-b border-white/10 bg-[#0f131b] px-4 py-2">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onChangeTab(t.id);
              }}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === t.id
                  ? 'bg-[#d99b43] text-[#111419]'
                  : 'text-white/75 hover:bg-white/10 hover:text-white'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {activeTab === 'civic' && (
            <div className="space-y-4">
              <div className="rounded-lg border border-white/10 bg-[#141923] p-4 text-xs text-white/75">
                JAPA resolves civic disputes through calm, non-graphic mediation, documentation
                review, and voluntary community service — with zero monetary penalties or fines.
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-white/60">
                  Request a Civic Mediation or Audit Review
                </h3>
                <div className="grid gap-3 sm:grid-cols-3">
                  {caseTemplates.map((tpl) => (
                    <div
                      key={tpl.caseTemplateId}
                      className="flex flex-col justify-between rounded-lg border border-white/12 bg-[#141923] p-3.5"
                    >
                      <div>
                        <p className="text-sm font-semibold text-white">{tpl.title}</p>
                        <p className="mt-1 text-xs text-white/65">{tpl.summary}</p>
                      </div>
                      <button
                        type="button"
                        tabIndex={-1}
                        disabled={consequencesState.isDeceased}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onOpenCase(tpl.caseTemplateId);
                        }}
                        className="mt-3 rounded-md border border-white/15 bg-white/8 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/15 disabled:opacity-45"
                      >
                        Schedule Hearing
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-white/60">
                  Civic &amp; Life-Stage Record ({consequencesState.auditLog.length})
                </h3>
                <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-lg border border-white/10 bg-[#11151d] p-3">
                  {consequencesState.auditLog.slice(0, 12).map((entry) => (
                    <div
                      key={entry.entryId}
                      className="flex items-center justify-between gap-2 border-b border-white/5 pb-1.5 text-xs last:border-b-0 last:pb-0"
                    >
                      <span className="text-white/80">{entry.summary}</span>
                      {entry.permanent && (
                        <span className="shrink-0 font-semibold text-[#e6b365]">PERMANENT</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'hearings' && (
            <div className="space-y-3">
              {consequencesState.cases.length === 0 ? (
                <p className="rounded-lg border border-white/10 bg-[#141923] p-4 text-xs text-white/65">
                  No civic dossiers on file. Visit the Civic Desk tab to request a mediation or review.
                </p>
              ) : (
                consequencesState.cases.map((c) => (
                  <div
                    key={c.caseId}
                    className="rounded-lg border border-white/12 bg-[#141923] p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-white">{c.title}</p>
                        <p className="text-xs text-white/65">{c.summary}</p>
                      </div>
                      <span
                        className={`shrink-0 text-xs font-semibold ${
                          c.status === 'resolved' ? 'text-emerald-300' : 'text-[#e6b365]'
                        }`}
                      >
                        {c.status === 'resolved' ? 'Resolved' : 'Open Hearing'}
                      </span>
                    </div>
                    {c.outcomeNote && (
                      <p className="text-xs text-emerald-200/90">Outcome: {c.outcomeNote}</p>
                    )}
                    {c.status !== 'resolved' && !consequencesState.isDeceased && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          tabIndex={-1}
                          onClick={(e) => {
                            e.currentTarget.blur();
                            onAttendHearing(c.caseId, 'mediate_amicably');
                          }}
                          className="rounded-md bg-[#d99b43] px-3 py-1.5 text-xs font-semibold text-[#111419] hover:bg-[#e5ad5b]"
                        >
                          Mediate Amicably
                        </button>
                        <button
                          type="button"
                          tabIndex={-1}
                          onClick={(e) => {
                            e.currentTarget.blur();
                            onAttendHearing(c.caseId, 'submit_documentation');
                          }}
                          className="rounded-md border border-white/15 bg-white/8 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/15"
                        >
                          Submit Documentation
                        </button>
                        <button
                          type="button"
                          tabIndex={-1}
                          onClick={(e) => {
                            e.currentTarget.blur();
                            onAttendHearing(c.caseId, 'accept_community_service');
                          }}
                          className="rounded-md border border-white/15 bg-white/8 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/15"
                        >
                          Volunteer Service Hours
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'service' && (
            <div className="space-y-3">
              <div className="rounded-lg border border-white/10 bg-[#141923] px-4 py-2.5 text-xs text-white/75">
                Community Service Logged:{' '}
                <strong className="font-mono-num text-emerald-300">
                  {consequencesState.communityServiceHoursCompleted} hrs
                </strong>{' '}
                · Assigned:{' '}
                <strong className="font-mono-num text-white">
                  {consequencesState.communityServiceHoursRequired} hrs
                </strong>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                {serviceTasks.map((task) => (
                  <div
                    key={task.serviceId}
                    className="flex flex-col justify-between rounded-lg border border-white/12 bg-[#141923] p-3.5"
                  >
                    <div>
                      <p className="text-sm font-semibold text-white">{task.title}</p>
                      <p className="text-[11px] text-[#e6b365]">{task.venueLabel}</p>
                      <p className="mt-1 text-xs text-white/65">{task.description}</p>
                    </div>
                    <button
                      type="button"
                      tabIndex={-1}
                      disabled={consequencesState.isDeceased}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onCompleteService(task.serviceId);
                      }}
                      className="mt-3 rounded-md bg-[#d99b43] px-3 py-1.5 text-xs font-semibold text-[#111419] hover:bg-[#e5ad5b] disabled:opacity-45"
                    >
                      Log {task.hoursCredited} hrs (+{task.civicStandingGain} Standing)
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'safety' && (
            <div className="space-y-3">
              <div className="rounded-lg border border-white/10 bg-[#141923] px-4 py-2.5 text-xs text-white/75">
                Lawful personal safety &amp; neighborhood preparedness workshops — focused on
                situational awareness, calm de-escalation, and emergency readiness.
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                {SAFETY_COURSES_CATALOGUE.map((course) => {
                  const done = consequencesState.completedSafetyCourseIds.includes(course.courseId);
                  return (
                    <div
                      key={course.courseId}
                      className="flex flex-col justify-between rounded-lg border border-white/12 bg-[#141923] p-3.5"
                    >
                      <div>
                        <p className="text-sm font-semibold text-white">{course.title}</p>
                        <p className="mt-1 text-xs text-white/65">{course.description}</p>
                      </div>
                      <button
                        type="button"
                        tabIndex={-1}
                        disabled={done || consequencesState.isDeceased}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onCompleteSafetyCourse(course.courseId);
                        }}
                        className="mt-3 rounded-md bg-[#d99b43] px-3 py-1.5 text-xs font-semibold text-[#111419] hover:bg-[#e5ad5b] disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        {done ? 'Completed' : `Complete (+${course.preparednessGain} Readiness)`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'legacy' && (
            <div className="space-y-4">
              {/* Ageing & Life-Stage Progression */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/12 bg-[#141923] p-4">
                <div>
                  <p className="text-sm font-semibold text-white">
                    Current Chapter: {LIFE_STAGE_LABELS[consequencesState.lifeStage]} (Age{' '}
                    {consequencesState.ageYears})
                  </p>
                  <p className="text-xs text-white/65">
                    Progress gracefully through adult life chapters from Young Adult to Elder.
                  </p>
                </div>
                <button
                  type="button"
                  tabIndex={-1}
                  disabled={
                    consequencesState.isDeceased ||
                    consequencesState.isRetired ||
                    consequencesState.lifeStage === 'elder'
                  }
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onAdvanceLifeStage();
                  }}
                  className="rounded-md border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/18 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Advance Life Stage
                </button>
              </div>

              {/* Estate & Succession Plan */}
              <div className="space-y-3 rounded-lg border border-white/12 bg-[#141923] p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-white/70">
                  Legacy &amp; Estate Directive
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-xs text-white/70">
                    Beneficiary / Heir Name
                    <input
                      type="text"
                      disabled={consequencesState.isDeceased}
                      value={beneficiaryName}
                      onChange={(e) => setBeneficiaryName(e.target.value)}
                      maxLength={60}
                      className="mt-1 w-full rounded-lg border border-white/15 bg-[#0f131b] px-3 py-2 text-xs text-white focus:border-[#d99b43] focus:outline-none disabled:opacity-55"
                    />
                  </label>
                  <label className="block text-xs text-white/70">
                    Memorial Message
                    <input
                      type="text"
                      disabled={consequencesState.isDeceased}
                      value={memorialNote}
                      onChange={(e) => setMemorialNote(e.target.value)}
                      maxLength={200}
                      className="mt-1 w-full rounded-lg border border-white/15 bg-[#0f131b] px-3 py-2 text-xs text-white focus:border-[#d99b43] focus:outline-none disabled:opacity-55"
                    />
                  </label>
                </div>
                <label className="block text-xs text-white/70">
                  Estate Directive
                  <input
                    type="text"
                    disabled={consequencesState.isDeceased}
                    value={estateDirective}
                    onChange={(e) => setEstateDirective(e.target.value)}
                    maxLength={160}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#0f131b] px-3 py-2 text-xs text-white focus:border-[#d99b43] focus:outline-none disabled:opacity-55"
                  />
                </label>
                <button
                  type="button"
                  tabIndex={-1}
                  disabled={consequencesState.isDeceased}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onUpdateLegacyPlan({ beneficiaryName, estateDirective, memorialNote });
                  }}
                  className="rounded-md bg-[#d99b43] px-3.5 py-2 text-xs font-semibold text-[#111419] hover:bg-[#e5ad5b] disabled:opacity-45"
                >
                  Save Estate Plan
                </button>
              </div>

              {/* Permanent Irreversible Chapter Actions */}
              <div className="space-y-2.5 rounded-lg border border-rose-400/25 bg-rose-950/20 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-rose-200">
                  <AlertTriangle className="h-4 w-4 text-rose-300" />
                  Permanent Life Decisions (Irreversible — Confirmation Required)
                </div>
                <p className="text-xs text-white/70">
                  Entering Permanent Retirement or archiving your Canonical Legacy cannot be undone
                  by reloading. Both actions require explicit confirmation before recording to your
                  permanent character history.
                </p>
                <div className="flex flex-wrap gap-2.5 pt-1">
                  <button
                    type="button"
                    tabIndex={-1}
                    disabled={consequencesState.isRetired || consequencesState.isDeceased}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setPermanentChecked(false);
                      setPermanentNote('');
                      setPendingPermanent('retire_permanently');
                    }}
                    className="rounded-md border border-amber-400/40 bg-amber-950/40 px-3.5 py-2 text-xs font-semibold text-amber-100 hover:bg-amber-900/50 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {consequencesState.isRetired ? 'Permanently Retired' : 'Enter Permanent Retirement'}
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    disabled={consequencesState.isDeceased}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setPermanentChecked(false);
                      setPermanentNote('');
                      setPendingPermanent('record_canonical_death');
                    }}
                    className="rounded-md border border-rose-400/45 bg-rose-950/55 px-3.5 py-2 text-xs font-semibold text-rose-100 hover:bg-rose-900/60 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {consequencesState.isDeceased
                      ? 'Canonical Legacy Archived'
                      : 'Conclude Chapter & Archive Legacy'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Explicit Permanent Confirmation Dialog */}
        {pendingPermanent && (
          <div
            className="absolute inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
            role="alertdialog"
            aria-modal="true"
            aria-label="Confirm Permanent Action"
          >
            <div className="w-full max-w-md rounded-xl border border-rose-400/40 bg-[#11151e] p-5 shadow-2xl space-y-3.5">
              <div className="flex items-center gap-2 text-rose-200">
                <AlertTriangle className="h-5 w-5 shrink-0 text-rose-400" />
                <h3 className="font-display text-base font-bold text-white">
                  {pendingPermanent === 'retire_permanently'
                    ? 'Confirm Permanent Retirement'
                    : 'Confirm Canonical Legacy Archive'}
                </h3>
              </div>
              <p className="text-xs leading-relaxed text-white/75">
                {pendingPermanent === 'retire_permanently'
                  ? 'Your character will permanently step into Elder Retirement. This milestone is written to your canonical record and cannot be reversed.'
                  : 'Your character will permanently conclude their living chapter and pass their estate directive to your named beneficiary. Reloading will not undo this canonical archive.'}
              </p>
              <label className="block text-xs text-white/70">
                Closing Reflection Note (Optional)
                <input
                  type="text"
                  value={permanentNote}
                  onChange={(e) => setPermanentNote(e.target.value)}
                  maxLength={160}
                  placeholder="Write a calm closing note for your biography..."
                  className="mt-1 w-full rounded-lg border border-white/15 bg-[#0a0d13] px-3 py-2 text-xs text-white focus:border-[#d99b43] focus:outline-none"
                />
              </label>
              <label className="flex items-start gap-2.5 rounded-lg border border-white/12 bg-white/5 p-2.5 text-xs text-white/85 cursor-pointer">
                <input
                  type="checkbox"
                  checked={permanentChecked}
                  onChange={(e) => setPermanentChecked(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#d99b43]"
                />
                <span>
                  I understand this decision is permanent and cannot be undone once recorded.
                </span>
              </label>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setPendingPermanent(null)}
                  className="rounded-md border border-white/15 bg-white/8 px-3.5 py-2 text-xs font-medium text-white hover:bg-white/15"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  disabled={!permanentChecked}
                  onClick={handleConfirmPermanentSubmit}
                  className="rounded-md bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Confirm Permanent Action
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
