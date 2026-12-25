import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarRange,
  Camera,
  CheckCircle2,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  TIMETABLE_DAYS,
  type SemesterConfig,
  type SemesterTimetable,
  type TeacherRegistration,
  type TimetableDay,
  type TimetablePeriod,
} from '../types/attendance';
import type { SaveTimetableInput, SemesterConfigInput } from '../lib/dbService';
import {
  captureVideoFrameForScan,
  compressFileForScan,
  formatShortDate,
  splitDataUrl,
} from '../lib/imageUtils';
import { formatTime12h } from '../lib/geoUtils';
import { calculateSemesterDeduction, formatPct } from '../lib/thresholdUtils';

interface HodTimetablePanelProps {
  uploaderUid: string;
  uploaderEmail: string;
  uploaderName: string;
  allTeachers: TeacherRegistration[];
  semesterConfigs: SemesterConfig[];
  timetables: SemesterTimetable[];
  onSaveSemesterConfig: (input: SemesterConfigInput) => Promise<SemesterConfig | void>;
  onSaveTimetable: (input: SaveTimetableInput) => Promise<SemesterTimetable>;
  onDeleteTimetable: (timetableId: string) => Promise<void>;
  onRefreshTeachers?: () => Promise<void>;
}

const SEMESTERS: Array<1 | 2 | 3 | 4 | 5 | 6 | 7 | 8> = [1, 2, 3, 4, 5, 6, 7, 8];

function makeEmptyPeriod(day: TimetableDay = 'Monday', index = 1): TimetablePeriod {
  return {
    id: `p_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    day,
    periodNumber: index,
    startTime: '09:00',
    endTime: '10:00',
    subject: '',
    subjectCode: '',
    teacherNameInTable: '',
    room: '',
    assignedTeacherUid: '',
    assignedTeacherEmail: '',
    assignedTeacherName: '',
    isLab: false,
  };
}

function sortPeriods(list: TimetablePeriod[]): TimetablePeriod[] {
  const order: Record<string, number> = {
    Monday: 1,
    Tuesday: 2,
    Wednesday: 3,
    Thursday: 4,
    Friday: 5,
    Saturday: 6,
  };
  return [...list].sort(
    (a, b) =>
      (order[a.day] || 9) - (order[b.day] || 9) ||
      a.startTime.localeCompare(b.startTime) ||
      a.periodNumber - b.periodNumber
  );
}

export function HodTimetablePanel({
  uploaderUid,
  uploaderEmail,
  uploaderName,
  allTeachers,
  semesterConfigs,
  timetables,
  onSaveSemesterConfig,
  onSaveTimetable,
  onDeleteTimetable,
  onRefreshTeachers,
}: HodTimetablePanelProps) {
  const [showEditor, setShowEditor] = useState(false);
  const [editingTimetableId, setEditingTimetableId] = useState<string | undefined>(undefined);
  const [editingSemConfigId, setEditingSemConfigId] = useState<string | undefined>(undefined);

  const [sem, setSem] = useState<1 | 2 | 3 | 4 | 5 | 6 | 7 | 8>(1);
  const [label, setLabel] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [analyzing, setAnalyzing] = useState(false);
  const [analysisNote, setAnalysisNote] = useState<string | null>(null);
  const [periods, setPeriods] = useState<TimetablePeriod[]>([]);
  const [saving, setSaving] = useState(false);
  const [busyDeleteId, setBusyDeleteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [selectedViewId, setSelectedViewId] = useState<string | null>(null);
  const [teacherFilter, setTeacherFilter] = useState<string>('all');
  const [refreshingTeachers, setRefreshingTeachers] = useState(false);

  const handleRefreshTeacherList = async () => {
    if (!onRefreshTeachers) return;
    setRefreshingTeachers(true);
    try {
      await onRefreshTeachers();
    } finally {
      setRefreshingTeachers(false);
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) {
          track.stop();
        }
      }
    };
  }, []);

  useEffect(() => {
    if (!selectedViewId && timetables.length > 0) {
      setSelectedViewId(timetables[0].id);
    } else if (selectedViewId && !timetables.some((t) => t.id === selectedViewId)) {
      setSelectedViewId(timetables[0]?.id || null);
    }
  }, [timetables, selectedViewId]);

  const activeTimetable = useMemo(
    () => timetables.find((t) => t.id === selectedViewId) || null,
    [timetables, selectedViewId]
  );

  const resetForm = () => {
    stopCamera();
    setEditingTimetableId(undefined);
    setEditingSemConfigId(undefined);
    setSem(1);
    setLabel('');
    setStartDate('');
    setEndDate('');
    setPhotoDataUrl(null);
    setPeriods([]);
    setAnalysisNote(null);
    setError(null);
    setCameraError(null);
  };

  const handleOpenNew = () => {
    resetForm();
    setShowEditor(true);
    void handleRefreshTeacherList();
  };

  const handleOpenEdit = (tt: SemesterTimetable) => {
    stopCamera();
    setEditingTimetableId(tt.id);
    setEditingSemConfigId(tt.semesterConfigId || undefined);
    setSem(tt.sem);
    setLabel(tt.label);
    setStartDate(tt.startDate);
    setEndDate(tt.endDate);
    setPhotoDataUrl(null);
    setPeriods(sortPeriods(tt.periods));
    setAnalysisNote(
      'Editing saved timetable. Upload a new timetable photo anytime to re-analyze, or adjust period assignments below.'
    );
    setError(null);
    setShowEditor(true);
    void handleRefreshTeacherList();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setAnalysisNote(null);
    try {
      const compressed = await compressFileForScan(file, 1024, 0.78);
      setPhotoDataUrl(compressed);
      stopCamera();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load timetable photo.');
    }
  };

  const handleStartCamera = async () => {
    setCameraError(null);
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera is not supported in this browser. Upload a timetable image instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });
    } catch {
      setCameraError('Could not access camera. Allow permission or upload a photo file.');
    }
  };

  const handleCapturePhoto = () => {
    if (!videoRef.current) return;
    try {
      const dataUrl = captureVideoFrameForScan(videoRef.current, 1024, 0.78);
      setPhotoDataUrl(dataUrl);
      setAnalysisNote(null);
      stopCamera();
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Failed to capture timetable photo.');
    }
  };

  const handleAnalyzePhoto = async () => {
    if (!photoDataUrl) {
      setError('Upload or capture a timetable photo before analyzing.');
      return;
    }
    setAnalyzing(true);
    setError(null);
    setAnalysisNote(null);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 60_000);
    try {
      const { mimeType, base64 } = splitDataUrl(photoDataUrl);
      const res = await fetch('/api/analyze-timetable', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          imageBase64: base64,
          mimeType,
          semester: sem,
          teachers: allTeachers.map((t) => ({
            uid: t.uid,
            fullName: t.fullName,
            email: t.email,
            subject: t.subject,
            subjectCode: t.subjectCode,
            designation: t.designation,
          })),
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        semesterLabel?: string;
        periods?: TimetablePeriod[];
        matchedCount?: number;
        unmatchedCount?: number;
      };
      if (!res.ok) {
        throw new Error(payload.error || 'Could not analyze timetable photo.');
      }

      const extracted = Array.isArray(payload.periods) ? payload.periods : [];
      if (extracted.length === 0) {
        setError(
          'No teaching periods were detected in this image. Try a clearer, well-lit photo of the full timetable grid.'
        );
        return;
      }

      setPeriods(sortPeriods(extracted));
      if (!label.trim() && payload.semesterLabel) {
        setLabel(payload.semesterLabel.slice(0, 80));
      }
      const matchedCount = payload.matchedCount ?? 0;
      const unmatchedCount = payload.unmatchedCount ?? 0;
      setAnalysisNote(
        `Extracted ${extracted.length} period${extracted.length === 1 ? '' : 's'}: ${matchedCount} auto-matched to registered teachers${
          unmatchedCount > 0 ? `, ${unmatchedCount} need manual teacher selection (highlighted in amber)` : ''
        }. Review below and save.`
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setError('Timetable analysis took too long. Please try again with a smaller or clearer image.');
      } else {
        setError(err instanceof Error ? err.message : 'Failed to analyze timetable photo.');
      }
    } finally {
      window.clearTimeout(timer);
      setAnalyzing(false);
    }
  };

  const handleUpdatePeriod = (id: string, patch: Partial<TimetablePeriod>) => {
    setPeriods((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const handleSelectTeacherForPeriod = (periodId: string, teacherEmail: string) => {
    if (!teacherEmail) {
      handleUpdatePeriod(periodId, {
        assignedTeacherUid: '',
        assignedTeacherEmail: '',
        assignedTeacherName: '',
      });
      return;
    }
    const found = allTeachers.find(
      (t) => t.email.toLowerCase() === teacherEmail.toLowerCase()
    );
    if (!found) return;
    handleUpdatePeriod(periodId, {
      assignedTeacherUid: found.uid,
      assignedTeacherEmail: found.email.toLowerCase(),
      assignedTeacherName: found.fullName,
    });
  };

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!startDate || !endDate) {
      setError('Select both start date and end date for this semester.');
      return;
    }
    if (endDate <= startDate) {
      setError('Semester end date must be after the start date.');
      return;
    }
    if (!uploaderEmail) {
      setError('Your account email is required to save this semester.');
      return;
    }

    const cleanPeriods = sortPeriods(periods.filter((p) => p.subject.trim().length > 0));
    if (cleanPeriods.length === 0) {
      setError(
        'Upload & analyze a timetable photo (or add at least one period row) before saving.'
      );
      return;
    }

    const cleanLabel = label.trim() || `Semester ${sem}`;
    setSaving(true);
    try {
      const existingConfig =
        (editingSemConfigId
          ? semesterConfigs.find((c) => c.id === editingSemConfigId)
          : undefined) ||
        semesterConfigs.find(
          (c) => c.sem === sem && c.label.toLowerCase() === cleanLabel.toLowerCase()
        );

      const savedConfig = await onSaveSemesterConfig({
        id: existingConfig?.id,
        teacherUid: uploaderUid,
        teacherEmail: uploaderEmail,
        subject: cleanLabel,
        subjectCode: `SEM${sem}`,
        sem,
        label: cleanLabel,
        startDate,
        endDate,
      });

      const savedTimetable = await onSaveTimetable({
        id: editingTimetableId,
        sem,
        label: cleanLabel,
        startDate,
        endDate,
        semesterConfigId: savedConfig?.id || existingConfig?.id || '',
        uploadedByUid: uploaderUid,
        uploadedByEmail: uploaderEmail,
        uploadedByName: uploaderName,
        periods: cleanPeriods,
      });

      setSelectedViewId(savedTimetable.id);
      resetForm();
      setShowEditor(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save semester timetable.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (tt: SemesterTimetable) => {
    setBusyDeleteId(tt.id);
    setError(null);
    try {
      await onDeleteTimetable(tt.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete timetable.');
    } finally {
      setBusyDeleteId(null);
    }
  };

  const unmatchedCount = periods.filter((p) => p.subject.trim() && !p.assignedTeacherEmail).length;
  const matchedCount = periods.filter((p) => p.subject.trim() && Boolean(p.assignedTeacherEmail)).length;

  const filteredViewPeriods = useMemo(() => {
    if (!activeTimetable) return [];
    const base = sortPeriods(activeTimetable.periods);
    if (teacherFilter === 'all') return base;
    if (teacherFilter === 'unassigned') {
      return base.filter((p) => !p.assignedTeacherEmail);
    }
    return base.filter(
      (p) => p.assignedTeacherEmail.toLowerCase() === teacherFilter.toLowerCase()
    );
  }, [activeTimetable, teacherFilter]);

  return (
    <section className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
      <div className="px-5 py-4 bg-gradient-to-r from-indigo-50 via-violet-50/70 to-sky-50 border-b border-indigo-200/70 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <CalendarRange className="w-4 h-4 text-indigo-700" />
            <h2 className="text-sm font-semibold text-indigo-950">
              Semester &amp; Timetable Assignment ({timetables.length})
            </h2>
          </div>
          <p className="text-xs text-indigo-800/80">
            Add a semester, upload its timetable photo, and auto-assign every period to the matching teacher.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (showEditor) {
              resetForm();
              setShowEditor(false);
            } else {
              handleOpenNew();
            }
          }}
          className="h-9 px-3.5 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-xs font-semibold hover:from-indigo-500 hover:to-violet-500 flex items-center gap-1.5 whitespace-nowrap"
        >
          {showEditor ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          {showEditor ? 'Cancel' : 'Add semester & timetable'}
        </button>
      </div>

      {showEditor && (
        <form onSubmit={handleSaveAll} className="p-5 border-b border-slate-200 bg-slate-50/60 space-y-5">
          {/* Step 1: Semester Details */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              1. Semester details
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="space-y-1 text-xs">
                <span className="font-medium text-slate-700">Semester</span>
                <select
                  value={sem}
                  onChange={(e) => setSem(Number(e.target.value) as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8)}
                  className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 text-xs outline-none focus:border-indigo-500"
                >
                  {SEMESTERS.map((s) => (
                    <option key={s} value={s}>
                      Semester {s}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-medium text-slate-700">Section / Label</span>
                <input
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder={`Sem ${sem} — CSE A`}
                  maxLength={80}
                  className="w-full h-9 px-3 rounded-lg bg-white border border-slate-200 text-xs outline-none focus:border-indigo-500"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-medium text-slate-700">Start date</span>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-white border border-slate-200 text-xs font-mono outline-none focus:border-indigo-500"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-medium text-slate-700">End date</span>
                <input
                  type="date"
                  required
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-white border border-slate-200 text-xs font-mono outline-none focus:border-indigo-500"
                />
              </label>
            </div>

            {startDate && endDate && endDate > startDate && (() => {
              const preview = calculateSemesterDeduction(0, startDate, endDate);
              return (
                <div className="px-3.5 py-2 rounded-lg bg-indigo-50 border border-indigo-200 text-xs text-indigo-950 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Semester span: <strong className="font-mono">{preview.totalDays} days</strong>
                  </span>
                  <span className="font-mono font-semibold text-rose-700">
                    −{formatPct(preview.lossPerMissPct)} per missed class
                  </span>
                </div>
              );
            })()}
          </div>

          {/* Step 2: Timetable Photo Upload & Analysis */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                2. Upload timetable photo of this semester
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500">
                  {allTeachers.length} registered teacher{allTeachers.length === 1 ? '' : 's'} available for assignment
                </span>
                {onRefreshTeachers && (
                  <button
                    type="button"
                    disabled={refreshingTeachers}
                    onClick={handleRefreshTeacherList}
                    className="h-7 px-2 rounded-md bg-white border border-slate-200 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 flex items-center gap-1"
                  >
                    <RefreshCw className={refreshingTeachers ? 'w-3 h-3 animate-spin' : 'w-3 h-3'} />
                    Refresh
                  </button>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-dashed border-indigo-300 bg-white p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="h-9 px-3.5 rounded-lg bg-white border border-slate-300 text-xs font-medium text-slate-800 hover:bg-slate-50 flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload timetable photo
                </button>
                <button
                  type="button"
                  onClick={cameraOpen ? stopCamera : handleStartCamera}
                  className="h-9 px-3.5 rounded-lg bg-white border border-slate-300 text-xs font-medium text-slate-800 hover:bg-slate-50 flex items-center gap-1.5"
                >
                  <Camera className="w-3.5 h-3.5" />
                  {cameraOpen ? 'Close camera' : 'Take photo'}
                </button>
                {photoDataUrl && (
                  <button
                    type="button"
                    disabled={analyzing}
                    onClick={handleAnalyzePhoto}
                    className="h-9 px-4 rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 text-white text-xs font-semibold hover:from-emerald-500 hover:to-teal-500 disabled:opacity-60 flex items-center gap-1.5"
                  >
                    {analyzing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    {analyzing ? 'Analyzing timetable...' : 'Analyze timetable photo'}
                  </button>
                )}
              </div>

              {cameraError && <p className="text-xs text-rose-600">{cameraError}</p>}

              {cameraOpen && (
                <div className="space-y-2">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full max-w-xl rounded-lg border border-slate-200 bg-black"
                  />
                  <button
                    type="button"
                    onClick={handleCapturePhoto}
                    className="h-9 px-4 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
                  >
                    Capture timetable photo
                  </button>
                </div>
              )}

              {photoDataUrl && (
                <div className="flex flex-col sm:flex-row sm:items-start gap-3">
                  <img
                    src={photoDataUrl}
                    alt="Uploaded timetable preview"
                    className="w-full sm:w-72 max-h-52 object-contain rounded-lg border border-slate-200 bg-slate-50"
                  />
                  <div className="space-y-1.5 text-xs text-slate-600">
                    <p className="font-medium text-slate-800">Timetable photo ready</p>
                    <p>
                      Click <strong>Analyze timetable photo</strong> to extract every period, time, subject, room, and assign each period to the matching registered teacher.
                    </p>
                    <p className="text-slate-500">
                      Only the extracted schedule is saved — the raw image is not stored in the database.
                    </p>
                  </div>
                </div>
              )}

              {analysisNote && (
                <div className="px-3.5 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{analysisNote}</span>
                </div>
              )}
            </div>
          </div>

          {/* Step 3: Review & Override Period Assignments */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  3. Review &amp; assign periods ({periods.length})
                </span>
                {periods.length > 0 && (
                  <span className="text-xs font-mono text-slate-600">
                    <strong className="text-emerald-700">{matchedCount} matched</strong>
                    {unmatchedCount > 0 && (
                      <>
                        {' · '}
                        <strong className="text-amber-700">{unmatchedCount} unassigned</strong>
                      </>
                    )}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPeriods((prev) => [...prev, makeEmptyPeriod('Monday', prev.length + 1)])}
                className="h-8 px-2.5 rounded-md bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                Add period row
              </button>
            </div>

            {periods.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white px-4 py-6 text-center text-xs text-slate-500">
                Upload and analyze a timetable photo above to automatically fill all periods, or click <strong>Add period row</strong> to enter them manually.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-600 font-medium">
                      <th className="py-2 px-2.5">Day</th>
                      <th className="py-2 px-2">Start</th>
                      <th className="py-2 px-2">End</th>
                      <th className="py-2 px-2.5">Subject</th>
                      <th className="py-2 px-2">Code</th>
                      <th className="py-2 px-2">Room</th>
                      <th className="py-2 px-2">Lab</th>
                      <th className="py-2 px-2.5">In table</th>
                      <th className="py-2 px-2.5">Assigned teacher</th>
                      <th className="py-2 px-2"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {periods.map((p) => {
                      const isUnmatched = p.subject.trim().length > 0 && !p.assignedTeacherEmail;
                      return (
                        <tr
                          key={p.id}
                          className={isUnmatched ? 'bg-amber-50/70' : 'hover:bg-slate-50/60'}
                        >
                          <td className="py-1.5 px-2">
                            <select
                              value={p.day}
                              onChange={(e) =>
                                handleUpdatePeriod(p.id, { day: e.target.value as TimetableDay })
                              }
                              className="h-8 px-1.5 rounded border border-slate-200 bg-white text-xs outline-none focus:border-indigo-500"
                            >
                              {TIMETABLE_DAYS.map((d) => (
                                <option key={d} value={d}>
                                  {d.slice(0, 3)}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-1.5 px-1.5">
                            <input
                              type="time"
                              value={p.startTime}
                              onChange={(e) => handleUpdatePeriod(p.id, { startTime: e.target.value })}
                              className="h-8 px-1.5 rounded border border-slate-200 bg-white text-xs font-mono outline-none focus:border-indigo-500"
                            />
                          </td>
                          <td className="py-1.5 px-1.5">
                            <input
                              type="time"
                              value={p.endTime}
                              onChange={(e) => handleUpdatePeriod(p.id, { endTime: e.target.value })}
                              className="h-8 px-1.5 rounded border border-slate-200 bg-white text-xs font-mono outline-none focus:border-indigo-500"
                            />
                          </td>
                          <td className="py-1.5 px-2 min-w-[140px]">
                            <input
                              type="text"
                              value={p.subject}
                              onChange={(e) => handleUpdatePeriod(p.id, { subject: e.target.value })}
                              placeholder="Subject name"
                              maxLength={100}
                              className="w-full h-8 px-2 rounded border border-slate-200 bg-white text-xs outline-none focus:border-indigo-500"
                            />
                          </td>
                          <td className="py-1.5 px-1.5 w-24">
                            <input
                              type="text"
                              value={p.subjectCode}
                              onChange={(e) =>
                                handleUpdatePeriod(p.id, { subjectCode: e.target.value.toUpperCase() })
                              }
                              placeholder="CODE"
                              maxLength={24}
                              className="w-full h-8 px-1.5 rounded border border-slate-200 bg-white text-xs font-mono uppercase outline-none focus:border-indigo-500"
                            />
                          </td>
                          <td className="py-1.5 px-1.5 w-20">
                            <input
                              type="text"
                              value={p.room}
                              onChange={(e) => handleUpdatePeriod(p.id, { room: e.target.value })}
                              placeholder="Room"
                              maxLength={40}
                              className="w-full h-8 px-1.5 rounded border border-slate-200 bg-white text-xs outline-none focus:border-indigo-500"
                            />
                          </td>
                          <td className="py-1.5 px-2 text-center">
                            <input
                              type="checkbox"
                              checked={p.isLab}
                              onChange={(e) => handleUpdatePeriod(p.id, { isLab: e.target.checked })}
                              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                            />
                          </td>
                          <td className="py-1.5 px-2 text-slate-600 whitespace-nowrap max-w-[120px] truncate">
                            {p.teacherNameInTable || '—'}
                          </td>
                          <td className="py-1.5 px-2 min-w-[200px]">
                            <div className="flex items-center gap-1">
                              {isUnmatched && (
                                <AlertTriangle
                                  className="w-3.5 h-3.5 text-amber-600 shrink-0"
                                  aria-label="Unassigned teacher"
                                />
                              )}
                              <select
                                value={(p.assignedTeacherEmail || '').toLowerCase()}
                                onChange={(e) => handleSelectTeacherForPeriod(p.id, e.target.value)}
                                className={[
                                  'w-full h-8 px-2 rounded border text-xs outline-none',
                                  isUnmatched
                                    ? 'border-amber-400 bg-amber-50 text-amber-900 focus:border-amber-600'
                                    : 'border-slate-200 bg-white text-slate-900 focus:border-indigo-500',
                                ].join(' ')}
                              >
                                <option value="">Unassigned</option>
                                {allTeachers
                                  .filter((t) => Boolean(t.email))
                                  .map((t) => (
                                    <option key={t.uid} value={t.email.toLowerCase()}>
                                      {t.fullName} ({t.subjectCode || t.subject || (t.designation === 'hod' ? 'HOD' : 'Professor')})
                                    </option>
                                  ))}
                              </select>
                            </div>
                          </td>
                          <td className="py-1.5 px-2 text-right">
                            <button
                              type="button"
                              onClick={() => setPeriods((prev) => prev.filter((item) => item.id !== p.id))}
                              aria-label="Remove period"
                              className="h-7 w-7 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 inline-flex items-center justify-center"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {error && <p className="text-xs text-rose-600">{error}</p>}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-500">
              Saving automatically assigns all of today&apos;s scheduled periods for every matched faculty member.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  setShowEditor(false);
                }}
                className="h-9 px-4 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || analyzing}
                className="h-9 px-5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-60 flex items-center gap-1.5"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {editingTimetableId
                  ? 'Update semester & assigned periods'
                  : 'Save semester & assign periods'}
              </button>
            </div>
          </div>
        </form>
      )}

      {!showEditor && error && (
        <div className="px-5 py-2.5 bg-rose-50 border-b border-rose-200 text-xs text-rose-700">
          {error}
        </div>
      )}

      {/* Saved Semester Timetables View */}
      {timetables.length === 0 ? (
        <div className="px-5 py-8 text-center text-xs text-slate-500">
          No semester timetables uploaded yet. Click <strong>Add semester &amp; timetable</strong> to set semester dates, upload its timetable photo, and assign periods to teachers automatically.
        </div>
      ) : (
        <div className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {timetables.map((tt) => {
                const isSelected = activeTimetable?.id === tt.id;
                return (
                  <button
                    key={tt.id}
                    type="button"
                    onClick={() => setSelectedViewId(tt.id)}
                    className={[
                      'h-8 px-3 rounded-lg text-xs font-medium transition-colors border',
                      isSelected
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100',
                    ].join(' ')}
                  >
                    {tt.label} · {tt.periods.length}p
                  </button>
                );
              })}
            </div>

            {activeTimetable && (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={teacherFilter}
                  onChange={(e) => setTeacherFilter(e.target.value)}
                  className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs outline-none focus:border-indigo-500"
                >
                  <option value="all">All teachers</option>
                  <option value="unassigned">Unassigned only</option>
                  {allTeachers.map((t) => (
                    <option key={t.uid} value={t.email.toLowerCase()}>
                      {t.fullName}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => handleOpenEdit(activeTimetable)}
                  className="h-8 px-2.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 flex items-center gap-1"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit / Re-upload
                </button>
                <button
                  type="button"
                  disabled={busyDeleteId === activeTimetable.id}
                  onClick={() => handleDelete(activeTimetable)}
                  className="h-8 px-2.5 rounded-lg border border-rose-200 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50 flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              </div>
            )}
          </div>

          {activeTimetable && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 font-mono">
                <span className="font-semibold text-slate-900 font-sans">
                  Semester {activeTimetable.sem}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {formatShortDate(activeTimetable.startDate)} → {formatShortDate(activeTimetable.endDate)}
                </span>
                <span aria-hidden="true">·</span>
                <span>{activeTimetable.periods.length} periods</span>
                <span aria-hidden="true">·</span>
                <span>{activeTimetable.assignedTeacherEmails.length} teachers assigned</span>
              </div>

              {filteredViewPeriods.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-500 border border-slate-200 rounded-xl bg-slate-50/50">
                  No periods match this filter.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {TIMETABLE_DAYS.map((day) => {
                    const dayPeriods = filteredViewPeriods.filter((p) => p.day === day);
                    if (dayPeriods.length === 0) return null;
                    return (
                      <div
                        key={day}
                        className="rounded-xl border border-slate-200 bg-slate-50/50 overflow-hidden"
                      >
                        <div className="px-3.5 py-2 bg-white border-b border-slate-200 flex items-center justify-between">
                          <span className="text-xs font-semibold text-slate-900">{day}</span>
                          <span className="text-[11px] font-mono text-slate-500">
                            {dayPeriods.length} period{dayPeriods.length === 1 ? '' : 's'}
                          </span>
                        </div>
                        <div className="divide-y divide-slate-200/70">
                          {dayPeriods.map((p) => (
                            <div key={p.id} className="px-3.5 py-2.5 bg-white/70 space-y-0.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-slate-900 truncate">
                                  {p.subject}
                                  {p.isLab ? ' (Lab)' : ''}
                                </span>
                                <span className="text-[11px] font-mono text-indigo-700 whitespace-nowrap">
                                  {formatTime12h(p.startTime)}–{formatTime12h(p.endTime)}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-600">
                                <span className="font-mono">
                                  {[p.subjectCode, p.room ? `Rm ${p.room}` : ''].filter(Boolean).join(' · ') || '—'}
                                </span>
                                <span
                                  className={
                                    p.assignedTeacherName
                                      ? 'font-medium text-emerald-700'
                                      : 'font-medium text-amber-700'
                                  }
                                >
                                  {p.assignedTeacherName || p.teacherNameInTable || 'Unassigned'}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
