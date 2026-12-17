export type SpinMode = 'official' | 'mock-demo' | 'warmup';

export type WheelState = 'idle' | 'spinning' | 'celebrating';

export interface SliceColorTheme {
  name: string;
  innerHex: string;
  midHex: string;
  outerHex: string;
  accentHex: string;
  textHex: string;
}

export interface WheelSlice {
  index: number;
  label: string;
  shortCode: string;
  theme: SliceColorTheme;
}

export interface WinnerDetailItem {
  label: string;
  value: string;
}

export interface WinnerMetadata {
  name: string;
  subtitle?: string;
  avatarText?: string;
  avatarUrl?: string;
  avatarAccent?: string;
  details?: WinnerDetailItem[];
}

export interface SpinOptions {
  /**
   * Explicitly distinguishes official server draws from mock/warm-up demonstrations.
   * Mock draws must never be labeled as 'official'.
   */
  mode?: SpinMode;
  /** Winner card metadata supplied externally by the host/server. */
  winner?: WinnerMetadata;
  /** Number of full clockwise rotations before landing (default: 7). */
  rotations?: number;
  /** Total spin duration in seconds (default: 7.2). */
  durationSeconds?: number;
  /**
   * Deterministic normalized offset inside the target slice in [-0.32, +0.32].
   * Defaults to 0 (dead center of the target slice). Never randomized.
   */
  sliceOffsetRatio?: number;
}

export interface SpinResult {
  targetIndex: number;
  landedIndex: number;
  mode: SpinMode;
  winner: WinnerMetadata;
  finalAngleRadians: number;
}

export interface BroadcastSettings {
  muted: boolean;
  reducedMotion: boolean;
  lowData: boolean;
}

export interface TRCBroadcastWheelAPI {
  /**
   * Deterministically spins the wheel to land inside `targetIndex` (0..23).
   * Validates `targetIndex` strictly and throws a RangeError on invalid input.
   */
  spinToSliceIndex(targetIndex: number, options?: SpinOptions): Promise<SpinResult>;
  /** Triggers the fixed Mock Server Draw demonstration (Winner #3, never labeled official). */
  triggerMockServerDraw(): Promise<SpinResult>;
  /** Triggers the next deterministic Warm-Up Entertainment Spin. */
  triggerWarmUpSpin(): Promise<SpinResult>;
  /** Replays the most recent deterministic spin with the same index and metadata. */
  replayLastSpin(): Promise<SpinResult | null>;
  /** Dismisses the winner celebration card and returns to idle state. */
  dismissCelebration(): void;
  /** Updates runtime accessibility and performance settings. */
  setSettings(partial: Partial<BroadcastSettings>): void;
  /** Returns current read-only wheel telemetry and settings. */
  getStatus(): {
    state: WheelState;
    mode: SpinMode;
    currentPointerIndex: number;
    targetIndex: number | null;
    angleRadians: number;
    angularVelocity: number;
    settings: BroadcastSettings;
  };
}
