import type { AcademyGrade, AcademyLessonId } from './academyModel';

export interface AcademyLessonProgressRecord {
  lessonId: AcademyLessonId;
  completed: boolean;
  bestGrade: AcademyGrade;
  bestStars: 0 | 1 | 2 | 3;
  bestScore: number;
  summaryMetric: string;
  updatedAt: number;
}

const ACADEMY_PROGRESS_STORAGE_KEY = 'vdlab_academy_progress_v1';

const GRADE_RANK: Record<AcademyGrade, number> = {
  riprova: 0,
  bronzo: 1,
  argento: 2,
  oro: 3,
};

export function loadAcademyProgress(): Partial<Record<AcademyLessonId, AcademyLessonProgressRecord>> {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(ACADEMY_PROGRESS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<Record<AcademyLessonId, AcademyLessonProgressRecord>>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveAcademyLessonResult(
  lessonId: AcademyLessonId,
  grade: AcademyGrade,
  stars: 0 | 1 | 2 | 3,
  score: number,
  summaryMetric: string
): Partial<Record<AcademyLessonId, AcademyLessonProgressRecord>> {
  const current = loadAcademyProgress();
  const prev = current[lessonId];
  const passed = grade !== 'riprova';

  const shouldOverwriteGrade =
    !prev || GRADE_RANK[grade] > GRADE_RANK[prev.bestGrade] || (grade === prev.bestGrade && score > prev.bestScore);

  const nextRecord: AcademyLessonProgressRecord = {
    lessonId,
    completed: Boolean(prev?.completed || passed),
    bestGrade: shouldOverwriteGrade ? grade : prev.bestGrade,
    bestStars: shouldOverwriteGrade ? stars : prev.bestStars,
    bestScore: prev ? Math.max(prev.bestScore, score) : score,
    summaryMetric: shouldOverwriteGrade ? summaryMetric : prev.summaryMetric,
    updatedAt: Date.now(),
  };

  const updated = {
    ...current,
    [lessonId]: nextRecord,
  };

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(ACADEMY_PROGRESS_STORAGE_KEY, JSON.stringify(updated));
    }
  } catch {
    // Ignore quota/storage restrictions safely
  }

  return updated;
}
