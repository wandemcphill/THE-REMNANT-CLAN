import React, { useState } from 'react';
import { Briefcase, Link2, Shuffle, Smile, Sparkles, UserRound, X } from 'lucide-react';
import {
  JAPA_CARRY_PROP_OPTIONS,
  JAPA_EMOTE_OPTIONS,
  JAPA_EXPRESSION_OPTIONS,
  JAPA_PLAYER_ARA_PRESETS,
} from '../contracts/cityCatalogue';
import {
  AraCarryPropId,
  AraEmoteId,
  AraExpressionId,
  CharacterPose,
} from '../contracts/types';

type CharacterTab = 'presets' | 'actions' | 'props';

interface CharacterPanelProps {
  activePreset: string;
  activeAvatarName: string;
  avatarSource: 'ara3d' | 'loading_ara3d' | 'fallback';
  activeCarryProp: AraCarryPropId;
  activeExpression: AraExpressionId;
  activePose: CharacterPose;
  araLoadedCount: number;
  araTotalCount: number;
  araVehiclesLoaded: number;
  araVehiclesTotal: number;
  onSelectCharacter: (presetOrUrl: string) => void;
  onSelectCarryProp: (carryProp: AraCarryPropId) => void;
  onSelectExpression: (expression: AraExpressionId) => void;
  onTriggerEmote: (emote: AraEmoteId) => void;
  onClose: () => void;
}

export const CharacterPanel: React.FC<CharacterPanelProps> = ({
  activePreset,
  activeAvatarName,
  avatarSource,
  activeCarryProp,
  activeExpression,
  activePose,
  araLoadedCount,
  araTotalCount,
  araVehiclesLoaded,
  araVehiclesTotal,
  onSelectCharacter,
  onSelectCarryProp,
  onSelectExpression,
  onTriggerEmote,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<CharacterTab>('presets');
  const [customUrl, setCustomUrl] = useState('');

  const handleLoadCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customUrl.trim();
    if (!trimmed) return;
    onSelectCharacter(trimmed);
    setCustomUrl('');
  };

  const handleRandomize = () => {
    const seed = Math.floor(100 + Math.random() * 9000);
    onSelectCharacter(`random:${seed}`);
  };

  const statusText =
    avatarSource === 'loading_ara3d'
      ? 'Building Ara 3D rig...'
      : `${araLoadedCount}/${araTotalCount} Citizens · ${araVehiclesLoaded}/${araVehiclesTotal} Vehicles`;

  return (
    <section
      aria-label="Ara 3D Character Studio"
      className="pointer-events-auto fixed top-16 right-4 sm:right-5 z-20 w-[min(372px,calc(100vw-2rem))] rounded-md border border-white/15 p-3.5 text-[#f3f0e8]"
      style={{ backgroundColor: 'rgba(13, 16, 22, 0.94)' }}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 pb-2.5 mb-2.5 border-b border-white/10">
        <div className="min-w-0">
          <h2 className="font-display text-sm font-semibold tracking-tight text-[#f6f3ec] flex items-center gap-1.5">
            <UserRound className="w-4 h-4 text-[#d99b43] shrink-0" />
            <span>Ara 3D Character Studio</span>
          </h2>
          <div className="text-xs text-[#e0dacd] truncate mt-0.5">{activeAvatarName}</div>
          <div className="text-[11px] font-mono-num text-[#9f9a8e] mt-0.5">{statusText}</div>
        </div>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Close character selector"
          onClick={(e) => {
            e.currentTarget.blur();
            onClose();
          }}
          className="w-7 h-7 rounded border border-white/12 flex items-center justify-center text-[#bdb8ac] hover:text-white cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Section Tabs */}
      <div role="tablist" aria-label="Character options" className="grid grid-cols-3 gap-1 mb-3 p-0.5 rounded bg-[#10141c] border border-white/10">
        {(
          [
            { id: 'presets', label: 'Citizens', icon: UserRound },
            { id: 'actions', label: 'Actions & Mood', icon: Sparkles },
            { id: 'props', label: 'Props', icon: Briefcase },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                setActiveTab(tab.id);
              }}
              className={`h-8 px-2 rounded text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'bg-[#241d14] text-[#f7f4ec] border border-[#d99b43]/70'
                  : 'text-[#b5b0a4] hover:text-white border border-transparent'
              }`}
            >
              <Icon className={`w-3 h-3 shrink-0 ${isActive ? 'text-[#d99b43]' : ''}`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Curated Citizens & Share Links */}
      {activeTab === 'presets' && (
        <>
          <div className="grid grid-cols-2 gap-1.5 mb-3 max-h-[292px] overflow-y-auto pr-0.5">
            {JAPA_PLAYER_ARA_PRESETS.map((opt) => {
              const isSelected = activePreset === opt.preset;
              return (
                <button
                  key={opt.preset}
                  type="button"
                  tabIndex={-1}
                  aria-pressed={isSelected}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSelectCharacter(opt.preset);
                  }}
                  className={`px-2.5 py-2 rounded border text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[#d99b43] bg-[#241d14] text-[#f7f4ec]'
                      : 'border-white/12 bg-[#171c26] text-[#d4cfc3] hover:border-white/30 hover:text-white'
                  }`}
                >
                  <div className="text-xs font-medium truncate">{opt.label}</div>
                  <div className="text-[11px] text-[#9e998d] truncate">{opt.role}</div>
                </button>
              );
            })}
          </div>

          <form onSubmit={handleLoadCustom} className="space-y-2">
            <div className="flex items-center gap-2 px-2.5 h-8 rounded border border-white/15 bg-[#11151d] focus-within:border-[#d99b43]">
              <Link2 className="w-3.5 h-3.5 text-[#a5a094] shrink-0" />
              <input
                type="text"
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                aria-label="Ara 3D Gen character share link"
                placeholder="Paste ara3dgen.com/app/#c=... link"
                className="w-full bg-transparent text-xs text-[#f3f0e8] placeholder-[#7d818b] focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="submit"
                disabled={!customUrl.trim()}
                className="h-8 px-3 rounded border border-[#d99b43]/60 bg-[#241d14] text-xs font-medium text-[#f5efe2] hover:bg-[#d99b43] hover:text-[#111317] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
              >
                Load Link
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  handleRandomize();
                }}
                className="h-8 px-3 rounded border border-white/15 bg-[#171c26] text-xs font-medium text-[#d4cfc3] hover:border-white/35 hover:text-white flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Shuffle className="w-3.5 h-3.5 text-[#d99b43]" />
                <span>Random Citizen</span>
              </button>
            </div>
          </form>
        </>
      )}

      {/* Tab 2: Life-Sim Actions & Facial Expressions */}
      {activeTab === 'actions' && (
        <div className="space-y-3.5">
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-[#b5b0a4] mb-2">
              <Sparkles className="w-3.5 h-3.5 text-[#d99b43]" />
              <span>Street Actions</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {JAPA_EMOTE_OPTIONS.map((opt) => {
                const isPlaying = activePose === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    tabIndex={-1}
                    aria-pressed={isPlaying}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onTriggerEmote(opt.id);
                    }}
                    className={`h-9 px-2 rounded border text-xs font-medium transition-colors cursor-pointer truncate ${
                      isPlaying
                        ? 'border-[#d99b43] bg-[#241d14] text-[#f7f4ec]'
                        : 'border-white/12 bg-[#171c26] text-[#d4cfc3] hover:border-white/35 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-2.5 border-t border-white/10">
            <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-[#b5b0a4] mb-2">
              <Smile className="w-3.5 h-3.5 text-[#d99b43]" />
              <span>Facial Expression</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {JAPA_EXPRESSION_OPTIONS.map((opt) => {
                const isSelected = activeExpression === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    tabIndex={-1}
                    aria-pressed={isSelected}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSelectExpression(opt.id);
                    }}
                    className={`h-8 px-2 rounded border text-xs font-medium transition-colors cursor-pointer truncate ${
                      isSelected
                        ? 'border-[#d99b43] bg-[#241d14] text-[#f7f4ec]'
                        : 'border-white/12 bg-[#171c26] text-[#d4cfc3] hover:border-white/35 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Carried Props */}
      {activeTab === 'props' && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-1.5 max-h-[300px] overflow-y-auto pr-0.5">
            {JAPA_CARRY_PROP_OPTIONS.map((opt) => {
              const isSelected = activeCarryProp === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  tabIndex={-1}
                  aria-pressed={isSelected}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSelectCarryProp(opt.id);
                  }}
                  className={`h-9 px-2.5 rounded border text-xs font-medium text-left transition-colors cursor-pointer truncate ${
                    isSelected
                      ? 'border-[#d99b43] bg-[#241d14] text-[#f7f4ec]'
                      : 'border-white/12 bg-[#171c26] text-[#d4cfc3] hover:border-white/35 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] leading-snug text-[#9e998d]">
            Equipping <span className="text-[#e3dccb]">Head Load</span> automatically engages balanced head-carry walk and idle animations.
          </p>
        </div>
      )}
    </section>
  );
};
