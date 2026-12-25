import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const app = express();
app.use(express.json({ limit: '16mb' }));

let cachedGeminiClient: GoogleGenAI | null = null;
let cachedGeminiKey = '';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  if (!cachedGeminiClient || cachedGeminiKey !== apiKey) {
    cachedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedGeminiKey = apiKey;
  }
  return cachedGeminiClient;
}

const FAST_CHECK_MODEL = 'gemini-3.5-flash-lite';
const GROUP_MATCH_MODEL = 'gemini-helium';

interface EnrolledStudentPayload {
  id: string;
  name: string;
  rollNumber: string;
  photoBase64: string;
  photoMimeType?: string;
}

const VALID_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function sanitizeMime(mime?: string): string {
  if (mime && VALID_MIME_TYPES.has(mime.toLowerCase())) {
    return mime.toLowerCase();
  }
  return 'image/jpeg';
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/Presence_Micro_Project_Report.docx', (_req, res) => {
  const candidates = [
    path.resolve(process.cwd(), 'public', 'Presence_Micro_Project_Report.docx'),
    path.resolve(process.cwd(), 'dist', 'Presence_Micro_Project_Report.docx'),
  ];
  const filePath = candidates.find((p) => fs.existsSync(p));
  if (!filePath) {
    res.status(404).json({ error: 'Report file not found.' });
    return;
  }
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  );
  res.setHeader(
    'Content-Disposition',
    'attachment; filename="Presence_Micro_Project_Report.docx"'
  );
  res.sendFile(filePath);
});

app.post('/api/recognize-faces', async (req, res) => {
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Face recognition service is not configured. Check GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }

  const body = req.body as {
    imageBase64?: unknown;
    mimeType?: unknown;
    students?: unknown;
  };

  if (typeof body?.imageBase64 !== 'string' || body.imageBase64.length < 32) {
    res.status(400).json({ error: 'A valid target image is required for face detection.' });
    return;
  }

  if (body.imageBase64.length > 8_000_000) {
    res.status(413).json({ error: 'Target image is too large. Please capture or upload a smaller image.' });
    return;
  }

  const rawStudents = Array.isArray(body.students) ? body.students : [];
  const students: EnrolledStudentPayload[] = rawStudents
    .filter(
      (s): s is EnrolledStudentPayload =>
        !!s &&
        typeof (s as EnrolledStudentPayload).id === 'string' &&
        typeof (s as EnrolledStudentPayload).name === 'string' &&
        typeof (s as EnrolledStudentPayload).rollNumber === 'string' &&
        typeof (s as EnrolledStudentPayload).photoBase64 === 'string' &&
        (s as EnrolledStudentPayload).photoBase64.length > 32 &&
        (s as EnrolledStudentPayload).photoBase64.length < 60_000
    )
    .slice(0, 24);

  if (students.length === 0) {
    res.status(400).json({
      error: 'No enrolled student face photos found in this class. Enroll at least one student first.',
    });
    return;
  }

  const targetMime = sanitizeMime(typeof body.mimeType === 'string' ? body.mimeType : undefined);

  const inputBlocks: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; mime_type: string; data: string }
  > = [
    {
      type: 'text',
      text: 'TARGET_FRAME: Detect every clearly visible human face in this image and return normalized bounding boxes [ymin, xmin, ymax, xmax] scaled from 0 to 1000.',
    },
    {
      type: 'image',
      mime_type: targetMime,
      data: body.imageBase64,
    },
    {
      type: 'text',
      text: `REFERENCE_ROSTER: Compare each detected face in TARGET_FRAME against the following ${students.length} enrolled students. Match a face ONLY when facial structure clearly corresponds to the reference photo; otherwise set matchedStudentId to "unmatched" and confidence to "low".`,
    },
  ];

  for (const student of students) {
    inputBlocks.push({
      type: 'text',
      text: `STUDENT id="${student.id}" name="${student.name}" roll="${student.rollNumber}"`,
    });
    inputBlocks.push({
      type: 'image',
      mime_type: sanitizeMime(student.photoMimeType),
      data: student.photoBase64,
    });
  }

  try {
    const interaction = await ai.interactions.create({
      model: GROUP_MATCH_MODEL,
      input: inputBlocks,
      system_instruction:
        'You are a careful classroom attendance face-detection and visual verification engine. ' +
        'For TARGET_FRAME, detect every real human face present. Estimate tight bounding boxes [ymin, xmin, ymax, xmax] as integers between 0 and 1000. ' +
        'Match each detected face only to the exact STUDENT id from REFERENCE_ROSTER whose facial features match. ' +
        'Never invent student IDs. If a face does not clearly match any enrolled student, return matchedStudentId: "unmatched". ' +
        'If no human faces are visible in TARGET_FRAME, return an empty faces array.',
      generation_config: {
        thinking_level: 'minimal',
      },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            faces: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  box: {
                    type: 'array',
                    items: { type: 'integer' },
                    description: 'Normalized [ymin, xmin, ymax, xmax] coordinates between 0 and 1000.',
                  },
                  matchedStudentId: {
                    type: 'string',
                    description: 'Exact student id from REFERENCE_ROSTER or "unmatched".',
                  },
                  confidence: {
                    type: 'string',
                    enum: ['high', 'medium', 'low'],
                  },
                  note: {
                    type: 'string',
                    description: 'Brief visual matching note (max 12 words).',
                  },
                },
                required: ['box', 'matchedStudentId', 'confidence', 'note'],
              },
            },
          },
          required: ['faces'],
        },
      },
    });

    const rawText = interaction.output_text?.trim() || '{"faces":[]}';
    let parsed: { faces?: Array<{ box?: number[]; matchedStudentId?: string; confidence?: string; note?: string }> } = {
      faces: [],
    };
    try {
      parsed = JSON.parse(rawText);
    } catch {
      res.status(502).json({ error: 'Unable to parse face detection response. Please try again.' });
      return;
    }

    const allowedIds = new Set(students.map((s) => s.id));
    const studentMap = new Map(students.map((s) => [s.id, s]));

    const faces = (Array.isArray(parsed.faces) ? parsed.faces : []).map((face) => {
      const box = Array.isArray(face.box) && face.box.length === 4
        ? face.box.map((n) => Math.max(0, Math.min(1000, Math.round(Number(n) || 0))))
        : [120, 220, 880, 780];
      const matchedId =
        typeof face.matchedStudentId === 'string' && allowedIds.has(face.matchedStudentId)
          ? face.matchedStudentId
          : 'unmatched';
      const student = matchedId !== 'unmatched' ? studentMap.get(matchedId) : undefined;
      const confidence =
        face.confidence === 'high' || face.confidence === 'medium' || face.confidence === 'low'
          ? face.confidence
          : 'low';

      return {
        box,
        matchedStudentId: matchedId,
        studentName: student?.name ?? 'Unrecognized face',
        rollNumber: student?.rollNumber ?? '',
        confidence,
        note: typeof face.note === 'string' ? face.note.slice(0, 120) : '',
      };
    });

    res.json({
      faces,
      analyzedEnrolledCount: students.length,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Face detection request failed.';
    const lower = message.toLowerCase();
    if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
      res.status(403).json({
        error: 'Gemini API key issue detected. Please verify GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }
    if (lower.includes('resource_exhausted') || lower.includes('429')) {
      res.status(429).json({
        error: 'Rate limit reached for face detection. Please wait a moment and try again.',
      });
      return;
    }
    res.status(502).json({ error: message });
  }
});

app.post('/api/detect-face', async (req, res) => {
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Face detection service is not configured. Check GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }

  const body = req.body as {
    imageBase64?: unknown;
    mimeType?: unknown;
  };

  if (typeof body?.imageBase64 !== 'string' || body.imageBase64.length < 32) {
    res.status(400).json({ error: 'Please capture or upload a clear face photo.' });
    return;
  }

  if (body.imageBase64.length > 8_000_000) {
    res.status(413).json({ error: 'Image is too large. Please try a smaller photo.' });
    return;
  }

  const mimeType = sanitizeMime(typeof body.mimeType === 'string' ? body.mimeType : undefined);

  try {
    const interaction = await ai.interactions.create({
      model: FAST_CHECK_MODEL,
      input: [
        {
          type: 'text',
          text: 'Count real human faces in this registration portrait and return [ymin, xmin, ymax, xmax] (0-1000) for the main face.',
        },
        {
          type: 'image',
          mime_type: mimeType,
          data: body.imageBase64,
        },
      ],
      system_instruction:
        'Strict registration face validator. Count only clear real human faces (ignore cartoons, empty rooms, obscured silhouettes). ' +
        'Set clearQuality true only when exactly one face is clearly visible, front-facing or slightly angled, and well-lit.',
      generation_config: {
        thinking_level: 'minimal',
      },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            faceCount: { type: 'integer' },
            clearQuality: { type: 'boolean' },
            box: {
              type: 'array',
              items: { type: 'integer' },
              description: 'Normalized [ymin, xmin, ymax, xmax] between 0 and 1000 for the main face, or empty array.',
            },
            message: {
              type: 'string',
              description: 'Short user-friendly feedback (max 16 words).',
            },
          },
          required: ['faceCount', 'clearQuality', 'box', 'message'],
        },
      },
    });

    const rawText = interaction.output_text?.trim() || '{}';
    let parsed: {
      faceCount?: number;
      clearQuality?: boolean;
      box?: number[];
      message?: string;
    };
    try {
      parsed = JSON.parse(rawText);
    } catch {
      res.status(502).json({ error: 'Unable to read face detection result. Please try again.' });
      return;
    }

    const faceCount = Math.max(0, Math.round(Number(parsed.faceCount) || 0));
    const clearQuality = Boolean(parsed.clearQuality);
    const singleFaceValid = faceCount === 1 && clearQuality;
    const box =
      Array.isArray(parsed.box) && parsed.box.length === 4
        ? parsed.box.map((n) => Math.max(0, Math.min(1000, Math.round(Number(n) || 0))))
        : null;

    let message = typeof parsed.message === 'string' ? parsed.message.slice(0, 140) : '';
    if (!message) {
      message =
        faceCount === 0
          ? 'No clear face detected. Please face the camera in good lighting.'
          : faceCount > 1
            ? 'Multiple faces detected. Only one student should be in the frame.'
            : singleFaceValid
              ? 'Face detected clearly and ready to save.'
              : 'Face is unclear or poorly lit. Please retake your photo.';
    }

    res.json({
      faceCount,
      clearQuality,
      singleFaceValid,
      box,
      message,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Face detection failed.';
    res.status(502).json({ error: message });
  }
});

app.post('/api/verify-student-face', async (req, res) => {
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Face verification service is not configured. Check GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }

  const body = req.body as {
    liveImageBase64?: unknown;
    liveMimeType?: unknown;
    referenceImageBase64?: unknown;
    referenceMimeType?: unknown;
    studentName?: unknown;
    usn?: unknown;
  };

  if (
    typeof body?.liveImageBase64 !== 'string' ||
    body.liveImageBase64.length < 32 ||
    typeof body?.referenceImageBase64 !== 'string' ||
    body.referenceImageBase64.length < 32
  ) {
    res.status(400).json({ error: 'Both a live camera image and registered reference portrait are required.' });
    return;
  }

  if (body.liveImageBase64.length > 8_000_000 || body.referenceImageBase64.length > 100_000) {
    res.status(413).json({ error: 'One of the images exceeds the allowed size limit.' });
    return;
  }

  const liveMime = sanitizeMime(typeof body.liveMimeType === 'string' ? body.liveMimeType : undefined);
  const refMime = sanitizeMime(typeof body.referenceMimeType === 'string' ? body.referenceMimeType : undefined);
  const safeName = typeof body.studentName === 'string' ? body.studentName.slice(0, 100) : 'Student';
  const safeUsn = typeof body.usn === 'string' ? body.usn.slice(0, 32) : '';

  try {
    const interaction = await ai.interactions.create({
      model: FAST_CHECK_MODEL,
      input: [
        {
          type: 'text',
          text: `REFERENCE (${safeName}${safeUsn ? `, ${safeUsn}` : ''}):`,
        },
        {
          type: 'image',
          mime_type: refMime,
          data: body.referenceImageBase64,
        },
        {
          type: 'text',
          text: 'LIVE_FRAME: Is this the exact same person as REFERENCE? Compare eyes, nose, jawline, mouth, and proportions strictly.',
        },
        {
          type: 'image',
          mime_type: liveMime,
          data: body.liveImageBase64,
        },
      ],
      system_instruction:
        'Strict 1:1 face verification engine. Return matched: true with confidence "high" or "medium" only if clearly the same person. ' +
        'If different person, no clear face, multiple faces, or heavily obscured: matched false, confidence "low", short reason (max 16 words), ' +
        'and mismatchedFields using plain-English phrases like "No face detected", "Multiple faces", "Eyes & eyebrows", "Nose shape", "Jawline", or "Poor lighting" (never camelCase keys). Leave mismatchedFields empty when matched is true.',
      generation_config: {
        thinking_level: 'minimal',
      },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            faceDetected: { type: 'boolean' },
            matched: { type: 'boolean' },
            confidence: {
              type: 'string',
              enum: ['high', 'medium', 'low'],
            },
            reason: {
              type: 'string',
              description: 'Short plain-English verdict (max 16 words).',
            },
            mismatchedFields: {
              type: 'array',
              items: { type: 'string' },
              description: 'Specific mismatched features or capture issues; empty if matched.',
            },
          },
          required: ['faceDetected', 'matched', 'confidence', 'reason', 'mismatchedFields'],
        },
      },
    });

    const rawText = interaction.output_text?.trim() || '{}';
    let parsed: {
      faceDetected?: boolean;
      matched?: boolean;
      confidence?: string;
      box?: number[];
      reason?: string;
      mismatchedFields?: unknown[];
    };
    try {
      parsed = JSON.parse(rawText);
    } catch {
      res.status(502).json({ error: 'Unable to parse verification result. Please try again.' });
      return;
    }

    const faceDetected = Boolean(parsed.faceDetected);
    const confidence =
      parsed.confidence === 'high' || parsed.confidence === 'medium' || parsed.confidence === 'low'
        ? parsed.confidence
        : 'low';
    const matched =
      faceDetected &&
      Boolean(parsed.matched) &&
      (confidence === 'high' || confidence === 'medium');
    const box =
      Array.isArray(parsed.box) && parsed.box.length === 4
        ? parsed.box.map((n) => Math.max(0, Math.min(1000, Math.round(Number(n) || 0))))
        : null;
    const mismatchedFields = matched
      ? []
      : Array.isArray(parsed.mismatchedFields)
        ? parsed.mismatchedFields
            .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
            .map((item) => item.trim().slice(0, 60))
            .slice(0, 6)
        : [];
    const reason =
      typeof parsed.reason === 'string' && parsed.reason.trim()
        ? parsed.reason.trim().slice(0, 180)
        : matched
          ? 'Your face and registered details match.'
          : 'Face does not match your registered portrait.';

    res.json({
      faceDetected,
      matched,
      confidence,
      box,
      reason,
      mismatchedFields:
        !matched && mismatchedFields.length === 0
          ? [faceDetected ? 'Facial features do not match registered photo' : 'No clear face detected in camera frame']
          : mismatchedFields,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Face verification failed.';
    res.status(502).json({ error: message });
  }
});

interface RegisteredTeacherPayload {
  uid: string;
  fullName: string;
  email: string;
  subject: string;
  subjectCode: string;
  designation?: string;
}

const VALID_TIMETABLE_DAYS = new Set([
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
]);

function normalizeDayName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().toLowerCase();
  if (cleaned.startsWith('mon')) return 'Monday';
  if (cleaned.startsWith('tue')) return 'Tuesday';
  if (cleaned.startsWith('wed')) return 'Wednesday';
  if (cleaned.startsWith('thu')) return 'Thursday';
  if (cleaned.startsWith('fri')) return 'Friday';
  if (cleaned.startsWith('sat')) return 'Saturday';
  return '';
}

function normalizeTimeHHMM(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const text = raw.trim().toUpperCase().replace(/\./g, ':');
  const match = text.match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/);
  if (!match) return '';
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const meridiem = match[3];
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || minutes < 0 || minutes > 59) {
    return '';
  }
  if (meridiem === 'PM' && hours < 12) hours += 12;
  if (meridiem === 'AM' && hours === 12) hours = 0;
  // Assume college hours 01:00–06:59 without AM/PM are afternoon (13:00–18:59)
  if (!meridiem && hours >= 1 && hours <= 6) hours += 12;
  if (hours < 0 || hours > 23) return '';
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

app.post('/api/analyze-timetable', async (req, res) => {
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Timetable analysis service is not configured. Check GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }

  const body = req.body as {
    imageBase64?: unknown;
    mimeType?: unknown;
    semester?: unknown;
    teachers?: unknown;
  };

  if (typeof body?.imageBase64 !== 'string' || body.imageBase64.length < 32) {
    res.status(400).json({ error: 'Please upload or capture a clear timetable photo first.' });
    return;
  }

  if (body.imageBase64.length > 10_000_000) {
    res.status(413).json({ error: 'Timetable image is too large. Please use a smaller photo.' });
    return;
  }

  const mimeType = sanitizeMime(typeof body.mimeType === 'string' ? body.mimeType : undefined);
  const semesterNum = Number(body.semester);
  const safeSemester =
    Number.isFinite(semesterNum) && semesterNum >= 1 && semesterNum <= 8
      ? Math.round(semesterNum)
      : 0;

  const rawTeachers = Array.isArray(body.teachers) ? body.teachers : [];
  const teachers: RegisteredTeacherPayload[] = rawTeachers
    .filter(
      (t): t is RegisteredTeacherPayload =>
        !!t &&
        typeof (t as RegisteredTeacherPayload).uid === 'string' &&
        typeof (t as RegisteredTeacherPayload).fullName === 'string' &&
        typeof (t as RegisteredTeacherPayload).email === 'string'
    )
    .slice(0, 100)
    .map((t) => ({
      uid: t.uid.trim().slice(0, 128),
      fullName: t.fullName.trim().slice(0, 100),
      email: t.email.trim().toLowerCase().slice(0, 128),
      subject: typeof t.subject === 'string' ? t.subject.trim().slice(0, 100) : '',
      subjectCode: typeof t.subjectCode === 'string' ? t.subjectCode.trim().toUpperCase().slice(0, 24) : '',
      designation: t.designation === 'hod' ? 'hod' : 'professor',
    }));

  const rosterText =
    teachers.length > 0
      ? teachers
          .map((t, idx) => `${idx}: ${t.fullName} | ${t.subject} | ${t.subjectCode}`)
          .join('\n')
      : '(none)';

  try {
    const interaction = await ai.interactions.create({
      model: FAST_CHECK_MODEL,
      input: [
        {
          type: 'text',
          text:
            `Extract every teaching period from this timetable photo${safeSemester ? ` (Semester ${safeSemester})` : ''}. ` +
            'Skip lunch/tea breaks and empty cells. Combine consecutive lab slots for the same subject into one period with combined start/end times. ' +
            'Use 24-hour HH:MM format. Days: Monday–Saturday. ' +
            'Set teacherIdx to the matching index from TEACHERS below (by name, initials, subject, or subject code), or -1 if unmatched.\n' +
            `TEACHERS:\n${rosterText}`,
        },
        {
          type: 'image',
          mime_type: mimeType,
          data: body.imageBase64,
        },
      ],
      system_instruction:
        'Fast timetable OCR parser. Read every row/column and legend carefully. Return valid JSON only.',
      generation_config: {
        thinking_level: 'minimal',
      },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            semesterLabel: { type: 'string' },
            periods: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  day: {
                    type: 'string',
                    enum: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
                  },
                  startTime: { type: 'string' },
                  endTime: { type: 'string' },
                  subject: { type: 'string' },
                  subjectCode: { type: 'string' },
                  teacherNameInTable: { type: 'string' },
                  room: { type: 'string' },
                  teacherIdx: { type: 'integer' },
                  isLab: { type: 'boolean' },
                },
                required: [
                  'day',
                  'startTime',
                  'endTime',
                  'subject',
                  'subjectCode',
                  'teacherNameInTable',
                  'room',
                  'teacherIdx',
                  'isLab',
                ],
              },
            },
          },
          required: ['semesterLabel', 'periods'],
        },
      },
    });

    const rawText = interaction.output_text?.trim() || '{"semesterLabel":"","periods":[]}';
    let parsed: {
      semesterLabel?: unknown;
      periods?: Array<Record<string, unknown>>;
    };
    try {
      parsed = JSON.parse(rawText);
    } catch {
      res.status(502).json({ error: 'Could not read timetable structure from the image. Try a clearer photo.' });
      return;
    }

    const stripHonorifics = (name: string) =>
      name
        .replace(/\b(dr|mr|mrs|ms|prof)\.?\s+/gi, '')
        .replace(/\s+/g, ' ')
        .trim();

    const getInitials = (name: string) =>
      stripHonorifics(name)
        .split(/\s+/)
        .map((w) => w.charAt(0).toUpperCase())
        .join('');

    const normalizeInitials = (raw: string) =>
      raw.toUpperCase().replace(/[^A-Z]/g, '');

    const resolveTeacher = (teacherIdxRaw: unknown, rawName: string, subject: string, subjectCode: string) => {
      const idxNum = Number(teacherIdxRaw);
      if (Number.isInteger(idxNum) && idxNum >= 0 && idxNum < teachers.length) {
        return teachers[idxNum];
      }
      const codeNorm = subjectCode.trim().toUpperCase();
      if (codeNorm) {
        const byCode = teachers.find((t) => t.subjectCode && t.subjectCode === codeNorm);
        if (byCode) return byCode;
      }
      const subjNorm = subject.trim().toLowerCase();
      if (subjNorm.length >= 4) {
        const bySubj = teachers.find(
          (t) =>
            t.subject &&
            (t.subject.toLowerCase() === subjNorm ||
              t.subject.toLowerCase().includes(subjNorm) ||
              subjNorm.includes(t.subject.toLowerCase()))
        );
        if (bySubj) return bySubj;
      }
      const nameNorm = stripHonorifics(rawName).toLowerCase();
      if (nameNorm.length >= 2) {
        const byExactOrSub = teachers.find((t) => {
          const full = stripHonorifics(t.fullName).toLowerCase();
          return full === nameNorm || full.includes(nameNorm) || nameNorm.includes(full);
        });
        if (byExactOrSub) return byExactOrSub;

        const nameInit = normalizeInitials(rawName);
        if (nameInit.length >= 2 && nameInit.length <= 4 && !/\s{2,}/.test(rawName)) {
          const initMatches = teachers.filter(
            (t) => getInitials(t.fullName) === nameInit
          );
          if (initMatches.length === 1) return initMatches[0];
        }

        const tokens = nameNorm.split(/[^a-z]+/).filter((w) => w.length >= 3);
        for (const tok of tokens) {
          const tokenMatches = teachers.filter((t) =>
            stripHonorifics(t.fullName)
              .toLowerCase()
              .split(/[^a-z]+/)
              .includes(tok)
          );
          if (tokenMatches.length === 1) return tokenMatches[0];
        }
      }
      return null;
    };

    const dayOrder: Record<string, number> = {
      Monday: 1,
      Tuesday: 2,
      Wednesday: 3,
      Thursday: 4,
      Friday: 5,
      Saturday: 6,
    };

    const periodCountByDay: Record<string, number> = {};
    const rawPeriods = Array.isArray(parsed.periods) ? parsed.periods : [];
    const periods = rawPeriods
      .map((item, idx) => {
        const day = normalizeDayName(item.day);
        if (!day || !VALID_TIMETABLE_DAYS.has(day)) return null;
        const subject = typeof item.subject === 'string' ? item.subject.trim().slice(0, 100) : '';
        if (!subject) return null;
        const subjectCode =
          typeof item.subjectCode === 'string'
            ? item.subjectCode.trim().toUpperCase().slice(0, 24)
            : '';
        const startTime = normalizeTimeHHMM(item.startTime) || '09:00';
        const endTime = normalizeTimeHHMM(item.endTime) || '10:00';
        const teacherNameInTable =
          typeof item.teacherNameInTable === 'string'
            ? item.teacherNameInTable.trim().slice(0, 80)
            : '';
        const room = typeof item.room === 'string' ? item.room.trim().slice(0, 40) : '';
        periodCountByDay[day] = (periodCountByDay[day] || 0) + 1;
        const periodNumber = Math.min(12, periodCountByDay[day]);
        const isLab = Boolean(item.isLab) || /\blab\b/i.test(subject);

        const matched = resolveTeacher(
          item.teacherIdx,
          teacherNameInTable,
          subject,
          subjectCode
        );

        return {
          id: `p_${day.slice(0, 3).toLowerCase()}_${periodNumber}_${idx}`,
          day,
          periodNumber,
          startTime,
          endTime,
          subject,
          subjectCode,
          teacherNameInTable,
          room,
          assignedTeacherUid: matched?.uid || '',
          assignedTeacherEmail: matched?.email || '',
          assignedTeacherName: matched?.fullName || '',
          isLab,
        };
      })
      .filter((p): p is NonNullable<typeof p> => p !== null)
      .slice(0, 120)
      .sort((a, b) => (dayOrder[a.day] || 9) - (dayOrder[b.day] || 9) || a.startTime.localeCompare(b.startTime) || a.periodNumber - b.periodNumber);

    const semesterLabel =
      typeof parsed.semesterLabel === 'string' ? parsed.semesterLabel.trim().slice(0, 80) : '';

    res.json({
      semesterLabel,
      periods,
      matchedCount: periods.filter((p) => Boolean(p.assignedTeacherEmail)).length,
      unmatchedCount: periods.filter((p) => !p.assignedTeacherEmail).length,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Timetable analysis failed.';
    const lower = message.toLowerCase();
    if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
      res.status(403).json({
        error: 'Gemini API key issue detected. Please verify GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }
    if (lower.includes('resource_exhausted') || lower.includes('429')) {
      res.status(429).json({
        error: 'Rate limit reached while analyzing timetable. Please wait a moment and try again.',
      });
      return;
    }
    res.status(502).json({ error: message });
  }
});

async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Attendance platform server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
