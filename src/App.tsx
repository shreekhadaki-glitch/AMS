import { useCallback, useEffect, useState } from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  deleteUser,
  onAuthStateChanged,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { APIProvider } from '@vis.gl/react-google-maps';
import { Clock3, Loader2, LogOut, Menu, RefreshCw, ScanFace } from 'lucide-react';
import { auth, googleProvider } from './lib/firebase';
import {
  autoAssignDailyFacultyPeriods,
  autoMarkMissedSessionsForStudent,
  autoMarkMissedSessionsForTeacher,
  clearAllStudentData,
  closeLiveSession,
  createLiveSession,
  createStudent,
  deleteLiveSession,
  deleteStudent,
  deleteTimetable,
  fetchAllSelfAttendance,
  fetchAllStudentRegistrations,
  fetchAllTeacherRegistrations,
  fetchAttendancePolicy,
  fetchClasses,
  fetchLiveSessions,
  fetchMonthlyNotifications,
  fetchMySelfAttendance,
  fetchMyStudentRegistration,
  fetchMyTeacherRegistration,
  fetchSemesterConfigs,
  fetchSessionRecords,
  fetchSessions,
  fetchStudentPortalData,
  fetchStudents,
  fetchTimetables,
  normalizeEmail,
  resolveUserProfile,
  resubmitStudentRegistration,
  reviewStudentRegistration,
  saveAttendancePolicy,
  saveAttendanceSession,
  saveSemesterConfig,
  saveTimetable,
  submitStudentRegistration,
  submitTeacherRegistration,
  updateConfirmedStudentProfile,
  updateMyUserDisplayName,
  updateStudent,
  type LiveSessionCreateInput,
  type SaveRecordInput,
  type SaveTimetableInput,
  type SemesterConfigInput,
  type StudentRegistrationInput,
  type TeacherRegistrationInput,
} from './lib/dbService';
import type { CampusLocation } from './lib/dailyScheduleUtils';
import type {
  AttendancePolicy,
  AttendanceRecord,
  AttendanceSession,
  ClassRoom,
  LiveAttendanceSession,
  MonthlyNotificationLog,
  NavSection,
  SelfAttendanceRecord,
  SemesterConfig,
  SemesterTimetable,
  SessionMethod,
  Student,
  StudentRegistration,
  TeacherRegistration,
  UserProfile,
  UserRole,
} from './types/attendance';
import { SignInScreen } from './components/SignInScreen';
import { Sidebar } from './components/Sidebar';
import { AdminDashboard } from './components/dashboards/AdminDashboard';
import { TeacherDashboard } from './components/dashboards/TeacherDashboard';
import { FaceScanView } from './components/FaceScanView';
import { StudentsView } from './components/StudentsView';
import { TeachersView } from './components/TeachersView';
import { ReportsView } from './components/ReportsView';
import { UsersRolesView } from './components/UsersRolesView';
import { StudentPortalView } from './components/StudentPortalView';
import { StudentRegistrationForm } from './components/StudentRegistrationForm';
import { TeacherRegistrationForm } from './components/TeacherRegistrationForm';
import { ProfileModal, type ProfileSavePayload } from './components/ProfileModal';

const ROLE_STORAGE_KEY = 'presence.selectedLoginRole';

function getStoredLoginRole(): UserRole {
  try {
    const val = localStorage.getItem(ROLE_STORAGE_KEY);
    if (val === 'admin' || val === 'teacher' || val === 'student') return val;
  } catch {
    // ignore storage errors
  }
  return 'admin';
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [pendingApproval, setPendingApproval] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [submittingRegistration, setSubmittingRegistration] = useState(false);
  const [regSaveError, setRegSaveError] = useState<string | null>(null);
  const [pendingSetupRole, setPendingSetupRole] = useState<'teacher' | 'student'>(() =>
    getStoredLoginRole() === 'student' ? 'student' : 'teacher'
  );
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [selectedLoginRole, setSelectedLoginRole] = useState<UserRole>(getStoredLoginRole);
  const [activeViewRole, setActiveViewRole] = useState<UserRole>('teacher');

  const [section, setSection] = useState<NavSection>('overview');
  const [scanClassId, setScanClassId] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [sessions, setSessions] = useState<AttendanceSession[]>([]);
  const [studentEnrollments, setStudentEnrollments] = useState<Student[]>([]);
  const [studentRecords, setStudentRecords] = useState<AttendanceRecord[]>([]);
  const [myRegistration, setMyRegistration] = useState<StudentRegistration | null>(null);
  const [myTeacherRegistration, setMyTeacherRegistration] = useState<TeacherRegistration | null>(null);
  const [mySelfAttendance, setMySelfAttendance] = useState<SelfAttendanceRecord[]>([]);
  const [liveSessions, setLiveSessions] = useState<LiveAttendanceSession[]>([]);
  const [semesterConfigs, setSemesterConfigs] = useState<SemesterConfig[]>([]);
  const [timetables, setTimetables] = useState<SemesterTimetable[]>([]);
  const [allTeachers, setAllTeachers] = useState<TeacherRegistration[]>([]);
  const [notificationLogs, setNotificationLogs] = useState<MonthlyNotificationLog[]>([]);
  const [attendancePolicy, setAttendancePolicy] = useState<AttendancePolicy | null>(null);
  const [allRegistrations, setAllRegistrations] = useState<StudentRegistration[]>([]);
  const [allSelfAttendance, setAllSelfAttendance] = useState<SelfAttendanceRecord[]>([]);
  const [refreshingStatus, setRefreshingStatus] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [clearingData, setClearingData] = useState(false);
  const [syncingToday, setSyncingToday] = useState(false);
  const [refreshingTeachers, setRefreshingTeachers] = useState(false);
  const [appError, setAppError] = useState<string | null>(null);
  const [appNotice, setAppNotice] = useState<string | null>(null);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const loadWorkspace = useCallback(async (uid: string, resolvedProfile: UserProfile) => {
    setLoadingData(true);
    setAppError(null);
    try {
      if (resolvedProfile.role === 'student') {
        const email = resolvedProfile.email || '';
        const [data, reg, selfAtt] = await Promise.all([
          fetchStudentPortalData(email).catch(() => ({ enrollments: [] as Student[], records: [] as AttendanceRecord[] })),
          fetchMyStudentRegistration(uid).catch(() => null),
          fetchMySelfAttendance(uid).catch(() => [] as SelfAttendanceRecord[]),
        ]);
        const [teacherLiveSessions, studentSemConfigs, studentNotifs, studentPolicy] =
          await Promise.all([
            reg?.teacherEmail
              ? fetchLiveSessions('student', reg.teacherEmail).catch(
                  () => [] as LiveAttendanceSession[]
                )
              : Promise.resolve([] as LiveAttendanceSession[]),
            reg?.teacherEmail
              ? fetchSemesterConfigs('student', reg.teacherEmail).catch(
                  () => [] as SemesterConfig[]
                )
              : Promise.resolve([] as SemesterConfig[]),
            fetchMonthlyNotifications('student', uid).catch(
              () => [] as MonthlyNotificationLog[]
            ),
            reg?.teacherEmail
              ? fetchAttendancePolicy('student', reg.teacherEmail).catch(() => null)
              : Promise.resolve(null),
          ]);
        const autoAbsents =
          reg && teacherLiveSessions.length > 0
            ? await autoMarkMissedSessionsForStudent(reg, teacherLiveSessions, selfAtt).catch(
                () => [] as SelfAttendanceRecord[]
              )
            : [];
        const mergedSelfAtt =
          autoAbsents.length > 0
            ? [...autoAbsents, ...selfAtt.filter((r) => !autoAbsents.some((a) => a.id === r.id))]
            : selfAtt;
        setStudentEnrollments(data.enrollments);
        setStudentRecords(data.records);
        setMyRegistration(reg);
        setMySelfAttendance(mergedSelfAtt);
        setLiveSessions(teacherLiveSessions);
        setSemesterConfigs(studentSemConfigs);
        setNotificationLogs(studentNotifs);
        setAttendancePolicy(studentPolicy);
        setClasses([]);
        setStudents([]);
        setSessions([]);
        setAllRegistrations([]);
        setAllSelfAttendance([]);
        setTimetables([]);
        setAllTeachers([]);
      } else if (resolvedProfile.role === 'admin' || resolvedProfile.role === 'teacher') {
        const teacherEmail = resolvedProfile.email || '';
        const [
          clsList,
          stuList,
          sesList,
          semCfgList,
          timetableList,
          notifList,
          regList,
          selfAttList,
          myTeacherReg,
          loadedPolicy,
        ] = await Promise.all([
          fetchClasses(uid, resolvedProfile.role, teacherEmail).catch(() => [] as ClassRoom[]),
          fetchStudents(uid, resolvedProfile.role, teacherEmail).catch(() => [] as Student[]),
          fetchSessions(uid, resolvedProfile.role, teacherEmail).catch(() => [] as AttendanceSession[]),
          fetchSemesterConfigs(resolvedProfile.role, teacherEmail).catch(
            () => [] as SemesterConfig[]
          ),
          fetchTimetables().catch(() => [] as SemesterTimetable[]),
          fetchMonthlyNotifications(resolvedProfile.role, uid, teacherEmail).catch(
            () => [] as MonthlyNotificationLog[]
          ),
          fetchAllStudentRegistrations(resolvedProfile.role, teacherEmail).catch(
            () => [] as StudentRegistration[]
          ),
          fetchAllSelfAttendance(resolvedProfile.role, teacherEmail).catch(
            () => [] as SelfAttendanceRecord[]
          ),
          resolvedProfile.role === 'teacher'
            ? fetchMyTeacherRegistration(uid).catch(() => null)
            : Promise.resolve(null),
          fetchAttendancePolicy(resolvedProfile.role, teacherEmail).catch(() => null),
        ]);
        const isHodOrAdmin =
          resolvedProfile.role === 'admin' || myTeacherReg?.designation === 'hod';
        const [teacherList, initialLiveSesList] = await Promise.all([
          isHodOrAdmin
            ? fetchAllTeacherRegistrations().catch(() => [] as TeacherRegistration[])
            : Promise.resolve(myTeacherReg ? [myTeacherReg] : []),
          fetchLiveSessions(resolvedProfile.role, teacherEmail, isHodOrAdmin).catch(
            () => [] as LiveAttendanceSession[]
          ),
        ]);

        // Automatically assign today's scheduled faculty periods as live sessions.
        const autoResult = await autoAssignDailyFacultyPeriods({
          timetables: timetableList,
          existingSessions: initialLiveSesList,
          mode: isHodOrAdmin ? 'all' : 'self',
          teacherUid: uid,
          teacherEmail,
        }).catch(() => ({
          created: [] as LiveAttendanceSession[],
          skippedExisting: 0,
          unassignedCount: 0,
          inactiveTimetableCount: 0,
          todayDay: null,
          dateIso: '',
        }));

        const liveSesList =
          autoResult.created.length > 0
            ? [...autoResult.created, ...initialLiveSesList].sort(
                (a, b) => b.startAtMs - a.startAtMs
              )
            : initialLiveSesList;

        if (autoResult.created.length > 0) {
          setAppNotice(
            `Auto-assigned ${autoResult.created.length} faculty period${autoResult.created.length === 1 ? '' : 's'} for today${autoResult.todayDay ? ` (${autoResult.todayDay})` : ''}.`
          );
        }

        const autoAbsents = await autoMarkMissedSessionsForTeacher(
          liveSesList,
          regList,
          selfAttList
        ).catch(() => [] as SelfAttendanceRecord[]);
        const mergedSelfAttList =
          autoAbsents.length > 0
            ? [...autoAbsents, ...selfAttList.filter((r) => !autoAbsents.some((a) => a.id === r.id))]
            : selfAttList;
        setClasses(clsList);
        setStudents(stuList);
        setSessions(sesList);
        setLiveSessions(liveSesList);
        setSemesterConfigs(semCfgList);
        setTimetables(timetableList);
        setAllTeachers(teacherList);
        setNotificationLogs(notifList);
        setAttendancePolicy(loadedPolicy);
        setAllRegistrations(regList);
        setAllSelfAttendance(mergedSelfAttList);
        setMyTeacherRegistration(myTeacherReg);
        setMyRegistration(null);
        setMySelfAttendance([]);
      } else {
        setClasses([]);
        setStudents([]);
        setSessions([]);
        setLiveSessions([]);
        setSemesterConfigs([]);
        setTimetables([]);
        setAllTeachers([]);
        setNotificationLogs([]);
        setAttendancePolicy(null);
        setAllRegistrations([]);
        setAllSelfAttendance([]);
        setMyRegistration(null);
        setMySelfAttendance([]);
      }
    } catch (error) {
      setAppError(error instanceof Error ? error.message : 'Could not load attendance data.');
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady || !user) {
      setProfile(null);
      setPendingApproval(false);
      setClasses([]);
      setStudents([]);
      setSessions([]);
      setLiveSessions([]);
      setSemesterConfigs([]);
      setTimetables([]);
      setAllTeachers([]);
      setNotificationLogs([]);
      setAttendancePolicy(null);
      setStudentEnrollments([]);
      setStudentRecords([]);
      setMyRegistration(null);
      setMyTeacherRegistration(null);
      setMySelfAttendance([]);
      setAllRegistrations([]);
      setAllSelfAttendance([]);
      return;
    }

    if (submittingRegistration) {
      return;
    }

    let cancelled = false;
    setLoadingData(true);
    resolveUserProfile(user)
      .then((res) => {
        if (cancelled) return;
        setProfile(res.profile);
        setPendingApproval(res.pendingApproval);
        if (res.profile) {
          const initialRole = res.profile.role;
          setActiveViewRole(initialRole);
          setSection(initialRole === 'student' ? 'student_home' : 'overview');
          loadWorkspace(user.uid, res.profile);
        } else {
          setPendingSetupRole(
            getStoredLoginRole() === 'student' ? 'student' : 'teacher'
          );
          setLoadingData(false);
        }
      })
      .catch((error) => {
        if (cancelled) return;
        setLoadingData(false);
        setAppError(error instanceof Error ? error.message : 'Could not verify your role.');
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user, submittingRegistration, loadWorkspace]);

  // Periodically check if any open attendance session has ended and auto-mark non-attendees Absent.
  useEffect(() => {
    if (!profile || liveSessions.length === 0) return;
    const interval = window.setInterval(() => {
      if (profile.role === 'student' && myRegistration?.status === 'confirmed') {
        autoMarkMissedSessionsForStudent(myRegistration, liveSessions, mySelfAttendance)
          .then((created) => {
            if (created.length > 0) {
              setMySelfAttendance((prev) => [
                ...created,
                ...prev.filter((r) => !created.some((c) => c.id === r.id)),
              ]);
            }
          })
          .catch(() => {});
      } else if (profile.role === 'teacher' || profile.role === 'admin') {
        autoMarkMissedSessionsForTeacher(liveSessions, allRegistrations, allSelfAttendance)
          .then((created) => {
            if (created.length > 0) {
              setAllSelfAttendance((prev) => [
                ...created,
                ...prev.filter((r) => !created.some((c) => c.id === r.id)),
              ]);
            }
          })
          .catch(() => {});
      }
    }, 20_000);
    return () => window.clearInterval(interval);
  }, [profile, liveSessions, myRegistration, mySelfAttendance, allRegistrations, allSelfAttendance]);

  const handleSelectLoginRole = (role: UserRole) => {
    const safeRole: UserRole =
      role === 'admin' || role === 'student' ? role : 'teacher';
    setSelectedLoginRole(safeRole);
    setPendingSetupRole(safeRole === 'student' ? 'student' : 'teacher');
    try {
      localStorage.setItem(ROLE_STORAGE_KEY, safeRole);
    } catch {
      // ignore storage errors
    }
  };

  const extractReadableError = (error: unknown): string => {
    const raw = error instanceof Error ? error.message : String(error || '');
    if (raw.startsWith('{') && raw.includes('"error"')) {
      try {
        const parsed = JSON.parse(raw) as { error?: string };
        if (parsed?.error) {
          if (/permission/i.test(parsed.error)) {
            return 'Could not save your registration due to a permission check. Please verify your details and try again.';
          }
          return parsed.error;
        }
      } catch {
        // fall through
      }
    }
    return raw || 'Something went wrong. Please try again.';
  };

  const formatAuthError = (error: unknown): string => {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code)
        : '';
    switch (code) {
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return 'Incorrect email or password. If this is your first time, choose First-time setup to create your password.';
      case 'auth/email-already-in-use':
        return 'Your email is not registered in the portal yet, but an empty login already exists (from Google Sign-In, an earlier attempt, or cleared data). Continue with Google to finish registering, or send a password reset link.';
      case 'auth/weak-password':
        return 'Please choose a stronger password (at least 8 characters).';
      case 'auth/invalid-email':
        return 'Please enter a valid email address.';
      case 'auth/operation-not-allowed':
        return 'Email/Password sign-in is not enabled yet. Please use "Continue with Google" or ask the Admin to enable Email/Password in Firebase Console.';
      case 'auth/network-request-failed':
        return 'Network error while connecting. Check your internet connection and try again.';
      case 'auth/too-many-requests':
        return 'Too many attempts. Please wait a moment and try again.';
      case 'auth/popup-closed-by-user':
        return 'Google sign-in popup was closed before finishing.';
      case 'auth/popup-blocked':
        return 'Pop-up was blocked by your browser. Allow pop-ups for this site and try again.';
      default:
        return extractReadableError(error);
    }
  };

  const handleClearAuthMessages = useCallback(() => {
    setAuthError(null);
    setAuthNotice(null);
  }, []);

  const handleSignIn = async (role: UserRole) => {
    setAuthError(null);
    setAuthNotice(null);
    handleSelectLoginRole(role);
    try {
      await setPersistence(auth, browserLocalPersistence);
      googleProvider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      setAuthError(formatAuthError(error));
    }
  };

  const handleEmailSignIn = async (
    role: UserRole,
    email: string,
    password: string,
    rememberMe: boolean
  ): Promise<boolean> => {
    setAuthError(null);
    setAuthNotice(null);
    handleSelectLoginRole(role);
    try {
      await setPersistence(
        auth,
        rememberMe ? browserLocalPersistence : browserSessionPersistence
      );
      await signInWithEmailAndPassword(auth, email, password);
      return true;
    } catch (error) {
      setAuthError(formatAuthError(error));
      return false;
    }
  };

  const handleEmailRegister = async (
    role: UserRole,
    email: string,
    password: string,
    rememberMe: boolean
  ): Promise<boolean> => {
    setAuthError(null);
    setAuthNotice(null);
    handleSelectLoginRole(role);
    try {
      await setPersistence(
        auth,
        rememberMe ? browserLocalPersistence : browserSessionPersistence
      );
      await createUserWithEmailAndPassword(auth, email, password);
      return true;
    } catch (error) {
      setAuthError(formatAuthError(error));
      return false;
    }
  };

  const handleTeacherRegister = async (
    data: TeacherRegistrationInput,
    password: string,
    rememberMe: boolean
  ): Promise<boolean> => {
    setAuthError(null);
    setAuthNotice(null);
    setRegSaveError(null);
    setSubmittingRegistration(true);
    handleSelectLoginRole('teacher');
    let newlyCreatedUser: User | null = null;
    try {
      await setPersistence(
        auth,
        rememberMe ? browserLocalPersistence : browserSessionPersistence
      );
      const cred = await createUserWithEmailAndPassword(auth, data.email, password);
      newlyCreatedUser = cred.user;
      await cred.user.getIdToken(true);
      const savedReg = await submitTeacherRegistration(cred.user.uid, data);
      newlyCreatedUser = null;
      setMyTeacherRegistration(savedReg);
      return true;
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code)
          : '';
      if (code === 'auth/email-already-in-use') {
        try {
          const existingCred = await signInWithEmailAndPassword(auth, data.email, password);
          await existingCred.user.getIdToken(true);
          const existingStudent = await fetchMyStudentRegistration(existingCred.user.uid).catch(
            () => null
          );
          if (existingStudent) {
            await signOut(auth);
            setAuthError(
              'This email is already registered as a Student. Use a different email for Teacher registration.'
            );
            return false;
          }
          const savedReg = await submitTeacherRegistration(existingCred.user.uid, data);
          setMyTeacherRegistration(savedReg);
          return true;
        } catch (signInErr) {
          if (auth.currentUser) {
            await signOut(auth).catch(() => {});
          }
          const signInCode =
            typeof signInErr === 'object' && signInErr !== null && 'code' in signInErr
              ? String((signInErr as { code?: unknown }).code)
              : '';
          if (
            signInCode === 'auth/wrong-password' ||
            signInCode === 'auth/invalid-credential'
          ) {
            setAuthError(
              'Your teacher profile is not registered yet, but an empty login already exists for this email (from Google Sign-In, an earlier attempt, or cleared data). Click "Continue with Google & finish registering" below, or send a password reset link.'
            );
          } else {
            setAuthError(formatAuthError(signInErr));
          }
          return false;
        }
      }
      if (newlyCreatedUser) {
        const userToRollback = newlyCreatedUser;
        newlyCreatedUser = null;
        await deleteUser(userToRollback).catch(() => signOut(auth).catch(() => {}));
      }
      const friendly = formatAuthError(error);
      setAuthError(
        `${friendly} Nothing was saved — you can try registering again with the same email.`
      );
      return false;
    } finally {
      setSubmittingRegistration(false);
    }
  };

  const handleCompleteTeacherRegistration = async (
    data: TeacherRegistrationInput
  ): Promise<boolean> => {
    if (!user) return false;
    setAppError(null);
    setRegSaveError(null);
    try {
      const savedReg = await submitTeacherRegistration(user.uid, data);
      setMyTeacherRegistration(savedReg);
      const res = await resolveUserProfile(user);
      setProfile(res.profile);
      setPendingApproval(res.pendingApproval);
      if (res.profile) {
        setActiveViewRole(res.profile.role);
        setSection(res.profile.role === 'student' ? 'student_home' : 'overview');
        await loadWorkspace(user.uid, res.profile);
      }
      return true;
    } catch (error) {
      setAppError(extractReadableError(error));
      return false;
    }
  };

  const handleStudentRegister = async (
    data: StudentRegistrationInput,
    password: string,
    rememberMe: boolean
  ): Promise<boolean> => {
    setAuthError(null);
    setAuthNotice(null);
    setRegSaveError(null);
    setSubmittingRegistration(true);
    handleSelectLoginRole('student');
    let newlyCreatedUser: User | null = null;
    try {
      await setPersistence(
        auth,
        rememberMe ? browserLocalPersistence : browserSessionPersistence
      );
      const cred = await createUserWithEmailAndPassword(auth, data.email, password);
      newlyCreatedUser = cred.user;
      await cred.user.getIdToken(true);
      const savedReg = await submitStudentRegistration(cred.user.uid, data);
      newlyCreatedUser = null;
      setMyRegistration(savedReg);
      return true;
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code)
          : '';
      if (code === 'auth/email-already-in-use') {
        try {
          const existingCred = await signInWithEmailAndPassword(auth, data.email, password);
          await existingCred.user.getIdToken(true);
          const existingTeacher = await fetchMyTeacherRegistration(existingCred.user.uid).catch(
            () => null
          );
          if (existingTeacher) {
            await signOut(auth);
            setAuthError(
              'This email is already registered as a Teacher. Use a different email for Student registration.'
            );
            return false;
          }
          const savedReg = await submitStudentRegistration(existingCred.user.uid, data);
          setMyRegistration(savedReg);
          return true;
        } catch (signInErr) {
          if (auth.currentUser) {
            await signOut(auth).catch(() => {});
          }
          const signInCode =
            typeof signInErr === 'object' && signInErr !== null && 'code' in signInErr
              ? String((signInErr as { code?: unknown }).code)
              : '';
          if (
            signInCode === 'auth/wrong-password' ||
            signInCode === 'auth/invalid-credential'
          ) {
            setAuthError(
              'Your student profile is not registered yet, but an empty login already exists for this email (from Google Sign-In, an earlier attempt, or cleared data). Click "Continue with Google & finish registering" below, or send a password reset link.'
            );
          } else {
            setAuthError(formatAuthError(signInErr));
          }
          return false;
        }
      }
      if (newlyCreatedUser) {
        const userToRollback = newlyCreatedUser;
        newlyCreatedUser = null;
        await deleteUser(userToRollback).catch(() => signOut(auth).catch(() => {}));
      }
      const friendly = formatAuthError(error);
      setAuthError(
        `${friendly} Nothing was saved — you can try registering again with the same email.`
      );
      return false;
    } finally {
      setSubmittingRegistration(false);
    }
  };

  const handleRecoverTeacherWithGoogle = async (
    data: TeacherRegistrationInput
  ): Promise<boolean> => {
    setAuthError(null);
    setAuthNotice(null);
    setRegSaveError(null);
    setSubmittingRegistration(true);
    handleSelectLoginRole('teacher');
    let signedInViaPopup = false;
    try {
      await setPersistence(auth, browserLocalPersistence);
      const typedEmail = normalizeEmail(data.email || '');
      googleProvider.setCustomParameters(
        typedEmail
          ? { login_hint: typedEmail, prompt: 'select_account' }
          : { prompt: 'select_account' }
      );
      const result = await signInWithPopup(auth, googleProvider);
      signedInViaPopup = true;
      const googleEmail = normalizeEmail(result.user.email || '');
      if (typedEmail && googleEmail && typedEmail !== googleEmail) {
        await signOut(auth);
        setAuthError(
          `You signed in with ${googleEmail}, which does not match ${typedEmail}. Click "Continue with Google & finish registering" again and choose ${typedEmail}.`
        );
        return false;
      }
      await result.user.getIdToken(true);
      const existingStudent = await fetchMyStudentRegistration(result.user.uid).catch(
        () => null
      );
      if (existingStudent) {
        await signOut(auth);
        setAuthError(
          'This Google account is already registered as a Student. Choose a different Google account for Teacher registration.'
        );
        return false;
      }
      const savedReg = await submitTeacherRegistration(result.user.uid, {
        ...data,
        email: googleEmail || typedEmail,
      });
      setMyTeacherRegistration(savedReg);
      return true;
    } catch (error) {
      if (signedInViaPopup) {
        await signOut(auth).catch(() => {});
      }
      setAuthError(
        `${formatAuthError(error)} Your teacher profile was not saved.`
      );
      return false;
    } finally {
      setSubmittingRegistration(false);
    }
  };

  const handleRecoverStudentWithGoogle = async (
    data: StudentRegistrationInput
  ): Promise<boolean> => {
    setAuthError(null);
    setAuthNotice(null);
    setRegSaveError(null);
    setSubmittingRegistration(true);
    handleSelectLoginRole('student');
    let signedInViaPopup = false;
    try {
      await setPersistence(auth, browserLocalPersistence);
      const typedEmail = normalizeEmail(data.email || '');
      googleProvider.setCustomParameters(
        typedEmail
          ? { login_hint: typedEmail, prompt: 'select_account' }
          : { prompt: 'select_account' }
      );
      const result = await signInWithPopup(auth, googleProvider);
      signedInViaPopup = true;
      const googleEmail = normalizeEmail(result.user.email || '');
      if (typedEmail && googleEmail && typedEmail !== googleEmail) {
        await signOut(auth);
        setAuthError(
          `You signed in with ${googleEmail}, which does not match ${typedEmail}. Click "Continue with Google & finish registering" again and choose ${typedEmail}.`
        );
        return false;
      }
      await result.user.getIdToken(true);
      const existingTeacher = await fetchMyTeacherRegistration(result.user.uid).catch(
        () => null
      );
      if (existingTeacher) {
        await signOut(auth);
        setAuthError(
          'This Google account is already registered as a Teacher. Choose a different Google account for Student registration.'
        );
        return false;
      }
      const savedReg = await submitStudentRegistration(result.user.uid, {
        ...data,
        email: googleEmail || typedEmail,
      });
      setMyRegistration(savedReg);
      return true;
    } catch (error) {
      if (signedInViaPopup) {
        await signOut(auth).catch(() => {});
      }
      setAuthError(
        `${formatAuthError(error)} Your student registration was not saved.`
      );
      return false;
    } finally {
      setSubmittingRegistration(false);
    }
  };

  const handleCompleteStudentRegistration = async (
    data: StudentRegistrationInput
  ): Promise<boolean> => {
    if (!user) return false;
    setAppError(null);
    setRegSaveError(null);
    try {
      const savedReg = await submitStudentRegistration(user.uid, data);
      setMyRegistration(savedReg);
      const res = await resolveUserProfile(user);
      setProfile(res.profile);
      setPendingApproval(res.pendingApproval);
      if (res.profile) {
        setActiveViewRole(res.profile.role);
        setSection(res.profile.role === 'student' ? 'student_home' : 'overview');
        await loadWorkspace(user.uid, res.profile);
      }
      return true;
    } catch (error) {
      setAppError(extractReadableError(error));
      return false;
    }
  };

  const handleResubmitRegistration = async (
    data: StudentRegistrationInput
  ): Promise<boolean> => {
    if (!user) return false;
    try {
      const updated = await resubmitStudentRegistration(user.uid, data);
      setMyRegistration(updated);
      setAppError(null);
      return true;
    } catch (error) {
      setAppError(error instanceof Error ? error.message : 'Failed to resubmit registration.');
      return false;
    }
  };

  const handleRefreshRegistrationStatus = async () => {
    if (!user) return;
    setRefreshingStatus(true);
    try {
      const reg = await fetchMyStudentRegistration(user.uid);
      setMyRegistration(reg);
      if (reg?.status === 'confirmed' && profile) {
        await loadWorkspace(user.uid, profile);
      }
    } catch (error) {
      setAppError(error instanceof Error ? error.message : 'Could not refresh status.');
    } finally {
      setRefreshingStatus(false);
    }
  };

  const handleReviewRegistration = async (
    studentUid: string,
    decision: 'confirmed' | 'rejected',
    rejectionNote = ''
  ) => {
    if (!user || !profile || (profile.role !== 'teacher' && profile.role !== 'admin')) {
      return;
    }
    const reviewerEmail = profile.role === 'teacher' ? (profile.email || user.email || '') : '';
    await reviewStudentRegistration(
      studentUid,
      user.uid,
      profile.displayName,
      decision,
      rejectionNote,
      reviewerEmail || undefined
    );
    setAllRegistrations((prev) =>
      prev.map((reg) =>
        reg.uid === studentUid
          ? {
              ...reg,
              status: decision,
              confirmedBy: user.uid,
              confirmedByName: profile.displayName,
              ...(reviewerEmail ? { teacherEmail: normalizeEmail(reviewerEmail) } : {}),
              rejectionNote: decision === 'rejected' ? rejectionNote : '',
            }
          : reg
      )
    );
  };

  const handleCreateLiveSession = async (input: LiveSessionCreateInput) => {
    if (!user || !profile || (profile.role !== 'teacher' && profile.role !== 'admin')) {
      throw new Error('Only teachers or administrators can launch attendance sessions.');
    }
    const created = await createLiveSession(input);
    setLiveSessions((prev) => [created, ...prev]);
    setAppNotice(`Launched "${created.title}" (${created.startTime}–${created.endTime}, ${created.radiusMeters}m radius).`);
  };

  const handleCloseLiveSession = async (sessionId: string) => {
    if (!user || !profile || (profile.role !== 'teacher' && profile.role !== 'admin')) return;
    await closeLiveSession(sessionId);
    const updatedSessions = liveSessions.map((s) =>
      s.id === sessionId ? { ...s, status: 'closed' as const } : s
    );
    setLiveSessions(updatedSessions);
    const autoAbsents = await autoMarkMissedSessionsForTeacher(
      updatedSessions,
      allRegistrations,
      allSelfAttendance
    ).catch(() => [] as SelfAttendanceRecord[]);
    if (autoAbsents.length > 0) {
      setAllSelfAttendance((prev) => [
        ...autoAbsents,
        ...prev.filter((r) => !autoAbsents.some((a) => a.id === r.id)),
      ]);
      setAppNotice(
        `Session closed. ${autoAbsents.length} non-attending student${autoAbsents.length === 1 ? ' was' : 's were'} automatically marked Absent.`
      );
    } else {
      setAppNotice('Attendance session closed.');
    }
  };

  const handleDeleteLiveSession = async (sessionId: string) => {
    if (!user || !profile || (profile.role !== 'teacher' && profile.role !== 'admin')) return;
    await deleteLiveSession(sessionId);
    setLiveSessions((prev) => prev.filter((s) => s.id !== sessionId));
    setAppNotice('Attendance session deleted.');
  };

  const handleSaveSemesterConfig = async (
    input: SemesterConfigInput
  ): Promise<SemesterConfig> => {
    if (!user || !profile || (profile.role !== 'teacher' && profile.role !== 'admin')) {
      throw new Error('Only HOD or administrators can set semester dates.');
    }
    const saved = await saveSemesterConfig(input);
    setSemesterConfigs((prev) => {
      const filtered = prev.filter((c) => c.id !== saved.id);
      return [...filtered, saved].sort(
        (a, b) => a.sem - b.sem || b.startDate.localeCompare(a.startDate)
      );
    });
    setAppNotice(`Saved ${saved.label} (${saved.startDate} to ${saved.endDate}).`);
    return saved;
  };

  const handleSaveTimetable = async (
    input: SaveTimetableInput
  ): Promise<SemesterTimetable> => {
    if (!user || !profile || (profile.role !== 'teacher' && profile.role !== 'admin')) {
      throw new Error('Only HOD or administrators can upload timetables.');
    }
    const saved = await saveTimetable(input);
    const updatedTimetables = [
      ...timetables.filter((t) => t.id !== saved.id),
      saved,
    ].sort((a, b) => a.sem - b.sem || b.startDate.localeCompare(a.startDate));
    setTimetables(updatedTimetables);

    const isHodOrAdmin =
      profile.role === 'admin' || myTeacherRegistration?.designation === 'hod';
    const autoResult = await autoAssignDailyFacultyPeriods({
      timetables: updatedTimetables,
      existingSessions: liveSessions,
      mode: isHodOrAdmin ? 'all' : 'self',
      teacherUid: user.uid,
      teacherEmail: profile.email || user.email || '',
    }).catch(() => ({
      created: [] as LiveAttendanceSession[],
      skippedExisting: 0,
      unassignedCount: 0,
      inactiveTimetableCount: 0,
      todayDay: null,
      dateIso: '',
    }));

    if (autoResult.created.length > 0) {
      setLiveSessions((prev) =>
        [
          ...autoResult.created,
          ...prev.filter((s) => !autoResult.created.some((c) => c.id === s.id)),
        ].sort((a, b) => b.startAtMs - a.startAtMs)
      );
      setAppNotice(
        `Saved ${saved.label} timetable and auto-assigned ${autoResult.created.length} period${autoResult.created.length === 1 ? '' : 's'} for today${autoResult.todayDay ? ` (${autoResult.todayDay})` : ''}.`
      );
    } else {
      setAppNotice(
        `Saved ${saved.label} timetable with ${saved.periods.length} periods assigned to ${saved.assignedTeacherEmails.length} teacher${saved.assignedTeacherEmails.length === 1 ? '' : 's'}.`
      );
    }
    return saved;
  };

  const handleSyncTodayPeriods = async (campusOverride?: CampusLocation) => {
    if (!user || !profile || (profile.role !== 'teacher' && profile.role !== 'admin')) return;
    setSyncingToday(true);
    setAppError(null);
    try {
      const isHodOrAdmin =
        profile.role === 'admin' || myTeacherRegistration?.designation === 'hod';
      const autoResult = await autoAssignDailyFacultyPeriods({
        timetables,
        existingSessions: liveSessions,
        mode: isHodOrAdmin ? 'all' : 'self',
        teacherUid: user.uid,
        teacherEmail: profile.email || user.email || '',
        campusLocation: campusOverride,
      });
      if (autoResult.created.length > 0) {
        setLiveSessions((prev) =>
          [
            ...autoResult.created,
            ...prev.filter((s) => !autoResult.created.some((c) => c.id === s.id)),
          ].sort((a, b) => b.startAtMs - a.startAtMs)
        );
        setAppNotice(
          `Assigned ${autoResult.created.length} faculty period${autoResult.created.length === 1 ? '' : 's'} for today${autoResult.todayDay ? ` (${autoResult.todayDay})` : ''}.`
        );
      } else if (!autoResult.todayDay) {
        setAppNotice('Today is Sunday — no regular faculty periods scheduled.');
      } else if (autoResult.skippedExisting > 0) {
        setAppNotice(
          `All ${autoResult.skippedExisting} scheduled period${autoResult.skippedExisting === 1 ? ' is' : 's are'} already assigned for today (${autoResult.todayDay}).`
        );
      } else if (autoResult.unassignedCount > 0) {
        setAppNotice(
          `${autoResult.unassignedCount} period${autoResult.unassignedCount === 1 ? ' needs' : 's need'} a teacher selected in the timetable editor.`
        );
      } else if (autoResult.inactiveTimetableCount > 0) {
        setAppNotice(
          `No active timetable covers today (${autoResult.dateIso}). Check your semester start and end dates.`
        );
      } else {
        setAppNotice(`No periods scheduled for today (${autoResult.todayDay}).`);
      }
    } catch (error) {
      setAppError(error instanceof Error ? error.message : 'Could not sync today’s periods.');
    } finally {
      setSyncingToday(false);
    }
  };

  const handleDeleteTimetable = async (timetableId: string) => {
    if (!user || !profile || (profile.role !== 'teacher' && profile.role !== 'admin')) return;
    await deleteTimetable(timetableId);
    setTimetables((prev) => prev.filter((t) => t.id !== timetableId));
    setAppNotice('Semester timetable deleted.');
  };

  const handleRefreshTeachers = async () => {
    if (!user || !profile) return;
    const allowed =
      profile.role === 'admin' || myTeacherRegistration?.designation === 'hod';
    if (!allowed) return;
    setRefreshingTeachers(true);
    try {
      const fresh = await fetchAllTeacherRegistrations();
      setAllTeachers(fresh);
    } catch (error) {
      setAppError(error instanceof Error ? error.message : 'Could not refresh teachers list.');
    } finally {
      setRefreshingTeachers(false);
    }
  };

  const handleSaveAttendancePolicy = async (
    minAttendancePct: number,
    alertBufferPct: number
  ) => {
    if (!user || !profile || (profile.role !== 'teacher' && profile.role !== 'admin')) {
      throw new Error('Only teachers or administrators can update attendance thresholds.');
    }
    const saved = await saveAttendancePolicy(
      user.uid,
      profile.email || user.email || '',
      minAttendancePct,
      alertBufferPct
    );
    setAttendancePolicy(saved);
    setAppNotice(
      `Minimum attendance set to ${saved.minAttendancePct}% (alerts trigger at ${saved.minAttendancePct + saved.alertBufferPct}% or below).`
    );
  };

  const handleNotificationsLogged = (logs: MonthlyNotificationLog[]) => {
    setNotificationLogs((prev) => [
      ...logs,
      ...prev.filter((item) => !logs.some((l) => l.id === item.id)),
    ]);
  };

  const handlePasswordReset = async (email: string): Promise<boolean> => {
    setAuthError(null);
    setAuthNotice(null);
    try {
      await sendPasswordResetEmail(auth, email);
      setAuthNotice(`Password reset link sent to ${email}. Check your inbox or spam folder.`);
      return true;
    } catch (error) {
      setAuthError(formatAuthError(error));
      return false;
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setRegSaveError(null);
    setAppError(null);
    setProfileOpen(false);
    setSection('overview');
  };

  const handleSaveMyProfile = async (payload: ProfileSavePayload) => {
    if (!user || !profile) return;
    const cleanName = payload.displayName.trim();
    if (!cleanName) throw new Error('Name cannot be empty.');

    if (profile.role === 'teacher' && myTeacherRegistration) {
      const updatedTeacher = await submitTeacherRegistration(user.uid, {
        fullName: cleanName,
        subject: payload.subject || myTeacherRegistration.subject,
        subjectCode: payload.subjectCode || myTeacherRegistration.subjectCode,
        designation: payload.designation || myTeacherRegistration.designation,
        email: myTeacherRegistration.email || profile.email || user.email || '',
      });
      await updateMyUserDisplayName(user.uid, cleanName).catch(() => {});
      setMyTeacherRegistration(updatedTeacher);
      setAllTeachers((prev) =>
        prev.some((t) => t.uid === updatedTeacher.uid)
          ? prev.map((t) => (t.uid === updatedTeacher.uid ? updatedTeacher : t))
          : [...prev, updatedTeacher]
      );
      setProfile((prev) => (prev ? { ...prev, displayName: cleanName } : prev));
      setAppNotice('Profile updated.');
      return;
    }

    if (profile.role === 'student' && myRegistration) {
      const nextYear = payload.year || myRegistration.year;
      const nextSem = payload.sem || myRegistration.sem;
      const nextPhone = payload.phone || myRegistration.phone;

      if (myRegistration.status === 'confirmed') {
        const updatedFields = await updateConfirmedStudentProfile(user.uid, {
          fullName: cleanName,
          year: nextYear,
          sem: nextSem,
          phone: nextPhone,
        });
        setMyRegistration((prev) => (prev ? { ...prev, ...updatedFields } : prev));
        setAllRegistrations((prev) =>
          prev.map((r) => (r.uid === user.uid ? { ...r, ...updatedFields } : r))
        );
      } else {
        const updatedReg = await resubmitStudentRegistration(user.uid, {
          fullName: cleanName,
          usn: myRegistration.usn,
          year: nextYear,
          sem: nextSem,
          phone: nextPhone,
          email: myRegistration.email,
          teacherEmail: myRegistration.teacherEmail,
          facePhotoDataUrl: myRegistration.facePhotoDataUrl,
        });
        setMyRegistration(updatedReg);
      }
      await updateMyUserDisplayName(user.uid, cleanName).catch(() => {});
      setProfile((prev) => (prev ? { ...prev, displayName: cleanName } : prev));
      setAppNotice('Profile updated.');
      return;
    }

    const savedName = await updateMyUserDisplayName(user.uid, cleanName);
    setProfile((prev) => (prev ? { ...prev, displayName: savedName } : prev));
    setAppNotice('Profile updated.');
  };

  const handleSwitchViewRole = (nextRole: UserRole) => {
    if (profile?.role !== 'admin') return;
    setActiveViewRole(nextRole);
    if (nextRole === 'student') {
      setSection('student_home');
    } else if (nextRole === 'teacher' && (section === 'users' || section === 'scan' || section === 'student_home')) {
      setSection('overview');
    } else if (nextRole === 'admin' && section === 'student_home') {
      setSection('overview');
    }
  };

  const handleClearAllStudentData = async () => {
    if (!user || !profile || profile.role !== 'admin') return;
    setClearingData(true);
    setAppError(null);
    setAppNotice(null);
    try {
      await clearAllStudentData();
      setStudents([]);
      setSessions([]);
      setAllRegistrations([]);
      setAllSelfAttendance([]);
      setStudentEnrollments([]);
      setStudentRecords([]);
      setClasses((prev) => prev.map((c) => ({ ...c, studentCount: 0 })));
      setAppNotice('All student profiles, registrations, and attendance records have been cleared to zero.');
    } catch (error) {
      setAppError(error instanceof Error ? error.message : 'Failed to clear student data.');
    } finally {
      setClearingData(false);
    }
  };

  const handleCreateStudent = async (payload: {
    classId: string;
    name: string;
    rollNumber: string;
    department: string;
    studentEmail?: string;
    facePhotoDataUrl: string;
  }) => {
    if (!user || profile?.role !== 'admin') return;
    const parentClass = classes.find((c) => c.id === payload.classId);
    const created = await createStudent(user.uid, {
      ...payload,
      teacherEmail: parentClass?.teacherEmail,
    });
    setStudents((prev) =>
      [...prev, created].sort((a, b) => a.rollNumber.localeCompare(b.rollNumber))
    );
    setClasses((prev) =>
      prev.map((c) =>
        c.id === payload.classId ? { ...c, studentCount: c.studentCount + 1 } : c
      )
    );
  };

  const handleUpdateStudent = async (
    studentId: string,
    payload: {
      name: string;
      rollNumber: string;
      department: string;
      studentEmail?: string;
      facePhotoDataUrl: string;
    }
  ) => {
    if (profile?.role !== 'admin') return;
    await updateStudent(studentId, payload);
    const normalizedEmail = payload.studentEmail ? normalizeEmail(payload.studentEmail) : undefined;
    setStudents((prev) =>
      prev
        .map((s) =>
          s.id === studentId
            ? {
                ...s,
                name: payload.name.trim(),
                rollNumber: payload.rollNumber.trim(),
                department: payload.department.trim(),
                studentEmail: normalizedEmail,
                facePhotoDataUrl: payload.facePhotoDataUrl,
                faceEnrolled: payload.facePhotoDataUrl.startsWith('data:image/'),
              }
            : s
        )
        .sort((a, b) => a.rollNumber.localeCompare(b.rollNumber))
    );
  };

  const handleDeleteStudent = async (student: Student) => {
    if (profile?.role !== 'admin') return;
    await deleteStudent(student);
    setStudents((prev) => prev.filter((s) => s.id !== student.id));
    setClasses((prev) =>
      prev.map((c) =>
        c.id === student.classId
          ? { ...c, studentCount: Math.max(0, c.studentCount - 1) }
          : c
      )
    );
  };

  const handleSaveSession = async (
    targetClass: ClassRoom,
    date: string,
    method: SessionMethod,
    records: SaveRecordInput[],
    finalize: boolean
  ) => {
    if (!user || profile?.role !== 'admin') {
      throw new Error('Only Administrators can save attendance sessions.');
    }
    const created = await saveAttendanceSession(
      user.uid,
      targetClass,
      date,
      method,
      records,
      finalize
    );
    setSessions((prev) =>
      [created, ...prev].sort((a, b) => b.date.localeCompare(a.date))
    );
    return created;
  };

  const handleLoadRecords = async (sessionId: string) => {
    if (!user || !profile) return [];
    return fetchSessionRecords(user.uid, profile.role, sessionId, profile.email);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-slate-500" />
      </div>
    );
  }

  if (!user || submittingRegistration) {
    return (
      <SignInScreen
        selectedRole={selectedLoginRole}
        onSelectRole={handleSelectLoginRole}
        onSignIn={handleSignIn}
        onEmailSignIn={handleEmailSignIn}
        onEmailRegister={handleEmailRegister}
        onTeacherRegister={handleTeacherRegister}
        onStudentRegister={handleStudentRegister}
        onRecoverTeacherWithGoogle={handleRecoverTeacherWithGoogle}
        onRecoverStudentWithGoogle={handleRecoverStudentWithGoogle}
        onPasswordReset={handlePasswordReset}
        error={authError}
        notice={authNotice}
        onClearMessages={handleClearAuthMessages}
      />
    );
  }

  if (pendingApproval) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center px-6 py-8">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-7 space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
              <ScanFace className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h1 className="text-xl font-semibold font-display text-slate-900">
                {pendingSetupRole === 'teacher'
                  ? 'Complete your teacher setup'
                  : 'Complete your student registration'}
              </h1>
              <p className="text-xs text-slate-600 leading-relaxed">
                Signed in as <span className="font-mono text-slate-900">{user.email}</span>.{' '}
                {pendingSetupRole === 'teacher'
                  ? 'Choose your role and enter your full name below to open your Teacher Dashboard.'
                  : 'Fill in your student details and verify your face to send your registration to teachers.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setAppError(null);
                setPendingSetupRole('teacher');
              }}
              className={[
                'py-1.5 text-xs font-medium rounded-md transition-colors',
                pendingSetupRole === 'teacher'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900',
              ].join(' ')}
            >
              Teacher
            </button>
            <button
              type="button"
              onClick={() => {
                setAppError(null);
                setPendingSetupRole('student');
              }}
              className={[
                'py-1.5 text-xs font-medium rounded-md transition-colors',
                pendingSetupRole === 'student'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900',
              ].join(' ')}
            >
              Student
            </button>
          </div>

          {regSaveError && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 leading-relaxed">
              {regSaveError}
            </p>
          )}

          {pendingSetupRole === 'teacher' ? (
            <TeacherRegistrationForm
              mode="complete"
              initialEmail={user.email || ''}
              onSubmitRegistration={(data) => handleCompleteTeacherRegistration(data)}
              error={appError}
            />
          ) : (
            <StudentRegistrationForm
              mode="complete"
              initialEmail={user.email || ''}
              onSubmitRegistration={(data) => handleCompleteStudentRegistration(data)}
              error={appError}
            />
          )}

          <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-500">
            <span>Wrong account?</span>
            <button
              type="button"
              onClick={handleSignOut}
              className="font-medium text-slate-700 hover:text-slate-900 flex items-center gap-1"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!profile) {
    if (appError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center px-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-center">
            <h1 className="text-lg font-semibold font-display text-slate-900">
              Could not open dashboard
            </h1>
            <p className="text-xs text-rose-600 leading-relaxed break-words">
              {appError}
            </p>
            <div className="flex items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setAppError(null);
                  if (user) {
                    setLoadingData(true);
                    resolveUserProfile(user)
                      .then((res) => {
                        setProfile(res.profile);
                        setPendingApproval(res.pendingApproval);
                        if (res.profile) {
                          setActiveViewRole(res.profile.role);
                          setSection(res.profile.role === 'student' ? 'student_home' : 'overview');
                          loadWorkspace(user.uid, res.profile);
                        } else {
                          setLoadingData(false);
                        }
                      })
                      .catch((err) => {
                        setLoadingData(false);
                        setAppError(err instanceof Error ? err.message : 'Could not verify your role.');
                      });
                  }
                }}
                className="h-9 px-4 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
              >
                Try again
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="h-9 px-4 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign out
              </button>
            </div>
          </div>
        </div>
      );
    }
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center gap-2 text-sm text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin" />
        Verifying account permissions...
      </div>
    );
  }

  const canEdit = profile.role === 'admin' && activeViewRole === 'admin';

  const looksLikeEmailPrefix = (val?: string | null) => {
    if (!val) return true;
    const trimmed = val.trim();
    if (!trimmed) return true;
    const emailPrefix = (profile.email || user.email || '').split('@')[0];
    return Boolean(emailPrefix && trimmed.toLowerCase() === emailPrefix.toLowerCase() && !trimmed.includes(' '));
  };

  const registeredFullName =
    myTeacherRegistration?.fullName?.trim() ||
    myRegistration?.fullName?.trim() ||
    '';

  const effectiveDisplayName =
    registeredFullName ||
    (!looksLikeEmailPrefix(profile.displayName) ? profile.displayName.trim() : '') ||
    (user.displayName && !looksLikeEmailPrefix(user.displayName) ? user.displayName.trim() : '') ||
    profile.displayName?.trim() ||
    user.displayName?.trim() ||
    'User';

  const effectivePhotoUrl =
    myRegistration?.facePhotoDataUrl ||
    profile.photoUrl ||
    user.photoURL ||
    undefined;

  const sidebarRoleLabel =
    profile.role === 'teacher' && myTeacherRegistration
      ? myTeacherRegistration.designation === 'hod'
        ? 'HOD'
        : 'Professor'
      : undefined;

  const isHodOrAdminUser =
    profile.role === 'admin' || myTeacherRegistration?.designation === 'hod';

  const headerTitle =
    section === 'overview'
      ? activeViewRole === 'teacher'
        ? 'Teacher Dashboard'
        : 'Admin Dashboard'
      : section === 'student_home'
        ? 'Student Dashboard'
        : section === 'scan'
          ? 'Face Scan Attendance'
          : section === 'students'
            ? 'Students'
            : section === 'teachers'
              ? 'Teachers'
              : section === 'users'
                ? 'Users & Roles'
                : 'Attendance Reports';

  return (
    <APIProvider apiKey={import.meta.env.VITE_GOOGLE_MAPS_API_KEY || ''}>
    <div className="min-h-screen h-screen flex flex-col bg-gradient-to-br from-slate-50 via-blue-50/45 to-emerald-50/35 text-slate-900 overflow-hidden">
      {mapsQuotaExceeded && (
        <div
          role="alert"
          className="sticky top-0 z-50 bg-amber-100 border-b border-amber-300 px-4 py-2 text-xs text-amber-950 flex flex-wrap items-center justify-center gap-2 shrink-0"
        >
          <span>
            Google Maps demo key quota reached or unavailable. Maps may be temporarily disabled.
          </span>
          <a
            href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold underline hover:text-amber-800"
          >
            Learn how to resolve
          </a>
        </div>
      )}
      <div className="flex flex-1 min-h-0 overflow-hidden">
      <Sidebar
        active={section}
        onSelect={setSection}
        user={user}
        displayName={effectiveDisplayName}
        photoUrl={effectivePhotoUrl}
        actualRole={profile.role}
        activeViewRole={activeViewRole}
        roleLabelOverride={sidebarRoleLabel}
        onSwitchViewRole={handleSwitchViewRole}
        showTeachersNav={isHodOrAdminUser}
        onOpenProfile={() => setProfileOpen(true)}
        onSignOut={handleSignOut}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <header className="h-16 px-4 sm:px-6 bg-white/85 backdrop-blur-sm border-b border-slate-200/80 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden w-9 h-9 rounded-md flex items-center justify-center text-slate-600 hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-lg font-semibold tracking-tight font-display text-slate-900 truncate whitespace-nowrap">
              {headerTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {canEdit && section !== 'scan' && (
              <button
                type="button"
                onClick={() => setSection('scan')}
                className="h-9 px-4 rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600 text-white text-xs font-medium hover:from-indigo-500 hover:to-blue-500 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 shadow-xs"
              >
                <ScanFace className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Start Face Scan</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              title="View and edit your profile"
              className="h-9 pl-1.5 pr-3 rounded-full border border-slate-200 bg-white hover:bg-slate-50 flex items-center gap-2 transition-colors max-w-[200px]"
            >
              {effectivePhotoUrl ? (
                <img
                  src={effectivePhotoUrl}
                  alt={effectiveDisplayName}
                  referrerPolicy="no-referrer"
                  className="w-6 h-6 rounded-full object-cover shrink-0 border border-slate-200"
                />
              ) : (
                <span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-[11px] font-semibold flex items-center justify-center shrink-0">
                  {effectiveDisplayName.charAt(0).toUpperCase()}
                </span>
              )}
              <span className="text-xs font-medium text-slate-800 truncate">
                {effectiveDisplayName}
              </span>
            </button>
          </div>
        </header>

        {appNotice && (
          <div className="px-6 py-2.5 bg-emerald-50 border-b border-emerald-200 text-xs text-emerald-800 flex items-center justify-between gap-4 shrink-0">
            <span className="truncate">{appNotice}</span>
            <button
              type="button"
              onClick={() => setAppNotice(null)}
              className="font-medium underline-offset-2 hover:underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {appError && (
          <div className="px-6 py-2.5 bg-rose-50 border-b border-rose-200 text-xs text-rose-700 flex items-center justify-between gap-4 shrink-0">
            <span className="truncate">{appError}</span>
            <button
              type="button"
              onClick={() => setAppError(null)}
              className="font-medium underline-offset-2 hover:underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        <main className="flex-1 overflow-y-auto thin-scroll">
          {loadingData ? (
            <div className="h-full flex items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading workspace...
            </div>
          ) : activeViewRole === 'student' || section === 'student_home' ? (
            profile.role === 'student' && myRegistration && myRegistration.status === 'pending' ? (
              <div className="max-w-lg mx-auto px-6 py-12">
                <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-5">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                      <Clock3 className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-lg font-semibold font-display text-slate-900">
                        Waiting for teacher confirmation
                      </h2>
                      <p className="text-xs text-slate-500">
                        Your registration and face photo have been sent to all registered teachers for confirmation.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
                    <img
                      src={myRegistration.facePhotoDataUrl}
                      alt={myRegistration.fullName}
                      className="w-16 h-16 rounded-xl object-cover border border-slate-200 shrink-0"
                    />
                    <div className="min-w-0 space-y-0.5 text-xs">
                      <div className="text-sm font-semibold text-slate-900 truncate">
                        {myRegistration.fullName}
                      </div>
                      <div className="font-mono text-slate-600">{myRegistration.usn}</div>
                      <div className="text-slate-600">
                        Year {myRegistration.year} · Sem {myRegistration.sem} · {myRegistration.phone}
                      </div>
                      <div className="text-slate-500 truncate">{myRegistration.email}</div>
                      {myRegistration.teacherEmail && (
                        <div className="text-teal-700 truncate">
                          Teacher: <span className="font-mono">{myRegistration.teacherEmail}</span>
                        </div>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Once your teacher confirms your identity in the Teacher Portal, you will be able to mark your daily attendance with face verification.
                  </p>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      disabled={refreshingStatus}
                      onClick={handleRefreshRegistrationStatus}
                      className="h-9 px-4 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-60 flex items-center gap-1.5"
                    >
                      <RefreshCw className={refreshingStatus ? 'w-3.5 h-3.5 animate-spin' : 'w-3.5 h-3.5'} />
                      {refreshingStatus ? 'Checking...' : 'Check status'}
                    </button>
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="h-9 px-3 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Sign out
                    </button>
                  </div>
                </div>
              </div>
            ) : profile.role === 'student' && myRegistration && myRegistration.status === 'rejected' ? (
              <div className="max-w-lg mx-auto px-6 py-8">
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <div className="space-y-1">
                    <h2 className="text-lg font-semibold font-display text-slate-900">
                      Update your registration
                    </h2>
                    <p className="text-xs text-slate-500">
                      Your teacher asked for a clearer registration. Update your details or retake your face photo below.
                    </p>
                  </div>
                  <StudentRegistrationForm
                    mode="resubmit"
                    initialEmail={myRegistration.email}
                    initialValues={{
                      fullName: myRegistration.fullName,
                      usn: myRegistration.usn,
                      year: myRegistration.year,
                      sem: myRegistration.sem,
                      phone: myRegistration.phone,
                      email: myRegistration.email,
                    }}
                    rejectionNote={myRegistration.rejectionNote}
                    rememberMe={true}
                    onSubmitRegistration={(data) => handleResubmitRegistration(data)}
                    error={appError}
                  />
                </div>
              </div>
            ) : (
              <StudentPortalView
                enrollments={studentEnrollments}
                records={studentRecords}
                classes={classes}
                registration={profile.role === 'student' ? myRegistration : null}
                liveSessions={profile.role === 'student' ? liveSessions : []}
                selfAttendance={profile.role === 'student' ? mySelfAttendance : []}
                semesterConfigs={profile.role === 'student' ? semesterConfigs : []}
                notificationLogs={profile.role === 'student' ? notificationLogs : []}
                attendancePolicy={profile.role === 'student' ? attendancePolicy : null}
                onSelfAttendanceMarked={(rec) =>
                  setMySelfAttendance((prev) => [rec, ...prev.filter((r) => r.id !== rec.id)])
                }
                isAdminPreview={profile.role === 'admin'}
                allStudents={students}
                allRegistrations={allRegistrations}
                studentEmail={profile.email || user.email || undefined}
              />
            )
          ) : section === 'users' && canEdit ? (
            <UsersRolesView adminUid={user.uid} />
          ) : section === 'overview' ? (
            activeViewRole === 'teacher' ? (
              <TeacherDashboard
                classes={classes}
                students={students}
                sessions={sessions}
                liveSessions={liveSessions}
                registrations={allRegistrations}
                selfAttendance={allSelfAttendance}
                semesterConfigs={semesterConfigs}
                timetables={timetables}
                allTeachers={allTeachers}
                notificationLogs={notificationLogs}
                attendancePolicy={attendancePolicy}
                teacherUid={user.uid}
                teacherName={myTeacherRegistration?.fullName || profile.displayName}
                teacherEmail={profile.email || user.email || undefined}
                teacherProfile={myTeacherRegistration}
                isAdminPreview={profile.role === 'admin'}
                onCreateLiveSession={handleCreateLiveSession}
                onCloseLiveSession={handleCloseLiveSession}
                onDeleteLiveSession={handleDeleteLiveSession}
                onSaveSemesterConfig={handleSaveSemesterConfig}
                onSaveTimetable={handleSaveTimetable}
                onDeleteTimetable={handleDeleteTimetable}
                onSyncTodayPeriods={handleSyncTodayPeriods}
                syncingToday={syncingToday}
                onRefreshTeachers={handleRefreshTeachers}
                onSaveAttendancePolicy={handleSaveAttendancePolicy}
                onNotificationsLogged={handleNotificationsLogged}
                onReviewRegistration={handleReviewRegistration}
                onNavigate={setSection}
              />
            ) : (
              <AdminDashboard
                classes={classes}
                students={students}
                sessions={sessions}
                registrationCount={allRegistrations.length}
                selfAttendanceCount={allSelfAttendance.length}
                clearingData={clearingData}
                onClearAllStudentData={handleClearAllStudentData}
                onNavigate={setSection}
                onSwitchViewRole={handleSwitchViewRole}
              />
            )
          ) : section === 'scan' && canEdit ? (
            <FaceScanView
              classes={classes}
              students={students}
              initialClassId={scanClassId}
              onSaveSession={handleSaveSession}
              onGoToStudents={() => setSection('students')}
              onSessionSaved={() => setSection('reports')}
            />
          ) : section === 'students' ? (
            <StudentsView
              registrations={allRegistrations}
              selfAttendance={allSelfAttendance}
              classes={classes}
              students={students}
              canEdit={canEdit}
              canReview={profile.role === 'teacher' || profile.role === 'admin'}
              onReviewRegistration={handleReviewRegistration}
              onDeleteStudent={handleDeleteStudent}
            />
          ) : section === 'teachers' && isHodOrAdminUser ? (
            <TeachersView
              teachers={allTeachers}
              timetables={timetables}
              liveSessions={liveSessions}
              refreshing={refreshingTeachers}
              onRefreshTeachers={handleRefreshTeachers}
            />
          ) : (
            <ReportsView
              classes={classes}
              sessions={sessions}
              onLoadRecords={handleLoadRecords}
            />
          )}
        </main>
      </div>
      </div>
      <ProfileModal
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        profile={profile}
        effectiveName={effectiveDisplayName}
        photoUrl={effectivePhotoUrl}
        teacherProfile={myTeacherRegistration}
        studentRegistration={myRegistration}
        onSave={handleSaveMyProfile}
      />
    </div>
    </APIProvider>
  );
}
