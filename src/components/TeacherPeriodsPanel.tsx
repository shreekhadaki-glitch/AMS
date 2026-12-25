import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Crosshair,
  Loader2,
  Play,
  RefreshCw,
  Users,
} from 'lucide-react';
import {
  TIMETABLE_DAYS,
  type LiveAttendanceSession,
  type SemesterTimetable,
} from '../types/attendance';
import {
  formatDistance,
  formatTime12h,
  getLiveSessionPhase,
} from '../lib/geoUtils';
import { todayIsoDate } from '../lib/imageUtils';
import {
  getEnrichedPeriodsForTimetables,
  getMatchingLiveSessionForPeriod,
  getSavedCampusLocation,
  getTodayWeekday,
  saveCampusLocation,
  type CampusLocation,
  type EnrichedTimetablePeriod,
} from '../lib/dailyScheduleUtils';

export interface PeriodLaunchPayload {
  title: string;
  subject: string;
  subjectCode: string;
  startTime: string;
  endTime: string;
}

interface TeacherPeriodsPanelProps {
  teacherUid: string;
  teacherEmail: string;
  isHodOrAdmin: boolean;
  timetables: SemesterTimetable[];
  liveSessions: LiveAttendanceSession[];
  syncingToday?: boolean;
  onSyncTodayPeriods?: (campusOverride?: CampusLocation) => Promise<void>;
  onLaunchPeriod: (payload: PeriodLaunchPayload) => void;
}

export function TeacherPeriodsPanel({
  teacherUid,
  teacherEmail,
  isHodOrAdmin,
  timetables,
  liveSessions,
  syncingToday = false,
  onSyncTodayPeriods,
  onLaunchPeriod,
}: TeacherPeriodsPanelProps) {
  const [scope, setScope] = useState<'mine' | 'all'>(isHodOrAdmin ? 'all' : 'mine');
  const [gpsBusy, setGpsBusy] = useState(false);
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);

  useEffect(() => {
    if (isHodOrAdmin) {
      setScope('all');
    } else {
      setScope('mine');
    }
  }, [isHodOrAdmin]);

  const todayIso = useMemo(() => todayIsoDate(), []);
  const todayDay = useMemo(() => getTodayWeekday(), []);
  const emailLower = teacherEmail.trim().toLowerCase();

  const allEnrichedPeriods = useMemo<EnrichedTimetablePeriod[]>(
    () => getEnrichedPeriodsForTimetables(timetables, todayIso),
    [timetables, todayIso]
  );

  const myPeriods = useMemo(
    () =>
      allEnrichedPeriods.filter(
        (p) =>
          (emailLower && p.assignedTeacherEmail.toLowerCase() === emailLower) ||
          (teacherUid && p.assignedTeacherUid === teacherUid)
      ),
    [allEnrichedPeriods, emailLower, teacherUid]
  );

  const visiblePeriods = scope === 'all' && isHodOrAdmin ? allEnrichedPeriods : myPeriods;
  const todaysPeriods = useMemo(
    () => (todayDay ? visiblePeriods.filter((p) => p.day === todayDay) : []),
    [todayDay, visiblePeriods]
  );

  const activeTodaysPeriods = useMemo(
    () => todaysPeriods.filter((p) => p.isActiveToday),
    [todaysPeriods]
  );

  const todaySessionStats = useMemo(() => {
    let assignedLive = 0;
    let openNow = 0;
    let missingTeacher = 0;
    let pendingSync = 0;

    for (const p of activeTodaysPeriods) {
      if (!p.assignedTeacherEmail || !p.assignedTeacherUid) {
        missingTeacher += 1;
        continue;
      }
      const matched = getMatchingLiveSessionForPeriod(p, todayIso, liveSessions);
      if (matched) {
        assignedLive += 1;
        const phase = getLiveSessionPhase(matched.status, matched.startAtMs, matched.endAtMs);
        if (phase === 'open') openNow += 1;
      } else {
        pendingSync += 1;
      }
    }

    return {
      totalToday: activeTodaysPeriods.length,
      assignedLive,
      openNow,
      missingTeacher,
      pendingSync,
    };
  }, [activeTodaysPeriods, todayIso, liveSessions]);

  const savedCampus = useMemo(
    () => getSavedCampusLocation(liveSessions),
    [liveSessions]
  );

  const handleLaunch = (p: EnrichedTimetablePeriod) => {
    const title = `${p.subject}${p.isLab ? ' Lab' : ''} — Sem ${p.sem}${p.room ? ` (${p.room})` : ''}`;
    onLaunchPeriod({
      title: title.slice(0, 120),
      subject: p.subject,
      subjectCode: p.subjectCode,
      startTime: p.startTime,
      endTime: p.endTime,
    });
  };

  const handlePinCampusGps = () => {
    setGpsError(null);
    setGpsNotice(null);
    if (!navigator.geolocation) {
      setGpsError('Geolocation is not supported in this browser.');
      return;
    }
    setGpsBusy(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const next = saveCampusLocation({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          radiusMeters: savedCampus.radiusMeters || 100,
        });
        setGpsNotice(
          `Saved default campus GPS (${next.lat.toFixed(4)}, ${next.lng.toFixed(4)}, ${formatDistance(next.radiusMeters)}).`
        );
        setGpsBusy(false);
        if (onSyncTodayPeriods) {
          await onSyncTodayPeriods(next).catch(() => {});
        }
      },
      () => {
        setGpsError('Could not read GPS location. Allow location access in your browser.');
        setGpsBusy(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const inactiveCount = useMemo(
    () => timetables.filter((tt) => tt.startDate > todayIso || tt.endDate < todayIso).length,
    [timetables, todayIso]
  );

  return (
    <section className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
      <div className="px-5 py-4 bg-gradient-to-r from-sky-50 via-cyan-50/70 to-teal-50 border-b border-sky-200/70 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-sky-700" />
            <h2 className="text-sm font-semibold text-sky-950">
              {scope === 'all' && isHodOrAdmin
                ? `All faculty periods (${visiblePeriods.length})`
                : `My assigned periods (${myPeriods.length})`}
            </h2>
          </div>
          <p className="text-xs text-sky-800/80">
            {todayDay
              ? `Today is ${todayDay} · ${todaySessionStats.assignedLive}/${todaySessionStats.totalToday} scheduled period${todaySessionStats.totalToday === 1 ? '' : 's'} automatically assigned for the day.`
              : 'Today is Sunday · no regular classes scheduled.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onSyncTodayPeriods && timetables.length > 0 && (
            <>
              <button
                type="button"
                disabled={gpsBusy || syncingToday}
                onClick={handlePinCampusGps}
                className="h-8 px-2.5 rounded-lg bg-white border border-sky-200 text-xs font-medium text-sky-900 hover:bg-sky-50 disabled:opacity-60 flex items-center gap-1.5"
                title="Save your current location as the default campus GPS for future auto-assigned periods"
              >
                {gpsBusy ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Crosshair className="w-3 h-3 text-teal-700" />
                )}
                Set campus GPS
              </button>
              <button
                type="button"
                disabled={syncingToday}
                onClick={() => onSyncTodayPeriods()}
                className="h-8 px-2.5 rounded-lg bg-teal-600 text-white text-xs font-medium hover:bg-teal-700 disabled:opacity-60 flex items-center gap-1.5"
              >
                <RefreshCw className={syncingToday ? 'w-3 h-3 animate-spin' : 'w-3 h-3'} />
                {syncingToday ? 'Assigning...' : 'Sync today'}
              </button>
            </>
          )}

          {isHodOrAdmin && (
            <div className="flex items-center gap-1 p-1 bg-white/80 border border-sky-200 rounded-lg">
              <button
                type="button"
                onClick={() => setScope('all')}
                className={[
                  'h-7 px-2.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1',
                  scope === 'all'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600 hover:text-slate-900',
                ].join(' ')}
              >
                <Users className="w-3 h-3" />
                All faculty
              </button>
              <button
                type="button"
                onClick={() => setScope('mine')}
                className={[
                  'h-7 px-2.5 rounded-md text-xs font-medium transition-colors',
                  scope === 'mine'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600 hover:text-slate-900',
                ].join(' ')}
              >
                My periods
              </button>
            </div>
          )}
        </div>
      </div>

      {(gpsNotice || gpsError) && (
        <div
          className={[
            'px-5 py-2 text-xs border-b',
            gpsError
              ? 'bg-rose-50 border-rose-200 text-rose-700'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800',
          ].join(' ')}
        >
          {gpsError || gpsNotice}
        </div>
      )}

      {timetables.length === 0 ? (
        <div className="px-5 py-7 text-center text-xs text-slate-500">
          {isHodOrAdmin
            ? 'Upload a semester timetable photo in the section above. All faculty periods for the day will then be assigned automatically.'
            : 'No timetable has been published by your HOD yet. Once uploaded, your periods for the day will be assigned automatically.'}
        </div>
      ) : visiblePeriods.length === 0 ? (
        <div className="px-5 py-7 text-center text-xs text-slate-500">
          No periods from the published timetables are assigned to your email ({teacherEmail}) yet.
          {isHodOrAdmin
            ? ' Switch to "All faculty" to view every faculty period.'
            : ' Contact your HOD if your name should be mapped.'}
        </div>
      ) : (
        <div className="p-5 space-y-5">
          {/* Today's Auto-Assigned Periods */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-teal-800">
                Today&apos;s periods{todayDay ? ` · ${todayDay}` : ''}
              </div>
              {todayDay && todaySessionStats.totalToday > 0 && (
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {todaySessionStats.assignedLive} auto-assigned
                  </span>
                  {todaySessionStats.openNow > 0 && (
                    <span className="text-teal-700 font-mono font-semibold">
                      {todaySessionStats.openNow} open now
                    </span>
                  )}
                  {todaySessionStats.missingTeacher > 0 && (
                    <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      {todaySessionStats.missingTeacher} need teacher
                    </span>
                  )}
                </div>
              )}
            </div>

            {!todayDay ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-5 text-center text-xs text-slate-600">
                No regular classes scheduled today (Sunday). Monday&apos;s periods will auto-assign tomorrow.
              </div>
            ) : todaysPeriods.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-5 text-center text-xs text-slate-600">
                No periods scheduled on {todayDay}
                {scope === 'mine' ? ' for your account.' : ' in the uploaded timetables.'}
              </div>
            ) : (
              <>
                {inactiveCount > 0 && activeTodaysPeriods.length === 0 && (
                  <div className="px-3.5 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                    The timetable dates are outside today ({todayIso}), so sessions were not auto-created yet. Update the semester start/end dates in the timetable editor if classes are running today.
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {todaysPeriods.map((p) => {
                    const matchedSession = getMatchingLiveSessionForPeriod(
                      p,
                      todayIso,
                      liveSessions
                    );
                    const phase = matchedSession
                      ? getLiveSessionPhase(
                          matchedSession.status,
                          matchedSession.startAtMs,
                          matchedSession.endAtMs
                        )
                      : null;
                    const needsTeacher = !p.assignedTeacherEmail || !p.assignedTeacherUid;

                    const statusLabel = needsTeacher
                      ? 'Needs teacher'
                      : !p.isActiveToday
                        ? 'Outside semester dates'
                        : phase === 'open'
                          ? 'Open now'
                          : phase === 'upcoming'
                            ? 'Assigned · Upcoming'
                            : phase === 'closed'
                              ? 'Closed'
                              : phase === 'ended'
                                ? 'Ended'
                                : 'Pending sync';

                    const statusClass = needsTeacher
                      ? 'text-amber-700'
                      : !p.isActiveToday
                        ? 'text-slate-500'
                        : phase === 'open'
                          ? 'text-emerald-700'
                          : phase === 'upcoming'
                            ? 'text-sky-700'
                            : phase === 'ended' || phase === 'closed'
                              ? 'text-slate-500'
                              : 'text-amber-700';

                    return (
                      <div
                        key={`${p.timetableId}_${p.id}_today`}
                        className={[
                          'rounded-xl border p-3.5 flex flex-col justify-between gap-2.5',
                          needsTeacher
                            ? 'border-amber-200 bg-amber-50/60'
                            : phase === 'open'
                              ? 'border-emerald-300 bg-emerald-50/60'
                              : 'border-teal-200 bg-teal-50/50',
                        ].join(' ')}
                      >
                        <div className="space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <div className="text-sm font-semibold text-slate-900 leading-snug">
                              {p.subject}
                              {p.isLab ? ' (Lab)' : ''}
                            </div>
                            <span className="text-[11px] font-mono font-semibold text-teal-800 whitespace-nowrap">
                              {formatTime12h(p.startTime)}–{formatTime12h(p.endTime)}
                            </span>
                          </div>
                          <div className="text-xs text-slate-600 font-mono">
                            {p.semesterLabel}
                            {p.subjectCode ? ` · ${p.subjectCode}` : ''}
                            {p.room ? ` · Rm ${p.room}` : ''}
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-1 text-xs pt-0.5">
                            <span
                              className={
                                p.assignedTeacherName
                                  ? 'text-slate-800 font-medium truncate'
                                  : 'text-amber-700 font-medium'
                              }
                            >
                              {p.assignedTeacherName || p.teacherNameInTable || 'Unassigned'}
                            </span>
                            <span className={`text-[11px] font-semibold ${statusClass}`}>
                              {statusLabel}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleLaunch(p)}
                          className="h-8 px-3 rounded-lg bg-white border border-teal-200 text-teal-800 text-xs font-semibold hover:bg-teal-50 flex items-center justify-center gap-1.5"
                        >
                          <Play className="w-3 h-3" />
                          {matchedSession ? 'Open custom / override' : 'Launch session'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Full Weekly Schedule */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Weekly schedule (Mon–Sat)
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {TIMETABLE_DAYS.map((day) => {
                const dayList = visiblePeriods.filter((p) => p.day === day);
                if (dayList.length === 0) return null;
                const isToday = day === todayDay;
                return (
                  <div
                    key={day}
                    className={[
                      'rounded-xl border overflow-hidden',
                      isToday ? 'border-teal-300 bg-teal-50/30' : 'border-slate-200 bg-slate-50/50',
                    ].join(' ')}
                  >
                    <div className="px-3.5 py-2 bg-white border-b border-slate-200 flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-900">
                        {day}
                        {isToday ? ' (Today)' : ''}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500">
                        {dayList.length} period{dayList.length === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div className="divide-y divide-slate-200/70">
                      {dayList.map((p) => (
                        <div
                          key={`${p.timetableId}_${p.id}`}
                          className="px-3.5 py-2.5 bg-white/80 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="text-xs font-semibold text-slate-900 truncate">
                              {p.subject}
                              {p.isLab ? ' (Lab)' : ''}
                            </div>
                            <div className="text-[11px] font-mono text-slate-600 truncate">
                              {formatTime12h(p.startTime)}–{formatTime12h(p.endTime)} · Sem {p.sem}
                              {p.room ? ` · ${p.room}` : ''}
                            </div>
                            {scope === 'all' && isHodOrAdmin && (
                              <div className="text-[11px] text-emerald-700 truncate">
                                {p.assignedTeacherName || 'Unassigned'}
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => handleLaunch(p)}
                            aria-label={`Launch ${p.subject} on ${day}`}
                            className="h-7 px-2.5 rounded-md bg-sky-50 border border-sky-200 text-sky-800 text-[11px] font-semibold hover:bg-sky-100 shrink-0 flex items-center gap-1"
                          >
                            <Play className="w-2.5 h-2.5" />
                            Launch
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
