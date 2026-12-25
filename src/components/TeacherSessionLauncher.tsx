import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Crosshair,
  Loader2,
  MapPin,
  Plus,
  StopCircle,
  Trash2,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import type {
  LiveAttendanceSession,
  SelfAttendanceRecord,
  StudentRegistration,
  TeacherRegistration,
} from '../types/attendance';
import { formatShortDate, todayIsoDate } from '../lib/imageUtils';
import {
  currentTimeHHMM,
  formatDistance,
  formatTime12h,
  getLiveSessionPhase,
} from '../lib/geoUtils';
import { GeoSessionMap } from './GeoSessionMap';
import type { LiveSessionCreateInput } from '../lib/dbService';

export interface SessionPrefill {
  key: number;
  title: string;
  subject?: string;
  subjectCode?: string;
  startTime: string;
  endTime: string;
  date?: string;
}

interface TeacherSessionLauncherProps {
  teacherUid: string;
  teacherEmail: string;
  teacherName: string;
  teacherProfile?: TeacherRegistration | null;
  liveSessions: LiveAttendanceSession[];
  selfAttendance: SelfAttendanceRecord[];
  registrations?: StudentRegistration[];
  prefill?: SessionPrefill | null;
  onCreateLiveSession: (input: LiveSessionCreateInput) => Promise<void>;
  onCloseLiveSession: (sessionId: string) => Promise<void>;
  onDeleteLiveSession: (sessionId: string) => Promise<void>;
}

const DEFAULT_CENTER = { lat: 12.9716, lng: 77.5946 };
const RADIUS_PRESETS = [25, 50, 100, 250, 500];

export function TeacherSessionLauncher({
  teacherUid,
  teacherEmail,
  teacherName,
  teacherProfile,
  liveSessions,
  selfAttendance,
  registrations = [],
  prefill = null,
  onCreateLiveSession,
  onCloseLiveSession,
  onDeleteLiveSession,
}: TeacherSessionLauncherProps) {
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState(
    teacherProfile?.subject ? `${teacherProfile.subject} Attendance` : ''
  );
  const [subjectOverride, setSubjectOverride] = useState('');
  const [subjectCodeOverride, setSubjectCodeOverride] = useState('');
  const [date, setDate] = useState(todayIsoDate);
  const [startTime, setStartTime] = useState(() => currentTimeHHMM(0));
  const [endTime, setEndTime] = useState(() => currentTimeHHMM(30));
  const [center, setCenter] = useState(DEFAULT_CENTER);
  const [radiusMeters, setRadiusMeters] = useState(100);
  const [locating, setLocating] = useState(false);
  const [locNotice, setLocNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!prefill) return;
    setTitle(prefill.title);
    setSubjectOverride(prefill.subject || '');
    setSubjectCodeOverride(prefill.subjectCode || '');
    setDate(prefill.date || todayIsoDate());
    setStartTime(prefill.startTime);
    setEndTime(prefill.endTime);
    setError(null);
    setShowForm(true);
  }, [prefill]);

  const confirmedStudents = useMemo(
    () => registrations.filter((r) => r.status === 'confirmed'),
    [registrations]
  );

  const summaryBySession = useMemo(() => {
    const map: Record<
      string,
      {
        present: Array<{ uid: string; name: string; usn: string; note: string }>;
        absent: Array<{ uid: string; name: string; usn: string; note: string }>;
        unmarked: Array<{ uid: string; name: string; usn: string }>;
      }
    > = {};

    for (const ses of liveSessions) {
      const sesRecs = selfAttendance.filter((r) => r.sessionId === ses.id);
      const present: Array<{ uid: string; name: string; usn: string; note: string }> = [];
      const absent: Array<{ uid: string; name: string; usn: string; note: string }> = [];
      const seenUids = new Set<string>();

      for (const rec of sesRecs) {
        seenUids.add(rec.studentUid);
        if (rec.status === 'absent') {
          absent.push({
            uid: rec.studentUid,
            name: rec.studentName,
            usn: rec.usn,
            note: rec.note || 'Auto-marked absent',
          });
        } else {
          present.push({
            uid: rec.studentUid,
            name: rec.studentName,
            usn: rec.usn,
            note:
              typeof rec.distanceMeters === 'number'
                ? `Face (${rec.confidence}) · ${formatDistance(rec.distanceMeters)}`
                : `Face (${rec.confidence})`,
          });
        }
      }

      const phase = getLiveSessionPhase(ses.status, ses.startAtMs, ses.endAtMs);
      const isFinished = phase === 'closed' || phase === 'ended';
      const unmarked: Array<{ uid: string; name: string; usn: string }> = [];

      for (const stu of confirmedStudents) {
        if (seenUids.has(stu.uid)) continue;
        if (isFinished) {
          absent.push({
            uid: stu.uid,
            name: stu.fullName,
            usn: stu.usn,
            note: 'Did not attend session',
          });
        } else {
          unmarked.push({
            uid: stu.uid,
            name: stu.fullName,
            usn: stu.usn,
          });
        }
      }

      present.sort((a, b) => a.name.localeCompare(b.name));
      absent.sort((a, b) => a.name.localeCompare(b.name));
      unmarked.sort((a, b) => a.name.localeCompare(b.name));

      map[ses.id] = { present, absent, unmarked };
    }
    return map;
  }, [liveSessions, selfAttendance, confirmedStudents]);

  const handleUseCurrentGps = () => {
    setError(null);
    setLocNotice(null);
    if (!navigator.geolocation) {
      setError('Geolocation is not supported in this browser. Click the map to place the pin.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        setCenter(next);
        setLocNotice(
          `Pinned your live GPS location (accuracy ~${Math.round(pos.coords.accuracy)} m).`
        );
        setLocating(false);
      },
      () => {
        setError('Could not access GPS location. Allow location permission or click on the map directly.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Enter a session title.');
      return;
    }
    const startMs = new Date(`${date}T${startTime}:00`).getTime();
    const endMs = new Date(`${date}T${endTime}:00`).getTime();
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
      setError('End time must be later than start time.');
      return;
    }

    setSaving(true);
    try {
      await onCreateLiveSession({
        teacherUid,
        teacherEmail,
        teacherName: teacherProfile?.fullName || teacherName,
        subject: subjectOverride || teacherProfile?.subject || '',
        subjectCode: subjectCodeOverride || teacherProfile?.subjectCode || '',
        title: cleanTitle,
        date,
        startTime,
        endTime,
        centerLat: center.lat,
        centerLng: center.lng,
        radiusMeters,
      });
      setTitle(teacherProfile?.subject ? `${teacherProfile.subject} Attendance` : '');
      setSubjectOverride('');
      setSubjectCodeOverride('');
      setStartTime(currentTimeHHMM(0));
      setEndTime(currentTimeHHMM(30));
      setShowForm(false);
      setLocNotice(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to launch attendance session.');
    } finally {
      setSaving(false);
    }
  };

  const handleClose = async (sessionId: string) => {
    setBusyId(sessionId);
    setError(null);
    try {
      await onCloseLiveSession(sessionId);
      setExpandedId(sessionId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not close session.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (sessionId: string) => {
    setBusyId(sessionId);
    setError(null);
    try {
      await onDeleteLiveSession(sessionId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete session.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section id="session-launcher" className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
      <div className="px-5 py-4 bg-gradient-to-r from-indigo-50 via-blue-50 to-teal-50 border-b border-blue-200/60 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-indigo-700" />
            <h2 className="text-sm font-semibold text-slate-900">
              GPS &amp; Timed Attendance Sessions ({liveSessions.length})
            </h2>
          </div>
          <p className="text-xs text-slate-600">
            Set start/end times and a classroom GPS radius. Only students inside the radius during that window can mark attendance.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowForm((prev) => !prev);
            setError(null);
          }}
          className="h-9 px-3.5 rounded-lg bg-gradient-to-r from-indigo-600 to-teal-600 text-white text-xs font-medium hover:from-indigo-500 hover:to-teal-500 flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          {showForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          <span>{showForm ? 'Cancel' : 'Launch attendance session'}</span>
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="p-5 border-b border-slate-200 bg-slate-50/50 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="space-y-1 sm:col-span-2 lg:col-span-1">
              <span className="text-xs font-medium text-slate-700">Session title</span>
              <input
                type="text"
                required
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Morning Lecture"
                className="w-full h-9 px-3 rounded-lg bg-white border border-slate-200 text-sm outline-none focus:border-teal-600"
              />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-medium text-slate-700">Date</span>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-white border border-slate-200 text-sm font-mono outline-none focus:border-teal-600"
              />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-medium text-slate-700">Start time</span>
              <input
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-white border border-slate-200 text-sm font-mono outline-none focus:border-teal-600"
              />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-medium text-slate-700">End time</span>
              <input
                type="time"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-white border border-slate-200 text-sm font-mono outline-none focus:border-teal-600"
              />
            </label>
          </div>

          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-800">
                  Allowed radius: <span className="font-mono text-teal-700">{formatDistance(radiusMeters)}</span>
                </span>
                <div className="flex flex-wrap items-center gap-1">
                  {RADIUS_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setRadiusMeters(preset)}
                      className={[
                        'h-6 px-2 rounded text-[11px] font-mono font-medium border transition-colors',
                        radiusMeters === preset
                          ? 'bg-teal-600 border-teal-600 text-white'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100',
                      ].join(' ')}
                    >
                      {preset}m
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                disabled={locating}
                onClick={handleUseCurrentGps}
                className="h-8 px-3 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-60 flex items-center gap-1.5"
              >
                {locating ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Crosshair className="w-3.5 h-3.5 text-teal-700" />
                )}
                Use my current GPS location
              </button>
            </div>

            <input
              type="range"
              min={10}
              max={1000}
              step={5}
              value={radiusMeters}
              onChange={(e) => setRadiusMeters(Number(e.target.value))}
              aria-label="Location radius in meters"
              className="w-full accent-teal-600"
            />

            <GeoSessionMap
              center={center}
              radiusMeters={radiusMeters}
              interactive
              onChangeCenter={(pos) => {
                setCenter(pos);
                setLocNotice(null);
              }}
              heightClass="h-72"
            />

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>Click anywhere on the map or drag the pin to set your classroom location.</span>
              <span className="font-mono tabular-nums">
                {center.lat.toFixed(5)}, {center.lng.toFixed(5)}
              </span>
            </div>

            {locNotice && (
              <p className="text-xs text-emerald-700 font-medium">{locNotice}</p>
            )}
          </div>

          {error && <p className="text-xs text-rose-600">{error}</p>}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="h-9 px-5 rounded-lg bg-gradient-to-r from-teal-600 to-emerald-600 text-white text-xs font-semibold hover:from-teal-500 hover:to-emerald-500 disabled:opacity-60 flex items-center gap-1.5"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {saving ? 'Launching...' : 'Launch session'}
            </button>
          </div>
        </form>
      )}

      {!showForm && error && (
        <div className="px-5 py-2.5 bg-rose-50 border-b border-rose-200 text-xs text-rose-700">
          {error}
        </div>
      )}

      {liveSessions.length === 0 ? (
        <div className="px-5 py-8 text-center text-xs text-slate-500">
          No GPS attendance sessions launched yet. Click <strong>Launch attendance session</strong> to pick your classroom on the map with start/end time and allowed radius.
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {liveSessions.map((ses) => {
            const phase = getLiveSessionPhase(ses.status, ses.startAtMs, ses.endAtMs);
            const isFinished = phase === 'closed' || phase === 'ended';
            const summary = summaryBySession[ses.id] || {
              present: [],
              absent: [],
              unmarked: [],
            };
            const isExpanded = expandedId === ses.id;
            const totalTracked =
              summary.present.length + summary.absent.length + summary.unmarked.length;
            const phaseLabel =
              phase === 'open'
                ? 'Open now'
                : phase === 'upcoming'
                  ? 'Upcoming'
                  : phase === 'closed'
                    ? 'Closed'
                    : 'Ended';
            const phaseClass =
              phase === 'open'
                ? 'text-emerald-700'
                : phase === 'upcoming'
                  ? 'text-blue-700'
                  : 'text-slate-500';

            return (
              <div key={ses.id} className="divide-y divide-slate-100">
                <div className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-baseline gap-2.5">
                      <h3 className="text-sm font-semibold text-slate-900">{ses.title}</h3>
                      <span className={`text-xs font-semibold ${phaseClass}`}>
                        {phaseLabel}
                      </span>
                      {ses.autoAssigned && (
                        <span className="text-[11px] font-medium text-indigo-700">
                          Auto-assigned
                        </span>
                      )}
                      {ses.teacherName && (
                        <span className="text-[11px] text-slate-500">
                          {ses.teacherName}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                      <span className="flex items-center gap-1 font-mono tabular-nums">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        {formatShortDate(ses.date)} · {formatTime12h(ses.startTime)} – {formatTime12h(ses.endTime)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-teal-700">
                        Within {formatDistance(ses.radiusMeters)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="flex items-center gap-1 font-mono tabular-nums font-semibold text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {summary.present.length} present
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={[
                          'flex items-center gap-1 font-mono tabular-nums font-semibold',
                          isFinished || summary.absent.length > 0
                            ? 'text-rose-700'
                            : 'text-slate-500',
                        ].join(' ')}
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        {summary.absent.length} absent
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setExpandedId((prev) => (prev === ses.id ? null : ses.id))}
                      className="h-8 px-3 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 text-xs font-medium hover:bg-slate-100 flex items-center gap-1.5"
                    >
                      <Users className="w-3.5 h-3.5 text-slate-500" />
                      {isExpanded ? 'Hide summary' : 'View summary'}
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                    {ses.status === 'active' && (
                      <button
                        type="button"
                        disabled={busyId === ses.id}
                        onClick={() => handleClose(ses.id)}
                        className="h-8 px-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium hover:bg-amber-100 disabled:opacity-60 flex items-center gap-1.5"
                      >
                        {busyId === ses.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <StopCircle className="w-3.5 h-3.5" />
                        )}
                        Close
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyId === ses.id}
                      onClick={() => handleDelete(ses.id)}
                      aria-label={`Delete ${ses.title}`}
                      className="h-8 w-8 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-60 flex items-center justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="px-5 py-4 bg-slate-50/70 space-y-4">
                    <div className="grid grid-cols-3 gap-3">
                      <div className="rounded-xl bg-white border border-slate-200 p-3">
                        <div className="text-[11px] font-medium text-slate-500">Total students</div>
                        <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                          {totalTracked}
                        </div>
                      </div>
                      <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3">
                        <div className="text-[11px] font-medium text-emerald-800">Present</div>
                        <div className="text-xl font-bold font-mono tabular-nums text-emerald-800 mt-0.5">
                          {summary.present.length}
                        </div>
                      </div>
                      <div className="rounded-xl bg-rose-50 border border-rose-200 p-3">
                        <div className="text-[11px] font-medium text-rose-800">
                          {isFinished ? 'Absent' : 'Absent / Pending'}
                        </div>
                        <div className="text-xl font-bold font-mono tabular-nums text-rose-800 mt-0.5">
                          {isFinished
                            ? summary.absent.length
                            : summary.absent.length + summary.unmarked.length}
                        </div>
                      </div>
                    </div>

                    {totalTracked === 0 ? (
                      <p className="text-xs text-slate-500 text-center py-2">
                        No confirmed students found for this session yet.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="bg-white border border-emerald-200/80 rounded-xl overflow-hidden">
                          <div className="px-3.5 py-2 bg-emerald-50 border-b border-emerald-200/70 text-xs font-semibold text-emerald-900 flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            Present students ({summary.present.length})
                          </div>
                          {summary.present.length === 0 ? (
                            <div className="px-3.5 py-4 text-xs text-slate-400">
                              No students marked present.
                            </div>
                          ) : (
                            <ul className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
                              {summary.present.map((stu) => (
                                <li
                                  key={stu.uid}
                                  className="px-3.5 py-2 flex items-center justify-between gap-2 text-xs"
                                >
                                  <div className="min-w-0">
                                    <div className="font-medium text-slate-900 truncate">
                                      {stu.name}
                                    </div>
                                    <div className="font-mono text-[11px] text-slate-500">
                                      {stu.usn}
                                    </div>
                                  </div>
                                  <span className="text-[11px] text-emerald-700 shrink-0">
                                    {stu.note}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>

                        <div className="bg-white border border-rose-200/80 rounded-xl overflow-hidden">
                          <div className="px-3.5 py-2 bg-rose-50 border-b border-rose-200/70 text-xs font-semibold text-rose-900 flex items-center gap-1.5">
                            <XCircle className="w-3.5 h-3.5 text-rose-600" />
                            {isFinished
                              ? `Absent students (${summary.absent.length})`
                              : `Not yet attended (${summary.absent.length + summary.unmarked.length})`}
                          </div>
                          {summary.absent.length === 0 && summary.unmarked.length === 0 ? (
                            <div className="px-3.5 py-4 text-xs text-emerald-700">
                              Everyone attended this session.
                            </div>
                          ) : (
                            <ul className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
                              {summary.absent.map((stu) => (
                                <li
                                  key={`abs-${stu.uid}`}
                                  className="px-3.5 py-2 flex items-center justify-between gap-2 text-xs"
                                >
                                  <div className="min-w-0">
                                    <div className="font-medium text-slate-900 truncate">
                                      {stu.name}
                                    </div>
                                    <div className="font-mono text-[11px] text-slate-500">
                                      {stu.usn}
                                    </div>
                                  </div>
                                  <span className="text-[11px] text-rose-700 shrink-0">
                                    {stu.note}
                                  </span>
                                </li>
                              ))}
                              {!isFinished &&
                                summary.unmarked.map((stu) => (
                                  <li
                                    key={`unm-${stu.uid}`}
                                    className="px-3.5 py-2 flex items-center justify-between gap-2 text-xs"
                                  >
                                    <div className="min-w-0">
                                      <div className="font-medium text-slate-900 truncate">
                                        {stu.name}
                                      </div>
                                      <div className="font-mono text-[11px] text-slate-500">
                                        {stu.usn}
                                      </div>
                                    </div>
                                    <span className="text-[11px] text-amber-700 shrink-0">
                                      Pending
                                    </span>
                                  </li>
                                ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
