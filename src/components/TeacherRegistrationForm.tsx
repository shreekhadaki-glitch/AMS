import { useState } from 'react';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import type { TeacherDesignation } from '../types/attendance';
import type { TeacherRegistrationInput } from '../lib/dbService';

interface TeacherRegistrationFormProps {
  mode?: 'register' | 'complete';
  initialEmail?: string;
  rememberMe?: boolean;
  onChangeRememberMe?: (val: boolean) => void;
  onSubmitRegistration: (
    data: TeacherRegistrationInput,
    password: string,
    rememberMe: boolean
  ) => Promise<boolean>;
  onRecoverWithGoogle?: (data: TeacherRegistrationInput) => Promise<boolean>;
  onSendPasswordReset?: (email: string) => Promise<boolean>;
  onSwitchToSignIn?: (email: string) => void;
  error: string | null;
}

export function TeacherRegistrationForm({
  mode = 'register',
  initialEmail = '',
  rememberMe = true,
  onChangeRememberMe,
  onSubmitRegistration,
  onRecoverWithGoogle,
  onSendPasswordReset,
  onSwitchToSignIn,
  error,
}: TeacherRegistrationFormProps) {
  const [fullName, setFullName] = useState('');
  const [designation, setDesignation] = useState<TeacherDesignation>('professor');
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isCompleteMode = mode === 'complete';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    const cleanName = fullName.trim();
    const cleanEmail = (isCompleteMode ? initialEmail : email).trim().toLowerCase();

    if (cleanName.length < 2) {
      setLocalError('Enter your full name.');
      return;
    }
    if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(cleanEmail)) {
      setLocalError('Enter a valid Gmail / email address.');
      return;
    }
    if (!isCompleteMode) {
      if (password.length < 8) {
        setLocalError('Choose a personal password of at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const ok = await onSubmitRegistration(
        {
          fullName: cleanName,
          subject: '',
          subjectCode: '',
          designation,
          email: cleanEmail,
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
    !isCompleteMode &&
    Boolean(
      displayError &&
        /already (has a password|registered|exists)|empty login|login already exists|different password/i.test(
          displayError
        )
    );

  const [recoveringGoogle, setRecoveringGoogle] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);

  const handleRecoverGoogleClick = async () => {
    if (!onRecoverWithGoogle) return;
    setLocalError(null);
    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (cleanName.length < 2) {
      setLocalError('Fill in your full name first.');
      return;
    }
    setRecoveringGoogle(true);
    try {
      await onRecoverWithGoogle({
        fullName: cleanName,
        subject: '',
        subjectCode: '',
        designation,
        email: cleanEmail,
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
    try {
      await onSendPasswordReset(cleanEmail);
    } finally {
      setSendingReset(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3" autoComplete="on">
      <div className="space-y-1">
        <span className="text-xs font-medium text-slate-700">Role</span>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Teacher role">
          <button
            type="button"
            role="radio"
            aria-checked={designation === 'hod'}
            onClick={() => setDesignation('hod')}
            className={[
              'h-9 rounded-lg border text-xs font-semibold transition-colors',
              designation === 'hod'
                ? 'bg-teal-600 border-teal-600 text-white'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100',
            ].join(' ')}
          >
            HOD
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={designation === 'professor'}
            onClick={() => setDesignation('professor')}
            className={[
              'h-9 rounded-lg border text-xs font-semibold transition-colors',
              designation === 'professor'
                ? 'bg-teal-600 border-teal-600 text-white'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100',
            ].join(' ')}
          >
            Professor
          </button>
        </div>
      </div>

      <label className="block space-y-1">
        <span className="text-xs font-medium text-slate-700">Full name</span>
        <input
          type="text"
          required
          maxLength={100}
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="e.g. Dr. Kavitha Rao"
          className="w-full h-9 px-3 rounded-lg bg-slate-50 border border-slate-200 text-sm outline-none focus:border-teal-600 focus:bg-white"
        />
      </label>

      <p className="text-[11px] text-slate-500">
        Subjects and class periods are assigned by your HOD through the semester timetable.
      </p>

      {!isCompleteMode && (
        <>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">Gmail / email address</span>
            <input
              type="email"
              name="email"
              autoComplete="username"
              required
              maxLength={128}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="teacher@gmail.com"
              className="w-full h-9 px-3 rounded-lg bg-slate-50 border border-slate-200 text-sm outline-none focus:border-teal-600 focus:bg-white"
            />
          </label>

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
                  className="w-full h-9 pl-3 pr-9 rounded-lg bg-slate-50 border border-slate-200 text-sm outline-none focus:border-teal-600 focus:bg-white"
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
                className="w-full h-9 px-3 rounded-lg bg-slate-50 border border-slate-200 text-sm outline-none focus:border-teal-600 focus:bg-white"
              />
            </label>
          </div>

          {onChangeRememberMe && (
            <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => onChangeRememberMe(e.target.checked)}
                className="w-3.5 h-3.5 rounded border-slate-300 text-teal-600"
              />
              <span>Keep me signed in on this device</span>
            </label>
          )}
        </>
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
                  className="w-full h-9 px-3 rounded-lg bg-teal-700 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 transition-colors"
                >
                  {recoveringGoogle
                    ? 'Connecting with Google...'
                    : 'Continue with Google & finish registering'}
                </button>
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
                    className="text-xs font-semibold text-teal-800 hover:text-teal-950 underline underline-offset-2"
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
        disabled={submitting}
        className="w-full h-10 px-4 rounded-lg bg-gradient-to-r from-teal-600 to-emerald-600 text-white text-sm font-medium hover:from-teal-500 hover:to-emerald-500 disabled:opacity-60 transition-colors flex items-center justify-center gap-2"
      >
        {submitting ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>
              {isCompleteMode ? 'Saving teacher profile...' : 'Creating teacher account...'}
            </span>
          </>
        ) : isCompleteMode ? (
          `Complete setup as ${designation === 'hod' ? 'HOD' : 'Professor'}`
        ) : (
          `Register as ${designation === 'hod' ? 'HOD' : 'Professor'}`
        )}
      </button>
    </form>
  );
}
