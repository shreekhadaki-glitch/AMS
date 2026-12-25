import type { SemesterConfig } from '../types/attendance';

export type AttendanceRiskLevel = 'none' | 'ok' | 'warning' | 'critical';

export interface SemesterDeductionStats {
  hasSemesterRange: boolean;
  totalDays: number;
  absentCount: number;
  lossPerMissPct: number;
  totalLostPct: number;
  remainingPct: number;
  maxMissesAllowed: number;
  missesRemainingBeforeMin: number;
}

export interface AttendanceRiskEvaluation {
  rate: number;
  level: AttendanceRiskLevel;
  sessionsNeededToRecover: number;
  sessionsSafeToMiss: number;
  adviceText: string;
  mode: 'semester_days' | 'session_ratio';
  semesterDays: number;
  lossPerMissPct: number;
  totalLostPct: number;
}

export const DEFAULT_MIN_ATTENDANCE_PCT = 75;
export const DEFAULT_ALERT_BUFFER_PCT = 5;

const MS_PER_DAY = 86_400_000;

function parseISODateUTC(dateStr: string): number | null {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return null;
  return Date.UTC(y, m - 1, d);
}

/**
 * Calculates the inclusive number of calendar days between startDate and endDate (YYYY-MM-DD).
 * Returns 0 if either date is missing or endDate is before startDate.
 */
export function calculateSemesterDays(startDate: string, endDate: string): number {
  const startMs = parseISODateUTC(startDate);
  const endMs = parseISODateUTC(endDate);
  if (startMs === null || endMs === null || endMs < startMs) return 0;
  return Math.floor((endMs - startMs) / MS_PER_DAY) + 1;
}

/** Rounds to 2 decimal places for clean percentage deduction display. */
export function roundPct(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Formats a percentage cleanly (e.g., 100%, 97.5%, 99.17%). */
export function formatPct(value: number): string {
  const rounded = roundPct(value);
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toString()}%`;
}

/** Picks the matching teacher-configured SemesterConfig for a student's semester. */
export function findSemesterConfig(
  semesterConfigs: SemesterConfig[],
  sem?: number
): SemesterConfig | null {
  if (!semesterConfigs.length) return null;
  if (typeof sem === 'number') {
    const exact = semesterConfigs.find((c) => c.sem === sem);
    if (exact) return exact;
  }
  return semesterConfigs.length === 1 ? semesterConfigs[0] : null;
}

/**
 * Semester-day deduction model:
 * - Total semester days = inclusive days from teacher's startDate to endDate.
 * - Base attendance = 100% (if student misses 0 classes).
 * - Each missed class deducts (100 / totalDays)%.
 */
export function calculateSemesterDeduction(
  absentCount: number,
  startDate?: string | null,
  endDate?: string | null,
  minPct = DEFAULT_MIN_ATTENDANCE_PCT
): SemesterDeductionStats {
  const totalDays = startDate && endDate ? calculateSemesterDays(startDate, endDate) : 0;
  const safeAbsent = Math.max(0, absentCount);
  const safeMin = Math.min(100, Math.max(1, Math.round(minPct)));

  if (totalDays <= 0) {
    return {
      hasSemesterRange: false,
      totalDays: 0,
      absentCount: safeAbsent,
      lossPerMissPct: 0,
      totalLostPct: 0,
      remainingPct: 100,
      maxMissesAllowed: 0,
      missesRemainingBeforeMin: 0,
    };
  }

  const lossPerMissExact = 100 / totalDays;
  const totalLostExact = Math.min(100, safeAbsent * lossPerMissExact);
  const remainingExact = Math.max(0, 100 - totalLostExact);
  const maxMissesAllowed = Math.max(
    0,
    Math.floor(((100 - safeMin) / 100) * totalDays + 1e-9)
  );
  const missesRemainingBeforeMin = Math.max(0, maxMissesAllowed - safeAbsent);

  return {
    hasSemesterRange: true,
    totalDays,
    absentCount: safeAbsent,
    lossPerMissPct: roundPct(lossPerMissExact),
    totalLostPct: roundPct(totalLostExact),
    remainingPct: roundPct(remainingExact),
    maxMissesAllowed,
    missesRemainingBeforeMin,
  };
}

/**
 * Evaluates student attendance risk using the semester-day deduction model
 * when teacher semester dates are available, falling back to attended/total otherwise.
 */
export function evaluateSemesterAttendanceRisk(
  absentCount: number,
  semesterDays: number,
  minPct = DEFAULT_MIN_ATTENDANCE_PCT,
  bufferPct = DEFAULT_ALERT_BUFFER_PCT
): AttendanceRiskEvaluation {
  const safeMin = Math.min(100, Math.max(1, Math.round(minPct)));
  const safeBuffer = Math.min(25, Math.max(1, Math.round(bufferPct)));
  const safeAbsent = Math.max(0, absentCount);

  if (semesterDays <= 0) {
    return {
      rate: 0,
      level: 'none',
      sessionsNeededToRecover: 0,
      sessionsSafeToMiss: 0,
      adviceText: 'Ask your teacher to set semester start and end dates.',
      mode: 'semester_days',
      semesterDays: 0,
      lossPerMissPct: 0,
      totalLostPct: 0,
    };
  }

  const lossPerMissExact = 100 / semesterDays;
  const totalLostExact = Math.min(100, safeAbsent * lossPerMissExact);
  const remainingExact = Math.max(0, 100 - totalLostExact);

  const lossPerMissPct = roundPct(lossPerMissExact);
  const totalLostPct = roundPct(totalLostExact);
  const rate = roundPct(remainingExact);
  const maxMissesAllowed = Math.max(
    0,
    Math.floor(((100 - safeMin) / 100) * semesterDays + 1e-9)
  );
  const safeToMiss = Math.max(0, maxMissesAllowed - safeAbsent);

  if (rate < safeMin) {
    return {
      rate,
      level: 'critical',
      sessionsNeededToRecover: 0,
      sessionsSafeToMiss: 0,
      adviceText: `Missed ${safeAbsent} class${safeAbsent === 1 ? '' : 'es'} (−${formatPct(totalLostPct)} at −${formatPct(lossPerMissPct)}/day) in this ${semesterDays}-day semester. You are below the ${safeMin}% minimum.`,
      mode: 'semester_days',
      semesterDays,
      lossPerMissPct,
      totalLostPct,
    };
  }

  if (rate <= safeMin + safeBuffer) {
    return {
      rate,
      level: 'warning',
      sessionsNeededToRecover: 0,
      sessionsSafeToMiss: safeToMiss,
      adviceText:
        safeToMiss === 0
          ? `Do not miss another class — 1 more absence (−${formatPct(lossPerMissPct)}) will drop you below ${safeMin}%.`
          : `You can miss at most ${safeToMiss} more class${safeToMiss === 1 ? '' : 'es'} (−${formatPct(lossPerMissPct)} each) before dropping below ${safeMin}%.`,
      mode: 'semester_days',
      semesterDays,
      lossPerMissPct,
      totalLostPct,
    };
  }

  return {
    rate,
    level: 'ok',
    sessionsNeededToRecover: 0,
    sessionsSafeToMiss: safeToMiss,
    adviceText:
      safeAbsent === 0
        ? `100% standing for this ${semesterDays}-day semester. Each missed class removes ${formatPct(lossPerMissPct)}.`
        : `${safeAbsent} missed (−${formatPct(totalLostPct)} deducted at −${formatPct(lossPerMissPct)}/day). Up to ${safeToMiss} more miss${safeToMiss === 1 ? '' : 'es'} allowed before ${safeMin}%.`,
    mode: 'semester_days',
    semesterDays,
    lossPerMissPct,
    totalLostPct,
  };
}

export function evaluateAttendanceRisk(
  attended: number,
  total: number,
  minPct = DEFAULT_MIN_ATTENDANCE_PCT,
  bufferPct = DEFAULT_ALERT_BUFFER_PCT,
  semesterContext?: { semesterDays: number; absentCount: number }
): AttendanceRiskEvaluation {
  if (semesterContext && semesterContext.semesterDays > 0) {
    return evaluateSemesterAttendanceRisk(
      semesterContext.absentCount,
      semesterContext.semesterDays,
      minPct,
      bufferPct
    );
  }

  if (total <= 0) {
    return {
      rate: 0,
      level: 'none',
      sessionsNeededToRecover: 0,
      sessionsSafeToMiss: 0,
      adviceText: 'No attendance sessions recorded yet.',
      mode: 'session_ratio',
      semesterDays: 0,
      lossPerMissPct: 0,
      totalLostPct: 0,
    };
  }

  const safeMin = Math.min(100, Math.max(1, Math.round(minPct)));
  const safeBuffer = Math.min(25, Math.max(1, Math.round(bufferPct)));
  const rate = Math.round((attended / total) * 100);

  if (rate < safeMin) {
    const needed =
      safeMin >= 100
        ? 0
        : Math.max(1, Math.ceil((safeMin * total - 100 * attended) / (100 - safeMin)));
    return {
      rate,
      level: 'critical',
      sessionsNeededToRecover: needed,
      sessionsSafeToMiss: 0,
      adviceText:
        safeMin >= 100
          ? `Your attendance is below the ${safeMin}% requirement.`
          : `Attend the next ${needed} consecutive session${needed === 1 ? '' : 's'} to get back to ${safeMin}%.`,
      mode: 'session_ratio',
      semesterDays: 0,
      lossPerMissPct: 0,
      totalLostPct: 0,
    };
  }

  const safeToMiss = Math.max(0, Math.floor((100 * attended - safeMin * total) / safeMin));

  if (rate <= safeMin + safeBuffer) {
    return {
      rate,
      level: 'warning',
      sessionsNeededToRecover: 0,
      sessionsSafeToMiss: safeToMiss,
      adviceText:
        safeToMiss === 0
          ? `Do not miss the next session — even 1 absence will drop you below ${safeMin}%.`
          : `You can miss at most ${safeToMiss} more session${safeToMiss === 1 ? '' : 's'} before dropping below ${safeMin}%.`,
      mode: 'session_ratio',
      semesterDays: 0,
      lossPerMissPct: 0,
      totalLostPct: 0,
    };
  }

  return {
    rate,
    level: 'ok',
    sessionsNeededToRecover: 0,
    sessionsSafeToMiss: safeToMiss,
    adviceText: `Good standing above the ${safeMin}% minimum requirement.`,
    mode: 'session_ratio',
    semesterDays: 0,
    lossPerMissPct: 0,
    totalLostPct: 0,
  };
}
