import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Loader2,
  Send,
  ShieldAlert,
  X,
} from 'lucide-react';
import type {
  AttendancePolicy,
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
import { sendLowAttendanceAlertEmail } from '../lib/gmailService';
import {
  DEFAULT_ALERT_BUFFER_PCT,
  DEFAULT_MIN_ATTENDANCE_PCT,
  calculateSemesterDeduction,
  evaluateAttendanceRisk,
  findSemesterConfig,
  formatPct,
} from '../lib/thresholdUtils';

interface AttendanceThresholdPanelProps {
  teacherUid: string;
  teacherEmail: string;
  teacherName: string;
  teacherProfile?: TeacherRegistration | null;
  policy: AttendancePolicy | null;
  registrations: StudentRegistration[];
  selfAttendance: SelfAttendanceRecord[];
  semesterConfigs?: SemesterConfig[];
  onSavePolicy: (minAttendancePct: number, alertBufferPct: number) => Promise<void>;
}

export function AttendanceThresholdPanel({
  teacherEmail,
  teacherName,
  teacherProfile,
  policy,
  registrations,
  selfAttendance,
  semesterConfigs = [],
  onSavePolicy,
}: AttendanceThresholdPanelProps) {
  const activeMin = policy?.minAttendancePct ?? DEFAULT_MIN_ATTENDANCE_PCT;
  const activeBuffer = policy?.alertBufferPct ?? DEFAULT_ALERT_BUFFER_PCT;

  const [minPct, setMinPct] = useState(activeMin);
  const [bufferPct, setBufferPct] = useState(activeBuffer);
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendNotice, setSendNotice] = useState<string | null>(null);

  const confirmedStudents = useMemo(
    () => registrations.filter((r) => r.status === 'confirmed'),
    [registrations]
  );

  const atRiskStudents = useMemo(() => {
    return confirmedStudents
      .map((reg) => {
        const semCfg = findSemesterConfig(semesterConfigs, reg.sem);
        const studentRecs = selfAttendance.filter((r) => r.studentUid === reg.uid);
        const scopedRecs = semCfg
          ? studentRecs.filter(
              (r) => r.date >= semCfg.startDate && r.date <= semCfg.endDate
            )
          : studentRecs;
        const present = scopedRecs.filter((r) => r.status === 'present').length;
        const absent = scopedRecs.filter((r) => r.status === 'absent').length;
        const total = present + absent;
        const semCalc = semCfg
          ? calculateSemesterDeduction(absent, semCfg.startDate, semCfg.endDate, activeMin)
          : null;
        const risk = evaluateAttendanceRisk(
          present,
          total,
          activeMin,
          activeBuffer,
          semCalc?.hasSemesterRange
            ? { semesterDays: semCalc.totalDays, absentCount: absent }
            : undefined
        );
        return { reg, present, absent, total, risk, semCfg };
      })
      .filter((row) => row.risk.level === 'critical' || row.risk.level === 'warning')
      .sort((a, b) => a.risk.rate - b.risk.rate);
  }, [confirmedStudents, selfAttendance, semesterConfigs, activeMin, activeBuffer]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaveNotice(null);
    const cleanMin = Math.min(100, Math.max(1, Math.round(minPct)));
    const cleanBuffer = Math.min(25, Math.max(1, Math.round(bufferPct)));
    setMinPct(cleanMin);
    setBufferPct(cleanBuffer);

    setSaving(true);
    try {
      await onSavePolicy(cleanMin, cleanBuffer);
      setSaveNotice(
        `Saved! Students will be notified whenever attendance drops to or below ${Math.min(100, cleanMin + cleanBuffer)}% (minimum ${cleanMin}%).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save attendance threshold.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmSendAlerts = async () => {
    if (atRiskStudents.length === 0) return;
    setSending(true);
    setError(null);
    setSendNotice(null);

    try {
      let token = getCachedGmailToken();
      if (!token) {
        token = await requestGmailAccessToken();
      }

      const subjectName = teacherProfile?.subject || 'Class Attendance';
      const subjectCode = teacherProfile?.subjectCode || '';
      let sent = 0;
      let failed = 0;
      let authExpired = false;

      for (const row of atRiskStudents) {
        try {
          await sendLowAttendanceAlertEmail(token, {
            to: row.reg.email,
            studentName: row.reg.fullName,
            usn: row.reg.usn,
            subjectName,
            subjectCode,
            presentCount: row.present,
            absentCount: row.absent,
            totalCount: row.total,
            attendanceRate: row.risk.rate,
            minAttendancePct: activeMin,
            alertBufferPct: activeBuffer,
            severity: row.risk.level === 'critical' ? 'critical' : 'warning',
            adviceText: row.risk.adviceText,
            teacherName,
          });
          sent += 1;
        } catch (err) {
          const status = (err as { status?: number })?.status;
          if (status === 401 || status === 403) {
            clearCachedGmailToken();
            authExpired = true;
            break;
          }
          failed += 1;
        }
      }

      if (authExpired) {
        setError('Gmail authorization expired or was denied. Click Send alert again to reconnect.');
      } else if (failed > 0) {
        setSendNotice(`Sent ${sent} alert email(s). ${failed} failed.`);
      } else {
        setSendNotice(
          `Low-attendance alert emails sent to ${sent} student${sent === 1 ? '' : 's'}.`
        );
      }
      setConfirmOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send Gmail alert notifications.');
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
      <div className="px-5 py-4 bg-gradient-to-r from-amber-50 to-rose-50/60 border-b border-amber-200/70 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <BellRing className="w-4 h-4 text-amber-700" />
            <h2 className="text-sm font-semibold text-amber-950">
              Minimum attendance &amp; student alerts
            </h2>
          </div>
          <p className="text-xs text-amber-900/80">
            Active rule: <strong>{activeMin}% minimum</strong> · Students receive automatic alert notifications at{' '}
            <strong>≤ {Math.min(100, activeMin + activeBuffer)}%</strong>.
          </p>
        </div>

        {atRiskStudents.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setError(null);
              setSendNotice(null);
              setConfirmOpen(true);
            }}
            className="h-9 px-3.5 rounded-lg bg-gradient-to-r from-amber-600 to-rose-600 text-white text-xs font-semibold hover:from-amber-500 hover:to-rose-500 flex items-center gap-1.5"
          >
            <Send className="w-3.5 h-3.5" />
            Notify {atRiskStudents.length} at-risk student{atRiskStudents.length === 1 ? '' : 's'} via Gmail
          </button>
        )}
      </div>

      <form onSubmit={handleSave} className="p-5 border-b border-slate-100 bg-slate-50/50 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <label className="space-y-1 text-xs">
            <span className="font-medium text-slate-700">
              Minimum required attendance (%)
            </span>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={1}
                max={100}
                value={minPct}
                onChange={(e) => setMinPct(Number(e.target.value))}
                className="flex-1 accent-amber-600"
              />
              <input
                type="number"
                min={1}
                max={100}
                value={minPct}
                onChange={(e) => setMinPct(Number(e.target.value))}
                className="w-16 h-9 px-2 rounded-lg bg-white border border-slate-200 text-xs font-mono text-center outline-none focus:border-amber-500"
              />
            </div>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-medium text-slate-700">
              Warning buffer above minimum (+%)
            </span>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={1}
                max={25}
                value={bufferPct}
                onChange={(e) => setBufferPct(Number(e.target.value))}
                className="flex-1 accent-amber-600"
              />
              <input
                type="number"
                min={1}
                max={25}
                value={bufferPct}
                onChange={(e) => setBufferPct(Number(e.target.value))}
                className="w-16 h-9 px-2 rounded-lg bg-white border border-slate-200 text-xs font-mono text-center outline-none focus:border-amber-500"
              />
            </div>
          </label>

          <button
            type="submit"
            disabled={saving || !teacherEmail}
            className="h-9 px-4 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-60 flex items-center justify-center gap-1.5"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Save minimum rule
          </button>
        </div>

        <p className="text-[11px] text-slate-500">
          With minimum <strong>{minPct}%</strong> and buffer <strong>+{bufferPct}%</strong>, students between{' '}
          <strong>{minPct}%–{Math.min(100, minPct + bufferPct)}%</strong> see a yellow warning alert, and students below{' '}
          <strong>{minPct}%</strong> see a red urgent alert automatically on their portal.
          {semesterConfigs.length > 0 && (() => {
            const first = semesterConfigs[0];
            const calc = calculateSemesterDeduction(0, first.startDate, first.endDate, minPct);
            if (!calc.hasSemesterRange) return null;
            return (
              <span className="block mt-1 text-indigo-700 font-medium">
                Semester-day calculation active: {first.label} has {calc.totalDays} days (−{formatPct(calc.lossPerMissPct)} per missed class, max {calc.maxMissesAllowed} missed before dropping below {minPct}%).
              </span>
            );
          })()}
        </p>

        {saveNotice && (
          <p className="text-xs text-emerald-700 font-medium">{saveNotice}</p>
        )}
        {sendNotice && (
          <p className="text-xs text-emerald-700 font-medium">{sendNotice}</p>
        )}
        {error && <p className="text-xs text-rose-600">{error}</p>}
      </form>

      {atRiskStudents.length === 0 ? (
        <div className="px-5 py-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          All tracked students are comfortably above {Math.min(100, activeMin + activeBuffer)}%.
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {atRiskStudents.map((row) => {
            const isCritical = row.risk.level === 'critical';
            return (
              <div
                key={row.reg.uid}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  {isCritical ? (
                    <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {row.reg.fullName}
                      </span>
                      <span className="text-xs font-mono text-slate-500">{row.reg.usn}</span>
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">{row.risk.adviceText}</p>
                  </div>
                </div>

                <div className="text-left sm:text-right shrink-0">
                  <div
                    className={[
                      'text-sm font-mono font-bold',
                      isCritical ? 'text-rose-700' : 'text-amber-700',
                    ].join(' ')}
                  >
                    {formatPct(row.risk.rate)}
                  </div>
                  <div className="text-[11px] font-medium text-slate-500">
                    {row.risk.mode === 'semester_days'
                      ? `${row.absent} missed (−${formatPct(row.risk.totalLostPct)})`
                      : `${isCritical ? `Below ${activeMin}%` : `Close to ${activeMin}%`} (${row.present}/${row.total})`}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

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
                  Send low-attendance alert emails?
                </h3>
                <p className="text-xs text-slate-600 mt-1">
                  This will email <strong>{atRiskStudents.length}</strong> student{atRiskStudents.length === 1 ? '' : 's'} who are close to or below your <strong>{activeMin}%</strong> minimum attendance rule:
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                aria-label="Close"
                className="w-8 h-8 rounded-lg text-slate-400 hover:bg-slate-100 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl bg-slate-50/60">
              {atRiskStudents.map((row) => (
                <div
                  key={row.reg.uid}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">{row.reg.fullName}</div>
                    <div className="font-mono text-slate-500 truncate">{row.reg.email}</div>
                  </div>
                  <div
                    className={[
                      'font-mono font-bold shrink-0',
                      row.risk.level === 'critical' ? 'text-rose-700' : 'text-amber-700',
                    ].join(' ')}
                  >
                    {formatPct(row.risk.rate)}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2.5">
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
                onClick={handleConfirmSendAlerts}
                className="h-9 px-5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-60 flex items-center gap-1.5"
              >
                {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                {sending ? 'Sending...' : 'Confirm & send alerts'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
