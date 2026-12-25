import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Eye,
  Mail,
  Phone,
  Search,
  Trash2,
  UserCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import type {
  ClassRoom,
  SelfAttendanceRecord,
  Student,
  StudentRegistration,
} from '../types/attendance';
import { formatShortDate } from '../lib/imageUtils';

interface StudentsViewProps {
  registrations: StudentRegistration[];
  selfAttendance: SelfAttendanceRecord[];
  classes: ClassRoom[];
  students: Student[];
  canEdit: boolean;
  canReview: boolean;
  onReviewRegistration: (
    studentUid: string,
    decision: 'confirmed' | 'rejected',
    rejectionNote?: string
  ) => Promise<void>;
  onDeleteStudent: (student: Student) => Promise<void>;
}

const STATUS_META = {
  confirmed: {
    label: 'Confirmed',
    cls: 'text-emerald-700 bg-emerald-50 border-emerald-200',
  },
  pending: {
    label: 'Pending',
    cls: 'text-amber-700 bg-amber-50 border-amber-200',
  },
  rejected: {
    label: 'Declined',
    cls: 'text-rose-700 bg-rose-50 border-rose-200',
  },
} as const;

export function StudentsView({
  registrations,
  selfAttendance,
  classes,
  students,
  canEdit,
  canReview,
  onReviewRegistration,
  onDeleteStudent,
}: StudentsViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'confirmed' | 'pending' | 'rejected'>('all');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [semFilter, setSemFilter] = useState<string>('all');
  const [selectedReg, setSelectedReg] = useState<StudentRegistration | null>(null);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [rejectingUid, setRejectingUid] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const attendanceByStudent = useMemo(() => {
    const map = new Map<
      string,
      { present: number; absent: number; total: number; records: SelfAttendanceRecord[] }
    >();
    for (const rec of selfAttendance) {
      const key = rec.studentUid;
      const existing = map.get(key) || { present: 0, absent: 0, total: 0, records: [] };
      existing.total += 1;
      if (rec.status === 'present') existing.present += 1;
      else existing.absent += 1;
      existing.records.push(rec);
      map.set(key, existing);
    }
    for (const entry of map.values()) {
      entry.records.sort((a, b) => b.date.localeCompare(a.date));
    }
    return map;
  }, [selfAttendance]);

  const counts = useMemo(() => {
    let confirmed = 0;
    let pending = 0;
    let rejected = 0;
    for (const r of registrations) {
      if (r.status === 'confirmed') confirmed += 1;
      else if (r.status === 'pending') pending += 1;
      else if (r.status === 'rejected') rejected += 1;
    }
    return { total: registrations.length, confirmed, pending, rejected };
  }, [registrations]);

  const filteredRegistrations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return registrations.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (yearFilter !== 'all' && String(r.year) !== yearFilter) return false;
      if (semFilter !== 'all' && String(r.sem) !== semFilter) return false;
      if (!q) return true;
      return (
        r.fullName.toLowerCase().includes(q) ||
        r.usn.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        (r.phone || '').toLowerCase().includes(q) ||
        (r.confirmedByName || '').toLowerCase().includes(q)
      );
    });
  }, [registrations, search, statusFilter, yearFilter, semFilter]);

  const legacyOnlyStudents = useMemo(() => {
    const regEmails = new Set(registrations.map((r) => r.email.trim().toLowerCase()));
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (s.studentEmail && regEmails.has(s.studentEmail.trim().toLowerCase())) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.rollNumber.toLowerCase().includes(q) ||
        (s.studentEmail || '').toLowerCase().includes(q) ||
        (s.department || '').toLowerCase().includes(q)
      );
    });
  }, [students, registrations, search]);

  const classMap = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);

  const handleConfirm = async (reg: StudentRegistration) => {
    setBusyUid(reg.uid);
    setActionError(null);
    try {
      await onReviewRegistration(reg.uid, 'confirmed');
      if (selectedReg?.uid === reg.uid) {
        setSelectedReg({ ...reg, status: 'confirmed', rejectionNote: '' });
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to confirm student.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleRejectSubmit = async (reg: StudentRegistration) => {
    setBusyUid(reg.uid);
    setActionError(null);
    try {
      const note =
        rejectNote.trim() ||
        'Identity photo or details could not be verified. Please re-register clearly.';
      await onReviewRegistration(reg.uid, 'rejected', note);
      setRejectingUid(null);
      setRejectNote('');
      if (selectedReg?.uid === reg.uid) {
        setSelectedReg({ ...reg, status: 'rejected', rejectionNote: note });
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to decline registration.');
    } finally {
      setBusyUid(null);
    }
  };

  const selectedStats = selectedReg ? attendanceByStudent.get(selectedReg.uid) : undefined;
  const activeModalReg = selectedReg
    ? registrations.find((r) => r.uid === selectedReg.uid) || selectedReg
    : null;

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-6">
      {/* Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3.5">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <Users className="w-3.5 h-3.5" />
            <span>Total students</span>
          </div>
          <div className="mt-1 text-2xl font-semibold font-display tabular-nums text-slate-900">
            {counts.total}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3.5">
          <div className="flex items-center gap-1.5 text-xs text-emerald-700">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Confirmed</span>
          </div>
          <div className="mt-1 text-2xl font-semibold font-display tabular-nums text-emerald-800">
            {counts.confirmed}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3.5">
          <div className="flex items-center gap-1.5 text-xs text-amber-700">
            <Clock className="w-3.5 h-3.5" />
            <span>Pending review</span>
          </div>
          <div className="mt-1 text-2xl font-semibold font-display tabular-nums text-amber-800">
            {counts.pending}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3.5">
          <div className="flex items-center gap-1.5 text-xs text-rose-700">
            <XCircle className="w-3.5 h-3.5" />
            <span>Declined</span>
          </div>
          <div className="mt-1 text-2xl font-semibold font-display tabular-nums text-rose-800">
            {counts.rejected}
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
              placeholder="Search name, USN, email, or phone"
              className="flex-1 bg-transparent text-sm outline-none placeholder:text-slate-400"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'all' | 'confirmed' | 'pending' | 'rejected')
            }
            aria-label="Filter by status"
            className="h-9 px-3 rounded-lg bg-white border border-slate-200 text-sm text-slate-700 outline-none focus:border-slate-500"
          >
            <option value="all">All statuses</option>
            <option value="confirmed">Confirmed</option>
            <option value="pending">Pending</option>
            <option value="rejected">Declined</option>
          </select>
          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            aria-label="Filter by year"
            className="h-9 px-3 rounded-lg bg-white border border-slate-200 text-sm text-slate-700 outline-none focus:border-slate-500"
          >
            <option value="all">All years</option>
            {[1, 2, 3, 4].map((y) => (
              <option key={y} value={String(y)}>
                Year {y}
              </option>
            ))}
          </select>
          <select
            value={semFilter}
            onChange={(e) => setSemFilter(e.target.value)}
            aria-label="Filter by semester"
            className="h-9 px-3 rounded-lg bg-white border border-slate-200 text-sm text-slate-700 outline-none focus:border-slate-500"
          >
            <option value="all">All sems</option>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
              <option key={s} value={String(s)}>
                Sem {s}
              </option>
            ))}
          </select>
        </div>

        <span className="text-xs text-slate-500">
          Showing <strong className="font-mono text-slate-700">{filteredRegistrations.length}</strong> of{' '}
          <strong className="font-mono text-slate-700">{registrations.length}</strong> registered students
        </span>
      </div>

      {actionError && (
        <div className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700">
          {actionError}
        </div>
      )}

      {/* Registered Students Directory Table */}
      {filteredRegistrations.length === 0 && legacyOnlyStudents.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <Users className="w-7 h-7 mx-auto text-slate-400" />
          <p className="text-sm font-medium text-slate-800">
            {registrations.length === 0
              ? 'No students registered yet'
              : 'No students match these filters'}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {registrations.length === 0
              ? 'When students register with their name, USN, contact details, and face photo, all student details will appear here automatically.'
              : 'Try clearing the search box or changing the status, year, or semester filter.'}
          </p>
        </div>
      ) : filteredRegistrations.length > 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                <th className="py-3 px-4">Student</th>
                <th className="py-3 px-4">USN</th>
                <th className="py-3 px-4">Year / Sem</th>
                <th className="py-3 px-4">Contact</th>
                <th className="py-3 px-4">Attendance</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRegistrations.map((reg) => {
                const stats = attendanceByStudent.get(reg.uid);
                const pct =
                  stats && stats.total > 0
                    ? Math.round((stats.present / stats.total) * 100)
                    : null;
                const badge = STATUS_META[reg.status] || STATUS_META.pending;
                const isBusy = busyUid === reg.uid;
                const canDecide =
                  canReview && (reg.status === 'pending' || canEdit);

                return (
                  <tr key={reg.uid} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        {reg.facePhotoDataUrl ? (
                          <img
                            src={reg.facePhotoDataUrl}
                            alt={reg.fullName}
                            className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-600 text-xs font-semibold flex items-center justify-center shrink-0">
                            {reg.fullName.charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 whitespace-nowrap">
                            {reg.fullName}
                          </div>
                          <div className="text-xs text-slate-500 truncate max-w-[200px]">
                            {reg.email}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-800 whitespace-nowrap">
                      {reg.usn}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                      Year {reg.year} · Sem {reg.sem}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                      <div className="font-mono tabular-nums">{reg.phone || '—'}</div>
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      {stats && stats.total > 0 ? (
                        <div>
                          <span
                            className={[
                              'font-semibold font-mono tabular-nums',
                              (pct ?? 0) >= 75
                                ? 'text-emerald-700'
                                : (pct ?? 0) >= 60
                                  ? 'text-amber-700'
                                  : 'text-rose-700',
                            ].join(' ')}
                          >
                            {pct}%
                          </span>{' '}
                          <span className="text-slate-500 font-mono tabular-nums">
                            ({stats.present}/{stats.total})
                          </span>
                        </div>
                      ) : (
                        <span className="text-slate-400">No sessions yet</span>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="space-y-0.5">
                        <span
                          className={`inline-block text-[11px] font-medium px-2 py-0.5 rounded border ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                        {reg.confirmedByName && reg.status === 'confirmed' && (
                          <div className="text-[11px] text-slate-500 truncate max-w-[140px]">
                            By {reg.confirmedByName}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setRejectingUid(null);
                            setRejectNote('');
                            setActionError(null);
                            setSelectedReg(reg);
                          }}
                          className="h-8 px-2.5 rounded-md border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Details
                        </button>
                        {canDecide && reg.status !== 'confirmed' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleConfirm(reg)}
                            className="h-8 px-2.5 rounded-md bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 disabled:opacity-50 flex items-center gap-1"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            {isBusy ? '...' : 'Confirm'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      {/* Legacy Manual Roster Entries (shown only if any exist outside registrations) */}
      {legacyOnlyStudents.length > 0 && (
        <div className="space-y-2 pt-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Other roster records ({legacyOnlyStudents.length})
          </h3>
          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Student</th>
                  <th className="py-3 px-4">Roll ID</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4">Email</th>
                  {canEdit && <th className="py-3 px-4 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {legacyOnlyStudents.map((s) => {
                  const cls = classMap.get(s.classId);
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-3">
                          {s.faceEnrolled && s.facePhotoDataUrl ? (
                            <img
                              src={s.facePhotoDataUrl}
                              alt={s.name}
                              className="w-8 h-8 rounded-md object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-md bg-slate-100 text-slate-600 text-xs font-semibold flex items-center justify-center shrink-0">
                              {s.name.charAt(0).toUpperCase()}
                            </div>
                          )}
                          <span className="font-medium text-slate-900">{s.name}</span>
                        </div>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-700">
                        {s.rollNumber}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600">
                        {s.department || cls?.name || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600">
                        {s.studentEmail || '—'}
                      </td>
                      {canEdit && (
                        <td className="py-2.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => onDeleteStudent(s)}
                            aria-label={`Delete ${s.name}`}
                            className="w-7 h-7 rounded-md inline-flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-slate-100"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Full Student Details Modal */}
      {activeModalReg && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/45 flex items-center justify-center p-4"
          onClick={() => setSelectedReg(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-base font-semibold font-display text-slate-900 truncate">
                  {activeModalReg.fullName}
                </h2>
                <p className="text-xs text-slate-500 font-mono">
                  {activeModalReg.usn} · Year {activeModalReg.year} · Sem {activeModalReg.sem}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReg(null)}
                aria-label="Close student details"
                className="w-8 h-8 rounded-md flex items-center justify-center text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              {/* Profile Header */}
              <div className="flex flex-col sm:flex-row gap-5 items-start">
                {activeModalReg.facePhotoDataUrl ? (
                  <img
                    src={activeModalReg.facePhotoDataUrl}
                    alt={activeModalReg.fullName}
                    className="w-28 h-28 rounded-xl object-cover border border-slate-200 shrink-0"
                  />
                ) : (
                  <div className="w-28 h-28 rounded-xl bg-slate-100 text-slate-600 text-2xl font-semibold flex items-center justify-center shrink-0">
                    {activeModalReg.fullName.charAt(0).toUpperCase()}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 w-full text-xs">
                  <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-3 py-2">
                    <div className="text-slate-500 flex items-center gap-1">
                      <Mail className="w-3 h-3" /> Email
                    </div>
                    <div className="mt-0.5 font-medium text-slate-900 break-all">
                      {activeModalReg.email}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-3 py-2">
                    <div className="text-slate-500 flex items-center gap-1">
                      <Phone className="w-3 h-3" /> Phone
                    </div>
                    <div className="mt-0.5 font-mono font-medium text-slate-900">
                      {activeModalReg.phone || '—'}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-3 py-2">
                    <div className="text-slate-500">Status</div>
                    <div className="mt-1">
                      <span
                        className={`inline-block text-[11px] font-medium px-2 py-0.5 rounded border ${(STATUS_META[activeModalReg.status] || STATUS_META.pending).cls}`}
                      >
                        {(STATUS_META[activeModalReg.status] || STATUS_META.pending).label}
                      </span>
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-3 py-2">
                    <div className="text-slate-500">Reviewed / Assigned Teacher</div>
                    <div className="mt-0.5 font-medium text-slate-900">
                      {activeModalReg.confirmedByName || 'Not assigned yet'}
                    </div>
                  </div>
                </div>
              </div>

              {activeModalReg.rejectionNote && (
                <div className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700">
                  <strong className="font-semibold">Decline note:</strong> {activeModalReg.rejectionNote}
                </div>
              )}

              {/* Quick Review Actions inside modal */}
              {canReview && (activeModalReg.status === 'pending' || canEdit) && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {activeModalReg.status !== 'confirmed' && (
                      <button
                        type="button"
                        disabled={busyUid === activeModalReg.uid}
                        onClick={() => handleConfirm(activeModalReg)}
                        className="h-9 px-3.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 disabled:opacity-50 flex items-center gap-1.5"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        {busyUid === activeModalReg.uid ? 'Confirming...' : 'Confirm student'}
                      </button>
                    )}
                    {activeModalReg.status !== 'rejected' && (
                      <button
                        type="button"
                        onClick={() =>
                          setRejectingUid(
                            rejectingUid === activeModalReg.uid ? null : activeModalReg.uid
                          )
                        }
                        className="h-9 px-3.5 rounded-lg bg-white border border-rose-200 text-rose-700 text-xs font-medium hover:bg-rose-50"
                      >
                        Decline registration
                      </button>
                    )}
                  </div>

                  {rejectingUid === activeModalReg.uid && (
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={rejectNote}
                        onChange={(e) => setRejectNote(e.target.value)}
                        placeholder="Optional reason for declining (e.g. blurry face photo)"
                        maxLength={240}
                        className="flex-1 h-9 px-3 rounded-lg bg-white border border-slate-200 text-xs outline-none focus:border-slate-500"
                      />
                      <button
                        type="button"
                        disabled={busyUid === activeModalReg.uid}
                        onClick={() => handleRejectSubmit(activeModalReg)}
                        className="h-9 px-3.5 rounded-lg bg-rose-600 text-white text-xs font-medium hover:bg-rose-700 disabled:opacity-50"
                      >
                        Send decline
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Attendance Summary & Session History */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">Attendance history</h3>
                  {selectedStats && selectedStats.total > 0 ? (
                    <span className="text-xs text-slate-600 font-mono tabular-nums">
                      {selectedStats.present} Present · {selectedStats.absent} Absent (
                      {Math.round((selectedStats.present / selectedStats.total) * 100)}%)
                    </span>
                  ) : (
                    <span className="text-xs text-slate-400">No recorded sessions</span>
                  )}
                </div>

                {selectedStats && selectedStats.records.length > 0 ? (
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                          <th className="py-2 px-3">Date</th>
                          <th className="py-2 px-3">Session / Subject</th>
                          <th className="py-2 px-3">Verification</th>
                          <th className="py-2 px-3 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selectedStats.records.map((rec) => (
                          <tr key={rec.id}>
                            <td className="py-2 px-3 font-mono text-slate-700 whitespace-nowrap">
                              {formatShortDate(rec.date)}
                            </td>
                            <td className="py-2 px-3 text-slate-800">
                              {rec.sessionTitle || rec.subject || 'Daily check-in'}
                            </td>
                            <td className="py-2 px-3 text-slate-500 whitespace-nowrap">
                              {rec.verification === 'auto_absent'
                                ? 'Auto absent'
                                : `Face match (${rec.confidence})`}
                            </td>
                            <td className="py-2 px-3 text-right whitespace-nowrap">
                              <span
                                className={[
                                  'font-semibold',
                                  rec.status === 'present'
                                    ? 'text-emerald-700'
                                    : 'text-rose-700',
                                ].join(' ')}
                              >
                                {rec.status === 'present' ? 'Present' : 'Absent'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 rounded-lg border border-dashed border-slate-200 p-4 text-center">
                    No attendance sessions have been recorded for this student yet.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
