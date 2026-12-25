import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Download, Loader2 } from 'lucide-react';
import type {
  AttendanceRecord,
  AttendanceSession,
  ClassRoom,
} from '../types/attendance';
import { formatShortDate } from '../lib/imageUtils';

interface ReportsViewProps {
  classes: ClassRoom[];
  sessions: AttendanceSession[];
  onLoadRecords: (sessionId: string) => Promise<AttendanceRecord[]>;
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function triggerCsvDownload(filename: string, rows: string[][]): void {
  const csv = rows.map((row) => row.map(escapeCsvCell).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function ReportsView({ classes, sessions, onLoadRecords }: ReportsViewProps) {
  const [filterClassId, setFilterClassId] = useState<string>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [recordsBySession, setRecordsBySession] = useState<
    Record<string, AttendanceRecord[]>
  >({});
  const [loadingId, setLoadingId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    if (filterClassId === 'all') return sessions;
    return sessions.filter((s) => s.classId === filterClassId);
  }, [sessions, filterClassId]);

  const toggleExpand = async (sessionId: string) => {
    if (expandedId === sessionId) {
      setExpandedId(null);
      return;
    }
    setExpandedId(sessionId);
    if (!recordsBySession[sessionId]) {
      setLoadingId(sessionId);
      try {
        const recs = await onLoadRecords(sessionId);
        setRecordsBySession((prev) => ({ ...prev, [sessionId]: recs }));
      } finally {
        setLoadingId(null);
      }
    }
  };

  const handleExportSummary = () => {
    const rows: string[][] = [
      ['Date', 'Class', 'Method', 'Status', 'Present', 'Late', 'Absent', 'Total', 'Attendance %'],
      ...filtered.map((s) => {
        const pct =
          s.totalCount > 0
            ? Math.round(((s.presentCount + s.lateCount) / s.totalCount) * 100)
            : 0;
        return [
          s.date,
          s.className,
          s.method,
          s.status,
          String(s.presentCount),
          String(s.lateCount),
          String(s.absentCount),
          String(s.totalCount),
          `${pct}%`,
        ];
      }),
    ];
    triggerCsvDownload(`attendance-summary-${new Date().toISOString().slice(0, 10)}.csv`, rows);
  };

  const handleExportSessionCsv = async (session: AttendanceSession) => {
    let recs = recordsBySession[session.id];
    if (!recs) {
      recs = await onLoadRecords(session.id);
      setRecordsBySession((prev) => ({ ...prev, [session.id]: recs }));
    }
    const rows: string[][] = [
      ['Date', 'Class', 'Roll Number', 'Student Name', 'Status', 'Verification', 'Confidence'],
      ...recs.map((r) => [
        session.date,
        session.className,
        r.rollNumber,
        r.studentName,
        r.status,
        r.verification,
        r.confidence,
      ]),
    ];
    const safeName = session.className.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    triggerCsvDownload(`${safeName}-${session.date}.csv`, rows);
  };

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <select
          value={filterClassId}
          onChange={(e) => setFilterClassId(e.target.value)}
          aria-label="Filter reports by class"
          className="h-9 px-3 rounded-md bg-white border border-slate-200 text-sm text-slate-700 outline-none focus:border-slate-500 w-64"
        >
          <option value="all">All classes</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code} — {c.name}
            </option>
          ))}
        </select>

        {filtered.length > 0 && (
          <button
            type="button"
            onClick={handleExportSummary}
            className="h-9 px-3.5 rounded-md border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 transition-colors whitespace-nowrap self-start"
          >
            <Download className="w-3.5 h-3.5" />
            Export summary CSV
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <p className="text-sm font-medium text-slate-800">
            No attendance reports recorded yet
          </p>
          <p className="text-xs text-slate-500">
            Finalize a session in Face Scan to generate verifiable records and CSV exports.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((session) => {
            const isOpen = expandedId === session.id;
            const recs = recordsBySession[session.id] ?? [];
            const rate =
              session.totalCount > 0
                ? Math.round(((session.presentCount + session.lateCount) / session.totalCount) * 100)
                : 0;

            return (
              <div
                key={session.id}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden"
              >
                <div className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors">
                  <button
                    type="button"
                    onClick={() => toggleExpand(session.id)}
                    className="flex items-center gap-3 flex-1 min-w-0 text-left"
                  >
                    {isOpen ? (
                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 truncate">
                        {session.className}
                      </div>
                      <div className="text-xs text-slate-500 flex items-center gap-1.5 tabular-nums">
                        <span>{formatShortDate(session.date)}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {session.method === 'face_scan'
                            ? 'Face scan'
                            : session.method === 'mixed'
                              ? 'Face + manual'
                              : 'Manual'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{session.status}</span>
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-5 shrink-0">
                    <div className="hidden sm:flex items-center gap-3 text-xs font-mono tabular-nums">
                      <span className="text-emerald-700">{session.presentCount}P</span>
                      <span className="text-amber-700">{session.lateCount}L</span>
                      <span className="text-rose-700">{session.absentCount}A</span>
                    </div>
                    <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 w-11 text-right">
                      {rate}%
                    </div>
                    <button
                      type="button"
                      onClick={() => handleExportSessionCsv(session)}
                      className="h-8 px-2.5 rounded-md border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      CSV
                    </button>
                  </div>
                </div>

                {isOpen && (
                  <div className="border-t border-slate-200 bg-slate-50/50">
                    {loadingId === session.id ? (
                      <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-500">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Loading session records...
                      </div>
                    ) : recs.length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-500">
                        No individual student records stored for this session.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 text-left font-medium text-slate-500">
                              <th className="py-2.5 px-4">Roll ID</th>
                              <th className="py-2.5 px-4">Student</th>
                              <th className="py-2.5 px-4">Status</th>
                              <th className="py-2.5 px-4">Verification</th>
                              <th className="py-2.5 px-4">Confidence</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200/70">
                            {recs.map((rec) => (
                              <tr key={rec.id} className="bg-white">
                                <td className="py-2 px-4 font-mono tabular-nums text-slate-600">
                                  {rec.rollNumber}
                                </td>
                                <td className="py-2 px-4 font-medium text-slate-900">
                                  {rec.studentName}
                                </td>
                                <td className="py-2 px-4 capitalize font-medium">
                                  <span
                                    className={
                                      rec.status === 'present'
                                        ? 'text-emerald-700'
                                        : rec.status === 'late'
                                          ? 'text-amber-700'
                                          : 'text-rose-700'
                                    }
                                  >
                                    {rec.status}
                                  </span>
                                </td>
                                <td className="py-2 px-4 text-slate-600">
                                  {rec.verification === 'face_auto' ? 'Face scan' : 'Manual'}
                                </td>
                                <td className="py-2 px-4 capitalize text-slate-500">
                                  {rec.confidence === 'none' ? '—' : rec.confidence}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
