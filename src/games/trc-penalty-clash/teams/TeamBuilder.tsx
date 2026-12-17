/**
 * TRC ARENA — PENALTY CLASH
 * Full Custom Customization Studio (Player, Kit Patterns, Custom Colors, 3D Match Ball Designer, Presets)
 * Live-synced directly to the real 3D Mixamo footballers & 3D football standing on the pitch.
 */

import React, { useState } from 'react';
import {
  BookmarkPlus,
  Check,
  CopyCheck,
  Dices,
  Moon,
  Palette,
  Plus,
  Shield,
  Snowflake,
  Sun,
  Sunrise,
  Trash2,
  UserCheck,
} from 'lucide-react';
import {
  BALL_SKINS,
  BODY_BUILD_META,
  DEFAULT_CUSTOM_BALL,
  JERSEY_PATTERN_META,
  RUN_UP_STYLE_META,
  SHOT_TECHNIQUE_META,
  SKIN_TONE_PALETTE,
  clampHeightCm,
  sanitizeCharacterName,
  type BallSkinId,
  type CharacterAppearance,
  type CustomBallConfig,
  type CustomBallPattern,
  type CustomLoadoutPreset,
  type DominantFoot,
  type JerseyPattern,
  type PlayerBodyBuild,
  type RunUpStyle,
  type SeasonType,
  type ShooterOrderMode,
  type ShotTechnique,
  type StadiumEnvironmentConfig,
  type TeamRoster,
  type TimeOfDay,
} from '../types';

const KIT_SWATCHES = ['#1A2B52', '#A6202E', '#0F7A57', '#D19A1B', '#181C26', '#F4F6FA', '#5B2B82', '#D9531E'];
const HAIR_SWATCHES = ['#110E0C', '#241811', '#4A3121', '#7A5434', '#A8824B', '#2C2E33'];
const RANDOM_KIT_PAIRS: [string, string, string, string][] = [
  ['#12264A', '#F5C542', '#0D1322', '#F5C542'],
  ['#A61C2B', '#F4F6FA', '#181A22', '#A61C2B'],
  ['#0B6E4F', '#2CEAA3', '#0D1A16', '#F4F6FA'],
  ['#1B1F2B', '#FF4D2E', '#11141C', '#FF4D2E'],
  ['#4C1D95', '#F5C542', '#171128', '#F4F6FA'],
  ['#F4F6FA', '#1649B8', '#1649B8', '#F4F6FA'],
];

interface TeamBuilderProps {
  roster: TeamRoster;
  selectedMemberId: string;
  environment: StadiumEnvironmentConfig;
  ballSkin: BallSkinId;
  customBall: CustomBallConfig | null;
  presets: CustomLoadoutPreset[];
  onSelectMember: (memberId: string, role: 'shooter' | 'goalkeeper') => void;
  onUpdateRoster: (next: TeamRoster) => void;
  onChangeEnvironment: (env: StadiumEnvironmentConfig) => void;
  onChangeBallSkin: (skin: BallSkinId) => void;
  onChangeCustomBall: (next: CustomBallConfig | null) => void;
  onSavePreset: (name: string) => void;
  onLoadPreset: (preset: CustomLoadoutPreset) => void;
  onDeletePreset: (presetId: string) => void;
}

function cmToFeetInches(cm: number): string {
  const totalIn = Math.round(cm / 2.54);
  const ft = Math.floor(totalIn / 12);
  const rem = totalIn % 12;
  return `${ft}'${rem}"`;
}

export const TeamBuilder: React.FC<TeamBuilderProps> = ({
  roster,
  selectedMemberId,
  environment,
  ballSkin,
  customBall,
  presets,
  onSelectMember,
  onUpdateRoster,
  onChangeEnvironment,
  onChangeBallSkin,
  onChangeCustomBall,
  onSavePreset,
  onLoadPreset,
  onDeletePreset,
}) => {
  const [studioTab, setStudioTab] = useState<'player' | 'ball' | 'presets'>('player');
  const [presetName, setPresetName] = useState('');
  const [kitAppliedFlash, setKitAppliedFlash] = useState(false);

  const isKeeperSelected = selectedMemberId === roster.goalkeeper.id;
  const activeMember: CharacterAppearance = isKeeperSelected
    ? roster.goalkeeper
    : roster.shooters.find((s) => s.id === selectedMemberId) ?? roster.shooters[0];

  const activeCustomBall: CustomBallConfig = customBall ?? DEFAULT_CUSTOM_BALL;

  const updateMember = (patch: Partial<CharacterAppearance>) => {
    if (isKeeperSelected) {
      onUpdateRoster({
        ...roster,
        goalkeeper: { ...roster.goalkeeper, ...patch },
      });
    } else {
      onUpdateRoster({
        ...roster,
        shooters: roster.shooters.map((s) => (s.id === activeMember.id ? { ...s, ...patch } : s)),
      });
    }
  };

  const handleApplyKitToAllShooters = () => {
    const src = isKeeperSelected ? roster.shooters[0] : activeMember;
    onUpdateRoster({
      ...roster,
      shooters: roster.shooters.map((s) => ({
        ...s,
        shirtHex: src.shirtHex,
        shirtSecondaryHex: src.shirtSecondaryHex,
        jerseyPattern: src.jerseyPattern,
        shortsHex: src.shortsHex,
        socksHex: src.socksHex,
        bootsHex: src.bootsHex,
      })),
    });
    setKitAppliedFlash(true);
    window.setTimeout(() => setKitAppliedFlash(false), 1800);
  };

  const handleRandomizeKit = () => {
    const pair = RANDOM_KIT_PAIRS[Math.floor(Math.random() * RANDOM_KIT_PAIRS.length)];
    const patterns = Object.keys(JERSEY_PATTERN_META) as JerseyPattern[];
    const pattern = patterns[Math.floor(Math.random() * patterns.length)];
    updateMember({
      shirtHex: pair[0],
      shirtSecondaryHex: pair[1],
      shortsHex: pair[2],
      socksHex: pair[3],
      jerseyPattern: pattern,
    });
  };

  const handleAddShooter = () => {
    if (roster.shooters.length >= 5) return;
    const idx = roster.shooters.length + 1;
    const newId = `shooter-${Date.now()}-${idx}`;
    const template = roster.shooters[0];
    const added: CharacterAppearance = {
      ...template,
      id: newId,
      displayName: `Striker ${idx}`,
      shortTag: `ST${idx}`,
      squadNumber: 15 + idx,
      skinToneHex: SKIN_TONE_PALETTE[idx % SKIN_TONE_PALETTE.length].hex,
      heightCm: 178 + (idx % 3) * 4,
      dominantFoot: idx % 2 === 0 ? 'left' : 'right',
    };
    onUpdateRoster({
      ...roster,
      shooters: [...roster.shooters, added],
    });
    onSelectMember(newId, 'shooter');
  };

  const handleRemoveShooter = (id: string) => {
    if (roster.shooters.length <= 1) return;
    const nextShooters = roster.shooters.filter((s) => s.id !== id);
    const nextDesignated =
      roster.designatedShooterId === id ? nextShooters[0].id : roster.designatedShooterId;
    onUpdateRoster({
      ...roster,
      shooters: nextShooters,
      designatedShooterId: nextDesignated,
    });
    if (selectedMemberId === id) {
      onSelectMember(nextShooters[0].id, 'shooter');
    }
  };

  const updateCustomBallField = (patch: Partial<CustomBallConfig>) => {
    onChangeCustomBall({
      ...activeCustomBall,
      enabled: true,
      ...patch,
    });
  };

  return (
    <div className="pcg-drawer-panel pcg-interactive" data-testid="team-builder-panel">
      <div className="pcg-panel-header">
        <div>
          <h2 className="pcg-font-display pcg-panel-title">CUSTOMIZATION STUDIO</h2>
          <div className="pcg-panel-subtitle">
            Live 3D Mixamo kits, patterns, custom match ball &amp; presets
          </div>
        </div>
      </div>

      {/* Studio Section Tabs */}
      <div className="pcg-segmented-row" style={{ marginBottom: 12 }}>
        <button
          type="button"
          className={`pcg-seg-btn ${studioTab === 'player' ? 'is-active' : ''}`}
          onClick={() => setStudioTab('player')}
          data-testid="custom-tab-player"
        >
          <Palette size={11} /> Player &amp; Kit
        </button>
        <button
          type="button"
          className={`pcg-seg-btn ${studioTab === 'ball' ? 'is-active' : ''}`}
          onClick={() => setStudioTab('ball')}
          data-testid="custom-tab-ball"
        >
          Ball &amp; Arena
        </button>
        <button
          type="button"
          className={`pcg-seg-btn ${studioTab === 'presets' ? 'is-active' : ''}`}
          onClick={() => setStudioTab('presets')}
          data-testid="custom-tab-presets"
        >
          Presets ({presets.length})
        </button>
      </div>

      {studioTab === 'player' && (
        <>
          {/* Team Name & Order Mode */}
          <div className="pcg-section-block">
            <label className="pcg-field-label" htmlFor="trc-team-name">
              Club / Squad Name
            </label>
            <input
              id="trc-team-name"
              type="text"
              className="pcg-input"
              value={roster.teamName}
              maxLength={22}
              data-testid="input-club-name"
              onChange={(e) =>
                onUpdateRoster({
                  ...roster,
                  teamName: e.target.value.toUpperCase(),
                })
              }
            />

            <div style={{ marginTop: 10 }}>
              <div className="pcg-field-label">Shootout Order Mode</div>
              <div className="pcg-segmented-row">
                {(
                  [
                    ['designated', 'Designated'],
                    ['fixed_rotation', 'Rotation'],
                    ['manual', 'Manual Pick'],
                  ] as [ShooterOrderMode, string][]
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    className={`pcg-seg-btn ${roster.orderMode === mode ? 'is-active' : ''}`}
                    onClick={() => onUpdateRoster({ ...roster, orderMode: mode })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Roster Selector (1-5 Shooters + 1 Goalkeeper) */}
          <div className="pcg-section-block">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <span className="pcg-field-label" style={{ marginBottom: 0 }}>
                Select Player ({roster.shooters.length}/5 + GK)
              </span>
              {roster.shooters.length < 5 && (
                <button
                  type="button"
                  className="pcg-btn"
                  style={{ padding: '4px 8px', fontSize: 10 }}
                  onClick={handleAddShooter}
                  data-testid="btn-add-shooter"
                >
                  <Plus size={12} /> ADD SHOOTER
                </button>
              )}
            </div>

            <div className="pcg-roster-list">
              {roster.shooters.map((s, idx) => {
                const active = !isKeeperSelected && activeMember.id === s.id;
                const isDesignated = roster.designatedShooterId === s.id;
                return (
                  <div key={s.id} className={`pcg-roster-row ${active ? 'is-active' : ''}`}>
                    <button
                      type="button"
                      className="pcg-roster-select"
                      onClick={() => onSelectMember(s.id, 'shooter')}
                      data-testid={`select-shooter-${idx}`}
                    >
                      <span className="pcg-font-mono pcg-roster-num">#{s.squadNumber}</span>
                      <span className="pcg-roster-name">{s.displayName}</span>
                      <span className="pcg-roster-meta pcg-font-mono">
                        {s.dominantFoot === 'left' ? 'L' : 'R'} · {s.heightCm}cm
                        {roster.orderMode === 'designated' && isDesignated ? ' · Primary' : ''}
                      </span>
                    </button>
                    {roster.shooters.length > 1 && (
                      <button
                        type="button"
                        className="pcg-icon-btn"
                        onClick={() => handleRemoveShooter(s.id)}
                        title="Remove shooter"
                        aria-label={`Remove ${s.displayName}`}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                );
              })}

              <div className={`pcg-roster-row is-keeper ${isKeeperSelected ? 'is-active' : ''}`}>
                <button
                  type="button"
                  className="pcg-roster-select"
                  onClick={() => onSelectMember(roster.goalkeeper.id, 'goalkeeper')}
                  data-testid="select-goalkeeper"
                >
                  <span className="pcg-font-mono pcg-roster-num is-keeper">GK</span>
                  <span className="pcg-roster-name">{roster.goalkeeper.displayName}</span>
                  <span className="pcg-roster-meta pcg-font-mono">
                    <Shield size={11} style={{ display: 'inline', verticalAlign: '-1px', marginRight: 3 }} />
                    {roster.goalkeeper.heightCm}cm
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* Active Character Identity & Physique */}
          <div className="pcg-section-block">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <span className="pcg-font-display" style={{ fontSize: 12, fontWeight: 700, color: '#F5C542' }}>
                EDITING: {isKeeperSelected ? 'GOALKEEPER' : 'SHOOTER'}
              </span>
              {!isKeeperSelected && roster.orderMode === 'designated' && (
                <button
                  type="button"
                  className={`pcg-btn ${roster.designatedShooterId === activeMember.id ? 'pcg-btn-active' : ''}`}
                  style={{ padding: '4px 8px', fontSize: 10 }}
                  onClick={() => onUpdateRoster({ ...roster, designatedShooterId: activeMember.id })}
                >
                  <UserCheck size={12} />
                  {roster.designatedShooterId === activeMember.id ? 'DESIGNATED' : 'SET PRIMARY'}
                </button>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 78px', gap: 8 }}>
              <div>
                <label className="pcg-field-label" htmlFor="trc-char-name">
                  Player Name
                </label>
                <input
                  id="trc-char-name"
                  type="text"
                  className="pcg-input"
                  value={activeMember.displayName}
                  maxLength={18}
                  data-testid="input-character-name"
                  onChange={(e) => {
                    const raw = e.target.value;
                    const cleanTag = sanitizeCharacterName(raw, 'PLY').slice(0, 3).toUpperCase();
                    updateMember({ displayName: raw, shortTag: cleanTag || 'PLY' });
                  }}
                />
              </div>
              <div>
                <label className="pcg-field-label" htmlFor="trc-char-num">
                  Jersey #
                </label>
                <input
                  id="trc-char-num"
                  type="number"
                  min={1}
                  max={99}
                  className="pcg-input pcg-font-mono"
                  value={activeMember.squadNumber}
                  onChange={(e) =>
                    updateMember({ squadNumber: Math.max(1, Math.min(99, Number(e.target.value) || 1)) })
                  }
                />
              </div>
            </div>

            {/* Skin Tone & Hair Shade with Custom Color Pickers */}
            <div style={{ marginTop: 12 }}>
              <div className="pcg-field-label">Skin Tone (Strictly isolated to skin)</div>
              <div className="pcg-swatch-row">
                {SKIN_TONE_PALETTE.map((tone) => (
                  <button
                    key={tone.hex}
                    type="button"
                    className={`pcg-swatch-btn ${activeMember.skinToneHex.toLowerCase() === tone.hex.toLowerCase() ? 'is-selected' : ''}`}
                    style={{ backgroundColor: tone.hex }}
                    title={tone.label}
                    aria-label={`Skin tone ${tone.label}`}
                    data-testid={`skin-swatch-${tone.label.toLowerCase().replace(/\s+/g, '-')}`}
                    onClick={() => updateMember({ skinToneHex: tone.hex })}
                  />
                ))}
                <input
                  type="color"
                  className="pcg-color-picker"
                  title="Custom Skin Tone"
                  aria-label="Custom skin tone picker"
                  value={activeMember.skinToneHex}
                  onChange={(e) => updateMember({ skinToneHex: e.target.value })}
                />
              </div>
            </div>

            <div style={{ marginTop: 10 }}>
              <div className="pcg-field-label">Hair Shade</div>
              <div className="pcg-swatch-row">
                {HAIR_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    className={`pcg-swatch-btn ${activeMember.hairHex.toLowerCase() === hex.toLowerCase() ? 'is-selected' : ''}`}
                    style={{ backgroundColor: hex }}
                    aria-label={`Hair color ${hex}`}
                    onClick={() => updateMember({ hairHex: hex })}
                  />
                ))}
                <input
                  type="color"
                  className="pcg-color-picker"
                  title="Custom Hair Color"
                  aria-label="Custom hair color picker"
                  value={activeMember.hairHex}
                  onChange={(e) => updateMember({ hairHex: e.target.value })}
                />
              </div>
            </div>

            {/* Height & Body Build */}
            <div style={{ marginTop: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label className="pcg-field-label" htmlFor="trc-height-slider" style={{ marginBottom: 0 }}>
                  Height
                </label>
                <span className="pcg-font-mono" style={{ fontSize: 11, color: '#F5C542' }} data-testid="character-height-readout">
                  {activeMember.heightCm} cm · {cmToFeetInches(activeMember.heightCm)}
                </span>
              </div>
              <input
                id="trc-height-slider"
                type="range"
                min={150}
                max={205}
                step={1}
                className="pcg-range"
                value={activeMember.heightCm}
                data-testid="slider-character-height"
                onChange={(e) => updateMember({ heightCm: clampHeightCm(Number(e.target.value)) })}
              />
            </div>

            <div style={{ marginTop: 10 }}>
              <div className="pcg-field-label">Athletic Build</div>
              <div className="pcg-segmented-row">
                {(Object.keys(BODY_BUILD_META) as PlayerBodyBuild[]).map((b) => (
                  <button
                    key={b}
                    type="button"
                    className={`pcg-seg-btn ${(activeMember.bodyBuild ?? 'athletic') === b ? 'is-active' : ''}`}
                    data-testid={`build-${b}`}
                    onClick={() => updateMember({ bodyBuild: b })}
                  >
                    {BODY_BUILD_META[b].label}
                  </button>
                ))}
              </div>
            </div>

            {/* Custom 3D Jersey Pattern & Full Kit Color Studio */}
            <div style={{ marginTop: 14, paddingTop: 10, borderTop: '1px solid rgba(255,255,255,0.08)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <span className="pcg-field-label" style={{ marginBottom: 0 }}>
                  3D Jersey Pattern
                </span>
                <button
                  type="button"
                  className="pcg-mini-btn"
                  onClick={handleRandomizeKit}
                  data-testid="btn-randomize-kit"
                >
                  <Dices size={11} /> RANDOMIZE
                </button>
              </div>
              <div className="pcg-tech-grid">
                {(Object.keys(JERSEY_PATTERN_META) as JerseyPattern[]).map((pat) => (
                  <button
                    key={pat}
                    type="button"
                    className={`pcg-mini-btn ${(activeMember.jerseyPattern ?? 'solid') === pat ? 'is-active' : ''}`}
                    data-testid={`pattern-${pat}`}
                    onClick={() =>
                      updateMember({
                        jerseyPattern: pat,
                        shirtSecondaryHex: activeMember.shirtSecondaryHex ?? '#F5C542',
                      })
                    }
                  >
                    {JERSEY_PATTERN_META[pat].label}
                  </button>
                ))}
              </div>

              {/* Custom Hex Pickers for Every Kit Zone */}
              <div className="pcg-custom-color-grid">
                <label className="pcg-color-tile">
                  <span>Jersey</span>
                  <input
                    type="color"
                    className="pcg-color-picker"
                    value={activeMember.shirtHex}
                    data-testid="picker-shirt-primary"
                    onChange={(e) => updateMember({ shirtHex: e.target.value })}
                  />
                </label>
                <label className="pcg-color-tile">
                  <span>Pattern / Trim</span>
                  <input
                    type="color"
                    className="pcg-color-picker"
                    value={activeMember.shirtSecondaryHex ?? '#F5C542'}
                    data-testid="picker-shirt-secondary"
                    onChange={(e) => updateMember({ shirtSecondaryHex: e.target.value })}
                  />
                </label>
                <label className="pcg-color-tile">
                  <span>Shorts</span>
                  <input
                    type="color"
                    className="pcg-color-picker"
                    value={activeMember.shortsHex}
                    data-testid="picker-shorts"
                    onChange={(e) => updateMember({ shortsHex: e.target.value })}
                  />
                </label>
                <label className="pcg-color-tile">
                  <span>Socks</span>
                  <input
                    type="color"
                    className="pcg-color-picker"
                    value={activeMember.socksHex}
                    data-testid="picker-socks"
                    onChange={(e) => updateMember({ socksHex: e.target.value })}
                  />
                </label>
                <label className="pcg-color-tile">
                  <span>Boots</span>
                  <input
                    type="color"
                    className="pcg-color-picker"
                    value={activeMember.bootsHex}
                    data-testid="picker-boots"
                    onChange={(e) => updateMember({ bootsHex: e.target.value })}
                  />
                </label>
                {isKeeperSelected ? (
                  <label className="pcg-color-tile">
                    <span>Gloves</span>
                    <input
                      type="color"
                      className="pcg-color-picker"
                      value={activeMember.gloveHex ?? '#2CEAA3'}
                      data-testid="picker-gloves"
                      onChange={(e) => updateMember({ gloveHex: e.target.value })}
                    />
                  </label>
                ) : (
                  <div className="pcg-color-tile" style={{ justifyContent: 'center' }}>
                    <button
                      type="button"
                      className="pcg-mini-btn"
                      style={{ width: '100%' }}
                      onClick={handleApplyKitToAllShooters}
                      data-testid="btn-apply-kit-squad"
                    >
                      {kitAppliedFlash ? <Check size={10} /> : <CopyCheck size={10} />}
                      {kitAppliedFlash ? 'APPLIED' : 'ALL 5'}
                    </button>
                  </div>
                )}
              </div>

              {/* Quick Kit Swatches */}
              <div className="pcg-swatch-row" style={{ marginTop: 8 }}>
                {KIT_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    className={`pcg-swatch-btn is-sm ${activeMember.shirtHex.toLowerCase() === hex.toLowerCase() ? 'is-selected' : ''}`}
                    style={{ backgroundColor: hex }}
                    aria-label={`Quick jersey ${hex}`}
                    onClick={() => updateMember({ shirtHex: hex })}
                  />
                ))}
              </div>
            </div>

            {/* Shooter Mechanics */}
            {!isKeeperSelected && (
              <>
                <div style={{ marginTop: 12 }}>
                  <div className="pcg-field-label">Dominant Kicking Foot</div>
                  <div className="pcg-segmented-row">
                    {(['left', 'right'] as DominantFoot[]).map((foot) => (
                      <button
                        key={foot}
                        type="button"
                        className={`pcg-seg-btn ${activeMember.dominantFoot === foot ? 'is-active' : ''}`}
                        data-testid={`foot-${foot}`}
                        onClick={() => updateMember({ dominantFoot: foot })}
                      >
                        {foot === 'left' ? 'Left-Footed' : 'Right-Footed'}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ marginTop: 10 }}>
                  <label className="pcg-field-label" htmlFor="trc-runup-select">
                    Run-Up Style
                  </label>
                  <select
                    id="trc-runup-select"
                    className="pcg-select"
                    value={activeMember.runUpStyle}
                    onChange={(e) => updateMember({ runUpStyle: e.target.value as RunUpStyle })}
                  >
                    {(Object.keys(RUN_UP_STYLE_META) as RunUpStyle[]).map((key) => (
                      <option key={key} value={key}>
                        {RUN_UP_STYLE_META[key].label} — {RUN_UP_STYLE_META[key].description}
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ marginTop: 10 }}>
                  <label className="pcg-field-label" htmlFor="trc-tech-select">
                    Signature Shot Technique
                  </label>
                  <select
                    id="trc-tech-select"
                    className="pcg-select"
                    value={activeMember.shotTechnique}
                    onChange={(e) => updateMember({ shotTechnique: e.target.value as ShotTechnique })}
                  >
                    {(Object.keys(SHOT_TECHNIQUE_META) as ShotTechnique[]).map((key) => (
                      <option key={key} value={key}>
                        {SHOT_TECHNIQUE_META[key].label} — {SHOT_TECHNIQUE_META[key].description}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}
          </div>
        </>
      )}

      {studioTab === 'ball' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="pcg-section-block">
            <div className="pcg-field-label">3D Match Ball Mode</div>
            <div className="pcg-segmented-row">
              <button
                type="button"
                className={`pcg-seg-btn ${!activeCustomBall.enabled ? 'is-active' : ''}`}
                onClick={() => onChangeCustomBall({ ...activeCustomBall, enabled: false })}
                data-testid="ball-mode-preset"
              >
                Preset Skins (8)
              </button>
              <button
                type="button"
                className={`pcg-seg-btn ${activeCustomBall.enabled ? 'is-active' : ''}`}
                onClick={() => onChangeCustomBall({ ...activeCustomBall, enabled: true })}
                data-testid="ball-mode-custom"
              >
                Custom Ball Designer
              </button>
            </div>

            {!activeCustomBall.enabled ? (
              <div style={{ marginTop: 10 }}>
                <div className="pcg-field-label">
                  Active Skin · {BALL_SKINS.find((b) => b.id === ballSkin)?.label}
                </div>
                <div className="pcg-swatch-row">
                  {BALL_SKINS.map((skin) => (
                    <button
                      key={skin.id}
                      type="button"
                      className={`pcg-ball-chip ${ballSkin === skin.id ? 'is-selected' : ''}`}
                      style={{
                        background: `linear-gradient(135deg, ${skin.baseHex} 50%, ${skin.panelHex} 50%)`,
                      }}
                      title={skin.label}
                      onClick={() => onChangeBallSkin(skin.id)}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <div style={{ marginTop: 12 }} data-testid="custom-ball-designer">
                <div className="pcg-field-label">Panel Pattern</div>
                <div className="pcg-segmented-row">
                  {(
                    [
                      ['pentagon', 'Classic'],
                      ['star_burst', 'Star Burst'],
                      ['rings', 'Pro Rings'],
                    ] as [CustomBallPattern, string][]
                  ).map(([pat, label]) => (
                    <button
                      key={pat}
                      type="button"
                      className={`pcg-seg-btn ${activeCustomBall.pattern === pat ? 'is-active' : ''}`}
                      data-testid={`ball-pattern-${pat}`}
                      onClick={() => updateCustomBallField({ pattern: pat })}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="pcg-custom-color-grid" style={{ marginTop: 10 }}>
                  <label className="pcg-color-tile">
                    <span>Base Leather</span>
                    <input
                      type="color"
                      className="pcg-color-picker"
                      value={activeCustomBall.baseHex}
                      data-testid="picker-ball-base"
                      onChange={(e) => updateCustomBallField({ baseHex: e.target.value })}
                    />
                  </label>
                  <label className="pcg-color-tile">
                    <span>Panels</span>
                    <input
                      type="color"
                      className="pcg-color-picker"
                      value={activeCustomBall.panelHex}
                      data-testid="picker-ball-panel"
                      onChange={(e) => updateCustomBallField({ panelHex: e.target.value })}
                    />
                  </label>
                  <label className="pcg-color-tile">
                    <span>Accent</span>
                    <input
                      type="color"
                      className="pcg-color-picker"
                      value={activeCustomBall.accentHex}
                      data-testid="picker-ball-accent"
                      onChange={(e) => updateCustomBallField({ accentHex: e.target.value })}
                    />
                  </label>
                  <label className="pcg-color-tile">
                    <span>Seams</span>
                    <input
                      type="color"
                      className="pcg-color-picker"
                      value={activeCustomBall.seamHex}
                      data-testid="picker-ball-seam"
                      onChange={(e) => updateCustomBallField({ seamHex: e.target.value })}
                    />
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* Live 3D Stadium Atmosphere Preview */}
          <div className="pcg-section-block">
            <div className="pcg-field-label">3D Stadium Lighting &amp; Weather</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div className="pcg-segmented-row">
                {(
                  [
                    ['morning', 'Morning', Sunrise],
                    ['day', 'Day', Sun],
                    ['night', 'Night', Moon],
                  ] as [TimeOfDay, string, React.FC<{ size?: number }>][]
                ).map(([t, label, Icon]) => (
                  <button
                    key={t}
                    type="button"
                    className={`pcg-seg-btn ${environment.timeOfDay === t ? 'is-active' : ''}`}
                    onClick={() => onChangeEnvironment({ ...environment, timeOfDay: t })}
                  >
                    <Icon size={12} /> {label}
                  </button>
                ))}
              </div>
              <div className="pcg-segmented-row">
                {(
                  [
                    ['summer', 'Summer', Sun],
                    ['winter', 'Winter', Snowflake],
                  ] as [SeasonType, string, React.FC<{ size?: number }>][]
                ).map(([s, label, Icon]) => (
                  <button
                    key={s}
                    type="button"
                    className={`pcg-seg-btn ${environment.season === s ? 'is-active' : ''}`}
                    onClick={() => onChangeEnvironment({ ...environment, season: s })}
                  >
                    <Icon size={12} /> {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {studioTab === 'presets' && (
        <div className="pcg-section-block" data-testid="custom-presets-panel">
          <div className="pcg-field-label">Save Current Squad, Kit &amp; Ball Loadout</div>
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              type="text"
              className="pcg-input"
              maxLength={20}
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              placeholder="e.g. Royal Night XI"
              data-testid="input-preset-name"
            />
            <button
              type="button"
              className="pcg-btn pcg-btn-gold"
              onClick={() => {
                const clean = presetName.trim() || `${roster.teamName} Kit`;
                onSavePreset(clean);
                setPresetName('');
              }}
              data-testid="btn-save-preset"
            >
              <BookmarkPlus size={13} /> SAVE
            </button>
          </div>

          <div className="pcg-roster-list" style={{ marginTop: 12 }}>
            {presets.length === 0 ? (
              <div style={{ fontSize: 11, color: '#9BA3B4', padding: '10px 2px' }}>
                No saved loadouts yet. Customize your club kits and match ball, then save presets here for 1-click swapping.
              </div>
            ) : (
              presets.map((p) => {
                const lead = p.roster.shooters[0];
                return (
                  <div key={p.presetId} className="pcg-roster-row" data-testid={`preset-row-${p.presetId}`}>
                    <button
                      type="button"
                      className="pcg-roster-select"
                      onClick={() => onLoadPreset(p)}
                      data-testid="btn-load-preset"
                    >
                      <span
                        className="pcg-lb-kit-swatch is-sm"
                        style={{
                          background: `linear-gradient(135deg, ${lead?.shirtHex ?? '#1C2845'} 55%, ${lead?.shirtSecondaryHex ?? '#F5C542'} 55%)`,
                        }}
                      />
                      <span className="pcg-roster-name">{p.name}</span>
                      <span className="pcg-roster-meta pcg-font-mono">
                        {p.roster.teamName} · {p.environment.timeOfDay}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="pcg-icon-btn"
                      onClick={() => onDeletePreset(p.presetId)}
                      title="Delete preset"
                      aria-label={`Delete ${p.name}`}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
