import {
  ChevronRight,
  FileSpreadsheet,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  ScanFace,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { NavSection, UserRole } from '../types/attendance';

interface SidebarProps {
  active: NavSection;
  onSelect: (section: NavSection) => void;
  user: User;
  displayName?: string;
  photoUrl?: string;
  actualRole: UserRole;
  activeViewRole: UserRole;
  roleLabelOverride?: string;
  onSwitchViewRole: (role: UserRole) => void;
  showTeachersNav?: boolean;
  onOpenProfile: () => void;
  onSignOut: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const ADMIN_NAV: { id: NavSection; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Admin Dashboard', icon: LayoutDashboard },
  { id: 'scan', label: 'Face Scan', icon: ScanFace },
  { id: 'students', label: 'Students', icon: Users },
  { id: 'teachers', label: 'Teachers', icon: UserCheck },
  { id: 'reports', label: 'Reports', icon: FileSpreadsheet },
  { id: 'users', label: 'Users & Roles', icon: ShieldCheck },
];

const TEACHER_NAV: { id: NavSection; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Teacher Dashboard', icon: LayoutDashboard },
  { id: 'students', label: 'Students', icon: Users },
  { id: 'reports', label: 'Reports', icon: FileSpreadsheet },
];

const HOD_TEACHER_NAV: { id: NavSection; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Teacher Dashboard', icon: LayoutDashboard },
  { id: 'students', label: 'Students', icon: Users },
  { id: 'teachers', label: 'Teachers', icon: UserCheck },
  { id: 'reports', label: 'Reports', icon: FileSpreadsheet },
];

const STUDENT_NAV: { id: NavSection; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'student_home', label: 'Student Dashboard', icon: GraduationCap },
];

export function Sidebar({
  active,
  onSelect,
  user,
  displayName: displayNameProp,
  photoUrl,
  actualRole,
  activeViewRole,
  roleLabelOverride,
  onSwitchViewRole,
  showTeachersNav = false,
  onOpenProfile,
  onSignOut,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const displayName =
    (displayNameProp && displayNameProp.trim()) ||
    user.displayName ||
    'User';
  const avatarSrc = photoUrl || user.photoURL || undefined;
  const initial = displayName.charAt(0).toUpperCase();

  const navItems =
    activeViewRole === 'admin'
      ? ADMIN_NAV
      : activeViewRole === 'teacher'
        ? showTeachersNav
          ? HOD_TEACHER_NAV
          : TEACHER_NAV
        : STUDENT_NAV;

  const roleLabel =
    roleLabelOverride ||
    (activeViewRole === 'admin'
      ? 'Admin'
      : activeViewRole === 'teacher'
        ? 'Teacher'
        : 'Student');

  const RoleIcon =
    activeViewRole === 'admin'
      ? ShieldCheck
      : activeViewRole === 'teacher'
        ? UserCheck
        : GraduationCap;

  const activeGradient =
    activeViewRole === 'teacher'
      ? 'bg-gradient-to-r from-teal-500 to-emerald-500 text-white shadow-sm'
      : activeViewRole === 'student'
        ? 'bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-sm'
        : 'bg-gradient-to-r from-indigo-500 to-blue-600 text-white shadow-sm';

  const brandGradient =
    activeViewRole === 'teacher'
      ? 'bg-gradient-to-br from-teal-400 to-emerald-600'
      : activeViewRole === 'student'
        ? 'bg-gradient-to-br from-sky-400 to-blue-600'
        : 'bg-gradient-to-br from-indigo-500 to-teal-400';

  const content = (
    <aside className="flex flex-col h-full w-64 bg-gradient-to-b from-slate-900 via-indigo-950 to-slate-900 text-slate-100 select-none">
      <div className="h-16 px-5 flex items-center justify-between border-b border-white/10 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className={`w-8 h-8 rounded-lg ${brandGradient} text-white flex items-center justify-center shadow-sm`}>
            <ScanFace className="w-4 h-4" />
          </div>
          <span className="text-base font-semibold tracking-tight font-display text-white whitespace-nowrap">
            Presence
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="lg:hidden w-8 h-8 rounded-md flex items-center justify-center text-slate-300 hover:bg-white/10"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {actualRole === 'admin' && (
        <div className="px-3 pt-3 pb-1 shrink-0">
          <div className="text-[11px] font-medium text-slate-400 px-1 mb-1.5">
            Portal view
          </div>
          <div className="grid grid-cols-3 gap-1 p-1 bg-white/10 rounded-lg">
            {(['admin', 'teacher', 'student'] as UserRole[]).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => onSwitchViewRole(r)}
                className={[
                  'py-1 text-[11px] font-medium rounded-md capitalize transition-colors whitespace-nowrap',
                  activeViewRole === r
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-300 hover:text-white',
                ].join(' ')}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
      )}

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Main navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = active === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelect(item.id);
                onCloseMobile();
              }}
              className={[
                'w-full h-10 px-3 rounded-lg flex items-center gap-3 text-sm font-medium transition-all whitespace-nowrap',
                isActive
                  ? activeGradient
                  : 'text-slate-300 hover:bg-white/10 hover:text-white',
              ].join(' ')}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-white/10 space-y-2 shrink-0">
        <button
          type="button"
          onClick={() => {
            onOpenProfile();
            onCloseMobile();
          }}
          title="View and edit your profile"
          className="w-full flex items-center gap-2.5 px-2 py-2 rounded-lg min-w-0 text-left hover:bg-white/10 transition-colors group"
        >
          {avatarSrc ? (
            <img
              src={avatarSrc}
              alt={displayName}
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-full object-cover shrink-0 border border-white/25"
            />
          ) : (
            <div className={`w-8 h-8 rounded-full ${brandGradient} text-white text-xs font-semibold flex items-center justify-center shrink-0`}>
              {initial}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium text-white truncate">
              {displayName}
            </div>
            <div className="text-xs text-slate-300 flex items-center gap-1 truncate">
              <RoleIcon className="w-3 h-3 shrink-0" />
              <span>{roleLabel}</span>
            </div>
          </div>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-white shrink-0 transition-colors" />
        </button>
        <button
          type="button"
          onClick={onSignOut}
          className="w-full h-9 px-3 rounded-md flex items-center gap-2.5 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign out
        </button>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:block shrink-0">{content}</div>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
