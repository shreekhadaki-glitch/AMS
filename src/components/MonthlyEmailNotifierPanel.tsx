import { useMemo, useState } from 'react';
import { CheckCircle2, Loader2, Mail, Send, X } from 'lucide-react';
import type {
  MonthlyNotificationLog,
  SelfAttendanceRecord,
  SemesterConfig,
  StudentRegistration,
  TeacherRegistration,
} from '../types/attendance';
import {
  clearCachedGmailToken,
  getCachedGmailToken,
  requestGmailAccessToken,
} from '../lib/firebase';
import { logMonthlyNotification } from '../lib/dbService';
import {
  currentMonthYYYYMM,
  formatMonthLabel,
  sendMonthlyAttendanceEmail,
} from '../lib/gmailService';
import { formatShortDate } from '../lib/imageUtils';
import { calculateSemesterDeduction, formatPct } from '../lib/thresholdUtils';

interface MonthlyEmailNotifierPanelProps {
  teacherUid: string;
  teacherEmail: string;
  teacherName: string;
  teacherProfile?: TeacherRegistration | null;
  registrations: StudentRegistration[];
  selfAttendance: SelfAttendanceRecord[];
  semesterConfigs: SemesterConfig[];
  notificationLogs: MonthlyNotificationLog[];
  minAttendancePct?: number;
  onNotificationsLogged: (logs: MonthlyNotificationLog[]) => void;
}

interface StudentMonthlyRow {
  reg: StudentRegistration;
  present: number;
  absent: number;
  total: number;
  rate: number;
  alreadySent: boolean;
}

export function MonthlyEmailNotifierPanel({
  teacherUid,
  teacherEmail,
  teacherName,
  teacherProfile,
  registrations,
  selfAttendance,
  semesterConfigs,
  notificationLogs,
  minAttendancePct = 75,
  onNotificationsLogged,
}: MonthlyEmailNotifierPanelProps) {
  const [selectedMonth, setSelectedMonth] = useState(currentMonthYYYYMM);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const confirmedStudents = useMemo(
    () => registrations.filter((r) => r.status === 'confirmed'),
    [registrations]
  );

  const subjectName = teacherProfile?.subject || 'Class Attendance';
  const subjectCode = teacherProfile?.subjectCode || '';
  const monthLabel = formatMonthLabel(selectedMonth);

  const studentRows = useMemo<StudentMonthlyRow[]>(() => {
    const sentSet = new Set(
      notificationLogs
        .filter((log) => log.month === selectedMonth)
        .map((log) => log.studentUid)
    );
    return confirmedStudents.map((reg) => {
      const monthRecs = selfAttendance.filter(
        (rec) => rec.studentUid === reg.uid && rec.date.startsWith(selectedMonth)
      );
      const present = monthRecs.filter((r) => r.status === 'present').length;
      const absent = monthRecs.filter((r) => r.status === 'absent').length;
      const total = present + absent;
      const rate = total > 0 ? Math.round((present / total) * 100) : 0;
      return {
        reg,
        present,
        absent,
        total,
        rate,
        alreadySent: sentSet.has(reg.uid),
      };
    });
  }, [confirmedStudents, selfAttendance, notificationLogs, selectedMonth]);

  const handleConfirmSend = async () => {
    if (studentRows.length === 0) return;
    setSending(true);
    setError(null);
    setNotice(null);

    try {
      let token = getCachedGmailToken();
      if (!token) {
        token = await requestGmailAccessToken();
      }

      const newlyLogged: MonthlyNotificationLog[] = [];
      let failedCount = 0;
      let authExpired = false;

      for (const row of studentRows) {
        const semCfg = semesterConfigs.find((c) => c.sem === row.reg.sem);
        const semCalc = semCfg
          ? calculateSemesterDeduction(0, semCfg.startDate, semCfg.endDate)
          : null;
        const semesterRangeLabel = semCfg
          ? `${semCfg.label}: ${formatShortDate(semCfg.startDate)} – ${formatShortDate(semCfg.endDate)}${semCalc?.hasSemesterRange ? ` (${semCalc.totalDays} days, −${formatPct(semCalc.lossPerMissPct)} per missed class)` : ''}`
          : undefined;

        try {
          await sendMonthlyAttendanceEmail(token, {
            to: row.reg.email,
            studentName: row.reg.fullName,
            usn: row.reg.usn,
            monthLabel,
            subjectName,
            subjectCode,
            presentCount: row.present,
            absentCount: row.absent,
            totalCount: row.total,
            attendanceRate: row.rate,
            teacherName,
            semesterRangeLabel,
            minAttendancePct,
          });
          const saved = await logMonthlyNotification({
            teacherUid,
            teacherEmail,
            studentUid: row.reg.uid,
            studentEmail: row.reg.email,
            studentName: row.reg.fullName,
            usn: row.reg.usn,
            month: selectedMonth,
            subject: subjectName,
            subjectCode: subjectCode || 'SUB',
            presentCount: row.present,
            absentCount: row.absent,
            totalCount: row.total,
            attendanceRate: row.rate,
            sentByEmail: teacherEmail,
          });
          newlyLogged.push(saved);
        } catch (err) {
          const status = (err as { status?: number })?.status;
          if (status === 401 || status === 403) {
            clearCachedGmailToken();
            authExpired = true;
            break;
          }
          failedCount += 1;
        }
      }

      if (newlyLogged.length > 0) {
        onNotificationsLogged(newlyLogged);
      }

      if (authExpired) {
        setError('Gmail authorization expired or was denied. Click Send again to reconnect Gmail.');
      } else if (failedCount > 0) {
        setNotice(
          `Sent ${newlyLogged.length} email(s) to registered Gmail addresses. ${failedCount} failed.`
        );
      } else {
        setNotice(
          `Monthly attendance notifications sent to ${newlyLogged.length} student Gmail address${newlyLogged.length === 1 ? '' : 'es'} for ${monthLabel}.`
        );
      }
      setConfirmOpen(false);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not connect to Gmail to send monthly notifications.'
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
      <div className="px-5 py-4 bg-gradient-to-r from-rose-50 to-amber-50/70 border-b border-rose-200/60 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-rose-700" />
            <h2 className="text-sm font-semibold text-rose-950">
              Monthly Gmail notifications
            </h2>
          </div>
          <p className="text-xs text-rose-900/75">
            Send each student&apos;s monthly attendance summary directly to their registered Gmail address.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => {
              setSelectedMonth(e.target.value);
              setNotice(null);
              setError(null);
            }}
            aria-label="Select attendance month"
            className="h-9 px-3 rounded-lg bg-white border border-rose-200 text-xs font-mono text-slate-800 outline-none focus:border-rose-500"
          />
          <button
            type="button"
            disabled={studentRows.length === 0}
            onClick={() => {
              setError(null);
              setNotice(null);
              setConfirmOpen(true);
            }}
            className="h-9 px-4 rounded-lg bg-gradient-to-r from-rose-600 to-orange-600 text-white text-xs font-semibold hover:from-rose-500 hover:to-orange-500 disabled:opacity-50 flex items-center gap-1.5"
          >
            <Send className="w-3.5 h-3.5" />
            Send monthly Gmail report
          </button>
        </div>
      </div>

      {notice && (
        <div className="px-5 py-2.5 bg-emerald-50 border-b border-emerald-200 text-xs text-emerald-800">
          {notice}
        </div>
      )}
      {error && (
        <div className="px-5 py-2.5 bg-rose-50 border-b border-rose-200 text-xs text-rose-700">
          {error}
        </div>
      )}

      {studentRows.length === 0 ? (
        <div className="px-5 py-7 text-center text-xs text-slate-500">
          No confirmed students yet. Once students are confirmed, their {monthLabel} summaries will appear here ready to send via Gmail.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4">Student</th>
                <th className="py-2.5 px-4">Registered Gmail</th>
                <th className="py-2.5 px-4">Present</th>
                <th className="py-2.5 px-4">Absent</th>
                <th className="py-2.5 px-4">Rate</th>
                <th className="py-2.5 px-4">Notification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {studentRows.map((row) => (
                <tr key={row.reg.uid} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-4">
                    <div className="font-medium text-slate-900">{row.reg.fullName}</div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {row.reg.usn} · Sem {row.reg.sem}
                    </div>
                  </td>
                  <td className="py-2.5 px-4 text-xs font-mono text-slate-600">
                    {row.reg.email}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-xs text-emerald-700 font-semibold">
                    {row.present}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-xs text-rose-700 font-semibold">
                    {row.absent}
                  </td>
                  <td
                    className={[
                      'py-2.5 px-4 font-mono text-xs font-semibold',
                      row.total === 0
                        ? 'text-slate-400'
                        : row.rate >= minAttendancePct
                          ? 'text-emerald-700'
                          : 'text-rose-700',
                    ].join(' ')}
                  >
                    {row.total === 0 ? '—' : `${row.rate}%`}
                  </td>
                  <td className="py-2.5 px-4 text-xs">
                    {row.alreadySent ? (
                      <span className="text-emerald-700 font-medium flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Sent
                      </span>
                    ) : (
                      <span className="text-slate-400">Not sent</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Mandatory Confirmation Dialog before sending emails via Gmail API */}
      {confirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold font-display text-slate-900">
                  Send {studentRows.length} monthly attendance email{studentRows.length === 1 ? '' : 's'}?
                </h3>
                <p className="text-xs text-slate-600 mt-1">
                  This will send <strong>{monthLabel}</strong> attendance reports for <strong>{subjectName}</strong> from your Gmail account to the following registered student addresses:
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="w-8 h-8 rounded-lg text-slate-400 hover:bg-slate-100 flex items-center justify-center shrink-0"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl bg-slate-50/60">
              {studentRows.map((row) => (
                <div
                  key={row.reg.uid}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">{row.reg.fullName}</div>
                    <div className="font-mono text-slate-500 truncate">{row.reg.email}</div>
                  </div>
                  <div className="font-mono text-right shrink-0">
                    <span className="text-emerald-700 font-semibold">{row.present}P</span>
                    {' / '}
                    <span className="text-rose-700 font-semibold">{row.absent}A</span>
                    <div className="text-[11px] text-slate-500">
                      {row.total === 0 ? 'No sessions' : `${row.rate}%`}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <p className="text-[11px] text-slate-500">
              If Gmail is not yet connected in this tab, a Google consent pop-up will ask for permission to send emails on your behalf.
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={sending}
                onClick={() => setConfirmOpen(false)}
                className="h-9 px-4 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={sending}
                onClick={handleConfirmSend}
                className="h-9 px-5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-60 flex items-center gap-1.5"
              >
                {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                {sending ? 'Sending via Gmail...' : 'Confirm & send emails'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
