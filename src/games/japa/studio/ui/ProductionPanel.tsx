import React, { useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  MessageSquarePlus,
  Newspaper,
  RefreshCw,
  Settings,
  Users,
  X,
} from 'lucide-react';
import {
  FeedbackCategory,
  GraphicsQualityTier,
  LAUNCH_READINESS_BASELINE,
  ProductionSettings,
  ProductionState,
} from '@/lib/japa/phase9';
import { CityId, Phase9HubTab } from '../contracts/types';

interface ProductionPanelProps {
  open: boolean;
  activeTab: Phase9HubTab;
  onChangeTab: (tab: Phase9HubTab) => void;
  onClose: () => void;
  cityId: CityId;
  cityName: string;
  productionState: ProductionState;
  diagnostics: {
    araLoadedCount: number;
    araTotalCount: number;
    araVehiclesLoaded: number;
    araVehiclesTotal: number;
    worldModelsLoaded: number;
    worldModelsTotal: number;
    authoritySummary: string;
  };
  onUpdateSettings: (patch: {
    audioVolume?: number;
    audioMuted?: boolean;
    graphicsQuality?: GraphicsQualityTier;
    reducedMotion?: boolean;
    highContrast?: boolean;
    fontScale?: ProductionSettings['fontScale'];
    contentComfort?: Partial<ProductionSettings['contentComfort']>;
  }) => void;
  onSetTelemetryConsent: (consented: boolean) => void;
  onDismissTelemetryPrompt: () => void;
  onAcknowledgeNotice: (noticeId: string) => void;
  onToggleFollowCharacter: (characterId: string) => void;
  onMeetWorldCharacter: (characterId: string) => void;
  onAdvanceWorldSim: () => void;
  onSubmitFeedback: (category: FeedbackCategory, summary: string) => void;
}

export const ProductionPanel: React.FC<ProductionPanelProps> = ({
  open,
  activeTab,
  onChangeTab,
  onClose,
  cityId,
  cityName,
  productionState,
  diagnostics,
  onUpdateSettings,
  onSetTelemetryConsent,
  onDismissTelemetryPrompt,
  onAcknowledgeNotice,
  onToggleFollowCharacter,
  onMeetWorldCharacter,
  onAdvanceWorldSim,
  onSubmitFeedback,
}) => {
  const [fbCategory, setFbCategory] = useState<FeedbackCategory>('world_feel');
  const [fbSummary, setFbSummary] = useState('');

  if (!open) return null;

  const { settings, telemetry } = productionState;

  const tabs: { id: Phase9HubTab; label: string; icon: React.ReactNode }[] = [
    { id: 'settings', label: 'Settings', icon: <Settings className="h-3.5 w-3.5" /> },
    { id: 'notices', label: 'Notice Board', icon: <Newspaper className="h-3.5 w-3.5" /> },
    { id: 'characters', label: 'World Directory', icon: <Users className="h-3.5 w-3.5" /> },
    { id: 'feedback', label: 'Feedback Kiosk', icon: <MessageSquarePlus className="h-3.5 w-3.5" /> },
    { id: 'readiness', label: 'Launch Readiness', icon: <ClipboardList className="h-3.5 w-3.5" /> },
  ];

  const handleFeedbackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (fbSummary.trim().length < 4) return;
    onSubmitFeedback(fbCategory, fbSummary.trim());
    setFbSummary('');
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-3 sm:p-5 pointer-events-auto"
      role="dialog"
      aria-modal="true"
      aria-label="World Settings, Notices & Launch Readiness"
    >
      <div className="flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-white/15 bg-[#0d1016]/96 text-[#f3f1eb] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#d99b43]">
              Phase 9 · {cityName} Operations &amp; Comfort
            </p>
            <h2 className="font-display text-lg font-bold tracking-tight text-white">
              World Settings, Notices &amp; Launch Readiness
            </h2>
          </div>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onClose();
            }}
            aria-label="Close Production Hub"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-white/80 hover:bg-white/12 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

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
          {activeTab === 'settings' && (
            <div className="space-y-4">
              {/* Opt-in Telemetry Consent Prompt (strictly defaults to OFF) */}
              <div className="rounded-lg border border-sky-400/25 bg-sky-950/20 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-white">
                      Optional Performance Telemetry Consent
                    </p>
                    <p className="text-xs text-white/70">
                      Defaults strictly to <strong>OFF</strong>. When enabled, JAPA may share
                      anonymous frame-rate and load-time diagnostics with TRC.
                    </p>
                  </div>
                  <span
                    className={`text-xs font-semibold ${
                      telemetry.consented ? 'text-emerald-300' : 'text-white/65'
                    }`}
                  >
                    {telemetry.consented ? 'Opted In (ON)' : 'Default OFF'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSetTelemetryConsent(true);
                    }}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                      telemetry.consented
                        ? 'bg-emerald-500 text-[#0d1117]'
                        : 'border border-white/15 bg-white/8 text-white hover:bg-white/15'
                    }`}
                  >
                    Allow Optional Telemetry
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSetTelemetryConsent(false);
                    }}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                      !telemetry.consented
                        ? 'bg-[#d99b43] text-[#111419]'
                        : 'border border-white/15 bg-white/8 text-white hover:bg-white/15'
                    }`}
                  >
                    Keep Telemetry OFF
                  </button>
                  {!telemetry.promptDismissed && (
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onDismissTelemetryPrompt();
                      }}
                      className="rounded-md px-2.5 py-1.5 text-xs text-white/60 hover:text-white"
                    >
                      Dismiss Prompt
                    </button>
                  )}
                </div>
              </div>

              {/* Audio & Graphics Quality */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-lg border border-white/12 bg-[#141923] p-4 space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-white/65">
                    Audio Mix
                  </h3>
                  <label className="block text-xs text-white/80">
                    Master Volume: <strong className="font-mono-num">{settings.audioVolume}%</strong>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={settings.audioVolume}
                      onChange={(e) =>
                        onUpdateSettings({ audioVolume: Number(e.target.value) })
                      }
                      className="mt-1.5 w-full accent-[#d99b43]"
                    />
                  </label>
                  <label className="flex items-center gap-2 text-xs text-white/85 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.audioMuted}
                      onChange={(e) => onUpdateSettings({ audioMuted: e.target.checked })}
                      className="h-4 w-4 accent-[#d99b43]"
                    />
                    Mute All World Audio
                  </label>
                </div>

                <div className="rounded-lg border border-white/12 bg-[#141923] p-4 space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-white/65">
                    Graphics Quality Tier
                  </h3>
                  <div className="grid grid-cols-3 gap-2">
                    {(['low', 'medium', 'high'] as GraphicsQualityTier[]).map((tier) => (
                      <button
                        key={tier}
                        type="button"
                        tabIndex={-1}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onUpdateSettings({ graphicsQuality: tier });
                        }}
                        className={`rounded-md py-2 text-xs font-semibold capitalize ${
                          settings.graphicsQuality === tier
                            ? 'bg-[#d99b43] text-[#111419]'
                            : 'border border-white/15 bg-white/6 text-white/80 hover:bg-white/12'
                        }`}
                      >
                        {tier}
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] text-white/55">
                    Adjusts renderer pixel ratio cap and real-time shadow pass immediately.
                  </p>
                </div>
              </div>

              {/* Accessibility & Content Comfort */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-lg border border-white/12 bg-[#141923] p-4 space-y-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-white/65">
                    Accessibility
                  </h3>
                  <label className="flex items-center gap-2 text-xs text-white/85 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.reducedMotion}
                      onChange={(e) => onUpdateSettings({ reducedMotion: e.target.checked })}
                      className="h-4 w-4 accent-[#d99b43]"
                    />
                    Reduced UI Motion
                  </label>
                  <label className="flex items-center gap-2 text-xs text-white/85 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.highContrast}
                      onChange={(e) => onUpdateSettings({ highContrast: e.target.checked })}
                      className="h-4 w-4 accent-[#d99b43]"
                    />
                    High-Contrast HUD Borders
                  </label>
                  <label className="flex items-center gap-2 text-xs text-white/85 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.fontScale === 'large'}
                      onChange={(e) =>
                        onUpdateSettings({ fontScale: e.target.checked ? 'large' : 'normal' })
                      }
                      className="h-4 w-4 accent-[#d99b43]"
                    />
                    Larger HUD Typography
                  </label>
                </div>

                <div className="rounded-lg border border-white/12 bg-[#141923] p-4 space-y-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-white/65">
                    Content Comfort Filters
                  </h3>
                  <label className="flex items-center gap-2 text-xs text-white/85 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.contentComfort.calmCivicSummaries}
                      onChange={(e) =>
                        onUpdateSettings({
                          contentComfort: { calmCivicSummaries: e.target.checked },
                        })
                      }
                      className="h-4 w-4 accent-[#d99b43]"
                    />
                    Calm Civic Hearing Summaries
                  </label>
                  <label className="flex items-center gap-2 text-xs text-white/85 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.contentComfort.hideStressWarnings}
                      onChange={(e) =>
                        onUpdateSettings({
                          contentComfort: { hideStressWarnings: e.target.checked },
                        })
                      }
                      className="h-4 w-4 accent-[#d99b43]"
                    />
                    Soften Low-Vital Alert Banners
                  </label>
                  <label className="flex items-center gap-2 text-xs text-white/85 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.contentComfort.lowStimulationWeather}
                      onChange={(e) =>
                        onUpdateSettings({
                          contentComfort: { lowStimulationWeather: e.target.checked },
                        })
                      }
                      className="h-4 w-4 accent-[#d99b43]"
                    />
                    Low-Stimulation Clear Weather
                  </label>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'notices' && (
            <div className="space-y-2.5">
              {productionState.notices.map((n) => (
                <div
                  key={n.noticeId}
                  className={`rounded-lg border p-4 ${
                    n.acknowledged
                      ? 'border-white/10 bg-[#12161e] opacity-80'
                      : 'border-[#d99b43]/30 bg-[#161b25]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#d99b43]">
                        {n.cityId === 'global' ? 'CORRIDOR WIDE' : n.cityId.toUpperCase()} · {n.postedLabel}
                      </p>
                      <p className="mt-0.5 text-sm font-semibold text-white">{n.title}</p>
                      <p className="mt-1 text-xs text-white/75">{n.body}</p>
                    </div>
                    <button
                      type="button"
                      tabIndex={-1}
                      disabled={n.acknowledged}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onAcknowledgeNotice(n.noticeId);
                      }}
                      className="shrink-0 rounded-md border border-white/15 bg-white/8 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/15 disabled:opacity-50"
                    >
                      {n.acknowledged ? 'Read' : 'Mark Read'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'characters' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#141923] px-4 py-2.5">
                <p className="text-xs text-white/75">
                  Living World Characters continue independent routines across Lagos, London, and
                  Atlanta (Sim Cycle #{productionState.worldSimCycle}).
                </p>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onAdvanceWorldSim();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-white/8 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/15"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Refresh Offline Updates
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {productionState.worldCharacters.map((wc) => (
                  <div
                    key={wc.characterId}
                    className="flex flex-col justify-between rounded-lg border border-white/12 bg-[#141923] p-3.5"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-white">{wc.name}</p>
                          <p className="text-[11px] text-[#e6b365]">
                            {wc.cityId.toUpperCase()} · {wc.roleTitle}
                          </p>
                        </div>
                        <span className="text-[10px] font-semibold uppercase text-white/55">
                          {wc.cityId === cityId ? 'In District' : 'Distant Sim'}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-white/75">Goal: {wc.currentGoal}</p>
                      <p className="mt-1 text-[11px] text-white/60">Recent: {wc.recentTrajectory}</p>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onToggleFollowCharacter(wc.characterId);
                        }}
                        className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                          wc.followed
                            ? 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-200'
                            : 'border border-white/15 bg-white/8 text-white hover:bg-white/15'
                        }`}
                      >
                        {wc.followed ? 'Following' : 'Follow'}
                      </button>
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onMeetWorldCharacter(wc.characterId);
                        }}
                        className="rounded-md bg-[#d99b43] px-3 py-1.5 text-xs font-semibold text-[#111419] hover:bg-[#e5ad5b]"
                      >
                        Meet ({wc.metCount})
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'feedback' && (
            <div className="space-y-4">
              <form
                onSubmit={handleFeedbackSubmit}
                className="space-y-3 rounded-lg border border-white/12 bg-[#141923] p-4"
              >
                <h3 className="text-xs font-semibold uppercase tracking-wider text-white/70">
                  District Feedback Kiosk ({cityName})
                </h3>
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="block text-xs text-white/70">
                    Category
                    <select
                      value={fbCategory}
                      onChange={(e) => setFbCategory(e.target.value as FeedbackCategory)}
                      className="mt-1 w-full rounded-lg border border-white/15 bg-[#0f131b] px-3 py-2 text-xs text-white focus:border-[#d99b43] focus:outline-none"
                    >
                      <option value="world_feel">World Feel &amp; Lighting</option>
                      <option value="accessibility">Accessibility &amp; Comfort</option>
                      <option value="city_suggestion">City &amp; District Idea</option>
                      <option value="bug">Issue Report</option>
                    </select>
                  </label>
                  <label className="block text-xs text-white/70 sm:col-span-2">
                    Your Note
                    <input
                      type="text"
                      value={fbSummary}
                      onChange={(e) => setFbSummary(e.target.value)}
                      maxLength={240}
                      placeholder="Share an observation or suggestion for the JAPA team..."
                      className="mt-1 w-full rounded-lg border border-white/15 bg-[#0f131b] px-3 py-2 text-xs text-white focus:border-[#d99b43] focus:outline-none"
                    />
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={fbSummary.trim().length < 4}
                  className="rounded-md bg-[#d99b43] px-4 py-2 text-xs font-semibold text-[#111419] hover:bg-[#e5ad5b] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Submit Feedback
                </button>
              </form>

              <div className="space-y-1.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-white/60">
                  Recorded Feedback ({productionState.feedbackLog.length})
                </h3>
                {productionState.feedbackLog.length === 0 ? (
                  <p className="rounded-lg border border-white/10 bg-[#11151d] p-3 text-xs text-white/60">
                    No kiosk submissions yet. Your notes are saved locally until TRC mounts server intake.
                  </p>
                ) : (
                  <div className="space-y-1.5 rounded-lg border border-white/10 bg-[#11151d] p-3">
                    {productionState.feedbackLog.map((fb) => (
                      <div
                        key={fb.entryId}
                        className="flex items-center justify-between gap-2 border-b border-white/5 pb-1.5 text-xs last:border-b-0 last:pb-0"
                      >
                        <span className="text-white/85">
                          <strong className="text-[#e6b365]">[{fb.category}]</strong> {fb.summary}
                        </span>
                        <span className="shrink-0 text-[11px] text-white/50">
                          {fb.cityId.toUpperCase()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'readiness' && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-white/12 bg-[#141923] p-3.5">
                  <p className="text-[11px] uppercase tracking-wider text-white/55">3D Avatars &amp; Vehicles</p>
                  <p className="mt-1 font-mono-num text-sm font-semibold text-white">
                    {diagnostics.araLoadedCount}/{diagnostics.araTotalCount} Avatars ·{' '}
                    {diagnostics.araVehiclesLoaded}/{diagnostics.araVehiclesTotal} Vehicles
                  </p>
                </div>
                <div className="rounded-lg border border-white/12 bg-[#141923] p-3.5">
                  <p className="text-[11px] uppercase tracking-wider text-white/55">District 3D Props</p>
                  <p className="mt-1 font-mono-num text-sm font-semibold text-white">
                    {diagnostics.worldModelsLoaded}/{diagnostics.worldModelsTotal} GLBs Loaded
                  </p>
                </div>
                <div className="rounded-lg border border-white/12 bg-[#141923] p-3.5">
                  <p className="text-[11px] uppercase tracking-wider text-white/55">Host Authority</p>
                  <p className="mt-1 text-sm font-semibold text-[#e6b365]">
                    {diagnostics.authoritySummary}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                {LAUNCH_READINESS_BASELINE.map((item) => (
                  <div
                    key={item.checkId}
                    className="flex items-start gap-3 rounded-lg border border-emerald-400/20 bg-emerald-950/15 p-3.5"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    <div>
                      <p className="text-xs font-semibold text-white">
                        <span className="text-[#e6b365]">{item.phaseRange}</span> · {item.label}
                      </p>
                      <p className="mt-0.5 text-xs text-white/70">{item.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
