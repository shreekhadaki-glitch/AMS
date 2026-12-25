import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  CalendarCheck2,
  FileSpreadsheet,
  GraduationCap,
  Loader2,
  ScanFace,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import type {
  AttendanceSession,
  ClassRoom,
  NavSection,
  Student,
  UserRole,
} from '../../types/attendance';
import { formatShortDate } from '../../lib/imageUtils';

interface AdminDashboardProps {
  classes: ClassRoom[];
  students: Student[];
  sessions: AttendanceSession[];
  registrationCount: number;
  selfAttendanceCount: number;
  clearingData: boolean;
  onClearAllStudentData: () => Promise<void>;
  onNavigate: (section: NavSection) => void;
  onSwitchViewRole?: (role: UserRole) => void;
}

export function AdminDashboard({
  classes,
  students,
  sessions,
  registrationCount,
  selfAttendanceCount,
  clearingData,
  onClearAllStudentData,
  onNavigate,
  onSwitchViewRole,
}: AdminDashboardProps) {
  const [confirmClear, setConfirmClear] = useState(false);
  const totalClearable =
    students.length + sessions.length + registrationCount + selfAttendanceCount;

  const enrolledCount = useMemo(
    () => students.filter((s) => s.faceEnrolled).length,
    [students]
  );

  const coveragePct = students.length > 0 ? Math.round((enrolledCount / students.length) * 100) : 0;

  const avgAttendance = useMemo(() => {
    const totals = sessions.reduce(
      (acc, s) => {
        acc.attended += s.presentCount + s.lateCount;
        acc.total += s.totalCount;
        return acc;
      },
      { attended: 0, total: 0 }
    );
    if (totals.total === 0) return 0;
    return Math.round((totals.attended / totals.total) * 100);
  }, [sessions]);

  const trendData = useMemo(() => {
    return [...sessions]
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-8)
      .map((s) => ({
        label: s.date.slice(5),
        present: s.presentCount,
        late: s.lateCount,
        absent: s.absentCount,
      }));
  }, [sessions]);

  if (classes.length === 0 && students.length === 0) {
    return (
      <div className="max-w-3xl mx-auto py-14 px-6 space-y-6">
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="bg-gradient-to-r from-indigo-600 via-blue-600 to-teal-500 p-8 text-white space-y-3">
            <div className="w-11 h-11 rounded-xl bg-white/20 text-white flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <h2 className="text-2xl font-semibold tracking-tight font-display">
              Admin Control Center
            </h2>
            <p className="text-sm text-blue-50 leading-relaxed max-w-lg">
              Manage registered teachers, students, roles, and attendance oversight from one place.
            </p>
          </div>
          <div className="p-6 grid grid-cols-1 sm:grid-cols-3 gap-3 border-b border-slate-100">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
              <div className="text-xs text-slate-500">Registered students</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                {registrationCount}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
              <div className="text-xs text-slate-500">Self check-ins</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                {selfAttendanceCount}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
              <div className="text-xs text-slate-500">Recorded sessions</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                {sessions.length}
              </div>
            </div>
          </div>
          <div className="p-6 flex flex-wrap items-center gap-3">
            {onSwitchViewRole && (
              <button
                type="button"
                onClick={() => onSwitchViewRole('teacher')}
                className="h-10 px-5 rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600 text-white text-sm font-medium hover:from-indigo-500 hover:to-blue-500 flex items-center gap-1.5 transition-colors"
              >
                <UserCheck className="w-4 h-4" />
                Open Teacher Dashboard
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('users')}
              className="h-10 px-4 rounded-lg border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 flex items-center gap-1.5 transition-colors"
            >
              <ShieldCheck className="w-4 h-4" />
              Users &amp; roles
            </button>
            {onSwitchViewRole && (
              <button
                type="button"
                onClick={() => onSwitchViewRole('student')}
                className="h-10 px-4 rounded-lg border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 flex items-center gap-1.5 transition-colors"
              >
                <GraduationCap className="w-4 h-4" />
                Student view
              </button>
            )}
            {totalClearable > 0 && (
              <button
                type="button"
                disabled={clearingData}
                onClick={onClearAllStudentData}
                className="h-10 px-4 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-sm font-medium hover:bg-rose-100 disabled:opacity-60 flex items-center gap-1.5 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                {clearingData ? 'Clearing...' : `Clear ${totalClearable} student records`}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-6">
      {/* Vibrant Welcome Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-indigo-600 via-blue-600 to-teal-500 p-6 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-2xl font-semibold font-display tracking-tight">
            Institution Control Center
          </h2>
          <p className="text-sm text-blue-50">
            Administrator access · Full create, edit, and role management privileges
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('scan')}
            className="h-9 px-4 rounded-lg bg-white text-indigo-700 text-xs font-semibold hover:bg-blue-50 flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <ScanFace className="w-3.5 h-3.5" />
            Take face scan
          </button>
          <button
            type="button"
            onClick={() => onNavigate('users')}
            className="h-9 px-3.5 rounded-lg bg-white/15 border border-white/25 text-white text-xs font-medium hover:bg-white/25 flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Manage roles
          </button>
        </div>
      </div>

      {/* 4-Column Vibrant KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-gradient-to-br from-indigo-600 to-blue-700 text-white p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-indigo-100">Registered students</span>
            <span className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center">
              <UserCheck className="w-4 h-4" />
            </span>
          </div>
          <div>
            <div className="text-3xl font-semibold font-mono tabular-nums">
              {registrationCount}
            </div>
            <div className="text-xs text-indigo-100 mt-0.5">
              Self-registered profiles
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-emerald-50">Total students</span>
            <span className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center">
              <GraduationCap className="w-4 h-4" />
            </span>
          </div>
          <div>
            <div className="text-3xl font-semibold font-mono tabular-nums">
              {students.length}
            </div>
            <div className="text-xs text-emerald-50 mt-0.5 tabular-nums">
              {enrolledCount} face enrolled ({coveragePct}%)
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-amber-500 to-orange-500 text-white p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-amber-50">Platform attendance</span>
            <span className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center">
              <Activity className="w-4 h-4" />
            </span>
          </div>
          <div>
            <div className="text-3xl font-semibold font-mono tabular-nums">
              {sessions.length > 0 ? `${avgAttendance}%` : '—'}
            </div>
            <div className="text-xs text-amber-50 mt-0.5">
              Across all classes
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-sky-500 to-cyan-600 text-white p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-sky-50">Recorded sessions</span>
            <span className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center">
              <CalendarCheck2 className="w-4 h-4" />
            </span>
          </div>
          <div>
            <div className="text-3xl font-semibold font-mono tabular-nums">
              {sessions.length}
            </div>
            <div className="text-xs text-sky-50 mt-0.5">
              Audit history logs
            </div>
          </div>
        </div>
      </div>

      {/* Quick Admin Controls */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('scan')}
          className="bg-white border border-indigo-100 hover:border-indigo-300 rounded-xl p-4 text-left flex items-center gap-3 transition-colors"
        >
          <span className="w-10 h-10 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <ScanFace className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 truncate">Take attendance</div>
            <div className="text-xs text-slate-500 truncate">Camera face scan</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('reports')}
          className="bg-white border border-teal-100 hover:border-teal-300 rounded-xl p-4 text-left flex items-center gap-3 transition-colors"
        >
          <span className="w-10 h-10 rounded-lg bg-teal-50 text-teal-600 flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 truncate">Reports</div>
            <div className="text-xs text-slate-500 truncate">Attendance logs</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('students')}
          className="bg-white border border-sky-100 hover:border-sky-300 rounded-xl p-4 text-left flex items-center gap-3 transition-colors"
        >
          <span className="w-10 h-10 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 truncate">Enroll faces</div>
            <div className="text-xs text-slate-500 truncate">Manage roster</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('users')}
          className="bg-white border border-amber-100 hover:border-amber-300 rounded-xl p-4 text-left flex items-center gap-3 transition-colors"
        >
          <span className="w-10 h-10 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 truncate">Users &amp; roles</div>
            <div className="text-xs text-slate-500 truncate">Assign logins</div>
          </div>
        </button>
      </div>

      {/* Analytics + Audit Log */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-stretch">
        <div className="lg:col-span-3 bg-white border border-slate-200/80 rounded-2xl p-6 flex flex-col gap-4 min-h-[310px]">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Attendance volume by status
              </h3>
              <p className="text-xs text-slate-500">
                Present (emerald) · Late (amber) · Absent (rose)
              </p>
            </div>
          </div>

          {trendData.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-sm text-slate-500">
              Run a face scan session to populate trend metrics.
            </div>
          ) : (
            <div className="flex-1 min-h-[210px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trendData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: '#64748B', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: '#64748B', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0F172A',
                      border: 'none',
                      borderRadius: '10px',
                      color: '#F8FAFC',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="present" name="Present" stackId="a" fill="#10B981" />
                  <Bar dataKey="late" name="Late" stackId="a" fill="#F59E0B" />
                  <Bar dataKey="absent" name="Absent" stackId="a" fill="#F43F5E" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-2 bg-white border border-slate-200/80 rounded-2xl p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Recent session log</h3>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-medium text-indigo-600 hover:text-indigo-800 hover:underline underline-offset-4"
            >
              View all
            </button>
          </div>
          {sessions.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-500">
              No sessions recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {sessions.slice(0, 5).map((s) => {
                const rate = s.totalCount > 0 ? Math.round(((s.presentCount + s.lateCount) / s.totalCount) * 100) : 0;
                const rateColor =
                  rate >= 80 ? 'text-emerald-600' : rate >= 60 ? 'text-amber-600' : 'text-rose-600';
                return (
                  <div key={s.id} className="py-2.5 flex items-center justify-between gap-3 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">{s.className}</div>
                      <div className="text-xs text-slate-500 tabular-nums">
                        {formatShortDate(s.date)} · {s.presentCount + s.lateCount}/{s.totalCount} attended
                      </div>
                    </div>
                    <span className={`text-sm font-semibold font-mono tabular-nums shrink-0 ${rateColor}`}>
                      {rate}%
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Admin Data Reset Bar */}
      <div className="bg-white border border-rose-200/80 rounded-2xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h3 className="text-sm font-semibold text-slate-900">
            Reset all student data to zero
          </h3>
          <p className="text-xs text-slate-500">
            Clears {students.length} roster students, {registrationCount} registrations, {sessions.length} sessions, and {selfAttendanceCount} self check-ins while keeping your classes.
          </p>
        </div>

        {confirmClear ? (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={clearingData}
              onClick={async () => {
                await onClearAllStudentData();
                setConfirmClear(false);
              }}
              className="h-9 px-3.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-60 flex items-center gap-1.5 whitespace-nowrap"
            >
              {clearingData ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Trash2 className="w-3.5 h-3.5" />
              )}
              {clearingData ? 'Clearing...' : 'Confirm clear all'}
            </button>
            <button
              type="button"
              disabled={clearingData}
              onClick={() => setConfirmClear(false)}
              className="h-9 px-3 rounded-lg bg-slate-100 text-slate-700 text-xs font-medium hover:bg-slate-200"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={clearingData || totalClearable === 0}
            onClick={() => setConfirmClear(true)}
            className="h-9 px-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold hover:bg-rose-100 disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {totalClearable === 0 ? 'All student data is zero' : 'Clear all student data'}
          </button>
        )}
      </div>
    </div>
  );
}
