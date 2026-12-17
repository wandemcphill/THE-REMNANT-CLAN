import React, { useEffect, useState } from 'react';
import type { AvatarAssetKey } from '../game/types';
import { AVATAR_ASSET_MAP } from './assetMap';

interface ParticipantPortraitProps {
  avatarUrl?: string;
  avatarKey?: AvatarAssetKey;
  name: string;
  monogram: string;
  tone: 'gold' | 'coral' | 'emerald' | 'neutral';
  sizeClass?: string;
  className?: string;
}

const TONE_RING: Record<ParticipantPortraitProps['tone'], string> = {
  gold: 'border-[#F5C542]/80 bg-[#1B1609] text-[#F5C542]',
  coral: 'border-[#FF4D2E]/85 bg-[#200D0A] text-[#FF4D2E]',
  emerald: 'border-[#2CEAA3]/75 bg-[#091D16] text-[#2CEAA3]',
  neutral: 'border-[#3A4154] bg-[#14171F] text-[#F7F7FA]',
};

export const ParticipantPortrait: React.FC<ParticipantPortraitProps> = ({
  avatarUrl,
  avatarKey,
  name,
  monogram,
  tone,
  sizeClass = 'h-12 w-12',
  className = '',
}) => {
  const localSrc = avatarKey ? AVATAR_ASSET_MAP[avatarKey] : undefined;
  const trimmedUrl = avatarUrl?.trim() || undefined;
  const [urlFailed, setUrlFailed] = useState(false);
  const [localFailed, setLocalFailed] = useState(false);

  useEffect(() => {
    setUrlFailed(false);
  }, [trimmedUrl]);

  useEffect(() => {
    setLocalFailed(false);
  }, [localSrc]);

  const activeSrc =
    trimmedUrl && !urlFailed
      ? trimmedUrl
      : localSrc && !localFailed
        ? localSrc
        : undefined;

  const handleError = () => {
    if (trimmedUrl && !urlFailed) {
      setUrlFailed(true);
    } else {
      setLocalFailed(true);
    }
  };

  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-lg border ${TONE_RING[tone]} ${sizeClass} ${className}`}
    >
      {activeSrc ? (
        <img
          src={activeSrc}
          alt={name}
          referrerPolicy="no-referrer"
          onError={handleError}
          className="h-full w-full object-cover object-top"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center font-display text-lg font-bold tracking-wider">
          {monogram}
        </div>
      )}
    </div>
  );
};
