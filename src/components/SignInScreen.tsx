import { useEffect, useState } from 'react';
import {
  Eye,
  EyeOff,
  GraduationCap,
  Loader2,
  ScanFace,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { SIGN_IN_HERO_IMAGE, type UserRole } from '../types/attendance';
import type { StudentRegistrationInput, TeacherRegistrationInput } from '../lib/dbService';
import { StudentRegistrationForm } from './StudentRegistrationForm';
import { TeacherRegistrationForm } from './TeacherRegistrationForm';

const SAVED_EMAIL_KEY = 'presence.savedEmail';

function loadSavedEmail(): string {
  try {
    return localStorage.getItem(SAVED_EMAIL_KEY) || '';
  } catch {
    return '';
  }
}

function persistSavedEmail(email: string, remember: boolean): void {
  try {
    if (remember && email.trim()) {
      localStorage.setItem(SAVED_EMAIL_KEY, email.trim().toLowerCase());
    } else {
      localStorage.removeItem(SAVED_EMAIL_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

interface SignInScreenProps {
  selectedRole: UserRole;
  onSelectRole: (role: UserRole) => void;
  onSignIn: (role: UserRole) => Promise<void>;
  onEmailSignIn: (
    role: UserRole,
    email: string,
    password: string,
    rememberMe: boolean
  ) => Promise<boolean>;
  onEmailRegister: (
    role: UserRole,
    email: string,
    password: string,
    rememberMe: boolean
  ) => Promise<boolean>;
  onTeacherRegister: (
    data: TeacherRegistrationInput,
    password: string,
    rememberMe: boolean
  ) => Promise<boolean>;
  onStudentRegister: (
    data: StudentRegistrationInput,
    password: string,
    rememberMe: boolean
  ) => Promise<boolean>;
  onRecoverTeacherWithGoogle: (data: TeacherRegistrationInput) => Promise<boolean>;
  onRecoverStudentWithGoogle: (data: StudentRegistrationInput) => Promise<boolean>;
  onPasswordReset: (email: string) => Promise<boolean>;
  error: string | null;
  notice: string | null;
  onClearMessages: () => void;
}

const ROLE_OPTIONS: {
  id: UserRole;
  title: string;
  subtitle: string;
  googleLabel: string;
  icon: typeof ShieldCheck;
}[] = [
  {
    id: 'admin',
    title: 'Admin',
    subtitle: 'Manage all students, teachers, reports, roles, and portal previews.',
    googleLabel: 'Continue as Admin with Google',
    icon: ShieldCheck,
  },
  {
    id: 'teacher',
    title: 'Teacher',
    subtitle: 'Host timed sessions, confirm students, and view reports.',
    googleLabel: 'Continue as Teacher with Google',
    icon: UserCheck,
  },
  {
    id: 'student',
    title: 'Student',
    subtitle: 'Register your face, mark attendance, and view your semester reports.',
    googleLabel: 'Continue as Student with Google',
    icon: GraduationCap,
  },
];

export function SignInScreen({
  selectedRole,
  onSelectRole,
  onSignIn,
  onEmailSignIn,
  onEmailRegister,
  onTeacherRegister,
  onStudentRegister,
  onRecoverTeacherWithGoogle,
  onRecoverStudentWithGoogle,
  onPasswordReset,
  error,
  notice,
  onClearMessages,
}: SignInScreenProps) {
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState(loadSavedEmail);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [localError, setLocalError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const normalizedRole: UserRole =
    selectedRole === 'admin'
      ? 'admin'
      : selectedRole === 'student'
        ? 'student'
        : 'teacher';
  const activeOption =
    ROLE_OPTIONS.find((opt) => opt.id === normalizedRole) ?? ROLE_OPTIONS[0];
  const supportsPassword = normalizedRole !== 'admin';

  useEffect(() => {
    if (normalizedRole === 'admin' && authMode !== 'login') {
      setAuthMode('login');
    }
  }, [normalizedRole, authMode]);

  useEffect(() => {
    setLocalError(null);
    onClearMessages();
  }, [normalizedRole, authMode, onClearMessages]);

  const handleGoogleClick = async () => {
    setLocalError(null);
    setBusy(true);
    try {
      await onSignIn(normalizedRole);
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setLocalError('Please enter a valid email address.');
      return;
    }

    if (authMode === 'register') {
      if (password.length < 8) {
        setLocalError('Choose a personal password of at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('Passwords do not match.');
        return;
      }
    } else if (!password) {
      setLocalError('Please enter your password.');
      return;
    }

    setBusy(true);
    try {
      const ok =
        authMode === 'register'
          ? await onEmailRegister(normalizedRole, trimmedEmail, password, rememberMe)
          : await onEmailSignIn(normalizedRole, trimmedEmail, password, rememberMe);
      if (ok) {
        persistSavedEmail(trimmedEmail, rememberMe);
        setPassword('');
        setConfirmPassword('');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async () => {
    setLocalError(null);
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setLocalError('Enter your registered email above first to receive a reset link.');
      return;
    }
    setResetBusy(true);
    try {
      await onPasswordReset(trimmedEmail);
    } finally {
      setResetBusy(false);
    }
  };

  const displayError = localError || error;

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-2 bg-white text-slate-900">
      <div className="relative hidden lg:block bg-slate-900 overflow-hidden">
        {!imgFailed && (
          <img
            src={SIGN_IN_HERO_IMAGE}
            alt="Modern university lecture hall bathed in morning daylight"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent" />
        <div className="absolute bottom-10 left-10 right-10 space-y-2 text-white">
          <p className="text-xl font-semibold tracking-tight font-display leading-snug text-balance max-w-md">
            Admin, teacher, and student portals on one attendance platform.
          </p>
          <p className="text-sm text-slate-200 max-w-md leading-relaxed">
            Admins oversee all records and roles. Teachers host timed sessions, confirm students, and track reports. Students register with face verification and check their semester attendance.
          </p>
        </div>
      </div>

      <div className="flex flex-col justify-center px-6 sm:px-12 lg:px-16 py-8">
        <div className="max-w-md w-full mx-auto space-y-5">
          <div className="flex items-center gap-2.5 text-slate-900">
            <div className="w-9 h-9 rounded-lg bg-slate-900 text-white flex items-center justify-center">
              <ScanFace className="w-5 h-5" />
            </div>
            <span className="text-xl font-semibold tracking-tight font-display">
              Presence
            </span>
          </div>

          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight font-display text-balance">
              Choose your portal
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Sign in with your registered email and password, register via First-time setup, or continue with Google.
            </p>
          </div>

          <div className="space-y-2" role="radiogroup" aria-label="Login role">
            {ROLE_OPTIONS.map((option, index) => {
              const Icon = option.icon;
              const isSelected = option.id === normalizedRole;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => onSelectRole(option.id)}
                  className={[
                    'w-full px-3.5 py-3 rounded-xl border text-left flex items-start gap-3 transition-colors',
                    isSelected
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-slate-50/70 border-slate-200 text-slate-900 hover:bg-slate-100/80 hover:border-slate-300',
                  ].join(' ')}
                >
                  <span
                    className={[
                      'w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5',
                      isSelected
                        ? 'bg-white/15 text-white'
                        : 'bg-white border border-slate-200 text-slate-700',
                    ].join(' ')}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-baseline gap-2">
                      <span
                        className={[
                          'text-xs font-mono tabular-nums',
                          isSelected ? 'text-slate-300' : 'text-slate-400',
                        ].join(' ')}
                      >
                        0{index + 1}
                      </span>
                      <span className="text-sm font-semibold font-display">
                        {option.title} Login
                      </span>
                    </div>
                    <p
                      className={[
                        'text-xs leading-snug',
                        isSelected ? 'text-slate-200' : 'text-slate-600',
                      ].join(' ')}
                    >
                      {option.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {supportsPassword ? (
            <div className="space-y-3.5 pt-1">
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setAuthMode('login')}
                  className={[
                    'py-1.5 text-xs font-medium rounded-md transition-colors',
                    authMode === 'login'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-900',
                  ].join(' ')}
                >
                  Sign in
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode('register')}
                  className={[
                    'py-1.5 text-xs font-medium rounded-md transition-colors',
                    authMode === 'register'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-900',
                  ].join(' ')}
                >
                  First-time setup
                </button>
              </div>

              {normalizedRole === 'teacher' && authMode === 'register' ? (
                <TeacherRegistrationForm
                  initialEmail={email}
                  rememberMe={rememberMe}
                  onChangeRememberMe={setRememberMe}
                  onSubmitRegistration={onTeacherRegister}
                  onRecoverWithGoogle={onRecoverTeacherWithGoogle}
                  onSendPasswordReset={onPasswordReset}
                  onSwitchToSignIn={(existingEmail) => {
                    if (existingEmail) setEmail(existingEmail);
                    setAuthMode('login');
                  }}
                  error={error}
                />
              ) : normalizedRole === 'student' && authMode === 'register' ? (
                <StudentRegistrationForm
                  mode="register"
                  initialEmail={email}
                  rememberMe={rememberMe}
                  onChangeRememberMe={setRememberMe}
                  onSubmitRegistration={onStudentRegister}
                  onRecoverWithGoogle={onRecoverStudentWithGoogle}
                  onSendPasswordReset={onPasswordReset}
                  onSwitchToSignIn={(existingEmail) => {
                    if (existingEmail) setEmail(existingEmail);
                    setAuthMode('login');
                  }}
                  error={error}
                />
              ) : (
                <form onSubmit={handlePasswordSubmit} className="space-y-3" autoComplete="on">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">Gmail / email address</span>
                  <input
                    type="email"
                    name="email"
                    autoComplete="username"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@gmail.com"
                    className="w-full h-10 px-3 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900 outline-none focus:border-slate-500 focus:bg-white transition-colors"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">
                    {authMode === 'register' ? 'Create personal password' : 'Password'}
                  </span>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      name="password"
                      autoComplete={authMode === 'register' ? 'new-password' : 'current-password'}
                      required
                      minLength={authMode === 'register' ? 8 : undefined}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={
                        authMode === 'register' ? 'At least 8 characters' : 'Enter your password'
                      }
                      className="w-full h-10 pl-3 pr-10 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900 outline-none focus:border-slate-500 focus:bg-white transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="w-8 h-8 absolute right-1 top-1 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-700"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </label>

                {authMode === 'register' && (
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
                      placeholder="Re-enter your password"
                      className="w-full h-10 px-3 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900 outline-none focus:border-slate-500 focus:bg-white transition-colors"
                    />
                  </label>
                )}

                <div className="flex items-center justify-between gap-2 text-xs">
                  <label className="flex items-center gap-2 text-slate-600 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="w-3.5 h-3.5 rounded border-slate-300 text-slate-900 focus:ring-slate-500"
                    />
                    <span>Keep me signed in on this device</span>
                  </label>

                  {authMode === 'login' && (
                    <button
                      type="button"
                      onClick={handleForgotPassword}
                      disabled={resetBusy}
                      className="font-medium text-slate-700 hover:text-slate-900 hover:underline underline-offset-2 disabled:opacity-50 whitespace-nowrap"
                    >
                      {resetBusy ? 'Sending...' : 'Forgot password?'}
                    </button>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full h-10 px-4 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-60 transition-colors flex items-center justify-center"
                >
                  {busy
                    ? authMode === 'register'
                      ? 'Creating account...'
                      : 'Signing in...'
                    : authMode === 'register'
                      ? `Save password & register as ${activeOption.title}`
                      : `Sign in as ${activeOption.title}`}
                </button>
              </form>
              )}

              <div className="relative flex items-center gap-3 py-0.5">
                <div className="h-px bg-slate-200 flex-1" />
                <span className="text-[11px] uppercase tracking-wider text-slate-400">or</span>
                <div className="h-px bg-slate-200 flex-1" />
              </div>

              <button
                type="button"
                onClick={handleGoogleClick}
                disabled={busy}
                className="w-full h-10 px-4 rounded-lg bg-white border border-slate-200 text-slate-800 text-sm font-medium hover:bg-slate-50 disabled:opacity-60 transition-colors flex items-center justify-center gap-2"
              >
                {activeOption.googleLabel}
              </button>

              {notice && (
                <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 leading-relaxed">
                  {notice}
                </p>
              )}

              {displayError &&
                !(
                  authMode === 'register' &&
                  (normalizedRole === 'teacher' || normalizedRole === 'student')
                ) && (
                  <p className="text-xs text-rose-600 leading-relaxed">
                    {displayError}
                  </p>
                )}

              <p className="text-xs text-slate-500 leading-relaxed">
                Passwords are stored securely by Firebase Authentication—your browser can also save them for faster next-time login.
              </p>
            </div>
          ) : (
            <div className="space-y-3.5 pt-1">
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs text-slate-600 leading-relaxed">
                Sign in with your authorized Admin Google account to open the Admin Dashboard, manage roles, and preview the Teacher and Student portals.
              </div>
              <button
                type="button"
                onClick={handleGoogleClick}
                disabled={busy}
                className="w-full h-11 px-4 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-60 transition-colors flex items-center justify-center gap-2"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                {activeOption.googleLabel}
              </button>
              {notice && (
                <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 leading-relaxed">
                  {notice}
                </p>
              )}
              {displayError && (
                <p className="text-xs text-rose-600 leading-relaxed">
                  {displayError}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
