/**
 * TRC ARENA — PENALTY CLASH
 * Broadcast Replay & Camera Speed Controls
 * Provides replay, slow motion, camera reset, and an explicit next-kick action.
 */

import React from 'react';
import { Camera, Gauge, RotateCcw, SkipForward } from 'lucide-react';
import type { CameraPresetId } from '../types';

interface ReplayControlsProps {
  visible: boolean;
  playbackRate: number;
  requestedCamera?: CameraPresetId | null;
  onReplay?: () => void;
  onPlaybackRateChange?: (rate: number) => void;
  onCameraRequest?: (preset: CameraPresetId) => void;
  onReset?: () => void;
}

export const ReplayControls: React.FC<ReplayControlsProps> = ({
  visible,
  playbackRate,
  requestedCamera,
  onReplay,
  onPlaybackRateChange,
  onCameraRequest,
  onReset,
}) => {
  if (!visible || !(onReplay || onPlaybackRateChange || onCameraRequest || onReset)) return null;

  const isSlowMo = playbackRate < 0.8;

  return (
    <div className="pcg-replay-bar pcg-interactive" data-testid="replay-controls">
      {onReplay && (
        <button
          type="button"
          className="pcg-btn pcg-btn-gold"
          onClick={onReplay}
          data-testid="btn-replay"
        >
          <RotateCcw size={13} />
          REPLAY
        </button>
      )}

      {onPlaybackRateChange && (
        <button
          type="button"
          className={`pcg-btn ${isSlowMo ? 'pcg-btn-active' : ''}`}
          onClick={() => onPlaybackRateChange(isSlowMo ? 1.0 : 0.35)}
          data-testid="btn-slow-motion"
        >
          <Gauge size={13} />
          {isSlowMo ? 'NORMAL SPEED' : 'SLOW MOTION'}
        </button>
      )}

      {onCameraRequest && (
        <button
          type="button"
          className={`pcg-btn ${requestedCamera === 'wide_establishing' ? 'pcg-btn-active' : ''}`}
          onClick={() => onCameraRequest('wide_establishing')}
          data-testid="btn-wide-shot"
        >
          <Camera size={13} />
          WIDE SHOT
        </button>
      )}

      {onReset && (
        <button
          type="button"
          className="pcg-btn pcg-btn-gold"
          onClick={onReset}
          data-testid="btn-next-kick"
          title="Skip the remaining replay and move to the next kick"
        >
          <SkipForward size={13} />
          NEXT KICK
        </button>
      )}
    </div>
  );
};
