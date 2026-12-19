import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  KeyRound,
  Lock,
  ShieldAlert,
  X,
} from 'lucide-react';
import type {
  RoomCodeVerificationResult,
  TournamentPublicSummary,
} from '../types';

interface RoomCodeModalProps {
  tournament: TournamentPublicSummary;
  onVerifyAndJoin: (code: string) => Promise<{
    success: boolean;
    error?: string;
    verification?: RoomCodeVerificationResult;
  }>;
  onSpectateInstead?: () => void;
  onClose: () => void;
}

export const RoomCodeModal: React.FC<RoomCodeModalProps> = ({
  tournament,
  onVerifyAndJoin,
  onSpectateInstead,
  onClose,
}) => {
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [statusTone, setStatusTone] = useState<'error' | 'success' | 'locked' | null>(
    null
  );
  const [cooldownSec, setCooldownSec] = useState(0);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const id = window.setInterval(() => {
      setCooldownSec((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldownSec]);

  const handleDigitChange = (raw: string) => {
    // Strictly numeric, preserving leading zeros (e.g. "042819"), max 6 digits
    const digitsOnly = raw.replace(/\D/g, '').slice(0, 6);
    setCode(digitsOnly);
    if (statusTone === 'error') {
      setStatusMessage(null);
      setStatusTone(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || cooldownSec > 0) return;

    if (code.length !== 6) {
      setStatusTone('error');
      setStatusMessage(
        'Enter all 6 numeric digits (leading zeros are supported, e.g. 042819).'
      );
      return;
    }

    setSubmitting(true);
    setStatusMessage(null);
    const res = await onVerifyAndJoin(code);
    setSubmitting(false);

    if (res.success) {
      setStatusTone('success');
      setStatusMessage(
        res.verification?.message ?? 'Access code verified! Opening tournament room…'
      );
      window.setTimeout(() => {
        onClose();
      }, 420);
      return;
    }

    if (res.verification?.lockedOut) {
      setStatusTone('locked');
      setCooldownSec(res.verification.retryAfterSeconds || 30);
      setStatusMessage(res.verification.message);
    } else {
      setStatusTone('error');
      setStatusMessage(
        res.verification?.message ??
          res.error ??
          'Invalid 6-digit access code. Please try again.'
      );
    }
  };

  const canWatchWithoutCode =
    tournament.allowSpectators && tournament.allowSpectatorsWithoutCode;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Enter 6-digit room access code"
      data-testid="room-code-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#040714]/88 p-4"
    >
      <div className="trc-panel-strong w-full max-w-md rounded-2xl p-5 sm:p-6 trc-panel-enter">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#F5B731]/60 bg-[#261D0C]">
              <Lock className="w-5 h-5 text-[#F5B731]" aria-hidden="true" />
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#F5B731]">
                Locked Contestant Room
              </div>
              <h2 className="trc-display text-lg font-extrabold text-white leading-snug">
                {tournament.title}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close access code dialog"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700/70 bg-[#0A122E] text-slate-300 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <p className="mt-3 text-xs sm:text-sm text-slate-300 leading-relaxed">
          Enter the organizer’s 6-digit numeric access code to register as a
          contestant. Leading zeros (such as <span className="trc-mono text-white">004821</span>) are preserved.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-3.5">
          <div>
            <label
              htmlFor="trc-room-code-input"
              className="block text-xs font-semibold text-slate-200 mb-1.5"
            >
              6-Digit Room Access Code
            </label>
            <div className="relative">
              <KeyRound
                className="w-4 h-4 text-sky-300 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="trc-room-code-input"
                data-testid="room-code-input"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]*"
                maxLength={6}
                autoFocus
                disabled={submitting || cooldownSec > 0}
                value={code}
                onChange={(e) => handleDigitChange(e.target.value)}
                placeholder="000000"
                className="trc-mono w-full min-h-[52px] rounded-xl border-2 border-slate-700 bg-[#080F26] pl-11 pr-4 text-center text-2xl font-extrabold tracking-[0.42em] text-white placeholder:text-slate-600 focus:border-[#38BDF8] focus:outline-none disabled:opacity-60"
              />
            </div>

            {/* 6-slot visual digit progress indicators */}
            <div className="mt-2 grid grid-cols-6 gap-1.5" aria-hidden="true">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className={`h-1 rounded-full transition-colors ${
                    idx < code.length ? 'bg-[#38BDF8]' : 'bg-slate-800'
                  }`}
                />
              ))}
            </div>
          </div>

          {statusMessage && (
            <div
              role="alert"
              data-testid="room-code-feedback"
              className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium ${
                statusTone === 'success'
                  ? 'border-emerald-500/70 bg-[#0B2D26] text-emerald-200'
                  : statusTone === 'locked'
                    ? 'border-amber-500/70 bg-[#2C1E0C] text-amber-200'
                    : 'border-[#F97360]/70 bg-[#2E111B] text-[#FCA5A5]'
              }`}
            >
              {statusTone === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
              ) : statusTone === 'locked' ? (
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#F97360]" />
              )}
              <span>
                {statusMessage}
                {cooldownSec > 0 ? ` (${cooldownSec}s)` : ''}
              </span>
            </div>
          )}

          <button
            type="submit"
            data-testid="room-code-submit-btn"
            disabled={submitting || cooldownSec > 0}
            className="trc-btn-gold inline-flex w-full items-center justify-center gap-2 min-h-[48px] rounded-xl px-4 text-sm font-extrabold cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed"
          >
            <span>
              {submitting
                ? 'Verifying Code…'
                : cooldownSec > 0
                  ? `Cooldown Active (${cooldownSec}s)`
                  : 'Verify Code & Join Contestant Room'}
            </span>
          </button>
        </form>

        {canWatchWithoutCode && onSpectateInstead && (
          <div className="mt-4 pt-3.5 border-t border-white/10">
            <button
              type="button"
              data-testid="room-code-spectate-btn"
              onClick={() => {
                onClose();
                onSpectateInstead();
              }}
              className="trc-btn-ghost inline-flex w-full items-center justify-center gap-2 min-h-[44px] rounded-xl px-4 text-xs sm:text-sm font-semibold text-sky-300 cursor-pointer"
            >
              <Eye className="w-4 h-4" aria-hidden="true" />
              <span>Watch as Spectator Instead (No Code Needed)</span>
            </button>
          </div>
        )}

        <p className="mt-3 text-[11px] text-slate-400 leading-relaxed">
          Simulated local prototype: room-code verification and rate-limiting run
          in-browser and must be enforced server-side in production TRC.
        </p>
      </div>
    </div>
  );
};
