import { useEffect, useState } from 'react';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import type { RoleInvite, TeacherRegistration, UserProfile, UserRole } from '../types/attendance';
import {
  deleteRoleInvite,
  fetchAllTeacherRegistrations,
  fetchAllUsers,
  fetchRoleInvites,
  saveRoleInvite,
  updateUserRoleByAdmin,
} from '../lib/dbService';

interface UsersRolesViewProps {
  adminUid: string;
}

export function UsersRolesView({ adminUid }: UsersRolesViewProps) {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [invites, setInvites] = useState<RoleInvite[]>([]);
  const [teacherRegs, setTeacherRegs] = useState<TeacherRegistration[]>([]);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<UserRole>('teacher');
  const [linkedRollNumber, setLinkedRollNumber] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [uList, iList, tList] = await Promise.all([
        fetchAllUsers(),
        fetchRoleInvites(),
        fetchAllTeacherRegistrations().catch(() => [] as TeacherRegistration[]),
      ]);
      setUsers(uList);
      setInvites(iList);
      setTeacherRegs(tList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load users and role assignments.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleAssignInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await saveRoleInvite(adminUid, {
        email,
        displayName,
        role,
        linkedRollNumber: role === 'student' ? linkedRollNumber : '',
      });
      setInvites((prev) => {
        const without = prev.filter((item) => item.id !== saved.id);
        return [...without, saved].sort((a, b) => a.email.localeCompare(b.email));
      });
      setEmail('');
      setDisplayName('');
      setLinkedRollNumber('');
      setNotice(`Assigned ${saved.role} login access for ${saved.email}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save role assignment.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveInvite = async (emailId: string) => {
    setError(null);
    try {
      await deleteRoleInvite(emailId);
      setInvites((prev) => prev.filter((i) => i.id !== emailId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove invite.');
    }
  };

  const handleChangeUserRole = async (profile: UserProfile, nextRole: UserRole) => {
    setError(null);
    try {
      await updateUserRoleByAdmin(profile.uid, {
        displayName: profile.displayName,
        role: nextRole,
        linkedRollNumber: profile.linkedRollNumber || '',
      });
      setUsers((prev) =>
        prev.map((u) => (u.uid === profile.uid ? { ...u, role: nextRole } : u))
      );
      setNotice(`Updated ${profile.displayName} to ${nextRole}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user role.');
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-8">
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-slate-900">
          Assign Teacher, Student, or Admin access
        </h2>
        <p className="text-xs text-slate-500 leading-relaxed max-w-2xl">
          Add a Google account email below before they sign in. When that user logs in through their matching portal, Presence grants them only the role you assigned here.
        </p>
      </div>

      <form
        onSubmit={handleAssignInvite}
        className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
      >
        <label className="space-y-1 lg:col-span-2">
          <span className="text-xs font-medium text-slate-600">Google email</span>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="teacher@school.edu"
            className="w-full h-9 px-3 rounded-md bg-slate-50 border border-slate-200 text-sm outline-none focus:border-slate-500"
          />
        </label>

        <label className="space-y-1">
          <span className="text-xs font-medium text-slate-600">Name</span>
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Optional label"
            className="w-full h-9 px-3 rounded-md bg-slate-50 border border-slate-200 text-sm outline-none focus:border-slate-500"
          />
        </label>

        <label className="space-y-1">
          <span className="text-xs font-medium text-slate-600">Role</span>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as UserRole)}
            className="w-full h-9 px-3 rounded-md bg-slate-50 border border-slate-200 text-sm outline-none focus:border-slate-500"
          >
            <option value="admin">Admin</option>
            <option value="teacher">Teacher</option>
            <option value="student">Student</option>
          </select>
        </label>

        <button
          type="submit"
          disabled={saving}
          className="h-9 px-4 rounded-md bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-60 flex items-center justify-center gap-1.5 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          {saving ? 'Saving...' : 'Assign role'}
        </button>

        {role === 'student' && (
          <label className="space-y-1 md:col-span-2 lg:col-span-2">
            <span className="text-xs font-medium text-slate-600">
              Linked roll number (optional)
            </span>
            <input
              type="text"
              value={linkedRollNumber}
              onChange={(e) => setLinkedRollNumber(e.target.value)}
              placeholder="CS201-01"
              maxLength={32}
              className="w-full h-9 px-3 rounded-md bg-slate-50 border border-slate-200 text-sm font-mono outline-none focus:border-slate-500"
            />
          </label>
        )}
      </form>

      {notice && (
        <div className="px-4 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          {notice}
        </div>
      )}
      {error && (
        <div className="px-4 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading accounts...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Pre-assigned logins ({invites.length})
            </h3>
            {invites.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-6 text-xs text-slate-500">
                No pre-assigned emails yet. Add a teacher or student email above to authorize their Google sign-in.
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
                {invites.map((invite) => (
                  <div
                    key={invite.id}
                    className="px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">
                        {invite.email}
                      </div>
                      <div className="text-xs text-slate-500 flex items-center gap-1.5 capitalize">
                        <span className="font-medium text-slate-700">{invite.role}</span>
                        {invite.displayName && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{invite.displayName}</span>
                          </>
                        )}
                        {invite.linkedRollNumber && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">{invite.linkedRollNumber}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveInvite(invite.id)}
                      aria-label={`Remove invite for ${invite.email}`}
                      className="w-7 h-7 rounded-md flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-slate-100 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Active accounts ({users.length})
            </h3>
            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
              {users.map((profile) => (
                <div
                  key={profile.uid}
                  className="px-4 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">
                      {profile.displayName}
                    </div>
                    <div className="text-xs text-slate-500 truncate">
                      {profile.email || 'Google account'}
                    </div>
                  </div>
                  <select
                    value={
                      profile.role === 'admin' ||
                      profile.role === 'teacher' ||
                      profile.role === 'student'
                        ? profile.role
                        : ''
                    }
                    disabled={profile.uid === adminUid}
                    onChange={(e) =>
                      handleChangeUserRole(profile, e.target.value as UserRole)
                    }
                    aria-label={`Role for ${profile.displayName}`}
                    className="h-8 px-2.5 rounded-md bg-slate-50 border border-slate-200 text-xs font-medium capitalize text-slate-800 outline-none disabled:opacity-60"
                  >
                    <option value="" disabled>
                      Unassigned
                    </option>
                    <option value="admin">Admin</option>
                    <option value="teacher">Teacher</option>
                    <option value="student">Student</option>
                  </select>
                </div>
              ))}
            </div>
          </section>

          <section className="space-y-3 lg:col-span-2">
            <h3 className="text-sm font-semibold text-slate-900">
              Registered teachers ({teacherRegs.length})
            </h3>
            {teacherRegs.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-6 text-xs text-slate-500">
                No teachers have completed first-time registration yet. Teachers can register with their name and role (HOD or Professor).
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-4">Name</th>
                      <th className="py-2.5 px-4">Role</th>
                      <th className="py-2.5 px-4">Subject</th>
                      <th className="py-2.5 px-4">Code</th>
                      <th className="py-2.5 px-4">Email</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {teacherRegs.map((t) => (
                      <tr key={t.uid} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-medium text-slate-900">
                          {t.fullName}
                        </td>
                        <td className="py-2.5 px-4 text-xs font-semibold text-teal-700">
                          {t.designation === 'hod' ? 'HOD' : 'Professor'}
                        </td>
                        <td className="py-2.5 px-4 text-slate-700">{t.subject || '—'}</td>
                        <td className="py-2.5 px-4 font-mono text-xs text-indigo-700">
                          {t.subjectCode || '—'}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-500">{t.email}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
