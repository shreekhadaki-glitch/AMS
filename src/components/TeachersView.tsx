import { useMemo, useState } from 'react';
import {
  CalendarClock,
  Eye,
  Mail,
  RefreshCw,
  Search,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  TIMETABLE_DAYS,
  type LiveAttendanceSession,
  type SemesterTimetable,
  type TeacherRegistration,
} from '../types/attendance';
import { formatTime12h } from '../lib/geoUtils';
import { todayIsoDate } from '../lib/imageUtils';
import { getTodayWeekday } from '../lib/dailyScheduleUtils';

interface TeachersViewProps {
  teachers: TeacherRegistration[];
  timetables: SemesterTimetable[];
  liveSessions: LiveAttendanceSession[];
  refreshing?: boolean;
  onRefreshTeachers?: () => Promise<void>;
}

interface TeacherStats {
  weeklyPeriods: number;
  todayPeriods: number;
  subjects: string[];
  todaySessionsCount: number;
  periods: Array<{
    key: string;
    day: string;
    startTime: string;
    endTime: string;
    subject: string;
    subjectCode: string;
    sem: number;
    room: string;
    isLab: boolean;
  }>;
}

export function TeachersView({
  teachers,
  timetables,
  liveSessions,
  refreshing = false,
  onRefreshTeachers,
}: TeachersViewProps) {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'hod' | 'professor'>('all');
  const [selectedTeacher, setSelectedTeacher] = useState<TeacherRegistration | null>(null);

  const todayIso = useMemo(() => todayIsoDate(), []);
  const todayDay = useMemo(() => getTodayWeekday(), []);

  const statsByKey = useMemo(() => {
    const map = new Map<string, TeacherStats>();

    const ensure = (key: string): TeacherStats => {
      let existing = map.get(key);
      if (!existing) {
        existing = {
          weeklyPeriods: 0,
          todayPeriods: 0,
          subjects: [],
          todaySessionsCount: 0,
          periods: [],
        };
        map.set(key, existing);
      }
      return existing;
    };

    const getKey = (email?: string, uid?: string) =>
      (email || '').trim().toLowerCase() || (uid || '').trim();

    for (const t of teachers) {
      ensure(getKey(t.email, t.uid));
    }

    for (const tt of timetables) {
      for (const p of tt.periods) {
        const key = getKey(p.assignedTeacherEmail, p.assignedTeacherUid);
        if (!key) continue;
        const st = ensure(key);
        st.weeklyPeriods += 1;
        if (todayDay && p.day === todayDay) st.todayPeriods += 1;
        const subjLabel = p.subjectCode
          ? `${p.subject} (${p.subjectCode})`
          : p.subject;
        if (subjLabel && !st.subjects.includes(subjLabel)) {
          st.subjects.push(subjLabel);
        }
        st.periods.push({
          key: `${tt.id}_${p.id}`,
          day: p.day,
          startTime: p.startTime,
          endTime: p.endTime,
          subject: p.subject,
          subjectCode: p.subjectCode,
          sem: tt.sem,
          room: p.room,
          isLab: p.isLab,
        });
      }
    }

    for (const ses of liveSessions) {
      if (ses.date !== todayIso) continue;
      const key = getKey(ses.teacherEmail, ses.teacherUid);
      if (!key) continue;
      ensure(key).todaySessionsCount += 1;
    }

    for (const st of map.values()) {
      st.periods.sort(
        (a, b) =>
          TIMETABLE_DAYS.indexOf(a.day as (typeof TIMETABLE_DAYS)[number]) -
            TIMETABLE_DAYS.indexOf(b.day as (typeof TIMETABLE_DAYS)[number]) ||
          a.startTime.localeCompare(b.startTime)
      );
    }

    return map;
  }, [teachers, timetables, liveSessions, todayDay, todayIso]);

  const getTeacherStats = (t: TeacherRegistration): TeacherStats => {
    const emailKey = (t.email || '').trim().toLowerCase();
    return (
      (emailKey ? statsByKey.get(emailKey) : undefined) ||
      statsByKey.get(t.uid) || {
        weeklyPeriods: 0,
        todayPeriods: 0,
        subjects: [],
        todaySessionsCount: 0,
        periods: [],
      }
    );
  };

  const counts = useMemo(() => {
    let hod = 0;
    let professor = 0;
    let todayAssigned = 0;
    for (const t of teachers) {
      if (t.designation === 'hod') hod += 1;
      else professor += 1;
      todayAssigned += getTeacherStats(t).todayPeriods;
    }
    return {
      total: teachers.length,
      hod,
      professor,
      todayAssigned,
    };
  }, [teachers, statsByKey]);

  const filteredTeachers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return teachers.filter((t) => {
      if (roleFilter !== 'all' && t.designation !== roleFilter) return false;
      if (!q) return true;
      const st = getTeacherStats(t);
      return (
        t.fullName.toLowerCase().includes(q) ||
        t.email.toLowerCase().includes(q) ||
        (t.subject || '').toLowerCase().includes(q) ||
        (t.subjectCode || '').toLowerCase().includes(q) ||
        st.subjects.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [teachers, search, roleFilter, statsByKey]);

  const activeModalTeacher = selectedTeacher
    ? teachers.find((t) => t.uid === selectedTeacher.uid) || selectedTeacher
    : null;
  const activeModalStats = activeModalTeacher
    ? getTeacherStats(activeModalTeacher)
    : null;

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-6">
      {/* Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3.5">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <Users className="w-3.5 h-3.5" />
            <span>Total teachers</span>
          </div>
          <div className="mt-1 text-2xl font-semibold font-display tabular-nums text-slate-900">
            {counts.total}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3.5">
          <div className="flex items-center gap-1.5 text-xs text-indigo-700">
            <UserCheck className="w-3.5 h-3.5" />
            <span>HOD</span>
          </div>
          <div className="mt-1 text-2xl font-semibold font-display tabular-nums text-indigo-800">
            {counts.hod}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3.5">
          <div className="flex items-center gap-1.5 text-xs text-teal-700">
            <UserCheck className="w-3.5 h-3.5" />
            <span>Professors</span>
          </div>
          <div className="mt-1 text-2xl font-semibold font-display tabular-nums text-teal-800">
            {counts.professor}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3.5">
          <div className="flex items-center gap-1.5 text-xs text-emerald-700">
            <CalendarClock className="w-3.5 h-3.5" />
            <span>Periods today</span>
          </div>
          <div className="mt-1 text-2xl font-semibold font-display tabular-nums text-emerald-800">
            {counts.todayAssigned}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 h-9 px-3 rounded-lg bg-white border border-slate-200 w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, or subject"
              className="flex-1 bg-transparent text-sm outline-none placeholder:text-slate-400"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as 'all' | 'hod' | 'professor')}
            aria-label="Filter by role"
            className="h-9 px-3 rounded-lg bg-white border border-slate-200 text-sm text-slate-700 outline-none focus:border-slate-500"
          >
            <option value="all">All roles</option>
            <option value="hod">HOD</option>
            <option value="professor">Professor</option>
          </select>
        </div>

        {onRefreshTeachers && (
          <button
            type="button"
            disabled={refreshing}
            onClick={onRefreshTeachers}
            className="h-9 px-3.5 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 flex items-center gap-1.5"
          >
            <RefreshCw className={refreshing ? 'w-3.5 h-3.5 animate-spin' : 'w-3.5 h-3.5'} />
            {refreshing ? 'Refreshing...' : 'Refresh list'}
          </button>
        )}
      </div>

      {/* Faculty Table */}
      {filteredTeachers.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl px-6 py-12 text-center space-y-1.5">
          <div className="text-sm font-medium text-slate-800">No teachers found</div>
          <p className="text-xs text-slate-500">
            {teachers.length === 0
              ? 'Registered teachers will appear here automatically once they sign up as a teacher.'
              : 'Try adjusting your search or role filter.'}
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Teacher</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Assigned subjects</th>
                  <th className="py-3 px-4 text-right">Today</th>
                  <th className="py-3 px-4 text-right">Weekly</th>
                  <th className="py-3 px-4 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTeachers.map((t) => {
                  const st = getTeacherStats(t);
                  const subjectSummary =
                    st.subjects.length > 0
                      ? st.subjects.join(', ')
                      : t.subject
                        ? `${t.subject}${t.subjectCode ? ` (${t.subjectCode})` : ''}`
                        : 'Assigned via timetable';
                  return (
                    <tr key={t.uid} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3 min-w-[200px]">
                          <span className="w-9 h-9 rounded-full bg-gradient-to-br from-teal-500 to-emerald-600 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                            {(t.fullName || 'T').charAt(0).toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 truncate">
                              {t.fullName}
                            </div>
                            <div className="text-xs text-slate-500 truncate flex items-center gap-1">
                              <Mail className="w-3 h-3 shrink-0 text-slate-400" />
                              {t.email || 'No email recorded'}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={[
                            'inline-flex items-center text-xs font-semibold px-2.5 py-0.5 rounded-md border',
                            t.designation === 'hod'
                              ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                              : 'bg-teal-50 border-teal-200 text-teal-700',
                          ].join(' ')}
                        >
                          {t.designation === 'hod' ? 'HOD' : 'Professor'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 max-w-[280px] truncate">
                        {subjectSummary}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                        <span
                          className={
                            st.todayPeriods > 0
                              ? 'font-semibold text-emerald-700'
                              : 'text-slate-400'
                          }
                        >
                          {st.todayPeriods}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-700">
                        {st.weeklyPeriods}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedTeacher(t)}
                          className="h-8 px-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          View
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Teacher Detail Modal */}
      {activeModalTeacher && activeModalStats && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs">
          <div className="w-full max-w-2xl max-h-[85vh] bg-white rounded-2xl border border-slate-200 shadow-xl flex flex-col overflow-hidden">
            <div className="px-6 py-4 bg-gradient-to-r from-teal-50 to-emerald-50 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-full bg-gradient-to-br from-teal-500 to-emerald-600 text-white text-sm font-semibold flex items-center justify-center shrink-0">
                  {(activeModalTeacher.fullName || 'T').charAt(0).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-semibold text-slate-900 truncate">
                      {activeModalTeacher.fullName}
                    </h3>
                    <span className="text-[11px] font-semibold uppercase text-teal-800 bg-white border border-teal-200 px-2 py-0.5 rounded-md">
                      {activeModalTeacher.designation === 'hod' ? 'HOD' : 'Professor'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 truncate">
                    {activeModalTeacher.email || 'No email recorded'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTeacher(null)}
                aria-label="Close teacher details"
                className="w-8 h-8 rounded-lg hover:bg-white/80 flex items-center justify-center text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                  <div className="text-[11px] text-slate-500">Weekly periods</div>
                  <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                    {activeModalStats.weeklyPeriods}
                  </div>
                </div>
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3">
                  <div className="text-[11px] text-emerald-700">
                    Today{todayDay ? ` (${todayDay.slice(0, 3)})` : ''}
                  </div>
                  <div className="text-xl font-semibold font-mono tabular-nums text-emerald-800 mt-0.5">
                    {activeModalStats.todayPeriods}
                  </div>
                </div>
                <div className="rounded-xl bg-sky-50 border border-sky-200 p-3">
                  <div className="text-[11px] text-sky-700">Today&apos;s sessions</div>
                  <div className="text-xl font-semibold font-mono tabular-nums text-sky-800 mt-0.5">
                    {activeModalStats.todaySessionsCount}
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Assigned timetable periods
                </h4>
                {activeModalStats.periods.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">
                    No periods assigned to this teacher yet. Assign periods in the Semester &amp; Timetable section on the dashboard.
                  </div>
                ) : (
                  <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                    {activeModalStats.periods.map((p) => {
                      const isToday = todayDay && p.day === todayDay;
                      return (
                        <div
                          key={p.key}
                          className={[
                            'px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs',
                            isToday ? 'bg-teal-50/60' : 'bg-white',
                          ].join(' ')}
                        >
                          <div className="min-w-0">
                            <span className="font-semibold text-slate-900">
                              {p.subject}
                              {p.isLab ? ' (Lab)' : ''}
                            </span>
                            <span className="text-slate-500 font-mono ml-2">
                              Sem {p.sem}
                              {p.subjectCode ? ` · ${p.subjectCode}` : ''}
                              {p.room ? ` · Rm ${p.room}` : ''}
                            </span>
                          </div>
                          <div className="font-mono text-slate-700 whitespace-nowrap">
                            <strong className={isToday ? 'text-teal-800' : 'text-slate-700'}>
                              {p.day.slice(0, 3)}
                            </strong>{' '}
                            {formatTime12h(p.startTime)}–{formatTime12h(p.endTime)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
