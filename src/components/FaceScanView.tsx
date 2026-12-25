import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Check,
  Loader2,
  RotateCcw,
  ScanFace,
  Upload,
} from 'lucide-react';
import type {
  AttendanceSession,
  AttendanceStatus,
  ClassRoom,
  ConfidenceLevel,
  DetectedFace,
  SessionMethod,
  Student,
  VerificationType,
} from '../types/attendance';
import {
  captureVideoFrameForScan,
  compressFileForScan,
  splitDataUrl,
  todayIsoDate,
} from '../lib/imageUtils';
import {
  attachStreamToVideo,
  describeCameraError,
  isVideoFrameReady,
  openUserCamera,
} from '../lib/cameraUtils';
import type { SaveRecordInput } from '../lib/dbService';

interface FaceScanViewProps {
  classes: ClassRoom[];
  students: Student[];
  initialClassId: string | null;
  onSaveSession: (
    targetClass: ClassRoom,
    date: string,
    method: SessionMethod,
    records: SaveRecordInput[],
    finalize: boolean
  ) => Promise<AttendanceSession>;
  onGoToStudents: () => void;
  onSessionSaved: () => void;
}

interface RollEntry {
  status: AttendanceStatus;
  verification: VerificationType;
  confidence: ConfidenceLevel;
}

export function FaceScanView({
  classes,
  students,
  initialClassId,
  onSaveSession,
  onGoToStudents,
  onSessionSaved,
}: FaceScanViewProps) {
  const [selectedClassId, setSelectedClassId] = useState<string>(
    initialClassId || classes[0]?.id || ''
  );
  const [sessionDate, setSessionDate] = useState<string>(todayIsoDate());
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedImageUrl, setCapturedImageUrl] = useState<string | null>(null);
  const [detectedFaces, setDetectedFaces] = useState<DetectedFace[]>([]);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanSummary, setScanSummary] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [rollMap, setRollMap] = useState<Record<string, RollEntry>>({});

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!selectedClassId && classes.length > 0) {
      setSelectedClassId(classes[0].id);
    }
  }, [classes, selectedClassId]);

  useEffect(() => {
    if (initialClassId && classes.some((c) => c.id === initialClassId)) {
      setSelectedClassId(initialClassId);
    }
  }, [initialClassId, classes]);

  const activeClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) ?? null,
    [classes, selectedClassId]
  );

  const classStudents = useMemo(
    () => students.filter((s) => s.classId === selectedClassId),
    [students, selectedClassId]
  );

  const enrolledStudents = useMemo(
    () => classStudents.filter((s) => s.faceEnrolled && s.facePhotoDataUrl),
    [classStudents]
  );

  useEffect(() => {
    const next: Record<string, RollEntry> = {};
    for (const s of classStudents) {
      next[s.id] = {
        status: 'absent',
        verification: 'manual',
        confidence: 'none',
      };
    }
    setRollMap(next);
    setDetectedFaces([]);
    setCapturedImageUrl(null);
    setScanSummary(null);
    setScanError(null);
  }, [selectedClassId, classStudents.length]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  useEffect(() => {
    if (cameraActive && videoRef.current && streamRef.current) {
      void attachStreamToVideo(videoRef.current, streamRef.current);
    }
  }, [cameraActive]);

  const startCamera = async () => {
    setCameraError(null);
    setCapturedImageUrl(null);
    setDetectedFaces([]);
    setScanSummary(null);

    try {
      const stream = await openUserCamera(1280, 720);
      streamRef.current = stream;
      setCameraActive(true);
    } catch (err) {
      setCameraError(describeCameraError(err));
    }
  };

  const runFaceDetection = async (targetDataUrl: string) => {
    if (enrolledStudents.length === 0) {
      setScanError('Enroll at least one student portrait before running face detection.');
      return;
    }

    setScanning(true);
    setScanError(null);
    setScanSummary(null);
    setDetectedFaces([]);

    try {
      const { mimeType, base64 } = splitDataUrl(targetDataUrl);
      const rosterPayload = enrolledStudents.slice(0, 24).map((s) => {
        const parts = splitDataUrl(s.facePhotoDataUrl);
        return {
          id: s.id,
          name: s.name,
          rollNumber: s.rollNumber,
          photoBase64: parts.base64,
          photoMimeType: parts.mimeType,
        };
      });

      const response = await fetch('/api/recognize-faces', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType,
          students: rosterPayload,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || 'Face detection failed.');
      }

      const faces: DetectedFace[] = Array.isArray(data.faces) ? data.faces : [];
      setDetectedFaces(faces);

      const matched = faces.filter((f) => f.matchedStudentId !== 'unmatched');
      if (matched.length > 0) {
        setRollMap((prev) => {
          const updated = { ...prev };
          for (const face of matched) {
            updated[face.matchedStudentId] = {
              status: 'present',
              verification: 'face_auto',
              confidence: face.confidence,
            };
          }
          return updated;
        });
      }

      if (faces.length === 0) {
        setScanSummary('No human faces detected in this frame. Try better lighting or closer framing.');
      } else {
        setScanSummary(
          `Detected ${faces.length} ${faces.length === 1 ? 'face' : 'faces'} · Matched ${matched.length} enrolled ${matched.length === 1 ? 'student' : 'students'}.`
        );
      }
    } catch (error) {
      setScanError(error instanceof Error ? error.message : 'Face detection request failed.');
    } finally {
      setScanning(false);
    }
  };

  const handleCaptureAndScan = async () => {
    if (!isVideoFrameReady(videoRef.current) || !videoRef.current) {
      setCameraError('Camera is still loading. Wait a moment and try again.');
      return;
    }
    const frame = captureVideoFrameForScan(videoRef.current);
    setCapturedImageUrl(frame);
    stopCamera();
    await runFaceDetection(frame);
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    stopCamera();
    try {
      const dataUrl = await compressFileForScan(file);
      setCapturedImageUrl(dataUrl);
      await runFaceDetection(dataUrl);
    } catch {
      setScanError('Could not process the selected image file.');
    }
  };

  const handleSetStatus = (studentId: string, status: AttendanceStatus) => {
    setRollMap((prev) => ({
      ...prev,
      [studentId]: {
        status,
        verification: 'manual',
        confidence: prev[studentId]?.confidence ?? 'none',
      },
    }));
  };

  const handleSave = async () => {
    if (!activeClass || classStudents.length === 0) return;
    setSaving(true);
    setScanError(null);
    try {
      const records: SaveRecordInput[] = classStudents.map((student) => {
        const entry = rollMap[student.id] ?? {
          status: 'absent',
          verification: 'manual',
          confidence: 'none',
        };
        return {
          student,
          status: entry.status,
          verification: entry.verification,
          confidence: entry.confidence,
        };
      });

      const autoCount = records.filter((r) => r.verification === 'face_auto').length;
      const manualCount = records.length - autoCount;
      const method: SessionMethod =
        autoCount > 0 && manualCount === 0
          ? 'face_scan'
          : autoCount > 0
            ? 'mixed'
            : 'manual';

      await onSaveSession(activeClass, sessionDate, method, records, true);
      onSessionSaved();
    } catch (error) {
      setScanError(
        error instanceof Error ? error.message : 'Unable to save attendance session.'
      );
    } finally {
      setSaving(false);
    }
  };

  const counts = useMemo(() => {
    const list = Object.values(rollMap);
    return {
      present: list.filter((x) => x.status === 'present').length,
      late: list.filter((x) => x.status === 'late').length,
      absent: list.filter((x) => x.status === 'absent').length,
      excused: list.filter((x) => x.status === 'excused').length,
    };
  }, [rollMap]);

  if (classes.length === 0) {
    return (
      <div className="max-w-2xl mx-auto px-6 py-16">
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-4">
          <h2 className="text-xl font-semibold font-display text-slate-900">
            No classes available
          </h2>
          <p className="text-sm text-slate-600">
            Create a class and enroll students with face photos before starting a scan session.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-6 py-6 space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
            <span>Class</span>
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="h-9 px-3 rounded-md bg-slate-50 border border-slate-200 text-sm font-medium text-slate-900 outline-none focus:border-slate-500"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.name}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
            <span>Date</span>
            <input
              type="date"
              value={sessionDate}
              onChange={(e) => setSessionDate(e.target.value)}
              className="h-9 px-3 rounded-md bg-slate-50 border border-slate-200 text-sm font-mono text-slate-900 outline-none focus:border-slate-500"
            />
          </label>

          <span className="text-xs text-slate-500 tabular-nums">
            {enrolledStudents.length} of {classStudents.length} faces enrolled
          </span>
        </div>

        <button
          type="button"
          onClick={handleSave}
          disabled={saving || classStudents.length === 0}
          className="h-9 px-4 rounded-md bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50 transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
          <span>{saving ? 'Saving...' : 'Finalize & Save Session'}</span>
        </button>
      </div>

      {classStudents.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm font-medium text-slate-800">
            This class has no enrolled students yet.
          </p>
          <button
            type="button"
            onClick={onGoToStudents}
            className="h-9 px-4 rounded-md bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors"
          >
            Add students
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Camera / Snapshot Detection Panel */}
          <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-semibold text-slate-900">
                Face detection viewport
              </div>
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleUploadFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={scanning}
                  className="h-8 px-3 rounded-md border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload photo
                </button>
                {!cameraActive ? (
                  <button
                    type="button"
                    onClick={startCamera}
                    disabled={scanning}
                    className="h-8 px-3 rounded-md bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    Start camera
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="h-8 px-3 rounded-md border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <CameraOff className="w-3.5 h-3.5" />
                    Stop camera
                  </button>
                )}
              </div>
            </div>

            <div className="relative aspect-video bg-slate-950 flex items-center justify-center overflow-hidden">
              {cameraActive && (
                <>
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover"
                  />
                  {/* Minimal optical framing guide */}
                  <div className="pointer-events-none absolute inset-8 border border-white/25 rounded-lg" />
                </>
              )}

              {!cameraActive && capturedImageUrl && (
                <div className="relative w-full h-full flex items-center justify-center bg-slate-950">
                  <div className="relative max-w-full max-h-full h-full flex items-center justify-center">
                    <img
                      src={capturedImageUrl}
                      alt="Captured attendance frame"
                      className="max-w-full max-h-full h-full w-auto object-contain block"
                    />
                    {detectedFaces.map((face, idx) => {
                      const [ymin, xmin, ymax, xmax] = face.box;
                      const isMatch = face.matchedStudentId !== 'unmatched';
                      return (
                        <div
                          key={`${face.matchedStudentId}-${idx}`}
                          style={{
                            top: `${ymin / 10}%`,
                            left: `${xmin / 10}%`,
                            height: `${Math.max(4, (ymax - ymin) / 10)}%`,
                            width: `${Math.max(4, (xmax - xmin) / 10)}%`,
                          }}
                          className={[
                            'absolute border-2 rounded-sm pointer-events-none',
                            isMatch ? 'border-emerald-400' : 'border-amber-400',
                          ].join(' ')}
                        >
                          <div
                            className={[
                              'absolute -top-6 left-0 px-1.5 py-0.5 text-[11px] font-medium rounded-xs whitespace-nowrap shadow-sm',
                              isMatch
                                ? 'bg-emerald-500 text-slate-950'
                                : 'bg-amber-400 text-slate-950',
                            ].join(' ')}
                          >
                            {isMatch
                              ? `${face.studentName} · ${face.confidence}`
                              : 'Unrecognized'}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {!cameraActive && !capturedImageUrl && (
                <div className="text-center px-6 space-y-3 max-w-sm">
                  <div className="w-12 h-12 mx-auto rounded-xl bg-slate-800 text-slate-300 flex items-center justify-center">
                    <ScanFace className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-white">
                      Ready to scan attendance
                    </p>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Start the camera to capture a live frame or upload a classroom portrait photo. Detected faces are matched automatically against enrolled student records.
                    </p>
                  </div>
                </div>
              )}

              {scanning && (
                <div className="absolute inset-0 bg-slate-950/65 flex flex-col items-center justify-center gap-2 text-white">
                  <Loader2 className="w-6 h-6 animate-spin" />
                  <p className="text-sm font-medium">Detecting and matching faces...</p>
                </div>
              )}
            </div>

            <div className="px-4 py-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
              <div className="text-xs text-slate-600 min-w-0">
                {cameraError ? (
                  <span className="text-rose-600">{cameraError}</span>
                ) : scanError ? (
                  <span className="text-rose-600">{scanError}</span>
                ) : scanSummary ? (
                  <span className="text-emerald-700 font-medium">{scanSummary}</span>
                ) : (
                  <span>
                    Enrolled portraits ready: <span className="font-mono tabular-nums">{enrolledStudents.length}</span>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {capturedImageUrl && !cameraActive && (
                  <button
                    type="button"
                    onClick={() => {
                      setCapturedImageUrl(null);
                      setDetectedFaces([]);
                      setScanSummary(null);
                      setScanError(null);
                    }}
                    className="h-8 px-3 rounded-md border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset frame
                  </button>
                )}

                {cameraActive && (
                  <button
                    type="button"
                    onClick={handleCaptureAndScan}
                    disabled={scanning}
                    className="h-8 px-3.5 rounded-md bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 disabled:opacity-50 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <ScanFace className="w-3.5 h-3.5" />
                    Capture & Detect
                  </button>
                )}
              </div>
            </div>

            {enrolledStudents.length > 0 && (
              <div className="px-4 py-3 border-t border-slate-200 flex items-center gap-2 overflow-x-auto">
                <span className="text-xs text-slate-500 whitespace-nowrap shrink-0">
                  Quick test:
                </span>
                {enrolledStudents.slice(0, 6).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    disabled={scanning}
                    onClick={async () => {
                      stopCamera();
                      setCapturedImageUrl(st.facePhotoDataUrl);
                      await runFaceDetection(st.facePhotoDataUrl);
                    }}
                    className="flex items-center gap-1.5 h-7 pl-1 pr-2.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    <img
                      src={st.facePhotoDataUrl}
                      alt={st.name}
                      className="w-5 h-5 rounded-sm object-cover"
                    />
                    <span>{st.name.split(' ')[0]}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Live Roll Call Review Table */}
          <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="text-sm font-semibold text-slate-900">
                Session roll call
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums">
                <span className="text-emerald-700 font-medium">{counts.present} Present</span>
                <span aria-hidden="true">·</span>
                <span className="text-amber-700 font-medium">{counts.late} Late</span>
                <span aria-hidden="true">·</span>
                <span className="text-rose-700 font-medium">{counts.absent} Absent</span>
              </div>
            </div>

            <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto thin-scroll">
              {classStudents.map((student) => {
                const entry = rollMap[student.id] ?? {
                  status: 'absent',
                  verification: 'manual',
                  confidence: 'none',
                };
                return (
                  <div
                    key={student.id}
                    className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {student.faceEnrolled && student.facePhotoDataUrl ? (
                        <img
                          src={student.facePhotoDataUrl}
                          alt={student.name}
                          className="w-9 h-9 rounded-md object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-md bg-slate-100 text-slate-600 text-xs font-semibold flex items-center justify-center shrink-0">
                          {student.name.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 truncate">
                          {student.name}
                        </div>
                        <div className="text-xs text-slate-500 flex items-center gap-1.5 font-mono tabular-nums">
                          <span>{student.rollNumber}</span>
                          {entry.verification === 'face_auto' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-sans text-emerald-700">
                                Face match ({entry.confidence})
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md shrink-0">
                      {(['present', 'late', 'absent'] as AttendanceStatus[]).map((statusOption) => {
                        const active = entry.status === statusOption;
                        const label =
                          statusOption === 'present'
                            ? 'P'
                            : statusOption === 'late'
                              ? 'L'
                              : 'A';
                        const activeClass =
                          statusOption === 'present'
                            ? 'bg-emerald-600 text-white'
                            : statusOption === 'late'
                              ? 'bg-amber-500 text-white'
                              : 'bg-rose-600 text-white';
                        return (
                          <button
                            key={statusOption}
                            type="button"
                            onClick={() => handleSetStatus(student.id, statusOption)}
                            aria-label={`Mark ${student.name} ${statusOption}`}
                            title={statusOption.charAt(0).toUpperCase() + statusOption.slice(1)}
                            className={[
                              'w-7 h-7 rounded text-xs font-semibold transition-colors',
                              active
                                ? activeClass
                                : 'text-slate-600 hover:bg-slate-200/80',
                            ].join(' ')}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
