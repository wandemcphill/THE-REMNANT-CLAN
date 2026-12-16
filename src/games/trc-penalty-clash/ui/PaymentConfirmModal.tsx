/**
 * TRC ARENA — PENALTY CLASH
 * Explicit TRC Coin Payment Confirmation Modal
 * Displays purpose, authoritative central price, current balance, post-payment balance,
 * clearly labelled Development Test Adapter notice, and insufficient balance protection.
 */

import React from 'react';
import { AlertTriangle, Coins, ShieldCheck, X } from 'lucide-react';

export interface PendingPaymentConfirmation {
  idempotencyKey: string;
  category: 'private_room' | 'tournament_creation' | 'career_access';
  title: string;
  description: string;
  amount: number;
  onConfirm: () => void;
}

interface PaymentConfirmModalProps {
  pending: PendingPaymentConfirmation | null;
  currentBalance: number;
  adapterLabel: string;
  isDevelopmentAdapter: boolean;
  errorText?: string | null;
  onCancel: () => void;
}

export const PaymentConfirmModal: React.FC<PaymentConfirmModalProps> = ({
  pending,
  currentBalance,
  adapterLabel,
  isDevelopmentAdapter,
  errorText,
  onCancel,
}) => {
  if (!pending) return null;

  const balanceAfter = currentBalance - pending.amount;
  const insufficient = balanceAfter < 0;

  return (
    <div className="pcg-modal-backdrop pcg-interactive" role="dialog" aria-modal="true" data-testid="payment-confirm-modal">
      <div className="pcg-modal-card">
        <div className="pcg-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Coins size={18} style={{ color: '#F5C542' }} />
            <h3 className="pcg-font-display" style={{ margin: 0, fontSize: 16, letterSpacing: '0.06em' }}>
              CONFIRM TRC COIN PAYMENT
            </h3>
          </div>
          <button type="button" className="pcg-icon-btn" onClick={onCancel} aria-label="Close payment modal">
            <X size={16} />
          </button>
        </div>

        <div className="pcg-modal-body">
          <div style={{ fontSize: 14, fontWeight: 600, color: '#F4F6FA', marginBottom: 4 }}>
            {pending.title}
          </div>
          <div style={{ fontSize: 12, color: '#9BA3B4', lineHeight: 1.45, marginBottom: 14 }}>
            {pending.description}
          </div>

          <div className="pcg-ledger-box pcg-font-mono">
            <div className="pcg-ledger-row">
              <span>Authoritative Fee</span>
              <strong style={{ color: '#F5C542' }}>{pending.amount} TRC Coin</strong>
            </div>
            <div className="pcg-ledger-row">
              <span>Current Balance</span>
              <span>{currentBalance} TRC Coin</span>
            </div>
            <div className="pcg-ledger-row is-total">
              <span>Balance After Payment</span>
              <strong style={{ color: insufficient ? '#FF4D2E' : '#2CEAA3' }}>
                {insufficient ? 'Insufficient Funds' : `${balanceAfter} TRC Coin`}
              </strong>
            </div>
          </div>

          {insufficient && (
            <div className="pcg-inline-alert is-error" data-testid="payment-insufficient-error">
              <AlertTriangle size={14} />
              <span>
                You need {pending.amount - currentBalance} more TRC Coin to complete this action.
              </span>
            </div>
          )}

          {errorText && (
            <div className="pcg-inline-alert is-error">
              <AlertTriangle size={14} />
              <span>{errorText}</span>
            </div>
          )}

          {isDevelopmentAdapter && (
            <div className="pcg-adapter-note">
              <ShieldCheck size={13} style={{ color: '#9BA3B4', flexShrink: 0 }} />
              <span>{adapterLabel}. Production TRC integration swaps in live TRC Coin wallet settlement.</span>
            </div>
          )}
        </div>

        <div className="pcg-modal-footer">
          <button type="button" className="pcg-btn" onClick={onCancel} data-testid="btn-payment-cancel">
            CANCEL
          </button>
          <button
            type="button"
            className="pcg-btn pcg-btn-gold"
            disabled={insufficient}
            onClick={pending.onConfirm}
            data-testid="btn-payment-confirm"
          >
            <Coins size={13} />
            PAY {pending.amount} TRC COIN
          </button>
        </div>
      </div>
    </div>
  );
};
