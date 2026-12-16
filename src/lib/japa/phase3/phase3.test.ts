import { describe, expect, it } from 'vitest';
import {
  applyPhase3ActionLocal,
  createInitialIdentityState,
  listCoursesForCity,
  listExamsForCity,
  listJobsForCity,
  listSchoolsForCity,
  PHASE3_COURSES,
  PHASE3_IDENTITY_SCHEMA,
  PHASE3_JOBS,
  PHASE3_MIN_ADULT_AGE,
  type Phase3ActionRequest,
} from './index';

function makeReq(
  overrides: Partial<Phase3ActionRequest> &
    Pick<Phase3ActionRequest, 'actionType' | 'expectedRevision'>,
): Phase3ActionRequest {
  return {
    schema: PHASE3_IDENTITY_SCHEMA,
    idempotencyKey: `key_${overrides.actionType}_${overrides.expectedRevision}_${Math.random()}`,
    clientAtIso: '2026-12-15T12:00:00.000Z',
    cityId: 'lagos',
    districtId: 'lagos_vi_waterfront',
    characterId: 'char_test_01',
    ...overrides,
  };
}

describe('JAPA Phase 3 contracts (Studio 0.6.0)', () => {
  it('enforces adult-only biography and appends timeline', () => {
    const s0 = createInitialIdentityState('char_test_01', 'Adaeze', 'lagos');

    const underage = applyPhase3ActionLocal(
      s0,
      makeReq({
        actionType: 'update_biography',
        expectedRevision: 1,
        biographyPatch: { ageYears: PHASE3_MIN_ADULT_AGE - 1 },
      }),
    );
    expect(underage.ok).toBe(false);
    expect(underage.rejectCode).toBe('underage');
    expect(underage.state.revision).toBe(1);

    const valid = applyPhase3ActionLocal(
      s0,
      makeReq({
        actionType: 'update_biography',
        expectedRevision: 1,
        biographyPatch: {
          preferredName: 'Adaeze Balogun',
          ageYears: 29,
          languages: ['English', 'Yoruba'],
          shortBio: 'Building logistics operations on Victoria Island.',
        },
      }),
    );
    expect(valid.ok).toBe(true);
    expect(valid.state.revision).toBe(2);
    expect(valid.state.biography.preferredName).toBe('Adaeze Balogun');
    expect(valid.state.biography.ageYears).toBe(29);
    expect(valid.state.timeline.length).toBe(s0.timeline.length + 1);
  });

  it('runs enroll → study → exam → credential with city scope', () => {
    let state = createInitialIdentityState('char_test_01', 'Adaeze', 'lagos');

    const wrongCity = applyPhase3ActionLocal(
      state,
      makeReq({
        actionType: 'enroll_course',
        expectedRevision: state.revision,
        courseId: 'course.london.shoreditch_creative',
      }),
    );
    expect(wrongCity.ok).toBe(false);
    expect(wrongCity.rejectCode).toBe('wrong_city');

    const enroll = applyPhase3ActionLocal(
      state,
      makeReq({
        actionType: 'enroll_course',
        expectedRevision: state.revision,
        courseId: 'course.lagos.vi_commerce_ops',
      }),
    );
    expect(enroll.ok).toBe(true);
    state = enroll.state;
    expect(state.education.stage).toBe('enrolled');

    const earlyExam = applyPhase3ActionLocal(
      state,
      makeReq({
        actionType: 'sit_exam',
        expectedRevision: state.revision,
        examId: 'exam.lagos.vi_commerce_ops',
      }),
    );
    expect(earlyExam.ok).toBe(false);
    expect(earlyExam.rejectCode).toBe('exam_locked');

    for (let i = 0; i < 3; i++) {
      const study = applyPhase3ActionLocal(
        state,
        makeReq({
          actionType: 'study_session',
          expectedRevision: state.revision,
        }),
      );
      expect(study.ok).toBe(true);
      state = study.state;
    }
    expect(state.education.courseProgress).toBe(100);
    expect(state.education.stage).toBe('exam_ready');

    const passed = applyPhase3ActionLocal(
      state,
      makeReq({
        actionType: 'sit_exam',
        expectedRevision: state.revision,
        examId: 'exam.lagos.vi_commerce_ops',
      }),
    );
    expect(passed.ok).toBe(true);
    state = passed.state;
    expect(state.education.stage).toBe('credentialed');
    expect(state.education.earnedCredentialIds).toContain('cred.lagos.commerce_ops');
    expect(state.education.activeCourseId).toBeNull();
  });

  it('runs apply → accept → work_shift cooldown → resign with revision/idempotency', () => {
    let state = createInitialIdentityState('char_test_01', 'Adaeze', 'lagos');

    const blocked = applyPhase3ActionLocal(
      state,
      makeReq({
        actionType: 'apply_job',
        expectedRevision: state.revision,
        jobId: 'job.lagos.vi_ops_analyst',
      }),
    );
    expect(blocked.ok).toBe(false);
    expect(blocked.rejectCode).toBe('requirements_unmet');

    const applyKey = 'fixed_apply_key_001';
    const applied = applyPhase3ActionLocal(
      state,
      makeReq({
        idempotencyKey: applyKey,
        actionType: 'apply_job',
        expectedRevision: state.revision,
        jobId: 'job.lagos.kola_roaster',
      }),
    );
    expect(applied.ok).toBe(true);
    state = applied.state;

    const replay = applyPhase3ActionLocal(
      state,
      makeReq({
        idempotencyKey: applyKey,
        actionType: 'apply_job',
        expectedRevision: state.revision,
        jobId: 'job.lagos.kola_roaster',
      }),
    );
    expect(replay.ok).toBe(false);
    expect(replay.rejectCode).toBe('idempotency_replay');

    const stale = applyPhase3ActionLocal(
      state,
      makeReq({
        actionType: 'accept_job',
        expectedRevision: 1,
        jobId: 'job.lagos.kola_roaster',
      }),
    );
    expect(stale.ok).toBe(false);
    expect(stale.rejectCode).toBe('revision_conflict');

    const accepted = applyPhase3ActionLocal(
      state,
      makeReq({
        actionType: 'accept_job',
        expectedRevision: state.revision,
        jobId: 'job.lagos.kola_roaster',
      }),
    );
    expect(accepted.ok).toBe(true);
    state = accepted.state;
    expect(state.employment.status).toBe('employed');
    expect(state.employment.activeJobId).toBe('job.lagos.kola_roaster');

    const shift1 = applyPhase3ActionLocal(
      state,
      makeReq({
        actionType: 'work_shift',
        expectedRevision: state.revision,
        clientAtIso: '2026-12-15T12:10:00.000Z',
      }),
    );
    expect(shift1.ok).toBe(true);
    state = shift1.state;
    expect(state.employment.shiftsCompleted).toBe(1);
    expect(state.employment.careerStanding).toBe(26);

    const tooSoon = applyPhase3ActionLocal(
      state,
      makeReq({
        actionType: 'work_shift',
        expectedRevision: state.revision,
        clientAtIso: '2026-12-15T12:10:30.000Z',
      }),
    );
    expect(tooSoon.ok).toBe(false);
    expect(tooSoon.rejectCode).toBe('cooldown');

    const shift2 = applyPhase3ActionLocal(
      state,
      makeReq({
        actionType: 'work_shift',
        expectedRevision: state.revision,
        clientAtIso: '2026-12-15T12:11:05.000Z',
      }),
    );
    expect(shift2.ok).toBe(true);
    state = shift2.state;
    expect(state.employment.shiftsCompleted).toBe(2);

    const resigned = applyPhase3ActionLocal(
      state,
      makeReq({
        actionType: 'resign_job',
        expectedRevision: state.revision,
        clientAtIso: '2026-12-15T12:15:00.000Z',
      }),
    );
    expect(resigned.ok).toBe(true);
    expect(resigned.state.employment.status).toBe('unemployed');
    expect(resigned.state.employment.activeJobId).toBeNull();
  });

  it('seeds city catalogues without currency fields', () => {
    for (const city of ['lagos', 'london', 'atlanta'] as const) {
      expect(listSchoolsForCity(city).length).toBeGreaterThanOrEqual(2);
      expect(listCoursesForCity(city).length).toBeGreaterThanOrEqual(2);
      expect(listExamsForCity(city).length).toBeGreaterThanOrEqual(2);
      expect(listJobsForCity(city).length).toBeGreaterThanOrEqual(4);
    }
    const serialized = JSON.stringify({ PHASE3_COURSES, PHASE3_JOBS });
    expect(/\b(salary|wage|tuition|price|fee|coin|wallet|payout)\b/i.test(serialized)).toBe(false);
  });
});
