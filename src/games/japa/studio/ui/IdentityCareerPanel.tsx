import React, { useEffect, useState } from 'react';
import {
  Award,
  BookOpen,
  Briefcase,
  Clock,
  GraduationCap,
  UserCheck,
  X,
} from 'lucide-react';
import { CityId, Phase3HubTab } from '../contracts/types';
import {
  BiographyPatch,
  CAREER_SKILL_KEYS,
  CareerSkillKey,
  getCourse,
  getCredential,
  getSchool,
  IdentityState,
  listCoursesForCity,
  listExamsForCity,
  listJobsForCity,
  PHASE3_MIN_ADULT_AGE,
  Phase3ActionResult,
  WorkplaceVenueKind,
} from '@/lib/japa/phase3';

interface IdentityCareerPanelProps {
  cityId: CityId;
  activeTab: Phase3HubTab;
  identityState: IdentityState;
  onSelectTab: (tab: Phase3HubTab) => void;
  onUpdateBiography: (patch: BiographyPatch) => Promise<Phase3ActionResult | null>;
  onEnrollCourse: (courseId: string) => Promise<Phase3ActionResult | null>;
  onStudySession: () => Promise<Phase3ActionResult | null>;
  onSitExam: (examId: string) => Promise<Phase3ActionResult | null>;
  onApplyJob: (jobId: string) => Promise<Phase3ActionResult | null>;
  onAcceptJob: (jobId: string) => Promise<Phase3ActionResult | null>;
  onResignJob: () => Promise<Phase3ActionResult | null>;
  onWorkShift: () => Promise<Phase3ActionResult | null>;
  onClose: () => void;
}

const SKILL_LABELS: Record<CareerSkillKey, string> = {
  communication: 'Communication',
  numeracy: 'Numeracy',
  digital: 'Digital',
  operations: 'Operations',
  creative: 'Creative',
  leadership: 'Leadership',
  civic: 'Civic',
  trade: 'Trade',
};

const VENUE_LABELS: Record<WorkplaceVenueKind, string> = {
  office_desk: 'Office Workstation',
  studio_desk: 'Studio Workstation',
  cafe_counter: 'Café Counter',
  street_dispatch: 'Street Dispatch Stand',
};

function formatSkillMap(map: Partial<Record<CareerSkillKey, number>>, prefix = '+'): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(map) as [CareerSkillKey, number | undefined][]) {
    if (typeof v !== 'number' || v === 0) continue;
    parts.push(`${SKILL_LABELS[k]} ${prefix}${v}`);
  }
  return parts.join(' · ');
}

export const IdentityCareerPanel: React.FC<IdentityCareerPanelProps> = ({
  cityId,
  activeTab,
  identityState,
  onSelectTab,
  onUpdateBiography,
  onEnrollCourse,
  onStudySession,
  onSitExam,
  onApplyJob,
  onAcceptJob,
  onResignJob,
  onWorkShift,
  onClose,
}) => {
  const { biography, education, employment, skills, timeline } = identityState;

  // Controlled Biography form state
  const [nameInput, setNameInput] = useState(biography.preferredName);
  const [ageInput, setAgeInput] = useState(String(biography.ageYears));
  const [languagesInput, setLanguagesInput] = useState(biography.languages.join(', '));
  const [bioInput, setBioInput] = useState(biography.shortBio);
  const [bioFeedback, setBioFeedback] = useState<string | null>(null);

  useEffect(() => {
    setNameInput(biography.preferredName);
    setAgeInput(String(biography.ageYears));
    setLanguagesInput(biography.languages.join(', '));
    setBioInput(biography.shortBio);
  }, [biography]);

  const courses = listCoursesForCity(cityId).sort(
    (a, b) => (a.cityScope === cityId ? -1 : 0) - (b.cityScope === cityId ? -1 : 0),
  );
  const exams = listExamsForCity(cityId).sort(
    (a, b) => (a.cityScope === cityId ? -1 : 0) - (b.cityScope === cityId ? -1 : 0),
  );
  const jobs = listJobsForCity(cityId).sort(
    (a, b) => (a.cityScope === cityId ? -1 : 0) - (b.cityScope === cityId ? -1 : 0),
  );

  const activeCourse = education.activeCourseId
    ? getCourse(education.activeCourseId)
    : undefined;
  const activeSchool = education.activeSchoolId
    ? getSchool(education.activeSchoolId)
    : undefined;

  const handleSaveBio = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAge = Number(ageInput);
    if (!Number.isFinite(parsedAge) || parsedAge < PHASE3_MIN_ADULT_AGE) {
      setBioFeedback(`Adult characters only — age must be ${PHASE3_MIN_ADULT_AGE} or older.`);
      return;
    }
    const res = await onUpdateBiography({
      preferredName: nameInput,
      ageYears: parsedAge,
      languages: languagesInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      shortBio: bioInput,
    });
    if (res) {
      setBioFeedback(res.message);
    }
  };

  const tabs: ReadonlyArray<{
    id: Phase3HubTab;
    label: string;
    Icon: React.FC<{ className?: string }>;
  }> = [
    { id: 'overview', label: 'Overview', Icon: UserCheck },
    { id: 'biography', label: 'Biography', Icon: BookOpen },
    { id: 'education', label: 'Education', Icon: GraduationCap },
    { id: 'career', label: 'Career', Icon: Briefcase },
    { id: 'timeline', label: 'Timeline', Icon: Clock },
  ];

  return (
    <div
      role="dialog"
      aria-label="Identity, Education and Career Hub"
      data-testid="japa-identity-career-panel"
      className="pointer-events-auto w-[min(94vw,640px)] max-h-[min(54vh,480px)] flex flex-col rounded-md border border-[#d99b43]/55 text-[#f4f1ea] shadow-2xl"
      style={{ backgroundColor: 'rgba(13, 16, 22, 0.95)' }}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10 shrink-0">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2">
            <h2 className="font-display font-semibold text-base text-[#f7f4ec] truncate">
              {biography.preferredName}
            </h2>
            <span className="text-xs font-mono-num text-[#aba598]">
              Age {biography.ageYears}
            </span>
          </div>
          <p className="text-xs text-[#aba598] truncate">
            {employment.activeJobTitle
              ? `${employment.activeJobTitle} · ${employment.activeEmployerName}`
              : activeCourse
                ? `Studying ${activeCourse.name} (${education.courseProgress}%)`
                : 'Exploring Education & Career Opportunities'}
          </p>
        </div>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Close Identity and Career Hub"
          onClick={(e) => {
            e.currentTarget.blur();
            onClose();
          }}
          className="h-7 px-2 rounded border border-white/12 text-xs text-[#c7c1b5] hover:text-white hover:border-white/30 flex items-center gap-1 cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
          <span>Esc</span>
        </button>
      </div>

      {/* Tab Bar */}
      <div className="flex items-center border-b border-white/10 px-2 overflow-x-auto shrink-0">
        {tabs.map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              tabIndex={-1}
              data-hub-tab={id}
              onClick={(e) => {
                e.currentTarget.blur();
                onSelectTab(id);
              }}
              className={`px-3 py-2.5 text-xs font-medium flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'border-[#d99b43] text-[#f7f4ec]'
                  : 'border-transparent text-[#a8a295] hover:text-[#ebe7de]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 text-[#d99b43]" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* Scrollable Tab Content */}
      <div className="p-4 overflow-y-auto flex-1 flex flex-col gap-4">
        {activeTab === 'overview' && (
          <>
            {/* Key Identity Metrics Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="p-3 rounded border border-white/10 bg-white/[0.02]">
                <div className="text-[10px] uppercase tracking-[0.12em] text-[#a59f92]">
                  Education
                </div>
                <div className="mt-1 text-sm font-medium text-[#f5f2eb] capitalize">
                  {education.stage.replace('_', ' ')}
                </div>
                <div className="mt-0.5 text-[11px] text-[#aba598] font-mono-num">
                  {activeCourse
                    ? `${education.courseProgress}% coursework`
                    : `${education.earnedCredentialIds.length} credential(s)`}
                </div>
              </div>

              <div className="p-3 rounded border border-white/10 bg-white/[0.02]">
                <div className="text-[10px] uppercase tracking-[0.12em] text-[#a59f92]">
                  Employment
                </div>
                <div className="mt-1 text-sm font-medium text-[#f5f2eb] truncate">
                  {employment.activeJobTitle ??
                    (employment.status === 'seeking' ? 'Application Ready' : 'Unemployed')}
                </div>
                <div className="mt-0.5 text-[11px] text-[#aba598] font-mono-num">
                  {employment.shiftsCompleted} shifts completed
                </div>
              </div>

              <div className="p-3 rounded border border-white/10 bg-white/[0.02]">
                <div className="text-[10px] uppercase tracking-[0.12em] text-[#a59f92]">
                  Career Standing
                </div>
                <div className="mt-1 text-sm font-mono-num font-semibold text-[#e6b15c]">
                  {employment.careerStanding} / 100
                </div>
                <div className="mt-0.5 text-[11px] text-[#aba598]">
                  Reputation & reliability
                </div>
              </div>
            </div>

            {/* 8 Soft Skills Grid */}
            <div>
              <div className="text-[11px] uppercase tracking-[0.12em] text-[#a59f92] mb-2">
                Core Capabilities (0–100)
              </div>
              <div className="grid grid-cols-2 gap-x-5 gap-y-2.5">
                {CAREER_SKILL_KEYS.map((skillKey) => {
                  const val = Math.round(skills[skillKey]);
                  return (
                    <div key={skillKey} className="flex flex-col gap-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[#dcd6c9]">{SKILL_LABELS[skillKey]}</span>
                        <span className="font-mono-num text-[#f5f2eb]">{val}</span>
                      </div>
                      <div className="w-full h-1.5 rounded-[2px] bg-white/10 overflow-hidden">
                        <div
                          className="h-full bg-[#d99b43] transition-[width] duration-300"
                          style={{ width: `${Math.max(0, Math.min(100, val))}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Earned Credentials */}
            <div>
              <div className="text-[11px] uppercase tracking-[0.12em] text-[#a59f92] mb-2">
                Earned Credentials
              </div>
              {education.earnedCredentialIds.length === 0 ? (
                <p className="text-xs text-[#9b9589]">
                  No credentials earned yet. Enroll in a course under Education to qualify for district exams.
                </p>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {education.earnedCredentialIds.map((cid) => {
                    const cred = getCredential(cid);
                    return (
                      <div
                        key={cid}
                        className="px-3 py-2 rounded border border-[#d99b43]/30 bg-[#d99b43]/[0.06] flex items-start gap-2.5"
                      >
                        <Award className="w-4 h-4 text-[#e5b25b] mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#f7f4ec]">
                            {cred?.name ?? cid}
                          </div>
                          <div className="text-[11px] text-[#b9b3a6]">
                            {cred?.issuerName} · {cred?.summary}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}

        {activeTab === 'biography' && (
          <form onSubmit={handleSaveBio} className="flex flex-col gap-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="sm:col-span-2 flex flex-col gap-1 text-xs">
                <span className="text-[#c5bfb2]">Preferred Name</span>
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  maxLength={48}
                  required
                  data-testid="bio-name-input"
                  className="px-3 py-2 rounded bg-[#181d26] border border-white/15 text-sm text-[#f7f4ec] focus:outline-none focus:border-[#d99b43]"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[#c5bfb2]">Age (18+ Adult)</span>
                <input
                  type="number"
                  min={PHASE3_MIN_ADULT_AGE}
                  max={99}
                  value={ageInput}
                  onChange={(e) => setAgeInput(e.target.value)}
                  required
                  data-testid="bio-age-input"
                  className="px-3 py-2 rounded bg-[#181d26] border border-white/15 text-sm font-mono-num text-[#f7f4ec] focus:outline-none focus:border-[#d99b43]"
                />
              </label>
            </div>

            <label className="flex flex-col gap-1 text-xs">
              <span className="text-[#c5bfb2]">Spoken Languages (comma separated)</span>
              <input
                type="text"
                value={languagesInput}
                onChange={(e) => setLanguagesInput(e.target.value)}
                className="px-3 py-2 rounded bg-[#181d26] border border-white/15 text-sm text-[#f7f4ec] focus:outline-none focus:border-[#d99b43]"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs">
              <span className="text-[#c5bfb2]">Personal Biography</span>
              <textarea
                rows={3}
                maxLength={220}
                value={bioInput}
                onChange={(e) => setBioInput(e.target.value)}
                data-testid="bio-summary-input"
                className="px-3 py-2 rounded bg-[#181d26] border border-white/15 text-sm text-[#f7f4ec] focus:outline-none focus:border-[#d99b43] resize-none"
              />
            </label>

            <div className="flex items-center justify-between gap-3 pt-1">
              <span className="text-xs text-[#c7c0b3]">
                {bioFeedback ?? 'Saved directly to your Phase 3 identity record.'}
              </span>
              <button
                type="submit"
                data-testid="bio-save-btn"
                className="px-4 py-2 rounded bg-[#d99b43] text-[#111317] text-xs font-semibold hover:bg-[#e5aa54] cursor-pointer whitespace-nowrap"
              >
                Save Biography
              </button>
            </div>
          </form>
        )}

        {activeTab === 'education' && (
          <>
            {/* Active Enrollment Banner */}
            {activeCourse && (
              <div className="p-3.5 rounded border border-[#d99b43]/50 bg-[#d99b43]/[0.07] flex flex-col gap-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.12em] text-[#e5b25b] font-semibold">
                      Active Enrollment · {activeSchool?.name}
                    </div>
                    <div className="text-sm font-semibold text-[#f7f4ec] mt-0.5">
                      {activeCourse.name}
                    </div>
                  </div>
                  <span className="font-mono-num text-sm font-semibold text-[#f7f4ec]">
                    {education.courseProgress}%
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-[2px] bg-white/15 overflow-hidden">
                  <div
                    className="h-full bg-[#d99b43] transition-[width] duration-300"
                    style={{ width: `${education.courseProgress}%` }}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-mono-num text-[#d8d2c5]">
                    Per session: +{activeCourse.progressPerSession}% ·{' '}
                    {formatSkillMap(activeCourse.sessionSkillGains)}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      tabIndex={-1}
                      data-testid="phase3-study-btn"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        void onStudySession();
                      }}
                      className="px-3 py-1.5 rounded bg-[#d99b43] text-[#111317] text-xs font-semibold hover:bg-[#e5aa54] cursor-pointer whitespace-nowrap"
                    >
                      Study Session
                    </button>
                    {education.courseProgress >= 100 && (
                      <button
                        type="button"
                        tabIndex={-1}
                        data-testid="phase3-sit-active-exam-btn"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          void onSitExam(activeCourse.examId);
                        }}
                        className="px-3 py-1.5 rounded bg-[#569470] text-white text-xs font-semibold hover:bg-[#65a881] cursor-pointer whitespace-nowrap"
                      >
                        Sit Certification Exam
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Available Courses */}
            <div>
              <div className="text-[11px] uppercase tracking-[0.12em] text-[#a59f92] mb-2">
                District & Global Courses
              </div>
              <div className="flex flex-col gap-2">
                {courses.map((course) => {
                  const school = getSchool(course.schoolId);
                  const isActive = education.activeCourseId === course.courseId;
                  const isCompleted = education.completedCourseIds.includes(course.courseId);
                  const disabled = Boolean(education.activeCourseId) || isCompleted;

                  return (
                    <div
                      key={course.courseId}
                      className="p-3 rounded border border-white/10 bg-white/[0.02] flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-medium text-[#f5f2eb]">
                          {course.name}
                        </div>
                        <div className="text-[11px] text-[#aba598]">
                          {school?.name} · {course.description}
                        </div>
                        <div className="mt-1 text-[11px] font-mono-num text-[#d9a654]">
                          {formatSkillMap(course.sessionSkillGains)}
                        </div>
                      </div>
                      <button
                        type="button"
                        tabIndex={-1}
                        disabled={disabled}
                        data-enroll-course={course.courseId}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          void onEnrollCourse(course.courseId);
                        }}
                        className={`px-3 py-1.5 rounded text-xs font-semibold shrink-0 whitespace-nowrap ${
                          isActive
                            ? 'border border-[#d99b43] text-[#e8b45c] cursor-default'
                            : isCompleted
                              ? 'border border-[#6db589]/50 text-[#7ec99b] cursor-default'
                              : disabled
                                ? 'border border-white/10 text-[#7f7a70] cursor-not-allowed'
                                : 'bg-[#d99b43] text-[#111317] hover:bg-[#e5aa54] cursor-pointer'
                        }`}
                      >
                        {isActive ? 'Enrolled' : isCompleted ? 'Completed' : 'Enroll'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Accredited Exams */}
            <div>
              <div className="text-[11px] uppercase tracking-[0.12em] text-[#a59f92] mb-2">
                Accredited Exams & Credentials
              </div>
              <div className="flex flex-col gap-2">
                {exams.map((exam) => {
                  const cred = getCredential(exam.awardsCredentialId);
                  const earned = education.earnedCredentialIds.includes(exam.awardsCredentialId);
                  const progressReady =
                    education.activeCourseId === exam.courseId &&
                    education.courseProgress >= exam.minCourseProgress;
                  const missingSkills = (
                    Object.entries(exam.minSkills) as [CareerSkillKey, number | undefined][]
                  ).filter(([k, min]) => typeof min === 'number' && (skills[k] ?? 0) < min);
                  const canSit = !earned && progressReady && missingSkills.length === 0;

                  return (
                    <div
                      key={exam.examId}
                      className="p-3 rounded border border-white/10 bg-white/[0.02] flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-medium text-[#f5f2eb]">
                          {exam.name}
                        </div>
                        <div className="text-[11px] text-[#aba598]">
                          Awards: {cred?.name ?? exam.awardsCredentialId}
                        </div>
                        <div className="mt-1 text-[11px] font-mono-num text-[#b8b3a6]">
                          Needs {exam.minCourseProgress}% course ·{' '}
                          {formatSkillMap(exam.minSkills, '>=')}
                        </div>
                      </div>
                      <button
                        type="button"
                        tabIndex={-1}
                        disabled={!canSit}
                        data-sit-exam={exam.examId}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          void onSitExam(exam.examId);
                        }}
                        className={`px-3 py-1.5 rounded text-xs font-semibold shrink-0 whitespace-nowrap ${
                          earned
                            ? 'border border-[#6db589]/50 text-[#7ec99b] cursor-default'
                            : canSit
                              ? 'bg-[#569470] text-white hover:bg-[#65a881] cursor-pointer'
                              : 'border border-white/10 text-[#868177] cursor-not-allowed'
                        }`}
                      >
                        {earned ? 'Earned' : canSit ? 'Sit Exam' : 'Locked'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {activeTab === 'career' && (
          <>
            {/* Active Employment Card */}
            {employment.status === 'employed' && employment.activeJobTitle && (
              <div className="p-3.5 rounded border border-[#d99b43]/50 bg-[#d99b43]/[0.07] flex flex-col gap-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.12em] text-[#e5b25b] font-semibold">
                      Active Position · {employment.activeEmployerName}
                    </div>
                    <div className="text-sm font-semibold text-[#f7f4ec] mt-0.5">
                      {employment.activeJobTitle}
                    </div>
                  </div>
                  <div className="text-right font-mono-num text-xs text-[#f5f2eb]">
                    <div>Standing {employment.careerStanding}/100</div>
                    <div className="text-[#aba598]">{employment.shiftsCompleted} shifts</div>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    tabIndex={-1}
                    data-testid="phase3-work-shift-btn"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      void onWorkShift();
                    }}
                    className="px-3.5 py-1.5 rounded bg-[#d99b43] text-[#111317] text-xs font-semibold hover:bg-[#e5aa54] cursor-pointer whitespace-nowrap"
                  >
                    Work Shift
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    data-testid="phase3-resign-btn"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      void onResignJob();
                    }}
                    className="px-3 py-1.5 rounded border border-white/20 text-xs text-[#e0dad0] hover:border-[#c95b4b] hover:text-[#f09b8e] cursor-pointer whitespace-nowrap"
                  >
                    Resign
                  </button>
                </div>
              </div>
            )}

            {/* Open District Roles */}
            <div>
              <div className="text-[11px] uppercase tracking-[0.12em] text-[#a59f92] mb-2">
                Open District & Local Roles
              </div>
              <div className="flex flex-col gap-2">
                {jobs.map((job) => {
                  const isCurrent = employment.activeJobId === job.jobId;
                  const isPending = employment.pendingApplicationJobIds.includes(job.jobId);
                  const missingCreds = job.requiredCredentialIds.filter(
                    (cid) => !education.earnedCredentialIds.includes(cid),
                  );
                  const missingSkills = (
                    Object.entries(job.minSkills) as [CareerSkillKey, number | undefined][]
                  ).filter(([k, min]) => typeof min === 'number' && (skills[k] ?? 0) < min);
                  const eligible = missingCreds.length === 0 && missingSkills.length === 0;

                  return (
                    <div
                      key={job.jobId}
                      className="p-3 rounded border border-white/10 bg-white/[0.02] flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-baseline gap-2 flex-wrap">
                          <span className="text-xs sm:text-sm font-medium text-[#f5f2eb]">
                            {job.title}
                          </span>
                          <span className="text-[11px] text-[#aba598]">
                            {job.employerName} · {VENUE_LABELS[job.venue]}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#aba598] mt-0.5">{job.description}</p>
                        <div className="mt-1 text-[11px] font-mono-num text-[#7ec28b]">
                          Shift outcome: Standing +{job.shiftStandingGain} ·{' '}
                          {formatSkillMap(job.shiftSkillGains)}
                        </div>
                        {!eligible && (
                          <div className="mt-1 text-[11px] text-[#e28a7b]">
                            Requires{' '}
                            {[
                              missingCreds.length > 0
                                ? missingCreds.map((c) => getCredential(c)?.name ?? c).join(', ')
                                : null,
                              missingSkills.length > 0
                                ? missingSkills
                                    .map(([k, min]) => `${SKILL_LABELS[k]} >= ${min}`)
                                    .join(', ')
                                : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {isCurrent ? (
                          <span className="px-2.5 py-1.5 rounded border border-[#d99b43] text-xs font-semibold text-[#e8b45c]">
                            Active
                          </span>
                        ) : isPending && employment.status !== 'employed' ? (
                          <button
                            type="button"
                            tabIndex={-1}
                            data-accept-job={job.jobId}
                            onClick={(e) => {
                              e.currentTarget.blur();
                              void onAcceptJob(job.jobId);
                            }}
                            className="px-3 py-1.5 rounded bg-[#569470] text-white text-xs font-semibold hover:bg-[#65a881] cursor-pointer whitespace-nowrap"
                          >
                            Accept Offer
                          </button>
                        ) : (
                          <button
                            type="button"
                            tabIndex={-1}
                            disabled={!eligible || employment.status === 'employed'}
                            data-apply-job={job.jobId}
                            onClick={(e) => {
                              e.currentTarget.blur();
                              void onApplyJob(job.jobId);
                            }}
                            className={`px-3 py-1.5 rounded text-xs font-semibold whitespace-nowrap ${
                              eligible && employment.status !== 'employed'
                                ? 'bg-[#d99b43] text-[#111317] hover:bg-[#e5aa54] cursor-pointer'
                                : 'border border-white/10 text-[#858076] cursor-not-allowed'
                            }`}
                          >
                            Apply
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {activeTab === 'timeline' && (
          <div className="flex flex-col gap-2" data-testid="phase3-timeline-list">
            {[...timeline].reverse().map((evt) => {
              const shortTime = new Date(evt.atIso).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              });
              return (
                <div
                  key={evt.eventId}
                  className="px-3 py-2.5 rounded border border-white/10 bg-white/[0.02] flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.12em] text-[#d99b43]">
                      <span>{evt.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#aba598]">{evt.cityId}</span>
                    </div>
                    <div className="text-xs sm:text-sm font-medium text-[#f5f2eb] mt-0.5">
                      {evt.title}
                    </div>
                    <div className="text-[11px] text-[#aba598]">{evt.detail}</div>
                  </div>
                  <span className="font-mono-num text-[11px] text-[#9b9589] shrink-0">
                    {shortTime}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
