import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  Upload,
  XCircle,
} from 'lucide-react';
import type { FaceDetectResult } from '../types/attendance';
import type { StudentRegistrationInput } from '../lib/dbService';
import {
  captureVideoFrameForScan,
  compressElementToThumbnail,
  compressFileForScan,
  compressFileToThumbnail,
  splitDataUrl,
} from '../lib/imageUtils';
import {
  attachStreamToVideo,
  describeCameraError,
  isVideoFrameReady,
  openUserCamera,
} from '../lib/cameraUtils';

interface StudentRegistrationFormProps {
  mode: 'register' | 'complete' | 'resubmit';
  initialEmail?: string;
  initialValues?: Partial<StudentRegistrationInput>;
  rejectionNote?: string;
  rememberMe?: boolean;
  onChangeRememberMe?: (val: boolean) => void;
  onSubmitRegistration: (
    data: StudentRegistrationInput,
    password: string,
    rememberMe: boolean
  ) => Promise<boolean>;
  onRecoverWithGoogle?: (data: StudentRegistrationInput) => Promise<boolean>;
  onSendPasswordReset?: (email: string) => Promise<boolean>;
  onSwitchToSignIn?: (email: string) => void;
  error: string | null;
}

export function StudentRegistrationForm({
  mode,
  initialEmail = '',
  initialValues,
  rejectionNote,
  rememberMe = true,
  onChangeRememberMe,
  onSubmitRegistration,
  onRecoverWithGoogle,
  onSendPasswordReset,
  onSwitchToSignIn,
  error,
}: StudentRegistrationFormProps) {
  const isCompleteMode = mode === 'complete';
  const isEmailLocked = mode === 'resubmit' || isCompleteMode;

  const [fullName, setFullName] = useState(initialValues?.fullName || '');
  const [usn, setUsn] = useState(initialValues?.usn || '');
  const [year, setYear] = useState<1 | 2 | 3 | 4>(initialValues?.year || 1);
  const [sem, setSem] = useState<1 | 2 | 3 | 4 | 5 | 6 | 7 | 8>(initialValues?.sem || 1);
  const [phone, setPhone] = useState(initialValues?.phone || '');
  const [email, setEmail] = useState(initialValues?.email || initialEmail);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [faceThumbUrl, setFaceThumbUrl] = useState<string>('');
  const [detecting, setDetecting] = useState(false);
  const [detectResult, setDetectResult] = useState<FaceDetectResult | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const selfieInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setCameraStarting(false);
  };

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  useEffect(() => {
    if (cameraActive && videoRef.current && streamRef.current) {
      void attachStreamToVideo(videoRef.current, streamRef.current);
    }
  }, [cameraActive]);

  const startCamera = async () => {
    if (cameraStarting) return;
    setCameraError(null);
    setLocalError(null);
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
  };

  const runFaceDetection = async (scanDataUrl: string, thumbDataUrl: string) => {
    setDetecting(true);
    setDetectResult(null);
    setFaceThumbUrl('');
    setLocalError(null);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 20_000);
    try {
      const { mimeType, base64 } = splitDataUrl(scanDataUrl);
      const res = await fetch('/api/detect-face', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({ imageBase64: base64, mimeType }),
      });
      const rawText = await res.text();
      let json: (FaceDetectResult & { error?: string }) | null = null;
      try {
        json = JSON.parse(rawText) as FaceDetectResult & { error?: string };
      } catch {
        json = null;
      }
      if (!res.ok || !json) {
        setLocalError(
          json?.error || `Face detection failed (${res.status}). Please retake or upload another photo.`
        );
        return;
      }
      setDetectResult(json);
      if (json.singleFaceValid) {
        setFaceThumbUrl(thumbDataUrl);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setLocalError('Face detection timed out. Please retake or try another photo.');
      } else {
        setLocalError('Unable to reach face detection service. Please check your connection and try again.');
      }
    } finally {
      window.clearTimeout(timeoutId);
      setDetecting(false);
    }
  };

  const handleCapturePhoto = async () => {
    if (!isVideoFrameReady(videoRef.current) || !videoRef.current) {
      setCameraError('Camera is still loading. Wait a moment and tap Capture again.');
      return;
    }
    try {
      const scanUrl = captureVideoFrameForScan(videoRef.current, 400, 0.72);
      const thumbUrl = compressElementToThumbnail(videoRef.current);
      stopCamera();
      setPreviewUrl(scanUrl);
      await runFaceDetection(scanUrl, thumbUrl);
    } catch {
      setCameraError('Could not capture frame from camera. Please try again.');
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    stopCamera();
    setCameraError(null);
    try {
      const [scanUrl, thumbUrl] = await Promise.all([
        compressFileForScan(file, 400, 0.72),
        compressFileToThumbnail(file),
      ]);
      setPreviewUrl(scanUrl);
      await runFaceDetection(scanUrl, thumbUrl);
    } catch {
      setLocalError('Could not read the selected image. Choose a JPG, PNG, or WebP photo.');
    }
  };

  const handleRetake = () => {
    setPreviewUrl('');
    setFaceThumbUrl('');
    setDetectResult(null);
    setLocalError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    const cleanName = fullName.trim();
    const cleanUsn = usn.trim().toUpperCase();
    const cleanPhone = phone.replace(/[^\d+\s()-]/g, '').trim();
    const cleanEmail = (isEmailLocked ? (initialValues?.email || initialEmail) : email)
      .trim()
      .toLowerCase();

    if (cleanName.length < 2) {
      setLocalError('Enter your full name.');
      return;
    }
    if (cleanUsn.length < 2) {
      setLocalError('Enter your valid USN.');
      return;
    }
    if (cleanPhone.replace(/\D/g, '').length < 7) {
      setLocalError('Enter a valid phone number.');
      return;
    }
    if (mode === 'register') {
      if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(cleanEmail)) {
        setLocalError('Enter a valid Gmail / email address.');
        return;
      }
      if (password.length < 8) {
        setLocalError('Choose a personal password of at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('Passwords do not match.');
        return;
      }
    }
    if (!faceThumbUrl || !detectResult?.singleFaceValid) {
      setLocalError('Capture or upload your face and wait for face detection to succeed before registering.');
      return;
    }

    setSubmitting(true);
    try {
      const ok = await onSubmitRegistration(
        {
          fullName: cleanName,
          usn: cleanUsn,
          year,
          sem,
          phone: cleanPhone,
          email: cleanEmail,
          facePhotoDataUrl: faceThumbUrl,
        },
        password,
        rememberMe
      );
      if (ok) {
        setPassword('');
        setConfirmPassword('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const displayError = localError || error;
  const showsAlreadyExistsHint =
    mode === 'register' &&
    Boolean(
      displayError &&
        /already (has a password|registered|exists)|empty login|login already exists|different password/i.test(
          displayError
        )
    );

  const [recoveringGoogle, setRecoveringGoogle] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  const handleRecoverGoogleClick = async () => {
    if (!onRecoverWithGoogle) return;
    setLocalError(null);
    const cleanName = fullName.trim();
    const cleanUsn = usn.trim().toUpperCase();
    const cleanPhone = phone.replace(/[^\d+\s()-]/g, '').trim();
    const cleanEmail = email.trim().toLowerCase();
    if (cleanName.length < 2 || cleanUsn.length < 2 || cleanPhone.replace(/\D/g, '').length < 7) {
      setLocalError('Fill in your name, USN, and phone number first.');
      return;
    }
    if (!faceThumbUrl || !detectResult?.singleFaceValid) {
      setLocalError('Capture or upload your face and wait for face detection to succeed first.');
      return;
    }
    setRecoveringGoogle(true);
    try {
      await onRecoverWithGoogle({
        fullName: cleanName,
        usn: cleanUsn,
        year,
        sem,
        phone: cleanPhone,
        email: cleanEmail,
        facePhotoDataUrl: faceThumbUrl,
      });
    } finally {
      setRecoveringGoogle(false);
    }
  };

  const handleResetClick = async () => {
    if (!onSendPasswordReset) return;
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) return;
    setSendingReset(true);
    setResetSent(false);
    try {
      const ok = await onSendPasswordReset(cleanEmail);
      if (ok) setResetSent(true);
    } finally {
      setSendingReset(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3" autoComplete="on">
      {mode === 'resubmit' && rejectionNote && (
        <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700 leading-relaxed">
          <strong className="font-semibold">Previous submission declined:</strong> {rejectionNote}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-700">Full name</span>
          <input
            type="text"
            required
            maxLength={100}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="e.g. Aarav Patel"
            className="w-full h-9 px-3 rounded-lg bg-slate-50 border border-slate-200 text-sm outline-none focus:border-slate-500 focus:bg-white"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-700">USN</span>
          <input
            type="text"
            required
            maxLength={32}
            value={usn}
            onChange={(e) => setUsn(e.target.value.toUpperCase())}
            placeholder="e.g. 1RV22CS001"
            className="w-full h-9 px-3 rounded-lg bg-slate-50 border border-slate-200 text-sm font-mono uppercase outline-none focus:border-slate-500 focus:bg-white"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-700">Year</span>
          <select
            value={year}
            onChange={(e) => setYear(Number(e.target.value) as 1 | 2 | 3 | 4)}
            className="w-full h-9 px-3 rounded-lg bg-slate-50 border border-slate-200 text-sm outline-none focus:border-slate-500 focus:bg-white"
          >
            {[1, 2, 3, 4].map((y) => (
              <option key={y} value={y}>
                Year {y}
              </option>
            ))}
          </select>
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-700">Semester</span>
          <select
            value={sem}
            onChange={(e) => setSem(Number(e.target.value) as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8)}
            className="w-full h-9 px-3 rounded-lg bg-slate-50 border border-slate-200 text-sm outline-none focus:border-slate-500 focus:bg-white"
          >
            {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
              <option key={s} value={s}>
                Sem {s}
              </option>
            ))}
          </select>
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-700">Phone number</span>
          <input
            type="tel"
            required
            maxLength={20}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="9876543210"
            className="w-full h-9 px-3 rounded-lg bg-slate-50 border border-slate-200 text-sm font-mono outline-none focus:border-slate-500 focus:bg-white"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-700">Gmail / email</span>
          <input
            type="email"
            name="email"
            autoComplete="username"
            required
            disabled={isEmailLocked}
            value={isEmailLocked ? (initialValues?.email || initialEmail) : email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="student@gmail.com"
            className="w-full h-9 px-3 rounded-lg bg-slate-50 border border-slate-200 text-sm outline-none focus:border-slate-500 focus:bg-white disabled:opacity-60"
          />
        </label>
      </div>

      {mode === 'register' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">Personal password</span>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                name="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min. 8 characters"
                className="w-full h-9 pl-3 pr-9 rounded-lg bg-slate-50 border border-slate-200 text-sm outline-none focus:border-slate-500 focus:bg-white"
              />
              <button
                type="button"
                onClick={() => setShowPassword((p) => !p)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="w-7 h-7 absolute right-1 top-1 rounded flex items-center justify-center text-slate-400 hover:text-slate-700"
              >
                {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">Confirm password</span>
            <input
              type={showPassword ? 'text' : 'password'}
              name="confirmPassword"
              autoComplete="new-password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter password"
              className="w-full h-9 px-3 rounded-lg bg-slate-50 border border-slate-200 text-sm outline-none focus:border-slate-500 focus:bg-white"
            />
          </label>
        </div>
      )}

      {/* Face Capture & Detection Panel */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-slate-900">
              Face registration &amp; detection
            </div>
            <div className="text-[11px] text-slate-500">
              Capture or upload a single clear front-facing photo.
            </div>
          </div>
          {previewUrl && (
            <button
              type="button"
              onClick={handleRetake}
              className="text-xs font-medium text-slate-700 hover:text-slate-900 flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" />
              Retake
            </button>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handleFileUpload}
          className="hidden"
        />
        <input
          ref={selfieInputRef}
          type="file"
          accept="image/*"
          capture="user"
          onChange={handleFileUpload}
          className="hidden"
        />

        {cameraActive ? (
          <div className="space-y-2">
            <div className="relative rounded-lg overflow-hidden bg-slate-950 aspect-video">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover scale-x-[-1]"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCapturePhoto}
                className="flex-1 h-9 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 flex items-center justify-center gap-1.5"
              >
                <Camera className="w-3.5 h-3.5" />
                Capture &amp; detect face
              </button>
              <button
                type="button"
                onClick={stopCamera}
                className="h-9 px-3 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : previewUrl ? (
          <div className="flex items-center gap-3">
            <div className="relative w-20 h-20 rounded-lg overflow-hidden bg-slate-200 border border-slate-300 shrink-0">
              <img
                src={previewUrl}
                alt="Captured student face"
                className="w-full h-full object-cover"
              />
              {detectResult?.box && (
                <div
                  className={[
                    'absolute border-2 rounded-sm pointer-events-none',
                    detectResult.singleFaceValid ? 'border-emerald-500' : 'border-rose-500',
                  ].join(' ')}
                  style={{
                    top: `${detectResult.box[0] / 10}%`,
                    left: `${detectResult.box[1] / 10}%`,
                    height: `${Math.max(5, (detectResult.box[2] - detectResult.box[0]) / 10)}%`,
                    width: `${Math.max(5, (detectResult.box[3] - detectResult.box[1]) / 10)}%`,
                  }}
                />
              )}
            </div>
            <div className="min-w-0 flex-1 text-xs space-y-1">
              {detecting ? (
                <div className="flex items-center gap-1.5 text-slate-600">
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span>Detecting face...</span>
                </div>
              ) : detectResult?.singleFaceValid ? (
                <div className="flex items-start gap-1.5 text-emerald-700 font-medium">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{detectResult.message}</span>
                </div>
              ) : detectResult ? (
                <div className="flex items-start gap-1.5 text-rose-700 font-medium">
                  <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{detectResult.message}</span>
                </div>
              ) : localError ? (
                <div className="flex items-start gap-1.5 text-rose-700 font-medium">
                  <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{localError}</span>
                </div>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={startCamera}
              disabled={cameraStarting}
              className="flex-1 min-w-[120px] h-9 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-60 flex items-center justify-center gap-1.5"
            >
              {cameraStarting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Camera className="w-3.5 h-3.5" />
              )}
              {cameraStarting ? 'Opening...' : 'Open camera'}
            </button>
            <button
              type="button"
              onClick={() => selfieInputRef.current?.click()}
              className="flex-1 min-w-[110px] h-9 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-800 hover:bg-slate-100 flex items-center justify-center gap-1.5 sm:hidden"
            >
              <Camera className="w-3.5 h-3.5" />
              Take selfie
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex-1 min-w-[110px] h-9 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-800 hover:bg-slate-100 flex items-center justify-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload photo
            </button>
          </div>
        )}

        {cameraError && (
          <div className="space-y-1.5">
            <p className="text-[11px] text-rose-600 leading-snug">{cameraError}</p>
            <button
              type="button"
              onClick={() => selfieInputRef.current?.click()}
              className="text-[11px] font-semibold text-slate-900 underline underline-offset-2 hover:text-slate-700"
            >
              Use device camera (Take selfie) instead
            </button>
          </div>
        )}
      </div>

      {mode === 'register' && onChangeRememberMe && (
        <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={rememberMe}
            onChange={(e) => onChangeRememberMe(e.target.checked)}
            className="w-3.5 h-3.5 rounded border-slate-300 text-slate-900"
          />
          <span>Keep me signed in on this device</span>
        </label>
      )}

      {displayError && (
        <div
          className={[
            'rounded-lg border px-3 py-2.5 space-y-2',
            showsAlreadyExistsHint
              ? 'bg-amber-50 border-amber-200'
              : 'bg-rose-50 border-rose-200',
          ].join(' ')}
        >
          {showsAlreadyExistsHint && (
            <div className="text-xs font-semibold text-amber-950">
              Not registered yet — empty login found
            </div>
          )}
          <p
            className={[
              'text-xs leading-relaxed',
              showsAlreadyExistsHint ? 'text-amber-900' : 'text-rose-700',
            ].join(' ')}
          >
            {displayError}
          </p>
          {showsAlreadyExistsHint && (
            <div className="flex flex-col gap-1.5 pt-0.5">
              {onRecoverWithGoogle && (
                <button
                  type="button"
                  disabled={recoveringGoogle}
                  onClick={handleRecoverGoogleClick}
                  className="w-full h-9 px-3 rounded-lg bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition-colors"
                >
                  {recoveringGoogle
                    ? 'Connecting with Google...'
                    : 'Continue with Google & finish registering'}
                </button>
              )}
              {resetSent && (
                <p className="text-[11px] font-medium text-emerald-700">
                  Reset link sent to {email.trim().toLowerCase()}. Check your inbox or spam folder, set a password, then click Sign in.
                </p>
              )}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {onSendPasswordReset && (
                  <button
                    type="button"
                    disabled={sendingReset}
                    onClick={handleResetClick}
                    className="text-xs font-semibold text-amber-950 hover:text-slate-900 underline underline-offset-2 disabled:opacity-50"
                  >
                    {sendingReset ? 'Sending reset link...' : 'Send password reset link'}
                  </button>
                )}
                {onSwitchToSignIn && (
                  <button
                    type="button"
                    onClick={() => onSwitchToSignIn(email.trim().toLowerCase())}
                    className="text-xs font-semibold text-slate-900 hover:text-slate-700 underline underline-offset-2"
                  >
                    Switch to Sign in
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      <button
        type="submit"
        disabled={submitting || detecting || !detectResult?.singleFaceValid}
        className="w-full h-10 px-4 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
      >
        {submitting ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>
              {mode === 'resubmit'
                ? 'Resubmitting...'
                : isCompleteMode
                  ? 'Saving registration...'
                  : 'Submitting registration...'}
            </span>
          </>
        ) : mode === 'resubmit' ? (
          'Resubmit for teacher confirmation'
        ) : isCompleteMode ? (
          'Complete student registration'
        ) : (
          'Register & send to teachers'
        )}
      </button>

      {!detectResult?.singleFaceValid && !detecting && (
        <p className="text-[11px] text-center text-slate-500">
          Capture or upload a clear single-face photo above to enable registration.
        </p>
      )}
    </form>
  );
}
