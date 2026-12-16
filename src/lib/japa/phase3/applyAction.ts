import {
  getCourse,
  getCredential,
  getExam,
  getJob,
  getSchool,
} from './catalogues';
import {
  CareerSkillKey,
  CareerSkillMap,
  IdentityState,
  PHASE3_IDENTITY_SCHEMA,
  PHASE3_MIN_ADULT_AGE,
  PHASE3_WORK_SHIFT_COOLDOWN_SECONDS,
  Phase3ActionRejectCode,
  Phase3ActionRequest,
  Phase3ActionResult,
  TimelineEvent,
  TimelineEventCategory,
} from './types';

function clampStat(v: number): number {
  return Math.max(0, Math.min(100, Math.round(v)));
}

function applySkillGains(
  skills: CareerSkillMap,
  gains: Partial<Record<CareerSkillKey, number>>,
): CareerSkillMap {
  const next: CareerSkillMap = { ...skills };
  for (const [key, delta] of Object.entries(gains) as [CareerSkillKey, number | undefined][]) {
    if (typeof delta === 'number' && delta !== 0) {
      next[key] = clampStat((next[key] ?? 0) + delta);
    }
  }
  return next;
}

function checkSkillGates(
  skills: CareerSkillMap,
  minSkills: Partial<Record<CareerSkillKey, number>>,
): CareerSkillKey[] {
  const missing: CareerSkillKey[] = [];
  for (const [key, reqVal] of Object.entries(minSkills) as [CareerSkillKey, number | undefined][]) {
    if (typeof reqVal === 'number' && (skills[key] ?? 0) < reqVal) {
      missing.push(key);
    }
  }
  return missing;
}

function reject(
  state: IdentityState,
  rejectCode: Phase3ActionRejectCode,
  message: string,
): Phase3ActionResult {
  return {
    ok: false,
    state,
    rejectCode,
    message,
    authorityMode: 'local_predictive',
  };
}

function makeTimelineEvent(
  req: Phase3ActionRequest,
  revision: number,
  category: TimelineEventCategory,
  title: string,
  detail: string,
): TimelineEvent {
  return {
    eventId: `p3_evt_${revision}_${req.actionType}_${req.idempotencyKey.slice(-6)}`,
    atIso: req.clientAtIso,
    cityId: req.cityId,
    category,
    title,
    detail,
  };
}

/**
 * Pure reference implementer for Phase 3 (`japa.phase3.identity.v1`).
 * Used by `LocalPredictivePhase3HostPort` until TRC's authoritative
 * `/api/japa/identity/action` endpoint is wired in.
 */
export function applyPhase3ActionLocal(
  current: IdentityState,
  req: Phase3ActionRequest,
): Phase3ActionResult {
  if (
    !req ||
    req.schema !== PHASE3_IDENTITY_SCHEMA ||
    !req.idempotencyKey ||
    !req.clientAtIso
  ) {
    return reject(current, 'invalid_request', 'Invalid Phase 3 action payload.');
  }

  // Idempotency replay protection
  if (current.recentIdempotencyKeys?.includes(req.idempotencyKey)) {
    return reject(current, 'idempotency_replay', 'Action already recorded.');
  }

  // Optimistic concurrency revision check
  if (req.expectedRevision !== current.revision) {
    return reject(
      current,
      'revision_conflict',
      `State revision mismatch (expected ${req.expectedRevision}, current ${current.revision}).`,
    );
  }

  const nextRevision = current.revision + 1;
  const nextKeys = [...(current.recentIdempotencyKeys ?? []), req.idempotencyKey].slice(-32);

  const commit = (
    partial: Partial<IdentityState>,
    message: string,
    timelineEvent?: TimelineEvent,
  ): Phase3ActionResult => {
    const nextTimeline = timelineEvent
      ? [...current.timeline, timelineEvent]
      : current.timeline;
    const nextState: IdentityState = {
      ...current,
      ...partial,
      cityId: req.cityId,
      revision: nextRevision,
      lastTickAtIso: req.clientAtIso,
      timeline: nextTimeline,
      recentIdempotencyKeys: nextKeys,
    };
    return {
      ok: true,
      state: nextState,
      appliedAction: req.actionType,
      message,
      timelineEvent,
      authorityMode: 'local_predictive',
    };
  };

  switch (req.actionType) {
    case 'tick': {
      return commit({}, 'Identity clock synced.');
    }

    case 'update_biography': {
      const patch = req.biographyPatch;
      if (!patch) {
        return reject(current, 'invalid_request', 'Missing biography update fields.');
      }
      if (
        typeof patch.ageYears === 'number' &&
        (!Number.isFinite(patch.ageYears) || patch.ageYears < PHASE3_MIN_ADULT_AGE)
      ) {
        return reject(
          current,
          'underage',
          `Character age must be ${PHASE3_MIN_ADULT_AGE} or older.`,
        );
      }
      const preferredName =
        typeof patch.preferredName === 'string'
          ? patch.preferredName.trim().slice(0, 48)
          : current.biography.preferredName;
      if (!preferredName) {
        return reject(current, 'invalid_request', 'Preferred name cannot be empty.');
      }
      const nextBio = {
        ...current.biography,
        preferredName,
        ageYears:
          typeof patch.ageYears === 'number'
            ? Math.min(99, Math.floor(patch.ageYears))
            : current.biography.ageYears,
        languages: Array.isArray(patch.languages)
          ? patch.languages
              .map((l) => l.trim())
              .filter(Boolean)
              .slice(0, 6)
          : current.biography.languages,
        araAppearancePreset:
          typeof patch.araAppearancePreset === 'string' && patch.araAppearancePreset.trim()
            ? patch.araAppearancePreset.trim()
            : current.biography.araAppearancePreset,
        shortBio:
          typeof patch.shortBio === 'string'
            ? patch.shortBio.trim().slice(0, 220)
            : current.biography.shortBio,
      };
      const evt = makeTimelineEvent(
        req,
        nextRevision,
        'biography',
        'Updated personal profile',
        `${nextBio.preferredName} (${nextBio.ageYears}) updated biography details.`,
      );
      return commit({ biography: nextBio }, 'Biography saved.', evt);
    }

    case 'enroll_course': {
      if (!req.courseId) {
        return reject(current, 'unknown_course', 'Please choose a course to enroll in.');
      }
      const course = getCourse(req.courseId);
      if (!course) {
        return reject(current, 'unknown_course', 'Selected course was not found.');
      }
      const school = getSchool(course.schoolId);
      if (!school) {
        return reject(current, 'unknown_school', 'Issuing school was not found.');
      }
      if (course.cityScope !== 'global' && course.cityScope !== req.cityId) {
        return reject(
          current,
          'wrong_city',
          `${course.name} is offered in ${course.cityScope.toUpperCase()}.`,
        );
      }
      if (current.education.activeCourseId) {
        return reject(
          current,
          'already_enrolled',
          'Finish your active course before enrolling in another.',
        );
      }
      const nextEducation = {
        ...current.education,
        stage: 'enrolled' as const,
        activeSchoolId: school.schoolId,
        activeCourseId: course.courseId,
        courseProgress: 0,
      };
      const evt = makeTimelineEvent(
        req,
        nextRevision,
        'education',
        `Enrolled in ${course.name}`,
        `Joined ${school.name}.`,
      );
      return commit(
        { education: nextEducation },
        `Enrolled in ${course.name} at ${school.name}.`,
        evt,
      );
    }

    case 'study_session': {
      if (!current.education.activeCourseId) {
        return reject(
          current,
          'not_enrolled',
          'Enroll in a course at the campus board before starting a study session.',
        );
      }
      const course = getCourse(current.education.activeCourseId);
      if (!course) {
        return reject(current, 'unknown_course', 'Active course record could not be found.');
      }
      const nextProgress = Math.min(100, current.education.courseProgress + course.progressPerSession);
      const nextSkills = applySkillGains(current.skills, course.sessionSkillGains);
      const nextStage = nextProgress >= 100 ? ('exam_ready' as const) : ('enrolled' as const);
      const nextEducation = {
        ...current.education,
        stage: nextStage,
        courseProgress: nextProgress,
        studySessionsCompleted: current.education.studySessionsCompleted + 1,
        lastStudyAtIso: req.clientAtIso,
      };
      const evt = makeTimelineEvent(
        req,
        nextRevision,
        'education',
        `Studied ${course.name}`,
        nextProgress >= 100
          ? `Coursework complete (100%) — ready to sit the certification exam.`
          : `Course progress reached ${nextProgress}%.`,
      );
      return commit(
        { education: nextEducation, skills: nextSkills },
        nextProgress >= 100
          ? `Study complete · ${course.name} at 100% — Ready for exam!`
          : `Study session complete · ${course.name} at ${nextProgress}%`,
        evt,
      );
    }

    case 'sit_exam': {
      if (!req.examId) {
        return reject(current, 'unknown_exam', 'Select an exam to sit.');
      }
      const exam = getExam(req.examId);
      if (!exam) {
        return reject(current, 'unknown_exam', 'Exam not found in catalogue.');
      }
      if (exam.cityScope !== 'global' && exam.cityScope !== req.cityId) {
        return reject(
          current,
          'wrong_city',
          `${exam.name} must be taken in ${exam.cityScope.toUpperCase()}.`,
        );
      }
      const enrolledInCourse = current.education.activeCourseId === exam.courseId;
      if (!enrolledInCourse || current.education.courseProgress < exam.minCourseProgress) {
        return reject(
          current,
          'exam_locked',
          `Reach ${exam.minCourseProgress}% coursework progress before sitting ${exam.name}.`,
        );
      }
      const missingSkills = checkSkillGates(current.skills, exam.minSkills);
      if (missingSkills.length > 0) {
        return reject(
          current,
          'requirements_unmet',
          `Build ${missingSkills.join(', ')} skills further before taking this exam.`,
        );
      }

      const credential = getCredential(exam.awardsCredentialId);
      const earnedCredentialIds = current.education.earnedCredentialIds.includes(
        exam.awardsCredentialId,
      )
        ? current.education.earnedCredentialIds
        : [...current.education.earnedCredentialIds, exam.awardsCredentialId];
      const completedCourseIds = current.education.completedCourseIds.includes(exam.courseId)
        ? current.education.completedCourseIds
        : [...current.education.completedCourseIds, exam.courseId];

      const nextEducation = {
        ...current.education,
        stage: 'credentialed' as const,
        activeSchoolId: null,
        activeCourseId: null,
        courseProgress: 0,
        completedCourseIds,
        earnedCredentialIds,
      };
      const credName = credential?.name ?? exam.awardsCredentialId;
      const evt = makeTimelineEvent(
        req,
        nextRevision,
        'credential',
        `Earned ${credName}`,
        `Passed ${exam.name} (${credential?.issuerName ?? 'Accredited Board'}).`,
      );
      return commit(
        { education: nextEducation },
        `Exam passed · Earned ${credName}!`,
        evt,
      );
    }

    case 'apply_job': {
      if (!req.jobId) {
        return reject(current, 'unknown_job', 'Select a role to apply for.');
      }
      const job = getJob(req.jobId);
      if (!job) {
        return reject(current, 'unknown_job', 'Selected job was not found.');
      }
      if (job.cityScope !== 'global' && job.cityScope !== req.cityId) {
        return reject(
          current,
          'wrong_city',
          `${job.title} is hiring in ${job.cityScope.toUpperCase()}.`,
        );
      }
      if (current.employment.status === 'employed') {
        return reject(
          current,
          'already_employed',
          'Resign from your current role before applying for another position.',
        );
      }
      const missingCreds = job.requiredCredentialIds.filter(
        (cid) => !current.education.earnedCredentialIds.includes(cid),
      );
      const missingSkills = checkSkillGates(current.skills, job.minSkills);
      if (missingCreds.length > 0 || missingSkills.length > 0) {
        const parts: string[] = [];
        if (missingCreds.length > 0) {
          parts.push(
            `credential: ${missingCreds.map((c) => getCredential(c)?.name ?? c).join(', ')}`,
          );
        }
        if (missingSkills.length > 0) {
          parts.push(`skills: ${missingSkills.join(', ')}`);
        }
        return reject(
          current,
          'requirements_unmet',
          `Requires ${parts.join(' & ')}.`,
        );
      }

      const pending = current.employment.pendingApplicationJobIds.includes(job.jobId)
        ? current.employment.pendingApplicationJobIds
        : [...current.employment.pendingApplicationJobIds, job.jobId];
      const nextEmployment = {
        ...current.employment,
        status: 'seeking' as const,
        pendingApplicationJobIds: pending,
      };
      const evt = makeTimelineEvent(
        req,
        nextRevision,
        'career',
        `Applied: ${job.title}`,
        `Submitted application to ${job.employerName}. Offer ready to accept.`,
      );
      return commit(
        { employment: nextEmployment },
        `Application reviewed by ${job.employerName} — offer ready to accept!`,
        evt,
      );
    }

    case 'accept_job': {
      if (!req.jobId) {
        return reject(current, 'unknown_job', 'Select an offer to accept.');
      }
      const job = getJob(req.jobId);
      if (!job) {
        return reject(current, 'unknown_job', 'Selected job was not found.');
      }
      if (job.cityScope !== 'global' && job.cityScope !== req.cityId) {
        return reject(
          current,
          'wrong_city',
          `${job.title} is based in ${job.cityScope.toUpperCase()}.`,
        );
      }
      if (current.employment.status === 'employed') {
        return reject(
          current,
          'already_employed',
          'You are already employed. Resign first to switch roles.',
        );
      }
      const missingCreds = job.requiredCredentialIds.filter(
        (cid) => !current.education.earnedCredentialIds.includes(cid),
      );
      const missingSkills = checkSkillGates(current.skills, job.minSkills);
      if (missingCreds.length > 0 || missingSkills.length > 0) {
        return reject(
          current,
          'requirements_unmet',
          'You do not yet meet the credentials or skills for this role.',
        );
      }

      const nextEmployment = {
        ...current.employment,
        status: 'employed' as const,
        activeJobId: job.jobId,
        activeJobTitle: job.title,
        activeEmployerName: job.employerName,
        activeCityId: req.cityId,
        pendingApplicationJobIds: current.employment.pendingApplicationJobIds.filter(
          (id) => id !== job.jobId,
        ),
      };
      const evt = makeTimelineEvent(
        req,
        nextRevision,
        'career',
        `Hired as ${job.title}`,
        `Joined ${job.employerName}.`,
      );
      return commit(
        { employment: nextEmployment },
        `Hired as ${job.title} at ${job.employerName}!`,
        evt,
      );
    }

    case 'resign_job': {
      if (current.employment.status !== 'employed' || !current.employment.activeJobId) {
        return reject(current, 'not_employed', 'You are not currently employed.');
      }
      const prevTitle = current.employment.activeJobTitle ?? 'previous role';
      const prevEmployer = current.employment.activeEmployerName ?? 'employer';
      const nextEmployment = {
        ...current.employment,
        status: 'unemployed' as const,
        activeJobId: null,
        activeJobTitle: null,
        activeEmployerName: null,
        activeCityId: null,
      };
      const evt = makeTimelineEvent(
        req,
        nextRevision,
        'career',
        `Resigned from ${prevTitle}`,
        `Stepped down from ${prevEmployer}.`,
      );
      return commit(
        { employment: nextEmployment },
        `Resigned from ${prevTitle} at ${prevEmployer}.`,
        evt,
      );
    }

    case 'work_shift': {
      if (current.employment.status !== 'employed' || !current.employment.activeJobId) {
        return reject(
          current,
          'not_employed',
          'Accept a job offer before working a shift.',
        );
      }
      const job = getJob(current.employment.activeJobId);
      if (!job) {
        return reject(current, 'unknown_job', 'Active role definition could not be found.');
      }
      if (job.cityScope !== 'global' && job.cityScope !== req.cityId) {
        return reject(
          current,
          'wrong_city',
          `Your ${job.title} shifts take place in ${job.cityScope.toUpperCase()}.`,
        );
      }
      if (current.employment.lastShiftAtIso) {
        const prevMs = Date.parse(current.employment.lastShiftAtIso);
        const nowMs = Date.parse(req.clientAtIso);
        if (Number.isFinite(prevMs) && Number.isFinite(nowMs)) {
          const elapsedSec = (nowMs - prevMs) / 1000;
          if (elapsedSec >= 0 && elapsedSec < PHASE3_WORK_SHIFT_COOLDOWN_SECONDS) {
            const remaining = Math.ceil(PHASE3_WORK_SHIFT_COOLDOWN_SECONDS - elapsedSec);
            return reject(
              current,
              'cooldown',
              `Shift break active — next shift ready in ${remaining}s.`,
            );
          }
        }
      }

      const nextStanding = clampStat(current.employment.careerStanding + job.shiftStandingGain);
      const nextSkills = applySkillGains(current.skills, job.shiftSkillGains);
      const nextEmployment = {
        ...current.employment,
        careerStanding: nextStanding,
        shiftsCompleted: current.employment.shiftsCompleted + 1,
        lastShiftAtIso: req.clientAtIso,
      };
      const evt = makeTimelineEvent(
        req,
        nextRevision,
        'shift',
        `Completed shift: ${job.title}`,
        `${job.employerName} · Career standing ${nextStanding}/100.`,
      );
      return commit(
        { employment: nextEmployment, skills: nextSkills },
        `Shift complete at ${job.employerName} · Standing ${nextStanding}/100`,
        evt,
      );
    }

    default:
      return reject(current, 'invalid_request', 'Unsupported Phase 3 action.');
  }
}
