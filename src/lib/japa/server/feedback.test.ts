import { describe, expect, it, vi } from 'vitest';
import { recordFeedbackReport, sanitizeFeedback } from './feedback';

describe('JAPA feedback reports', () => {
  it('accepts only known categories and 4+ character summaries', () => {
    expect(sanitizeFeedback({ category: 'bug', summary: '  The   door sticks ' })).toEqual({
      category: 'bug',
      summary: 'The door sticks',
    });
    expect(sanitizeFeedback({ category: 'hack', summary: 'long enough' })).toBeNull();
    expect(sanitizeFeedback({ category: 'bug', summary: 'abc' })).toBeNull();
    expect(sanitizeFeedback(null)).toBeNull();
  });

  it('truncates to 240 characters like the game does', () => {
    const result = sanitizeFeedback({ category: 'bug', summary: 'a'.repeat(900) });
    expect(result?.summary).toHaveLength(240);
  });

  it('upserts idempotently into the staff inbox', async () => {
    const upsert = vi.fn().mockResolvedValue({ error: null });
    const svc = { from: vi.fn().mockReturnValue({ upsert }) };
    await recordFeedbackReport(svc as never, {
      playerId: 'p1',
      characterId: 'c1',
      idempotencyKey: 'key_1',
      cityId: 'lagos',
      feedbackPayload: { category: 'accessibility', summary: 'Text is small' },
    });
    expect(svc.from).toHaveBeenCalledWith('japa_feedback_reports');
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({ player_id: 'p1', idempotency_key: 'key_1', category: 'accessibility' }),
      { onConflict: 'player_id,idempotency_key', ignoreDuplicates: true },
    );
  });

  it('writes nothing for invalid payloads', async () => {
    const upsert = vi.fn();
    const svc = { from: vi.fn().mockReturnValue({ upsert }) };
    await recordFeedbackReport(svc as never, {
      playerId: 'p1',
      characterId: 'c1',
      idempotencyKey: 'k',
      cityId: 'lagos',
      feedbackPayload: { category: 'bug', summary: 'x' },
    });
    expect(upsert).not.toHaveBeenCalled();
  });
});