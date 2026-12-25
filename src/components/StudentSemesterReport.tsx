import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CalendarRange, MailCheck } from 'lucide-react';
import type {
  AttendanceRecord,
  LiveAttendanceSession,
  MonthlyNotificationLog,
  SelfAttendanceRecord,
  SemesterConfig,
} from '../types/attendance';
import { formatShortDate } from '../lib/imageUtils';
import { formatMonthLabel } from '../lib/gmailService';
import {
  DEFAULT_ALERT_BUFFER_PCT,
  DEFAULT_MIN_ATTENDANCE_PCT,
  calculateSemesterDeduction,
  evaluateAttendanceRisk,
  findSemesterConfig,
  formatPct,
} from '../lib/thresholdUtils';

interface StudentSemesterReportProps {
  studentSem?: number;
  studentEmail?: string;
  liveSessions: LiveAttendanceSession[];
  selfAttendance: SelfAttendanceRecord[];
  records: AttendanceRecord[];
  semesterConfigs: SemesterConfig[];
  notificationLogs: MonthlyNotificationLog[];
  minAttendancePct?: number;
  alertBufferPct?: number;
}

const BAR_COLORS = ['#0D9488', '#2563EB', '#7C3AED', '#0284C7', '#D97706', '#E11D48'];

export function StudentSemesterReport({
  studentSem,
  studentEmail,
  liveSessions,
  selfAttendance,
  records,
  semesterConfigs,
  notificationLogs,
  minAttendancePct = DEFAULT_MIN_ATTENDANCE_PCT,
  alertBufferPct = DEFAULT_ALERT_BUFFER_PCT,
}: StudentSemesterReportProps) {
  const [selectedSem, setSelectedSem] = useState<'all' | number>(
    studentSem && studentSem >= 1 && studentSem <= 8 ? studentSem : 'all'
  );

  const sessionMap = useMemo(
    () => new Map(liveSessions.map((s) => [s.id, s])),
    [liveSessions]
  );

  const availableSemesters = useMemo(() => {
    const set = new Set<number>();
    if (studentSem) set.add(studentSem);
    for (const c of semesterConfigs) set.add(c.sem);
    for (const r of selfAttendance) if (r.sem >= 1 && r.sem <= 8) set.add(r.sem);
    return Array.from(set).sort((a, b) => a - b);
  }, [studentSem, semesterConfigs, selfAttendance]);

  const activeSemesterConfig = useMemo(() => {
    if (selectedSem === 'all') return null;
    return semesterConfigs.find((c) => c.sem === selectedSem) ?? null;
  }, [semesterConfigs, selectedSem]);

  const subjectSummary = useMemo(() => {
    const buckets = new Map<
      string,
      {
        key: string;
        subjectName: string;
        subjectCode: string;
        present: number;
        late: number;
        absent: number;
        total: number;
        rate: number;
        rangeLabel: string;
        semesterDays: number;
        lossPerMissPct: number;
        totalLostPct: number;
      }
    >();

    const matchesSelectedSemester = (dateStr: string, recordSem?: number) => {
      if (selectedSem === 'all') return true;
      if (activeSemesterConfig) {
        return dateStr >= activeSemesterConfig.startDate && dateStr <= activeSemesterConfig.endDate;
      }
      if (typeof recordSem === 'number') {
        return recordSem === selectedSem;
      }
      return true;
    };

    const addToBucket = (
      subjectName: string,
      subjectCode: string,
      status: 'present' | 'late' | 'absent' | 'excused',
      rangeLabel: string,
      cfgForRow: SemesterConfig | null
    ) => {
      const cleanName = subjectName.trim() || 'General Attendance';
      const cleanCode = subjectCode.trim().toUpperCase();
      const key = `${cleanCode || cleanName.toLowerCase()}`;
      if (!buckets.has(key)) {
        buckets.set(key, {
          key,
          subjectName: cleanName,
          subjectCode: cleanCode,
          present: 0,
          late: 0,
          absent: 0,
          total: 0,
          rate: 0,
          rangeLabel,
          semesterDays: 0,
          lossPerMissPct: 0,
          totalLostPct: 0,
        });
      }
      const b = buckets.get(key)!;
      if (status === 'present') b.present += 1;
      else if (status === 'late') b.late += 1;
      else if (status === 'absent') b.absent += 1;
      if (status !== 'excused') b.total += 1;

      if (cfgForRow) {
        const calc = calculateSemesterDeduction(
          b.absent,
          cfgForRow.startDate,
          cfgForRow.endDate,
          minAttendancePct
        );
        if (calc.hasSemesterRange) {
          b.semesterDays = calc.totalDays;
          b.lossPerMissPct = calc.lossPerMissPct;
          b.totalLostPct = calc.totalLostPct;
          b.rate = calc.remainingPct;
          return;
        }
      }
      b.rate = b.total > 0 ? Math.round(((b.present + b.late) / b.total) * 100) : 0;
    };

    for (const entry of selfAttendance) {
      if (!matchesSelectedSemester(entry.date, entry.sem)) continue;
      const linkedSession = entry.sessionId ? sessionMap.get(entry.sessionId) : undefined;
      const subjectName =
        entry.subject || linkedSession?.subject || entry.sessionTitle || 'Attendance';
      const subjectCode = entry.subjectCode || linkedSession?.subjectCode || '';
      const cfgForSem = findSemesterConfig(
        semesterConfigs,
        selectedSem === 'all' ? entry.sem : selectedSem
      );
      const rangeLabel = cfgForSem
        ? `${formatShortDate(cfgForSem.startDate)} – ${formatShortDate(cfgForSem.endDate)}`
        : 'Date range not set';
      addToBucket(subjectName, subjectCode, entry.status, rangeLabel, cfgForSem);
    }

    for (const rec of records) {
      if (!matchesSelectedSemester(rec.sessionDate || '', undefined)) continue;
      const cfgForRow =
        activeSemesterConfig ?? findSemesterConfig(semesterConfigs, studentSem);
      const rangeLabel = cfgForRow
        ? `${formatShortDate(cfgForRow.startDate)} – ${formatShortDate(cfgForRow.endDate)}`
        : 'Date range not set';
      addToBucket(rec.className || 'Class session', '', rec.status, rangeLabel, cfgForRow);
    }

    return Array.from(buckets.values()).sort((a, b) => a.subjectName.localeCompare(b.subjectName));
  }, [selfAttendance, records, sessionMap, semesterConfigs, selectedSem, activeSemesterConfig, minAttendancePct, studentSem]);

  return (
    <div className="space-y-6">
      {/* Semester-wise & Subject-wise Attendance Report */}
      <section className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 bg-gradient-to-r from-indigo-50 to-teal-50/60 border-b border-indigo-200/60 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <CalendarRange className="w-4 h-4 text-indigo-700" />
              <h3 className="text-sm font-semibold text-indigo-950">
                Subject-wise attendance report (Semester-wise)
              </h3>
            </div>
            <p className="text-xs text-slate-600">
              {activeSemesterConfig
                ? (() => {
                    const calc = calculateSemesterDeduction(
                      0,
                      activeSemesterConfig.startDate,
                      activeSemesterConfig.endDate,
                      minAttendancePct
                    );
                    return `${activeSemesterConfig.label}: ${formatShortDate(activeSemesterConfig.startDate)} → ${formatShortDate(activeSemesterConfig.endDate)}${calc.hasSemesterRange ? ` · ${calc.totalDays} days total (100% base, −${formatPct(calc.lossPerMissPct)} per missed class)` : ''}`;
                  })()
                : selectedSem === 'all'
                  ? 'Showing all semesters across your enrolled subjects.'
                  : `Semester ${selectedSem} · Teacher has not added start/end dates for this semester yet.`}
            </p>
          </div>

          <select
            value={selectedSem}
            onChange={(e) => {
              const val = e.target.value;
              setSelectedSem(val === 'all' ? 'all' : Number(val));
            }}
            aria-label="Filter report by semester"
            className="h-9 px-3 rounded-lg bg-white border border-indigo-200 text-xs font-medium text-slate-800 outline-none focus:border-indigo-500"
          >
            <option value="all">All semesters</option>
            {availableSemesters.map((s) => (
              <option key={s} value={s}>
                Semester {s}
              </option>
            ))}
          </select>
        </div>

        {subjectSummary.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No subject-wise attendance records found for{' '}
            {selectedSem === 'all' ? 'any semester' : `Semester ${selectedSem}`} yet.
          </div>
        ) : (
          <div className="p-5 space-y-5">
            <div className="h-48 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={subjectSummary} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="subjectCode"
                    tick={{ fill: '#64748B', fontSize: 11 }}
                    tickFormatter={(v, i) => v || subjectSummary[i]?.subjectName?.slice(0, 10) || ''}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis domain={[0, 100]} tick={{ fill: '#64748B', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0F172A',
                      border: 'none',
                      borderRadius: '10px',
                      color: '#F8FAFC',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="rate" name="Attendance %" radius={[8, 8, 0, 0]}>
                    {subjectSummary.map((entry, idx) => (
                      <Cell key={entry.key} fill={BAR_COLORS[idx % BAR_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4">Subject</th>
                    <th className="py-2.5 px-4">Semester dates</th>
                    <th className="py-2.5 px-4">Present</th>
                    <th className="py-2.5 px-4">Absent</th>
                    <th className="py-2.5 px-4">Per-miss loss</th>
                    <th className="py-2.5 px-4">Attendance %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {subjectSummary.map((row) => {
                    const risk = evaluateAttendanceRisk(
                      row.present + row.late,
                      row.total,
                      minAttendancePct,
                      alertBufferPct,
                      row.semesterDays > 0
                        ? { semesterDays: row.semesterDays, absentCount: row.absent }
                        : undefined
                    );
                    return (
                    <tr key={row.key} className="hover:bg-slate-50/60">
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900">{row.subjectName}</div>
                        {row.subjectCode && (
                          <div className="text-[11px] font-mono text-indigo-700">
                            {row.subjectCode}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600">
                        <div className="font-mono">{row.rangeLabel}</div>
                        {row.semesterDays > 0 && (
                          <div className="text-[11px] text-indigo-700 font-medium">
                            {row.semesterDays} days total
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs font-semibold text-emerald-700">
                        {row.present + row.late}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs font-semibold text-rose-700">
                        {row.absent}
                      </td>
                      <td className="py-2.5 px-4 text-xs font-mono">
                        {row.semesterDays > 0 ? (
                          <div>
                            <div className="text-slate-700">
                              −{formatPct(row.lossPerMissPct)}/miss
                            </div>
                            {row.totalLostPct > 0 && (
                              <div className="text-[11px] font-semibold text-rose-700">
                                −{formatPct(row.totalLostPct)} lost
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-2">
                          <div className="w-16 h-2 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className={[
                                'h-full rounded-full',
                                risk.level === 'critical'
                                  ? 'bg-rose-500'
                                  : risk.level === 'warning'
                                    ? 'bg-amber-500'
                                    : 'bg-emerald-500',
                              ].join(' ')}
                              style={{ width: `${Math.min(100, Math.max(0, row.rate))}%` }}
                            />
                          </div>
                          <span
                            className={[
                              'font-mono text-xs font-semibold',
                              risk.level === 'critical'
                                ? 'text-rose-700'
                                : risk.level === 'warning'
                                  ? 'text-amber-700'
                                  : 'text-emerald-700',
                            ].join(' ')}
                          >
                            {formatPct(row.rate)}
                          </span>
                        </div>
                        {(risk.level === 'critical' || risk.level === 'warning') && (
                          <div
                            className={[
                              'text-[11px] mt-0.5 font-medium',
                              risk.level === 'critical' ? 'text-rose-700' : 'text-amber-700',
                            ].join(' ')}
                          >
                            {risk.level === 'critical'
                              ? `Below ${minAttendancePct}% minimum`
                              : `Close to ${minAttendancePct}% minimum`}
                          </div>
                        )}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Monthly Gmail Notification History */}
      <section className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 bg-gradient-to-r from-rose-50 to-orange-50/60 border-b border-rose-200/60 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MailCheck className="w-4 h-4 text-rose-700" />
            <h3 className="text-sm font-semibold text-rose-950">
              Monthly Gmail notifications ({notificationLogs.length})
            </h3>
          </div>
          {studentEmail && (
            <span className="text-xs font-mono text-rose-800/80">{studentEmail}</span>
          )}
        </div>

        {notificationLogs.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No monthly attendance email notifications sent yet. Your teacher will send your monthly summary to your registered Gmail address.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {notificationLogs.map((log) => (
              <div
                key={log.id}
                className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="font-semibold text-slate-900">
                    {formatMonthLabel(log.month)} · {log.subject} ({log.subjectCode})
                  </div>
                  <div className="text-slate-500 font-mono">
                    Sent to {log.studentEmail}
                  </div>
                </div>
                <div className="font-mono font-semibold flex items-center gap-3">
                  <span className="text-emerald-700">{log.presentCount} present</span>
                  <span className="text-rose-700">{log.absentCount} absent</span>
                  <span className={log.attendanceRate >= 75 ? 'text-emerald-700' : 'text-rose-700'}>
                    {log.attendanceRate}%
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
