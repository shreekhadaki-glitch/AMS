export interface MonthlyEmailPayload {
  to: string;
  studentName: string;
  usn: string;
  monthLabel: string; // e.g., "December 2026"
  subjectName: string;
  subjectCode: string;
  presentCount: number;
  absentCount: number;
  totalCount: number;
  attendanceRate: number;
  teacherName: string;
  semesterRangeLabel?: string;
  minAttendancePct?: number;
}

export interface LowAttendanceAlertPayload {
  to: string;
  studentName: string;
  usn: string;
  subjectName: string;
  subjectCode: string;
  presentCount: number;
  absentCount: number;
  totalCount: number;
  attendanceRate: number;
  minAttendancePct: number;
  alertBufferPct: number;
  severity: 'critical' | 'warning';
  adviceText: string;
  teacherName: string;
}

function stripHeaderCrLf(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function encodeBase64UrlUtf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function formatMonthLabel(yyyyMm: string): string {
  const [yStr, mStr] = yyyyMm.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) return yyyyMm;
  const dt = new Date(y, m - 1, 1);
  return dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

export function currentMonthYYYYMM(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export async function sendMonthlyAttendanceEmail(
  accessToken: string,
  payload: MonthlyEmailPayload
): Promise<void> {
  const safeTo = stripHeaderCrLf(payload.to);
  const subjectTitle = payload.subjectCode
    ? `${payload.subjectName} (${payload.subjectCode})`
    : payload.subjectName || 'Attendance';
  const emailSubject = stripHeaderCrLf(
    `Monthly Attendance Report - ${payload.monthLabel} | ${subjectTitle}`
  );

  const minPct = payload.minAttendancePct ?? 75;
  const statusLine =
    payload.totalCount === 0
      ? 'No sessions recorded during this month.'
      : payload.attendanceRate >= minPct
        ? `Status: Good standing (meets ${minPct}% minimum requirement).`
        : `Status: Attention needed (below ${minPct}% minimum attendance target).`;

  const lines = [
    `Hello ${payload.studentName},`,
    '',
    `Here is your monthly attendance summary for ${payload.monthLabel}:`,
    '',
    `USN: ${payload.usn}`,
    `Subject: ${subjectTitle}`,
    ...(payload.semesterRangeLabel ? [`Semester Dates: ${payload.semesterRangeLabel}`] : []),
    `Total Sessions: ${payload.totalCount}`,
    `Present: ${payload.presentCount}`,
    `Absent: ${payload.absentCount}`,
    `Attendance Percentage: ${payload.attendanceRate}%`,
    '',
    statusLine,
    '',
    `Sent by: ${payload.teacherName}`,
    'Presence Attendance Portal',
  ];

  const mimeMessage = [
    `To: ${safeTo}`,
    `Subject: =?UTF-8?B?${btoa(unescape(encodeURIComponent(emailSubject)))}?=`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    lines.join('\r\n'),
  ].join('\r\n');

  const raw = encodeBase64UrlUtf8(mimeMessage);

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  });

  if (!res.ok) {
    let detail = `Gmail API returned ${res.status}`;
    try {
      const errJson = (await res.json()) as { error?: { message?: string } };
      if (errJson.error?.message) {
        detail = errJson.error.message;
      }
    } catch {
      // ignore json parse error
    }
    const err = new Error(detail) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
}

export async function sendLowAttendanceAlertEmail(
  accessToken: string,
  payload: LowAttendanceAlertPayload
): Promise<void> {
  const safeTo = stripHeaderCrLf(payload.to);
  const subjectTitle = payload.subjectCode
    ? `${payload.subjectName} (${payload.subjectCode})`
    : payload.subjectName || 'Attendance';
  const emailSubject = stripHeaderCrLf(
    payload.severity === 'critical'
      ? `Urgent: Attendance Below ${payload.minAttendancePct}% Minimum | ${subjectTitle}`
      : `Heads Up: Attendance Close to ${payload.minAttendancePct}% Minimum | ${subjectTitle}`
  );

  const lines = [
    `Hello ${payload.studentName},`,
    '',
    payload.severity === 'critical'
      ? `Your attendance in ${subjectTitle} has dropped BELOW the minimum requirement of ${payload.minAttendancePct}%.`
      : `Your attendance in ${subjectTitle} is CLOSE to the minimum requirement of ${payload.minAttendancePct}% (warning zone up to ${payload.minAttendancePct + payload.alertBufferPct}%).`,
    '',
    `USN: ${payload.usn}`,
    `Current Attendance: ${payload.attendanceRate}% (${payload.presentCount} present, ${payload.absentCount} absent out of ${payload.totalCount} sessions)`,
    `Minimum Required: ${payload.minAttendancePct}%`,
    '',
    payload.adviceText,
    '',
    `Sent by: ${payload.teacherName}`,
    'Presence Attendance Portal',
  ];

  const mimeMessage = [
    `To: ${safeTo}`,
    `Subject: =?UTF-8?B?${btoa(unescape(encodeURIComponent(emailSubject)))}?=`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    lines.join('\r\n'),
  ].join('\r\n');

  const raw = encodeBase64UrlUtf8(mimeMessage);

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  });

  if (!res.ok) {
    let detail = `Gmail API returned ${res.status}`;
    try {
      const errJson = (await res.json()) as { error?: { message?: string } };
      if (errJson.error?.message) {
        detail = errJson.error.message;
      }
    } catch {
      // ignore json parse error
    }
    const err = new Error(detail) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
}
