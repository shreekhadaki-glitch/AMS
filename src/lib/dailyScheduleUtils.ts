import {
  TIMETABLE_DAYS,
  type LiveAttendanceSession,
  type SemesterTimetable,
  type TimetableDay,
  type TimetablePeriod,
} from '../types/attendance';

export interface CampusLocation {
  lat: number;
  lng: number;
  radiusMeters: number;
  updatedAt?: string;
}

export interface EnrichedTimetablePeriod extends TimetablePeriod {
  timetableId: string;
  sem: number;
  semesterLabel: string;
  startDate: string;
  endDate: string;
  isActiveToday: boolean;
}

const CAMPUS_GPS_STORAGE_KEY = 'presence_campus_gps_v1';

export const DEFAULT_CAMPUS_GPS: CampusLocation = {
  lat: 12.9716,
  lng: 77.5946,
  radiusMeters: 100,
};

export function getWeekdayForDate(dateObj: Date = new Date()): TimetableDay | null {
  const name = new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(dateObj);
  if (TIMETABLE_DAYS.includes(name as TimetableDay)) {
    return name as TimetableDay;
  }
  return null;
}

export function getTodayWeekday(): TimetableDay | null {
  return getWeekdayForDate(new Date());
}

export function isTimetableActiveOnDate(tt: SemesterTimetable, dateIso: string): boolean {
  if (!tt.startDate || !tt.endDate) return true;
  return tt.startDate <= dateIso && dateIso <= tt.endDate;
}

function sanitizeIdPart(raw: string, maxLen: number): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
  return (cleaned || 'x').slice(0, maxLen);
}

/**
 * Deterministic Firestore document ID for a daily auto-assigned faculty period.
 * Guarantees idempotency across multiple logins, refreshes, and tabs.
 */
export function makeAutoPeriodSessionId(
  timetableId: string,
  periodId: string,
  dateIso: string
): string {
  const dateCompact = dateIso.replace(/[^0-9]/g, '').slice(0, 8) || '00000000';
  const ttPart = sanitizeIdPart(timetableId, 48);
  const pPart = sanitizeIdPart(periodId, 48);
  return `auto_${ttPart}_${pPart}_${dateCompact}`.slice(0, 128);
}

export function buildPeriodSessionTitle(period: TimetablePeriod, sem: number): string {
  const parts = [`${period.subject}${period.isLab ? ' Lab' : ''}`, `Sem ${sem}`];
  const base = parts.join(' — ');
  const full = period.room ? `${base} (${period.room})` : base;
  return full.slice(0, 120);
}

export function getSavedCampusLocation(
  liveSessions: LiveAttendanceSession[] = []
): CampusLocation {
  try {
    const raw = localStorage.getItem(CAMPUS_GPS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CampusLocation>;
      if (
        typeof parsed.lat === 'number' &&
        Number.isFinite(parsed.lat) &&
        parsed.lat >= -90 &&
        parsed.lat <= 90 &&
        typeof parsed.lng === 'number' &&
        Number.isFinite(parsed.lng) &&
        parsed.lng >= -180 &&
        parsed.lng <= 180
      ) {
        const radius =
          typeof parsed.radiusMeters === 'number' && Number.isFinite(parsed.radiusMeters)
            ? Math.min(5000, Math.max(10, Math.round(parsed.radiusMeters)))
            : DEFAULT_CAMPUS_GPS.radiusMeters;
        return {
          lat: Number(parsed.lat.toFixed(6)),
          lng: Number(parsed.lng.toFixed(6)),
          radiusMeters: radius,
          updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : undefined,
        };
      }
    }
  } catch {
    // ignore storage read issues
  }

  const latestWithCoords = liveSessions.find(
    (s) =>
      typeof s.centerLat === 'number' &&
      typeof s.centerLng === 'number' &&
      (s.centerLat !== 0 || s.centerLng !== 0)
  );
  if (latestWithCoords) {
    return {
      lat: Number(latestWithCoords.centerLat.toFixed(6)),
      lng: Number(latestWithCoords.centerLng.toFixed(6)),
      radiusMeters: Math.min(
        5000,
        Math.max(10, Math.round(latestWithCoords.radiusMeters || DEFAULT_CAMPUS_GPS.radiusMeters))
      ),
    };
  }

  return DEFAULT_CAMPUS_GPS;
}

export function saveCampusLocation(loc: CampusLocation): CampusLocation {
  const clean: CampusLocation = {
    lat: Number(loc.lat.toFixed(6)),
    lng: Number(loc.lng.toFixed(6)),
    radiusMeters: Math.min(5000, Math.max(10, Math.round(loc.radiusMeters))),
    updatedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(CAMPUS_GPS_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // ignore storage quota errors
  }
  return clean;
}

export function getEnrichedPeriodsForTimetables(
  timetables: SemesterTimetable[],
  dateIso: string
): EnrichedTimetablePeriod[] {
  const out: EnrichedTimetablePeriod[] = [];
  for (const tt of timetables) {
    const active = isTimetableActiveOnDate(tt, dateIso);
    for (const p of tt.periods) {
      out.push({
        ...p,
        timetableId: tt.id,
        sem: tt.sem,
        semesterLabel: tt.label,
        startDate: tt.startDate,
        endDate: tt.endDate,
        isActiveToday: active,
      });
    }
  }
  return out.sort((a, b) => a.startTime.localeCompare(b.startTime));
}

export function getMatchingLiveSessionForPeriod(
  period: EnrichedTimetablePeriod,
  dateIso: string,
  liveSessions: LiveAttendanceSession[]
): LiveAttendanceSession | undefined {
  const autoId = makeAutoPeriodSessionId(period.timetableId, period.id, dateIso);
  const byId = liveSessions.find((s) => s.id === autoId);
  if (byId) return byId;
  const teacherEmailLower = period.assignedTeacherEmail.trim().toLowerCase();
  return liveSessions.find(
    (s) =>
      s.date === dateIso &&
      s.startTime === period.startTime &&
      s.endTime === period.endTime &&
      teacherEmailLower &&
      s.teacherEmail.toLowerCase() === teacherEmailLower &&
      (s.subject.toLowerCase() === period.subject.toLowerCase() ||
        s.periodId === period.id)
  );
}
