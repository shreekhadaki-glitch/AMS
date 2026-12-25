import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock,
  Loader2,
  RotateCcw,
  ScanFace,
  Upload,
  XCircle,
} from 'lucide-react';
import type {
  FaceVerifyResult,
  LiveAttendanceSession,
  SelfAttendanceRecord,
  StudentRegistration,
} from '../types/attendance';
import { markStudentSelfAttendance, normalizeEmail } from '../lib/dbService';
import {
  captureVideoFrameForScan,
  compressFileForScan,
  formatShortDate,
  splitDataUrl,
} from '../lib/imageUtils';
import {
  attachStreamToVideo,
  describeCameraError,
  isVideoFrameReady,
  openUserCamera,
} from '../lib/cameraUtils';
import { formatTime12h, getLiveSessionPhase } from '../lib/geoUtils';

interface FaceCheckInCardProps {
  registration: StudentRegistration;
  liveSessions: LiveAttendanceSession[];
  selfAttendance: SelfAttendanceRecord[];
  authEmail?: string;
  onMarked: (record: SelfAttendanceRecord) => void;
}

export function FaceCheckInCard({
  registration,
  liveSessions,
  selfAttendance,
  authEmail,
  onMarked,
}: FaceCheckInCardProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [result, setResult] = useState<FaceVerifyResult | null>(null);
  const [detailMismatches, setDetailMismatches] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const selfieInputRef = useRef<HTMLInputElement | null>(null);
  const autoOpenedSessionRef = useRef<string>('');

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setCameraStarting(false);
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

  const sessionsWithPhase = useMemo(() => {
    return liveSessions.map((ses) => ({
      session: ses,
      phase: getLiveSessionPhase(ses.status, ses.startAtMs, ses.endAtMs, nowMs),
    }));
  }, [liveSessions, nowMs]);

  const activeSession = useMemo(() => {
    if (sessionsWithPhase.length === 0) return null;
    if (selectedSessionId) {
      const found = sessionsWithPhase.find((item) => item.session.id === selectedSessionId);
      if (found) return found;
    }
    return sessionsWithPhase.find((item) => item.phase === 'open') ?? sessionsWithPhase[0];
  }, [sessionsWithPhase, selectedSessionId]);

  const existingRecord = useMemo(() => {
    if (!activeSession) return null;
    return selfAttendance.find((r) => r.sessionId === activeSession.session.id) ?? null;
  }, [activeSession, selfAttendance]);

  const startCamera = useCallback(async () => {
    if (streamRef.current) return;
    setCameraError(null);
    setError(null);
    setResult(null);
    setDetailMismatches([]);
    setCameraStarting(true);
    try {
      const stream = await openUserCamera(640, 480);
      streamRef.current = stream;
      setCameraActive(true);
    } catch (err) {
      setCameraError(describeCameraError(err));
    } finally {
      setCameraStarting(false);
    }
  }, []);

  // Automatically open the face camera when the student opens the portal on an open, unmarked session.
  useEffect(() => {
    if (!activeSession) return;
    if (activeSession.phase !== 'open' || existingRecord) {
      stopCamera();
      return;
    }
    if (verifying || result) return;
    if (autoOpenedSessionRef.current === activeSession.session.id) return;
    autoOpenedSessionRef.current = activeSession.session.id;
    startCamera();
  }, [activeSession, existingRecord, verifying, result, startCamera, stopCamera]);

  const handleSelectSession = (sessionId: string) => {
    stopCamera();
    autoOpenedSessionRef.current = '';
    setSelectedSessionId(sessionId);
    setResult(null);
    setDetailMismatches([]);
    setError(null);
    setCameraError(null);
    setPreviewUrl('');
  };

  const checkRegisteredDetails = (session: LiveAttendanceSession): string[] => {
    const mismatches: string[] = [];
    if (registration.status !== 'confirmed') {
      mismatches.push(`Registration status is "${registration.status}" (not confirmed by teacher)`);
    }
    if (authEmail && normalizeEmail(authEmail) !== normalizeEmail(registration.email)) {
      mismatches.push(
        `Signed-in email (${authEmail}) does not match registered email (${registration.email})`
      );
    }
    if (
      session.teacherEmail &&
      normalizeEmail(session.teacherEmail) !== normalizeEmail(registration.teacherEmail || '')
    ) {
      mismatches.push('Your registered teacher does not match this session’s teacher');
    }
    if (!registration.fullName?.trim()) {
      mismatches.push('Registered full name is missing');
    }
    if (!registration.usn?.trim()) {
      mismatches.push('Registered USN is missing');
    }
    if (!registration.facePhotoDataUrl?.startsWith('data:image/')) {
      mismatches.push('Registered face portrait is missing');
    }
    return mismatches;
  };

  const verifyAndMark = async (liveDataUrl: string) => {
    if (!activeSession) return;

    const currentPhase = getLiveSessionPhase(
      activeSession.session.status,
      activeSession.session.startAtMs,
      activeSession.session.endAtMs,
      Date.now()
    );
    if (currentPhase !== 'open') {
      setError('This attendance session is closed. Missed sessions are automatically marked Absent.');
      return;
    }

    setVerifying(true);
    setError(null);
    setResult(null);
    setDetailMismatches([]);
    setPreviewUrl(liveDataUrl);

    const registeredIssues = checkRegisteredDetails(activeSession.session);
    if (registeredIssues.length > 0) {
      setDetailMismatches(registeredIssues);
      setResult({
        faceDetected: false,
        matched: false,
        confidence: 'low',
        box: null,
        reason: 'Your account details do not match the registered record for this session.',
        mismatchedFields: [],
      });
      setVerifying(false);
      return;
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 20_000);
    try {
      const liveParts = splitDataUrl(liveDataUrl);
      const refParts = splitDataUrl(registration.facePhotoDataUrl);

      const res = await fetch('/api/verify-student-face', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          liveImageBase64: liveParts.base64,
          liveMimeType: liveParts.mimeType,
          referenceImageBase64: refParts.base64,
          referenceMimeType: refParts.mimeType,
          studentName: registration.fullName,
          usn: registration.usn,
        }),
      });
      const json = (await res.json()) as FaceVerifyResult & { error?: string };
      if (!res.ok) {
        setError(json.error || 'Face verification failed. Please scan again.');
        return;
      }

      setResult(json);

      if (
        json.faceDetected &&
        json.matched &&
        (json.confidence === 'high' || json.confidence === 'medium')
      ) {
        if (
          getLiveSessionPhase(
            activeSession.session.status,
            activeSession.session.startAtMs,
            activeSession.session.endAtMs,
            Date.now()
          ) !== 'open'
        ) {
          setError('Attendance session ended before check-in could be saved.');
          return;
        }

        const saved = await markStudentSelfAttendance(
          registration,
          json.confidence,
          activeSession.session.date,
          {
            sessionId: activeSession.session.id,
            sessionTitle: activeSession.session.title,
            subject: activeSession.session.subject,
            subjectCode: activeSession.session.subjectCode,
          }
        );
        onMarked(saved);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setError('Verification timed out. Please try scanning again.');
      } else {
        setError(err instanceof Error ? err.message : 'Unable to verify face right now.');
      }
    } finally {
      window.clearTimeout(timeoutId);
      setVerifying(false);
    }
  };

  const handleCapture = async () => {
    if (!isVideoFrameReady(videoRef.current) || !videoRef.current) {
      setCameraError('Camera is still loading. Wait a moment and tap Scan again.');
      return;
    }
    try {
      const frame = captureVideoFrameForScan(videoRef.current, 384, 0.72);
      stopCamera();
      await verifyAndMark(frame);
    } catch {
      setCameraError('Could not capture frame from camera. Please try again.');
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    stopCamera();
    try {
      const compressed = await compressFileForScan(file, 384, 0.72);
      await verifyAndMark(compressed);
    } catch {
      setError('Could not read the selected photo.');
    }
  };

  const phaseBadge = (phase: 'open' | 'upcoming' | 'ended' | 'closed') => {
    switch (phase) {
      case 'open':
        return { label: 'Open now', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' };
      case 'upcoming':
        return { label: 'Upcoming', cls: 'bg-sky-100 text-sky-800 border-sky-200' };
      case 'closed':
        return { label: 'Closed', cls: 'bg-rose-50 text-rose-700 border-rose-200' };
      case 'ended':
      default:
        return { label: 'Ended', cls: 'bg-rose-50 text-rose-700 border-rose-200' };
    }
  };

  const mismatchList = [
    ...detailMismatches,
    ...(result && !result.matched && Array.isArray(result.mismatchedFields)
      ? result.mismatchedFields
      : []),
  ];

  const isMarkedAbsent =
    existingRecord?.status === 'absent' ||
    (!existingRecord &&
      activeSession &&
      (activeSession.phase === 'ended' || activeSession.phase === 'closed'));

  return (
    <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
      <div className="px-6 py-4 bg-gradient-to-r from-sky-50 to-indigo-50/50 border-b border-sky-200/60 flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <ScanFace className="w-4 h-4 text-sky-700" />
            <h3 className="text-base font-semibold font-display text-slate-900">
              Face attendance scan
            </h3>
          </div>
          <p className="text-xs text-slate-600">
            Scan your face only. If your face and registered details match, you are marked <strong>Present</strong> automatically. Missed sessions are marked <strong>Absent</strong> automatically.
          </p>
        </div>
      </div>

      {!activeSession ? (
        <div className="p-8 text-center space-y-2">
          <ScanFace className="w-6 h-6 mx-auto text-slate-400" />
          <div className="text-sm font-semibold text-slate-900">
            No open attendance session right now
          </div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            As soon as your teacher launches a session, your face scanner will appear here.
          </p>
        </div>
      ) : (
        <div className="p-6 space-y-5">
          {sessionsWithPhase.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {sessionsWithPhase.map(({ session, phase }) => {
                const isSelected = session.id === activeSession.session.id;
                const badge = phaseBadge(phase);
                return (
                  <button
                    key={session.id}
                    type="button"
                    onClick={() => handleSelectSession(session.id)}
                    className={[
                      'px-3 py-2 rounded-xl border text-left text-xs transition-colors',
                      isSelected
                        ? 'bg-sky-50 border-sky-400 text-sky-950'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50',
                    ].join(' ')}
                  >
                    <div className="font-semibold flex items-center gap-2">
                      <span>{session.title}</span>
                      <span className={`text-[11px] font-medium px-1.5 py-0.5 rounded border ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                      {formatShortDate(session.date)} · {formatTime12h(session.startTime)}–{formatTime12h(session.endTime)}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Active Session Summary */}
          <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-sm font-semibold text-slate-900">
                  {activeSession.session.title}
                </h4>
                {(() => {
                  const badge = phaseBadge(activeSession.phase);
                  return (
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${badge.cls}`}>
                      {badge.label}
                    </span>
                  );
                })()}
              </div>
              <div className="flex items-center gap-1.5 text-xs text-slate-600 font-mono tabular-nums mt-0.5">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                {formatShortDate(activeSession.session.date)} · {formatTime12h(activeSession.session.startTime)} – {formatTime12h(activeSession.session.endTime)}
              </div>
            </div>
            {existingRecord?.status === 'present' && (
              <span className="text-xs font-semibold text-emerald-700 flex items-center gap-1">
                <CheckCircle2 className="w-4 h-4" />
                Present
              </span>
            )}
            {isMarkedAbsent && (
              <span className="text-xs font-semibold text-rose-700 flex items-center gap-1">
                <XCircle className="w-4 h-4" />
                Absent
              </span>
            )}
          </div>

          {existingRecord?.status === 'present' ? (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-5 py-4 flex items-center gap-3.5">
              <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0" />
              <div>
                <div className="text-sm font-semibold text-emerald-950">
                  Marked as Present automatically
                </div>
                <div className="text-xs text-emerald-800 mt-0.5">
                  Your face and registered details matched ({existingRecord.confidence} confidence) · {existingRecord.studentName} ({existingRecord.usn})
                </div>
              </div>
            </div>
          ) : isMarkedAbsent ? (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-5 py-4 flex items-center gap-3.5">
              <XCircle className="w-6 h-6 text-rose-700 shrink-0" />
              <div>
                <div className="text-sm font-semibold text-rose-950">
                  Automatically marked Absent
                </div>
                <div className="text-xs text-rose-800 mt-0.5">
                  {existingRecord?.note ||
                    'You did not attend this session before it ended, so your attendance was automatically recorded as Absent.'}
                </div>
              </div>
            </div>
          ) : activeSession.phase === 'upcoming' ? (
            <div className="rounded-xl bg-sky-50 border border-sky-200 px-5 py-4 flex items-center gap-3">
              <Clock className="w-5 h-5 text-sky-700 shrink-0" />
              <div className="text-xs text-sky-900">
                This session has not started yet. Return at{' '}
                <strong className="font-mono">{formatTime12h(activeSession.session.startTime)}</strong>{' '}
                to scan your face.
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-4">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleUpload}
                className="hidden"
              />
              <input
                ref={selfieInputRef}
                type="file"
                accept="image/*"
                capture="user"
                onChange={handleUpload}
                className="hidden"
              />

              {verifying ? (
                <div className="w-full max-w-md rounded-2xl border border-sky-200 bg-sky-50/70 p-6 flex flex-col items-center gap-3 text-center">
                  {previewUrl && (
                    <img
                      src={previewUrl}
                      alt="Scanning your face"
                      className="w-28 h-28 rounded-xl object-cover border-2 border-sky-300"
                    />
                  )}
                  <div className="flex items-center gap-2 text-sm font-semibold text-sky-900">
                    <Loader2 className="w-4 h-4 animate-spin text-sky-700" />
                    Matching your face &amp; registered details...
                  </div>
                </div>
              ) : result && !result.matched ? (
                <div className="w-full max-w-lg rounded-2xl bg-rose-50 border border-rose-200 p-5 space-y-3">
                  <div className="flex items-start gap-3.5">
                    {previewUrl && (
                      <img
                        src={previewUrl}
                        alt="Captured scan attempt"
                        className="w-16 h-16 rounded-xl object-cover border border-rose-200 shrink-0"
                      />
                    )}
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-1.5 text-sm font-semibold text-rose-900">
                        <XCircle className="w-4 h-4 shrink-0 text-rose-700" />
                        Not matched — attendance not marked
                      </div>
                      <p className="text-xs text-rose-800 leading-relaxed">
                        {result.reason}
                      </p>
                    </div>
                  </div>

                  {mismatchList.length > 0 && (
                    <div className="rounded-xl bg-white/80 border border-rose-200/80 px-3.5 py-2.5 space-y-1">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-rose-800">
                        What did not match
                      </div>
                      <ul className="list-disc list-inside text-xs text-rose-700 space-y-0.5">
                        {mismatchList.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setResult(null);
                        setDetailMismatches([]);
                        setPreviewUrl('');
                        startCamera();
                      }}
                      className="h-9 px-4 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Scan face again
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="h-9 px-3 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Upload photo
                    </button>
                  </div>
                </div>
              ) : cameraActive ? (
                <div className="w-full max-w-md space-y-3 flex flex-col items-center">
                  <div className="relative w-full rounded-2xl overflow-hidden bg-slate-950 aspect-video border border-slate-300">
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      className="w-full h-full object-cover scale-x-[-1]"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={handleCapture}
                      className="h-10 px-6 rounded-xl bg-gradient-to-r from-sky-600 to-indigo-600 text-white text-sm font-semibold hover:from-sky-500 hover:to-indigo-500 flex items-center gap-2"
                    >
                      <Camera className="w-4 h-4" />
                      Scan face &amp; mark Present
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="h-10 px-3.5 rounded-xl bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Upload photo
                    </button>
                  </div>
                </div>
              ) : (
                <div className="w-full max-w-md rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 flex flex-col items-center text-center gap-3">
                  {cameraStarting ? (
                    <div className="flex items-center gap-2 text-xs text-slate-600 py-3">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Starting camera...
                    </div>
                  ) : (
                    <>
                      <ScanFace className="w-8 h-8 text-sky-600" />
                      <div className="flex flex-wrap items-center justify-center gap-2.5">
                        <button
                          type="button"
                          onClick={startCamera}
                          className="h-10 px-5 rounded-xl bg-gradient-to-r from-sky-600 to-indigo-600 text-white text-sm font-semibold hover:from-sky-500 hover:to-indigo-500 flex items-center gap-2"
                        >
                          <Camera className="w-4 h-4" />
                          Scan my face
                        </button>
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="h-10 px-3.5 rounded-xl bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          Upload photo
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}

              {cameraError && (
                <div className="text-center max-w-md space-y-1.5">
                  <p className="text-xs text-rose-600">{cameraError}</p>
                  <button
                    type="button"
                    onClick={() => selfieInputRef.current?.click()}
                    className="text-xs font-semibold text-slate-900 underline underline-offset-2 hover:text-slate-700"
                  >
                    Open device camera (Take selfie) instead
                  </button>
                </div>
              )}
              {error && (
                <p className="text-xs text-rose-600 text-center max-w-md">{error}</p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
