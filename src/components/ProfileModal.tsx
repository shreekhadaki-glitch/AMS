import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  GraduationCap,
  Loader2,
  Mail,
  Pencil,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  StudentRegistration,
  TeacherDesignation,
  TeacherRegistration,
  UserProfile,
} from '../types/attendance';

export interface ProfileSavePayload {
  displayName: string;
  // Teacher fields
  subject?: string;
  subjectCode?: string;
  designation?: TeacherDesignation;
  // Student fields
  year?: 1 | 2 | 3 | 4;
  sem?: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
  phone?: string;
}

interface ProfileModalProps {
  open: boolean;
  onClose: () => void;
  profile: UserProfile;
  effectiveName: string;
  photoUrl?: string;
  teacherProfile?: TeacherRegistration | null;
  studentRegistration?: StudentRegistration | null;
  onSave: (payload: ProfileSavePayload) => Promise<void>;
}

const YEARS: Array<1 | 2 | 3 | 4> = [1, 2, 3, 4];
const SEMS: Array<1 | 2 | 3 | 4 | 5 | 6 | 7 | 8> = [1, 2, 3, 4, 5, 6, 7, 8];

export function ProfileModal({
  open,
  onClose,
  profile,
  effectiveName,
  photoUrl,
  teacherProfile,
  studentRegistration,
  onSave,
}: ProfileModalProps) {
  const [editing, setEditing] = useState(false);
  const [fullName, setFullName] = useState(effectiveName);
  const [subject, setSubject] = useState(teacherProfile?.subject || '');
  const [subjectCode, setSubjectCode] = useState(teacherProfile?.subjectCode || '');
  const [designation, setDesignation] = useState<TeacherDesignation>(
    teacherProfile?.designation || 'professor'
  );
  const [year, setYear] = useState<1 | 2 | 3 | 4>(studentRegistration?.year || 1);
  const [sem, setSem] = useState<1 | 2 | 3 | 4 | 5 | 6 | 7 | 8>(studentRegistration?.sem || 1);
  const [phone, setPhone] = useState(studentRegistration?.phone || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setEditing(false);
    setFullName(effectiveName);
    setSubject(teacherProfile?.subject || '');
    setSubjectCode(teacherProfile?.subjectCode || '');
    setDesignation(teacherProfile?.designation || 'professor');
    setYear(studentRegistration?.year || 1);
    setSem(studentRegistration?.sem || 1);
    setPhone(studentRegistration?.phone || '');
    setError(null);
    setSavedMsg(null);
  }, [open, effectiveName, teacherProfile, studentRegistration]);

  if (!open) return null;

  const isTeacher = profile.role === 'teacher' && Boolean(teacherProfile);
  const isStudent = profile.role === 'student' && Boolean(studentRegistration);

  const roleBadgeLabel =
    profile.role === 'admin'
      ? 'Admin'
      : profile.role === 'teacher'
        ? teacherProfile?.designation === 'hod'
          ? 'HOD'
          : 'Professor'
        : 'Student';

  const RoleIcon =
    profile.role === 'admin'
      ? ShieldCheck
      : profile.role === 'teacher'
        ? UserCheck
        : GraduationCap;

  const avatarGradient =
    profile.role === 'teacher'
      ? 'from-teal-500 to-emerald-600'
      : profile.role === 'student'
        ? 'from-sky-500 to-blue-600'
        : 'from-indigo-500 to-blue-600';

  const initial = (effectiveName || 'U').trim().charAt(0).toUpperCase();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedMsg(null);

    const cleanName = fullName.trim();
    if (!cleanName) {
      setError('Please enter your full name.');
      return;
    }
    if (isStudent && !phone.trim()) {
      setError('Please enter your phone number.');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        displayName: cleanName,
        ...(isTeacher
          ? {
              subject: subject.trim(),
              subjectCode: subjectCode.trim().toUpperCase(),
              designation,
            }
          : {}),
        ...(isStudent
          ? {
              year,
              sem,
              phone: phone.trim(),
            }
          : {}),
      });
      setSavedMsg('Profile updated.');
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update your profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
        {/* Header Banner */}
        <div className={`px-6 py-5 bg-gradient-to-r ${avatarGradient} text-white flex items-start justify-between gap-3`}>
          <div className="flex items-center gap-3.5 min-w-0">
            {photoUrl ? (
              <img
                src={photoUrl}
                alt={effectiveName}
                referrerPolicy="no-referrer"
                className="w-14 h-14 rounded-full object-cover border-2 border-white/60 shrink-0 bg-white/10"
              />
            ) : (
              <div className="w-14 h-14 rounded-full bg-white/20 border-2 border-white/40 text-white text-xl font-semibold flex items-center justify-center shrink-0">
                {initial}
              </div>
            )}
            <div className="min-w-0 space-y-1">
              <h2
                id="profile-modal-title"
                className="text-lg font-semibold font-display leading-tight truncate"
              >
                {effectiveName}
              </h2>
              <div className="inline-flex items-center gap-1 text-xs font-medium text-white/90 bg-white/15 px-2 py-0.5 rounded-md">
                <RoleIcon className="w-3 h-3" />
                <span>{roleBadgeLabel}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile"
            className="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 text-white flex items-center justify-center shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {savedMsg && (
            <div className="px-3.5 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{savedMsg}</span>
            </div>
          )}

          {error && (
            <div className="px-3.5 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
              {error}
            </div>
          )}

          {editing ? (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <label className="block space-y-1 text-xs">
                <span className="font-medium text-slate-700">Full name</span>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-white border border-slate-300 text-sm outline-none focus:border-indigo-500"
                />
              </label>

              {isTeacher && (
                <label className="block space-y-1 text-xs">
                  <span className="font-medium text-slate-700">Designation</span>
                  <select
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value as TeacherDesignation)}
                    className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-300 text-sm outline-none focus:border-teal-600"
                  >
                    <option value="professor">Professor</option>
                    <option value="hod">HOD (Head of Department)</option>
                  </select>
                </label>
              )}

              {isStudent && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block space-y-1 text-xs">
                      <span className="font-medium text-slate-700">Year</span>
                      <select
                        value={year}
                        onChange={(e) => setYear(Number(e.target.value) as 1 | 2 | 3 | 4)}
                        className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-300 text-sm outline-none focus:border-sky-600"
                      >
                        {YEARS.map((y) => (
                          <option key={y} value={y}>
                            Year {y}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block space-y-1 text-xs">
                      <span className="font-medium text-slate-700">Semester</span>
                      <select
                        value={sem}
                        onChange={(e) => setSem(Number(e.target.value) as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8)}
                        className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-300 text-sm outline-none focus:border-sky-600"
                      >
                        {SEMS.map((s) => (
                          <option key={s} value={s}>
                            Semester {s}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <label className="block space-y-1 text-xs">
                    <span className="font-medium text-slate-700">Phone number</span>
                    <input
                      type="tel"
                      required
                      maxLength={20}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full h-9 px-3 rounded-lg bg-white border border-slate-300 text-sm font-mono outline-none focus:border-sky-600"
                    />
                  </label>
                  <p className="text-[11px] text-slate-500">
                    USN, email, and face verification photo stay locked to protect your verified identity.
                  </p>
                </>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setEditing(false);
                    setError(null);
                    setFullName(effectiveName);
                  }}
                  className="h-9 px-4 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-9 px-5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-60 flex items-center gap-1.5"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Save changes
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50/50 text-xs">
                <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-slate-500">Full name</dt>
                  <dd className="font-semibold text-slate-900 text-right">{effectiveName}</dd>
                </div>
                <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-slate-500 flex items-center gap-1">
                    <Mail className="w-3 h-3" />
                    Email
                  </dt>
                  <dd className="font-mono text-slate-800 truncate text-right">
                    {profile.email || '—'}
                  </dd>
                </div>
                <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-slate-500">Role</dt>
                  <dd className="font-medium text-slate-900 text-right">{roleBadgeLabel}</dd>
                </div>

                {isTeacher && teacherProfile && (teacherProfile.subject || teacherProfile.subjectCode) && (
                  <>
                    <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                      <dt className="text-slate-500">Subject</dt>
                      <dd className="font-medium text-slate-900 text-right">
                        {teacherProfile.subject || 'Assigned by HOD'}
                      </dd>
                    </div>
                    {teacherProfile.subjectCode && (
                      <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                        <dt className="text-slate-500">Subject code</dt>
                        <dd className="font-mono font-semibold text-teal-700 text-right">
                          {teacherProfile.subjectCode}
                        </dd>
                      </div>
                    )}
                  </>
                )}

                {isStudent && studentRegistration && (
                  <>
                    <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                      <dt className="text-slate-500">USN</dt>
                      <dd className="font-mono font-semibold text-indigo-700 text-right">
                        {studentRegistration.usn}
                      </dd>
                    </div>
                    <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                      <dt className="text-slate-500">Year &amp; Semester</dt>
                      <dd className="font-medium text-slate-900 text-right">
                        Year {studentRegistration.year} · Sem {studentRegistration.sem}
                      </dd>
                    </div>
                    <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                      <dt className="text-slate-500">Phone</dt>
                      <dd className="font-mono text-slate-800 text-right">
                        {studentRegistration.phone}
                      </dd>
                    </div>
                    <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                      <dt className="text-slate-500">Verification</dt>
                      <dd
                        className={[
                          'font-semibold capitalize text-right',
                          studentRegistration.status === 'confirmed'
                            ? 'text-emerald-700'
                            : studentRegistration.status === 'rejected'
                              ? 'text-rose-700'
                              : 'text-amber-700',
                        ].join(' ')}
                      >
                        {studentRegistration.status}
                      </dd>
                    </div>
                  </>
                )}
              </dl>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 px-4 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSavedMsg(null);
                    setError(null);
                    setEditing(true);
                  }}
                  className="h-9 px-4 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 flex items-center gap-1.5"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit profile
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
