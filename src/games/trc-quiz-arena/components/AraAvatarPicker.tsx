import React from 'react';
import { Check, Sparkles } from 'lucide-react';
import type { AvatarId } from '../types';
import { SELECTABLE_ARA_AVATARS } from '../config/scoringConfig';
import { ContestantAvatar } from './ContestantPodiums';

interface AraAvatarPickerProps {
  selectedAvatarId: AvatarId;
  onSelectAvatar: (avatarId: AvatarId) => void;
  compact?: boolean;
  label?: string;
}

export const AraAvatarPicker: React.FC<AraAvatarPickerProps> = ({
  selectedAvatarId,
  onSelectAvatar,
  compact = false,
  label = 'Choose Your Ara 3D Avatar',
}) => {
  return (
    <div
      data-testid="ara-avatar-picker"
      className={compact ? 'flex flex-col gap-2' : 'flex flex-col gap-3'}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-200">
          <Sparkles className="w-3.5 h-3.5 text-[#F5B731]" aria-hidden="true" />
          <span>{label}</span>
        </div>
        <span className="text-[11px] text-sky-300 font-semibold">
          {SELECTABLE_ARA_AVATARS.find((a) => a.id === selectedAvatarId)?.name ?? 'Tari'}
        </span>
      </div>

      <div
        role="radiogroup"
        aria-label={label}
        className={
          compact
            ? 'grid grid-cols-3 sm:grid-cols-6 gap-2'
            : 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5'
        }
      >
        {SELECTABLE_ARA_AVATARS.map((avatar) => {
          const active = selectedAvatarId === avatar.id;
          return (
            <button
              key={avatar.id}
              type="button"
              role="radio"
              aria-checked={active}
              data-testid={`avatar-option-${avatar.id}`}
              onClick={() => onSelectAvatar(avatar.id)}
              style={
                active
                  ? {
                      borderColor: avatar.accentHex,
                      background: `linear-gradient(160deg, ${avatar.accentHex}28 0%, rgba(10,16,40,0.98) 80%)`,
                      boxShadow: `0 6px 20px ${avatar.accentHex}2E`,
                    }
                  : undefined
              }
              className={`trc-topic-card relative flex flex-col items-center rounded-xl border px-2 py-2.5 text-center cursor-pointer transition-all ${
                active
                  ? 'text-white'
                  : 'border-slate-700/70 bg-[#0A122E]/90 text-slate-300 hover:border-slate-500'
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full text-[#071026]"
                  style={{ backgroundColor: avatar.accentHex }}
                >
                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                </span>
              )}
              <ContestantAvatar
                avatarId={avatar.id}
                accentHex={active ? avatar.accentHex : '#475569'}
                size={compact ? 42 : 52}
                label={`${avatar.name} — ${avatar.roleTitle}`}
              />
              <div className="trc-display mt-1.5 text-xs font-bold text-white leading-tight">
                {avatar.name}
              </div>
              {!compact && (
                <div className="mt-0.5 text-[10px] text-slate-400 truncate max-w-full">
                  {avatar.roleTitle}
                </div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
