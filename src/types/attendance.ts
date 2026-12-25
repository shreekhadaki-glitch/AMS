export type UserRole = 'admin' | 'teacher' | 'student';

export type NavSection =
  | 'overview'
  | 'scan'
  | 'classes'
  | 'students'
  | 'teachers'
  | 'reports'
  | 'users'
  | 'student_home';

export type AttendanceStatus = 'present' | 'late' | 'absent' | 'excused';
export type SessionStatus = 'open' | 'completed';
export type SessionMethod = 'face_scan' | 'manual' | 'mixed';
export type VerificationType = 'face_auto' | 'manual';
export type ConfidenceLevel = 'high' | 'medium' | 'low' | 'none';

export interface UserProfile {
  uid: string;
  displayName: string;
  email?: string;
  photoUrl?: string;
  role: UserRole;
  linkedRollNumber?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RoleInvite {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  linkedRollNumber: string;
  invitedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ClassRoom {
  id: string;
  ownerId: string;
  teacherEmail?: string;
  name: string;
  code: string;
  room: string;
  schedule: string;
  studentCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Student {
  id: string;
  ownerId: string;
  teacherEmail?: string;
  classId: string;
  name: string;
  rollNumber: string;
  department: string;
  studentEmail?: string;
  facePhotoDataUrl: string;
  faceEnrolled: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AttendanceSession {
  id: string;
  ownerId: string;
  teacherEmail?: string;
  classId: string;
  className: string;
  date: string;
  method: SessionMethod;
  status: SessionStatus;
  presentCount: number;
  lateCount: number;
  absentCount: number;
  totalCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AttendanceRecord {
  id: string;
  ownerId: string;
  teacherEmail?: string;
  sessionId: string;
  classId: string;
  className?: string;
  sessionDate?: string;
  studentId: string;
  studentName: string;
  rollNumber: string;
  studentEmail?: string;
  status: AttendanceStatus;
  verification: VerificationType;
  confidence: ConfidenceLevel;
  markedAt?: unknown;
}

export interface DetectedFace {
  box: [number, number, number, number];
  matchedStudentId: string;
  studentName: string;
  rollNumber: string;
  confidence: 'high' | 'medium' | 'low';
  note: string;
}

export type StudentRegistrationStatus = 'pending' | 'confirmed' | 'rejected';

export type TeacherDesignation = 'hod' | 'professor';

export interface TeacherRegistration {
  uid: string;
  fullName: string;
  subject: string;
  subjectCode: string;
  designation: TeacherDesignation;
  email: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudentRegistration {
  uid: string;
  fullName: string;
  usn: string;
  year: 1 | 2 | 3 | 4;
  sem: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
  phone: string;
  email: string;
  teacherEmail?: string;
  facePhotoDataUrl: string;
  status: StudentRegistrationStatus;
  confirmedBy: string;
  confirmedByName: string;
  rejectionNote: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type LiveSessionStatus = 'active' | 'closed';

export interface LiveAttendanceSession {
  id: string;
  teacherUid: string;
  teacherEmail: string;
  teacherName: string;
  subject: string;
  subjectCode: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  startAt: unknown;
  endAt: unknown;
  startAtMs: number;
  endAtMs: number;
  centerLat: number;
  centerLng: number;
  radiusMeters: number;
  status: LiveSessionStatus;
  autoAssigned?: boolean;
  timetableId?: string;
  periodId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SelfAttendanceRecord {
  id: string;
  studentUid: string;
  teacherEmail?: string;
  sessionId?: string;
  sessionTitle?: string;
  subject?: string;
  subjectCode?: string;
  studentName: string;
  usn: string;
  year: number;
  sem: number;
  studentEmail: string;
  date: string;
  status: 'present' | 'absent';
  verification: 'face_match' | 'auto_absent';
  confidence: 'high' | 'medium' | 'none';
  studentLat?: number;
  studentLng?: number;
  distanceMeters?: number;
  note?: string;
  markedAt?: unknown;
}

export interface SemesterConfig {
  id: string;
  teacherUid: string;
  teacherEmail: string;
  subject: string;
  subjectCode: string;
  sem: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
  label: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type TimetableDay =
  | 'Monday'
  | 'Tuesday'
  | 'Wednesday'
  | 'Thursday'
  | 'Friday'
  | 'Saturday';

export const TIMETABLE_DAYS: TimetableDay[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export interface TimetablePeriod {
  id: string;
  day: TimetableDay;
  periodNumber: number;
  startTime: string; // HH:MM (24h)
  endTime: string;   // HH:MM (24h)
  subject: string;
  subjectCode: string;
  teacherNameInTable: string;
  room: string;
  assignedTeacherUid: string;
  assignedTeacherEmail: string;
  assignedTeacherName: string;
  isLab: boolean;
}

export interface SemesterTimetable {
  id: string;
  sem: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
  label: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  semesterConfigId: string;
  uploadedByUid: string;
  uploadedByEmail: string;
  uploadedByName: string;
  periods: TimetablePeriod[];
  assignedTeacherEmails: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MonthlyNotificationLog {
  id: string;
  teacherUid: string;
  teacherEmail: string;
  studentUid: string;
  studentEmail: string;
  studentName: string;
  usn: string;
  month: string; // YYYY-MM
  subject: string;
  subjectCode: string;
  presentCount: number;
  absentCount: number;
  totalCount: number;
  attendanceRate: number;
  sentByEmail: string;
  sentAt?: unknown;
}

export interface AttendancePolicy {
  id: string;
  teacherUid: string;
  teacherEmail: string;
  minAttendancePct: number; // e.g., 75
  alertBufferPct: number;   // e.g., 5 (warns between minPct and minPct + bufferPct)
  updatedAt?: unknown;
}

export interface FaceDetectResult {
  faceCount: number;
  clearQuality: boolean;
  singleFaceValid: boolean;
  box: [number, number, number, number] | null;
  message: string;
}

export interface FaceVerifyResult {
  faceDetected: boolean;
  matched: boolean;
  confidence: 'high' | 'medium' | 'low';
  box: [number, number, number, number] | null;
  reason: string;
  mismatchedFields?: string[];
}

export const SAMPLE_STUDENT_PORTRAITS = {
  aarav: '/src/assets/images/student_portrait_aarav_1798033687696.jpg',
  maya: '/src/assets/images/student_portrait_maya_1798033686293.jpg',
  lucas: '/src/assets/images/student_portrait_lucas_1798033687594.jpg',
  amara: '/src/assets/images/student_portrait_amara_1798033688826.jpg',
};

export const SIGN_IN_HERO_IMAGE = '/src/assets/images/signin_lecture_hall_1798033687135.jpg';

export const BLUEPRINT_LIMITS = {
  classNameMax: 100,
  classCodeMax: 24,
  roomMax: 60,
  scheduleMax: 80,
  studentNameMax: 100,
  rollNumberMax: 32,
  usnMax: 32,
  phoneMax: 20,
  departmentMax: 80,
  faceDataUrlMax: 32000,
  rejectionNoteMax: 200,
};
