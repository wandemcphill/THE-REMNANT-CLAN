/**
 * TRC ARENA — PENALTY CLASH
 * Clean Broadcast HUD Overlay
 * Displays top scoreboard (with optional shootout score dots), concealed lock indicators,
 * authoritative outcome banner, 5-stage 3D Trophy Ceremony broadcast card,
 * private 3x3 target pad, optional substitution/technique controls, and replay controls.
 */

import React from 'react';
import { Trophy, Volume2, VolumeX, Zap } from 'lucide-react';
import {
  SHOT_TECHNIQUE_META,
  type CameraPresetId,
  type MatchPhase,
  type PenaltyClashData,
  type PenaltyZone,
} from '../types';
import { SelectionIndicators } from './SelectionIndicators';
import { ResultPresentation } from './ResultPresentation';
import { ReplayControls } from './ReplayControls';

interface PenaltyHUDProps {
  data: PenaltyClashData;
  phase: MatchPhase;
  lowData: boolean;
  muted: boolean;
  hideUtilityBar?: boolean;
  hideSelectionPad?: boolean;
  hudExtraBottom?: React.ReactNode;
  onTargetSelect?: (zone: PenaltyZone) => void;
  onReplay?: () => void;
  onPlaybackRateChange?: (rate: number) => void;
  onCameraRequest?: (preset: CameraPresetId) => void;
  onReset?: () => void;
  onToggleMute?: () => void;
  onToggleLowData?: () => void;
  onCeremonyContinue?: () => void;
}

export const PenaltyHUD: React.FC<PenaltyHUDProps> = ({
  data,
  phase,
  lowData,
  muted,
  hideUtilityBar = false,
  hideSelectionPad = false,
  hudExtraBottom,
  onTargetSelect,
  onReplay,
  onPlaybackRateChange,
  onCameraRequest,
  onReset,
  onToggleMute,
  onToggleLowData,
  onCeremonyContinue,
}) => {
  const isCeremony = Boolean(data.ceremony?.active);
  const shooterFoot = data.shooter.appearance?.dominantFoot === 'left' ? 'L-Foot' : 'R-Foot';
  const shooterTech = data.shooter.appearance
    ? SHOT_TECHNIQUE_META[data.shooter.appearance.shotTechnique]?.label ?? 'Placed'
    : null;

  return (
    <div className="pcg-hud-layer">
      {/* Top Broadcast Row */}
      <div className="pcg-top-bar">
        {!isCeremony && (
          <div className="pcg-scoreboard pcg-interactive">
            <div className="pcg-brand-tag pcg-font-display">
              <span>TRC ARENA</span>
              <span style={{ fontSize: 9, opacity: 0.78 }}>{data.roundLabel}</span>
            </div>

            {data.scoreSummary && (
              <div className="pcg-score-summary pcg-font-mono">
                <div className="pcg-score-team">
                  <span className="pcg-score-label">{data.scoreSummary.homeName}</span>
                  <strong className="pcg-score-num" style={{ color: '#F5C542' }}>
                    {data.scoreSummary.homeGoals}
                  </strong>
                  <span className="pcg-kick-dots">
                    {data.scoreSummary.homeKicks.map((k, idx) => (
                      <span
                        key={idx}
                        className={`pcg-kick-dot ${k === 'G' ? 'is-goal' : 'is-save'}`}
                        title={k === 'G' ? 'Goal' : 'Saved'}
                      />
                    ))}
                  </span>
                </div>
                <span style={{ opacity: 0.35 }}>—</span>
                <div className="pcg-score-team">
                  <strong className="pcg-score-num" style={{ color: '#2CEAA3' }}>
                    {data.scoreSummary.awayGoals}
                  </strong>
                  <span className="pcg-score-label">{data.scoreSummary.awayName}</span>
                  <span className="pcg-kick-dots">
                    {data.scoreSummary.awayKicks.map((k, idx) => (
                      <span
                        key={idx}
                        className={`pcg-kick-dot ${k === 'G' ? 'is-goal' : 'is-save'}`}
                        title={k === 'G' ? 'Goal' : 'Saved'}
                      />
                    ))}
                  </span>
                </div>
              </div>
            )}

            <div className="pcg-matchup-strip">
              <div className="pcg-player-chip">
                <span
                  className="pcg-squad-num pcg-font-mono"
                  style={{ background: '#F5C542', color: '#070709' }}
                >
                  {data.shooter.squadNumber}
                </span>
                <div>
                  <div className="pcg-font-display" style={{ fontSize: 12, fontWeight: 700, lineHeight: 1.1 }}>
                    {data.shooter.displayName}
                  </div>
                  <div
                    className="pcg-font-mono"
                    style={{
                      fontSize: 9,
                      color: data.shooterLocked ? '#F5C542' : '#9BA3B4',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 5,
                    }}
                  >
                    <span>{data.shooterLocked ? 'LOCKED' : 'AIMING'}</span>
                    {shooterTech && (
                      <>
                        <span style={{ opacity: 0.4 }}>·</span>
                        <span>{shooterFoot}</span>
                        <span style={{ opacity: 0.4 }}>·</span>
                        <span>{shooterTech}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <span className="pcg-font-display" style={{ fontSize: 11, fontWeight: 700, color: '#9BA3B4' }}>
                VS
              </span>

              <div className="pcg-player-chip">
                <span
                  className="pcg-squad-num pcg-font-mono"
                  style={{ background: '#2CEAA3', color: '#070709' }}
                >
                  {data.goalkeeper.squadNumber}
                </span>
                <div>
                  <div className="pcg-font-display" style={{ fontSize: 12, fontWeight: 700, lineHeight: 1.1 }}>
                    {data.goalkeeper.displayName}
                  </div>
                  <div
                    className="pcg-font-mono"
                    style={{
                      fontSize: 9,
                      color: data.goalkeeperLocked ? '#2CEAA3' : '#9BA3B4',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 5,
                    }}
                  >
                    <span>{data.goalkeeperLocked ? 'LOCKED' : 'READY'}</span>
                    {data.goalkeeper.appearance && (
                      <>
                        <span style={{ opacity: 0.4 }}>·</span>
                        <span>{data.goalkeeper.appearance.heightCm} cm</span>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Right Utility Controls */}
        {!hideUtilityBar && (
          <div className="pcg-utility-bar pcg-interactive">
            {onToggleLowData && (
              <button
                type="button"
                className={`pcg-btn ${lowData ? 'pcg-btn-active' : ''}`}
                onClick={onToggleLowData}
                data-testid="btn-low-data"
                title="Toggle Low Data 3D Quality Mode"
              >
                <Zap size={13} />
                {lowData ? 'LOW DATA: ON' : 'LOW DATA'}
              </button>
            )}
            {onToggleMute && (
              <button
                type="button"
                className={`pcg-btn ${muted ? 'pcg-btn-active' : ''}`}
                onClick={onToggleMute}
                data-testid="btn-mute"
                title={muted ? 'Unmute Stadium Audio' : 'Mute Stadium Audio'}
              >
                {muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
                {muted ? 'MUTED' : 'AUDIO'}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Authoritative Official Result Banner */}
      {!isCeremony && (
        <ResultPresentation
          reveal={data.reveal}
          revealAuthorised={data.revealAuthorised}
          phase={phase}
          shooterName={data.shooter.shortTag}
          goalkeeperName={data.goalkeeper.shortTag}
        />
      )}

      {/* 5-Stage Championship Trophy Ceremony Broadcast Overlay */}
      {isCeremony && data.ceremony && (
        <div className="pcg-ceremony-overlay pcg-interactive" data-testid="trophy-ceremony-card">
          <div className="pcg-ceremony-kicker pcg-font-display">
            <Trophy size={14} style={{ color: '#F5C542' }} />
            CHAMPIONSHIP TROPHY PRESENTATION · {data.ceremony.edition}
          </div>
          <h2 className="pcg-ceremony-title pcg-font-display">{data.ceremony.championName}</h2>
          <div className="pcg-ceremony-meta pcg-font-mono">
            <span>{data.ceremony.tournamentName}</span>
            <span>·</span>
            <span>Final {data.ceremony.finalScore} vs {data.ceremony.runnerUpName}</span>
            <span>·</span>
            <span>{data.ceremony.participantsCount} Teams</span>
          </div>
          {onCeremonyContinue && (
            <button
              type="button"
              className="pcg-btn pcg-btn-gold"
              style={{ marginTop: 12, padding: '10px 22px' }}
              onClick={onCeremonyContinue}
              data-testid="btn-ceremony-cabinet"
            >
              <Trophy size={14} />
              VIEW IN 3D TROPHY CABINET
            </button>
          )}
        </div>
      )}

      {/* Bottom Dock: Selection Pad, Tactical Extras, or Replay Controls */}
      {!isCeremony && (
        <div className="pcg-bottom-dock">
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
            {!hideSelectionPad && (
              <SelectionIndicators data={data} onTargetSelect={onTargetSelect} />
            )}
            {hudExtraBottom}
          </div>
          <ReplayControls
            visible={Boolean(data.revealAuthorised && data.reveal)}
            playbackRate={data.replay.playbackRate}
            requestedCamera={data.replay.requestedCamera}
            onReplay={onReplay}
            onPlaybackRateChange={onPlaybackRateChange}
            onCameraRequest={onCameraRequest}
            onReset={onReset}
          />
        </div>
      )}
    </div>
  );
};
