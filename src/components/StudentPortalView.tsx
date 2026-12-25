import { useEffect, useMemo, useRef, useState } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import {
  AlertTriangle,
  BellRing,
  CalendarDays,
  CheckCircle2,
  Clock,
  ShieldAlert,
  UserCheck,
  XCircle,
} from 'lucide-react';
import type {
  AttendancePolicy,
  AttendanceRecord,
  ClassRoom,
  LiveAttendanceSession,
  MonthlyNotificationLog,
  SelfAttendanceRecord,
  SemesterConfig,
  Student,
  StudentRegistration,
} from '../types/attendance';
import { formatShortDate } from '../lib/imageUtils';
import { formatDistance } from '../lib/geoUtils';
import {
  DEFAULT_ALERT_BUFFER_PCT,
  DEFAULT_MIN_ATTENDANCE_PCT,
  calculateSemesterDeduction,
  evaluateAttendanceRisk,
  findSemesterConfig,
  formatPct,
} from '../lib/thresholdUtils';
import { FaceCheckInCard } from './FaceCheckInCard';
import { StudentSemesterReport } from './StudentSemesterReport';

interface StudentPortalViewProps {
  enrollments: Student[];
  records: AttendanceRecord[];
  classes: ClassRoom[];
  registration: StudentRegistration | null;
  liveSessions: LiveAttendanceSession[];
  selfAttendance: SelfAttendanceRecord[];
  semesterConfigs: SemesterConfig[];
  notificationLogs: MonthlyNotificationLog[];
  attendancePolicy?: AttendancePolicy | null;
  onSelfAttendanceMarked: (record: SelfAttendanceRecord) => void;
  isAdminPreview: boolean;
  allStudents?: Student[];
  allRegistrations?: StudentRegistration[];
  studentEmail?: string;
}

export function StudentPortalView({
  enrollments,
  records,
  classes,
  registration,
  liveSessions,
  selfAttendance,
  semesterConfigs,
  notificationLogs,
  attendancePolicy,
  onSelfAttendanceMarked,
  isAdminPreview,
  allStudents = [],
  allRegistrations = [],
  studentEmail,
}: StudentPortalViewProps) {
  const previewOptions = useMemo(() => {
    if (!isAdminPreview) return [];
    const rosterItems = allStudents.map((s) => ({
      id: `stu:${s.id}`,
      label: `${s.rollNumber} — ${s.name}`,
      student: s,
      reg: null as StudentRegistration | null,
    }));
    const regItems = allRegistrations.map((r) => ({
      id: `reg:${r.uid}`,
      label: `${r.usn} — ${r.fullName} (${r.status})`,
      student: null as Student | null,
      reg: r,
    }));
    return [...regItems, ...rosterItems];
  }, [isAdminPreview, allStudents, allRegistrations]);

  const [previewStudentId, setPreviewStudentId] = useState<string>('');

  const activePreviewItem = useMemo(() => {
    if (!isAdminPreview || previewOptions.length === 0) return null;
    return previewOptions.find((o) => o.id === previewStudentId) ?? previewOptions[0];
  }, [isAdminPreview, previewOptions, previewStudentId]);

  const activeEnrollment = useMemo(() => {
    if (isAdminPreview) return activePreviewItem?.student ?? null;
    return enrollments[0] ?? null;
  }, [isAdminPreview, activePreviewItem, enrollments]);

  const effectiveRegistration = isAdminPreview
    ? (activePreviewItem?.reg ?? null)
    : registration;

  const [notifStatus, setNotifStatus] = useState<
    'default' | 'granted' | 'denied' | 'unsupported'
  >(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return window.Notification.permission;
  });
  const lastBrowserAlertRef = useRef<string>('');

  const classMap = useMemo(
    () => new Map(classes.map((c) => [c.id, c])),
    [classes]
  );

  const mergedLog = useMemo(() => {
    const selfRows = selfAttendance.map((s) => ({
      id: `self-${s.id}`,
      date: s.date,
      label: s.sessionTitle || 'Attendance session',
      status: s.status,
      verification:
        s.verification === 'auto_absent'
          ? s.note || 'Auto-marked absent (missed)'
          : typeof s.distanceMeters === 'number'
            ? `Face (${s.confidence}) · ${formatDistance(s.distanceMeters)}`
            : `Face match (${s.confidence})`,
    }));
    const sessionRows = records.map((rec) => ({
      id: `rec-${rec.sessionId}-${rec.id}`,
      date: rec.sessionDate || '',
      label: rec.className || 'Class session',
      status: rec.status,
      verification: rec.verification === 'face_auto' ? 'Face scan' : 'Manual',
    }));
    return [...selfRows, ...sessionRows].sort((a, b) => b.date.localeCompare(a.date));
  }, [records, selfAttendance]);

  const activeSemCfg = useMemo(
    () => findSemesterConfig(semesterConfigs, effectiveRegistration?.sem),
    [semesterConfigs, effectiveRegistration?.sem]
  );

  const stats = useMemo(() => {
    const present = mergedLog.filter((r) => r.status === 'present').length;
    const late = mergedLog.filter((r) => r.status === 'late').length;
    const absent = mergedLog.filter((r) => r.status === 'absent').length;
    const total = mergedLog.length;
    const rate = total > 0 ? Math.round(((present + late) / total) * 100) : 0;
    return { present, late, absent, total, rate };
  }, [mergedLog]);

  const semScopedAbsent = useMemo(() => {
    if (!activeSemCfg) return stats.absent;
    return mergedLog.filter(
      (r) =>
        r.status === 'absent' &&
        r.date >= activeSemCfg.startDate &&
        r.date <= activeSemCfg.endDate
    ).length;
  }, [activeSemCfg, mergedLog, stats.absent]);

  const minPct = attendancePolicy?.minAttendancePct ?? DEFAULT_MIN_ATTENDANCE_PCT;
  const bufferPct = attendancePolicy?.alertBufferPct ?? DEFAULT_ALERT_BUFFER_PCT;

  const semDeduction = useMemo(
    () =>
      activeSemCfg
        ? calculateSemesterDeduction(
            semScopedAbsent,
            activeSemCfg.startDate,
            activeSemCfg.endDate,
            minPct
          )
        : null,
    [activeSemCfg, semScopedAbsent, minPct]
  );

  const overallRisk = useMemo(
    () =>
      evaluateAttendanceRisk(
        stats.present + stats.late,
        stats.total,
        minPct,
        bufferPct,
        semDeduction?.hasSemesterRange
          ? { semesterDays: semDeduction.totalDays, absentCount: semScopedAbsent }
          : undefined
      ),
    [stats.present, stats.late, stats.total, minPct, bufferPct, semDeduction, semScopedAbsent]
  );

  const pieData = useMemo(() => {
    if (semDeduction?.hasSemesterRange) {
      return [
        { name: 'Remaining %', value: semDeduction.remainingPct, color: '#10B981' },
        { name: 'Missed deduction %', value: semDeduction.totalLostPct, color: '#F43F5E' },
      ].filter((d) => d.value > 0);
    }
    return [
      { name: 'Present', value: stats.present, color: '#10B981' },
      { name: 'Late', value: stats.late, color: '#F59E0B' },
      { name: 'Absent', value: stats.absent, color: '#F43F5E' },
    ].filter((d) => d.value > 0);
  }, [semDeduction, stats]);

  const displayedRate = semDeduction?.hasSemesterRange
    ? formatPct(semDeduction.remainingPct)
    : `${stats.rate}%`;

  useEffect(() => {
    if (isAdminPreview || notifStatus !== 'granted') return;
    if (overallRisk.level !== 'warning' && overallRisk.level !== 'critical') return;
    const key = `${overallRisk.level}-${overallRisk.rate}-${minPct}-${stats.total}-${semScopedAbsent}`;
    if (lastBrowserAlertRef.current === key) return;
    lastBrowserAlertRef.current = key;
    try {
      new window.Notification(
        overallRisk.level === 'critical'
          ? `Low attendance alert (${formatPct(overallRisk.rate)})`
          : `Near minimum attendance (${formatPct(overallRisk.rate)})`,
        {
          body: `${overallRisk.adviceText} Minimum required: ${minPct}%.`,
        }
      );
    } catch {
      // Browser notifications may be blocked inside embedded frames.
    }
  }, [isAdminPreview, notifStatus, overallRisk, minPct, stats.total, semScopedAbsent]);

  const handleEnableBrowserAlerts = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotifStatus('unsupported');
      return;
    }
    try {
      const result = await window.Notification.requestPermission();
      setNotifStatus(result);
    } catch {
      setNotifStatus('unsupported');
    }
  };

  const standingLabel =
    !semDeduction?.hasSemesterRange && stats.total === 0
      ? 'No records yet'
      : overallRisk.level === 'critical'
        ? `Below ${minPct}% minimum`
        : overallRisk.level === 'warning'
          ? `Close to ${minPct}% minimum`
          : 'Good standing';

  const hasProfile = Boolean(effectiveRegistration || activeEnrollment);
  const displayName = effectiveRegistration?.fullName || activeEnrollment?.name || '';
  const displayPhoto =
    effectiveRegistration?.facePhotoDataUrl ||
    (activeEnrollment?.faceEnrolled ? activeEnrollment.facePhotoDataUrl : '');
  const displayUsn = effectiveRegistration?.usn || activeEnrollment?.rollNumber || '';

  return (
    <div className="max-w-5xl mx-auto px-6 py-8 space-y-6">
      {isAdminPreview && previewOptions.length > 0 && (
        <div className="bg-sky-50 border border-sky-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-medium text-sky-900">
            Previewing Student Dashboard view as Admin
          </span>
          <select
            value={activePreviewItem?.id || ''}
            onChange={(e) => setPreviewStudentId(e.target.value)}
            aria-label="Preview student profile"
            className="h-8 px-2.5 rounded-md bg-white border border-sky-200 text-xs text-slate-800 outline-none"
          >
            {previewOptions.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {!hasProfile ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
          <h2 className="text-lg font-semibold font-display text-slate-900">
            No student profile linked yet
          </h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
            Ask your Administrator to add your email
            {studentEmail ? ` (${studentEmail})` : ''} to your student roster entry, or register through Student First-time setup so your teacher can confirm your identity.
          </p>
        </div>
      ) : (
        <>
          {/* Vibrant Personal Student ID Banner */}
          <div className="rounded-2xl bg-gradient-to-r from-sky-600 via-blue-600 to-indigo-600 p-6 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="flex items-center gap-4">
              {displayPhoto ? (
                <img
                  src={displayPhoto}
                  alt={displayName}
                  className="w-16 h-16 rounded-xl object-cover border-2 border-white/40 shrink-0"
                />
              ) : (
                <div className="w-16 h-16 rounded-xl bg-white/20 text-white text-xl font-semibold flex items-center justify-center shrink-0">
                  {displayName.charAt(0).toUpperCase()}
                </div>
              )}
              <div className="space-y-1">
                <h2 className="text-xl sm:text-2xl font-semibold font-display tracking-tight">
                  {displayName}
                </h2>
                <div className="flex flex-wrap items-center gap-2 text-xs text-sky-100 font-mono tabular-nums">
                  <span>{displayUsn}</span>
                  {effectiveRegistration ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-sans">Year {effectiveRegistration.year} · Sem {effectiveRegistration.sem}</span>
                      <span aria-hidden="true">·</span>
                      <span>{effectiveRegistration.phone}</span>
                    </>
                  ) : (
                    <>
                      {activeEnrollment?.department && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-sans">{activeEnrollment.department}</span>
                        </>
                      )}
                      {activeEnrollment && classMap.get(activeEnrollment.classId) && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{classMap.get(activeEnrollment.classId)?.code}</span>
                        </>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="text-left sm:text-right space-y-0.5 shrink-0">
              <div className="text-xs text-sky-100">Identity status</div>
              {effectiveRegistration?.status === 'confirmed' ? (
                <div className="text-sm font-semibold text-white flex items-center sm:justify-end gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                  Confirmed &amp; enrolled
                </div>
              ) : effectiveRegistration?.status === 'pending' ? (
                <div className="text-sm font-semibold text-white flex items-center sm:justify-end gap-1.5">
                  <Clock className="w-4 h-4 text-amber-300" />
                  Awaiting confirmation
                </div>
              ) : (
                <div className="text-sm font-semibold text-white flex items-center sm:justify-end gap-1.5">
                  <UserCheck className="w-4 h-4 text-sky-200" />
                  {activeEnrollment?.faceEnrolled ? 'Portrait enrolled' : 'Portrait pending'}
                </div>
              )}
            </div>
          </div>

          {/* Automatic Low / Near-Minimum Attendance Alert Banner */}
          {!isAdminPreview &&
            (overallRisk.level === 'critical' || overallRisk.level === 'warning') && (
              <div
                role="alert"
                className={[
                  'rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4',
                  overallRisk.level === 'critical'
                    ? 'bg-rose-50 border-rose-200 text-rose-950'
                    : 'bg-amber-50 border-amber-200 text-amber-950',
                ].join(' ')}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={[
                      'w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5',
                      overallRisk.level === 'critical'
                        ? 'bg-rose-100 text-rose-700'
                        : 'bg-amber-100 text-amber-700',
                    ].join(' ')}
                  >
                    {overallRisk.level === 'critical' ? (
                      <ShieldAlert className="w-5 h-5" />
                    ) : (
                      <AlertTriangle className="w-5 h-5" />
                    )}
                  </div>
                  <div className="space-y-1">
                    <div className="text-sm font-semibold">
                      {overallRisk.level === 'critical'
                        ? `Attendance Alert: Below ${minPct}% Minimum (${formatPct(overallRisk.rate)})`
                        : `Attendance Warning: Close to ${minPct}% Minimum (${formatPct(overallRisk.rate)})`}
                    </div>
                    <p
                      className={[
                        'text-xs leading-relaxed',
                        overallRisk.level === 'critical' ? 'text-rose-800' : 'text-amber-800',
                      ].join(' ')}
                    >
                      {overallRisk.adviceText}{' '}
                      <span className="font-medium">
                        Teacher threshold: {minPct}% minimum (alert starts at {minPct + bufferPct}%).
                      </span>
                    </p>
                  </div>
                </div>

                {notifStatus === 'default' && (
                  <button
                    type="button"
                    onClick={handleEnableBrowserAlerts}
                    className={[
                      'h-8 px-3 rounded-lg text-xs font-medium flex items-center gap-1.5 shrink-0 transition-colors',
                      overallRisk.level === 'critical'
                        ? 'bg-rose-600 text-white hover:bg-rose-700'
                        : 'bg-amber-600 text-white hover:bg-amber-700',
                    ].join(' ')}
                  >
                    <BellRing className="w-3.5 h-3.5" />
                    Enable browser alert
                  </button>
                )}
                {notifStatus === 'granted' && (
                  <span className="text-[11px] font-medium inline-flex items-center gap-1 shrink-0 opacity-80">
                    <BellRing className="w-3.5 h-3.5" />
                    Browser alerts on
                  </span>
                )}
              </div>
            )}

          {/* Live Face Check-in Card for Confirmed Self-Registered Students */}
          {!isAdminPreview && registration?.status === 'confirmed' && (
            <FaceCheckInCard
              registration={registration}
              liveSessions={liveSessions}
              selfAttendance={selfAttendance}
              authEmail={studentEmail}
              onMarked={onSelfAttendanceMarked}
            />
          )}

          {!isAdminPreview ? (
            <>
              <div className="grid grid-cols-1 md:grid-cols-5 gap-6 items-stretch">
                <div className="md:col-span-2 bg-white border border-slate-200/80 rounded-2xl p-6 flex flex-col items-center justify-center gap-3 min-h-[240px]">
                  {pieData.length === 0 ? (
                    <div className="text-center space-y-1">
                      <div className="text-2xl font-semibold font-mono text-slate-400">—</div>
                      <p className="text-xs text-slate-500">No attendance logged yet</p>
                    </div>
                  ) : (
                    <>
                      <div className="relative w-full h-40">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={pieData}
                              dataKey="value"
                              nameKey="name"
                              innerRadius={48}
                              outerRadius={70}
                              paddingAngle={2}
                            >
                              {pieData.map((entry) => (
                                <Cell key={entry.name} fill={entry.color} />
                              ))}
                            </Pie>
                            <Tooltip />
                          </PieChart>
                        </ResponsiveContainer>
                        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                          <span className="text-xl font-semibold font-mono tabular-nums text-slate-900">
                            {displayedRate}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            {semDeduction?.hasSemesterRange ? 'remaining' : 'rate'}
                          </span>
                        </div>
                      </div>
                      <div
                        className={[
                          'text-xs font-semibold',
                          overallRisk.level === 'critical'
                            ? 'text-rose-700'
                            : overallRisk.level === 'warning'
                              ? 'text-amber-700'
                              : 'text-emerald-700',
                        ].join(' ')}
                      >
                        {standingLabel}
                      </div>
                      {semDeduction?.hasSemesterRange && (
                        <div className="text-center text-[11px] text-slate-600 font-mono leading-relaxed">
                          <div>
                            {semDeduction.totalDays}-day sem · −{formatPct(semDeduction.lossPerMissPct)} per miss
                          </div>
                          {semDeduction.totalLostPct > 0 && (
                            <div className="text-rose-700 font-semibold">
                              −{formatPct(semDeduction.totalLostPct)} deducted ({semScopedAbsent} missed)
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>

                <div className="md:col-span-3 grid grid-cols-2 gap-4">
                  <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-5 flex flex-col justify-between">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-emerald-800">Present</span>
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    </div>
                    <div className="text-3xl font-semibold font-mono tabular-nums text-emerald-800">
                      {stats.present}
                    </div>
                    <div className="text-xs text-emerald-700">Verified sessions</div>
                  </div>
                  <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 flex flex-col justify-between">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-amber-800">Late</span>
                      <Clock className="w-4 h-4 text-amber-600" />
                    </div>
                    <div className="text-3xl font-semibold font-mono tabular-nums text-amber-800">
                      {stats.late}
                    </div>
                    <div className="text-xs text-amber-700">Counted as attended</div>
                  </div>
                  <div className="bg-rose-50 border border-rose-200 rounded-2xl p-5 flex flex-col justify-between">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-rose-800">Absent</span>
                      <XCircle className="w-4 h-4 text-rose-600" />
                    </div>
                    <div className="text-3xl font-semibold font-mono tabular-nums text-rose-800">
                      {stats.absent}
                    </div>
                    <div className="text-xs text-rose-700">Missed sessions</div>
                  </div>
                  <div className="bg-sky-50 border border-sky-200 rounded-2xl p-5 flex flex-col justify-between">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-sky-800">Total sessions</span>
                      <CalendarDays className="w-4 h-4 text-sky-600" />
                    </div>
                    <div className="text-3xl font-semibold font-mono tabular-nums text-sky-900">
                      {stats.total}
                    </div>
                    <div className="text-xs text-sky-700">Logged records</div>
                  </div>
                </div>
              </div>

              <StudentSemesterReport
                studentSem={registration?.sem}
                studentEmail={registration?.email || studentEmail}
                liveSessions={liveSessions}
                selfAttendance={selfAttendance}
                records={records}
                semesterConfigs={semesterConfigs}
                notificationLogs={notificationLogs}
                minAttendancePct={minPct}
                alertBufferPct={bufferPct}
              />

              <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
                <div className="px-5 py-3.5 bg-gradient-to-r from-sky-50 to-indigo-50/60 border-b border-sky-200/60 text-sm font-semibold text-slate-900">
                  Personal attendance log
                </div>
                {mergedLog.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    No attendance sessions recorded yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                          <th className="py-2.5 px-4">Date</th>
                          <th className="py-2.5 px-4">Entry</th>
                          <th className="py-2.5 px-4">Status</th>
                          <th className="py-2.5 px-4">Verification</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {mergedLog.map((item) => (
                          <tr key={item.id} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-4 font-mono text-xs tabular-nums text-slate-600">
                              {item.date ? formatShortDate(item.date) : '—'}
                            </td>
                            <td className="py-2.5 px-4 font-medium text-slate-900">
                              {item.label}
                            </td>
                            <td className="py-2.5 px-4 capitalize text-xs font-semibold">
                              <span
                                className={
                                  item.status === 'present'
                                    ? 'text-emerald-700'
                                    : item.status === 'late'
                                      ? 'text-amber-700'
                                      : 'text-rose-700'
                                }
                              >
                                {item.status}
                              </span>
                            </td>
                            <td className="py-2.5 px-4 text-xs text-slate-500">
                              {item.verification}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 text-sm text-slate-600 leading-relaxed">
              Students who register via <strong>02 Student Login → First-time setup</strong> and are confirmed by a Teacher see the live face verification check-in card, colorful attendance donut chart, Present / Late / Absent cards, and their full session log here.
            </div>
          )}
        </>
      )}
    </div>
  );
}
