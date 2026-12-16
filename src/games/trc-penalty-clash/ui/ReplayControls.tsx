/**
 * TRC ARENA — PENALTY CLASH
 * Broadcast Replay & Camera Speed Controls
 * Provides REPLAY, SLOW MOTION / NORMAL SPEED, RETURN TO WIDE SHOT, and RESET.
 */

import React from 'react';
import { Camera, Gauge, RotateCcw, RefreshCw } from 'lucide-react';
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
  if (!visible) return null;

  const isSlowMo = playbackRate < 0.8;

  return (
    <div className="pcg-replay-bar pcg-interactive" data-testid="replay-controls">
      <button
        type="button"
        className="pcg-btn pcg-btn-gold"
        onClick={onReplay}
        data-testid="btn-replay"
      >
        <RotateCcw size={13} />
        REPLAY
      </button>

      <button
        type="button"
        className={`pcg-btn ${isSlowMo ? 'pcg-btn-active' : ''}`}
        onClick={() => onPlaybackRateChange?.(isSlowMo ? 1.0 : 0.35)}
        data-testid="btn-slow-motion"
      >
        <Gauge size={13} />
        {isSlowMo ? 'NORMAL SPEED' : 'SLOW MOTION'}
      </button>

      <button
        type="button"
        className={`pcg-btn ${requestedCamera === 'wide_establishing' ? 'pcg-btn-active' : ''}`}
        onClick={() => onCameraRequest?.('wide_establishing')}
        data-testid="btn-wide-shot"
      >
        <Camera size={13} />
        WIDE SHOT
      </button>

      <button
        type="button"
        className="pcg-btn"
        onClick={onReset}
        data-testid="btn-reset"
      >
        <RefreshCw size={13} />
        RESET
      </button>
    </div>
  );
};
