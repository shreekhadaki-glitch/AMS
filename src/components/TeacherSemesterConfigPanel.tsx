import { useState } from 'react';
import { CalendarRange, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { SemesterConfig, TeacherRegistration } from '../types/attendance';
import type { SemesterConfigInput } from '../lib/dbService';
import { formatShortDate } from '../lib/imageUtils';
import { calculateSemesterDeduction, formatPct } from '../lib/thresholdUtils';

interface TeacherSemesterConfigPanelProps {
  teacherUid: string;
  teacherEmail: string;
  teacherProfile?: TeacherRegistration | null;
  semesterConfigs: SemesterConfig[];
  canEdit?: boolean;
  onSaveSemesterConfig: (input: SemesterConfigInput) => Promise<SemesterConfig | void>;
  onDeleteSemesterConfig: (configId: string) => Promise<void>;
}

const SEMESTERS: Array<1 | 2 | 3 | 4 | 5 | 6 | 7 | 8> = [1, 2, 3, 4, 5, 6, 7, 8];

export function TeacherSemesterConfigPanel({
  teacherUid,
  teacherEmail,
  teacherProfile,
  semesterConfigs,
  canEdit = true,
  onSaveSemesterConfig,
  onDeleteSemesterConfig,
}: TeacherSemesterConfigPanelProps) {
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [sem, setSem] = useState<1 | 2 | 3 | 4 | 5 | 6 | 7 | 8>(1);
  const [label, setLabel] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [subject, setSubject] = useState(teacherProfile?.subject || '');
  const [subjectCode, setSubjectCode] = useState(teacherProfile?.subjectCode || '');
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const resetForm = () => {
    setEditingId(undefined);
    setSem(1);
    setLabel('');
    setStartDate('');
    setEndDate('');
    setSubject(teacherProfile?.subject || '');
    setSubjectCode(teacherProfile?.subjectCode || '');
    setError(null);
  };

  const handleOpenEdit = (cfg: SemesterConfig) => {
    setEditingId(cfg.id);
    setSem(cfg.sem);
    setLabel(cfg.label);
    setStartDate(cfg.startDate);
    setEndDate(cfg.endDate);
    setSubject(cfg.subject);
    setSubjectCode(cfg.subjectCode);
    setError(null);
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!startDate || !endDate) {
      setError('Select both start date and end date for the semester.');
      return;
    }
    if (endDate <= startDate) {
      setError('Semester end date must be after the start date.');
      return;
    }
    if (!teacherEmail) {
      setError('Teacher email is required to save semester dates.');
      return;
    }

    setSaving(true);
    try {
      await onSaveSemesterConfig({
        id: editingId,
        teacherUid,
        teacherEmail,
        subject: subject.trim() || teacherProfile?.subject || 'General',
        subjectCode: (subjectCode.trim() || teacherProfile?.subjectCode || 'SUB').toUpperCase(),
        sem,
        label: label.trim() || `Semester ${sem}`,
        startDate,
        endDate,
      });
      resetForm();
      setShowForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save semester dates.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      await onDeleteSemesterConfig(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete semester.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
      <div className="px-5 py-4 bg-gradient-to-r from-indigo-50 to-sky-50/70 border-b border-indigo-200/60 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <CalendarRange className="w-4 h-4 text-indigo-700" />
            <h2 className="text-sm font-semibold text-indigo-950">
              Semester dates ({semesterConfigs.length})
            </h2>
          </div>
          <p className="text-xs text-indigo-800/80">
            Define start and end dates for each semester so students see accurate semester-wise &amp; subject-wise reports.
          </p>
        </div>
        {canEdit ? (
          <button
            type="button"
            onClick={() => {
              if (showForm) {
                resetForm();
                setShowForm(false);
              } else {
                resetForm();
                setShowForm(true);
              }
            }}
            className="h-9 px-3.5 rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600 text-white text-xs font-semibold hover:from-indigo-500 hover:to-blue-500 flex items-center gap-1.5"
          >
            {showForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            {showForm ? 'Cancel' : 'Add semester dates'}
          </button>
        ) : (
          <span className="text-xs font-medium text-indigo-800/80 bg-white/80 border border-indigo-200 px-3 py-1 rounded-lg">
            Managed by HOD
          </span>
        )}
      </div>

      {canEdit && showForm && (
        <form onSubmit={handleSubmit} className="p-5 border-b border-slate-200 bg-slate-50/60 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="space-y-1 text-xs">
              <span className="font-medium text-slate-700">Semester</span>
              <select
                value={sem}
                onChange={(e) => setSem(Number(e.target.value) as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8)}
                className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 text-xs outline-none focus:border-indigo-500"
              >
                {SEMESTERS.map((s) => (
                  <option key={s} value={s}>
                    Semester {s}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-medium text-slate-700">Label (optional)</span>
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder={`Semester ${sem} (2026–27)`}
                maxLength={80}
                className="w-full h-9 px-3 rounded-lg bg-white border border-slate-200 text-xs outline-none focus:border-indigo-500"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-medium text-slate-700">Start date</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                required
                className="w-full h-9 px-3 rounded-lg bg-white border border-slate-200 text-xs font-mono outline-none focus:border-indigo-500"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-medium text-slate-700">End date</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                required
                className="w-full h-9 px-3 rounded-lg bg-white border border-slate-200 text-xs font-mono outline-none focus:border-indigo-500"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1 text-xs">
              <span className="font-medium text-slate-700">Subject name</span>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g., Data Structures"
                maxLength={100}
                className="w-full h-9 px-3 rounded-lg bg-white border border-slate-200 text-xs outline-none focus:border-indigo-500"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-medium text-slate-700">Subject code</span>
              <input
                type="text"
                value={subjectCode}
                onChange={(e) => setSubjectCode(e.target.value)}
                placeholder="e.g., CS301"
                maxLength={24}
                className="w-full h-9 px-3 rounded-lg bg-white border border-slate-200 text-xs font-mono uppercase outline-none focus:border-indigo-500"
              />
            </label>
          </div>

          {startDate && endDate && endDate > startDate && (() => {
            const preview = calculateSemesterDeduction(0, startDate, endDate);
            return (
              <div className="px-3.5 py-2.5 rounded-lg bg-indigo-50 border border-indigo-200 text-xs text-indigo-950 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Auto-calculated: <strong className="font-mono">{preview.totalDays} days</strong> in this semester (base <strong>100%</strong>)
                </span>
                <span className="font-mono font-semibold text-rose-700">
                  −{formatPct(preview.lossPerMissPct)} deducted per missed class
                </span>
              </div>
            );
          })()}

          {error && <p className="text-xs text-rose-600">{error}</p>}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="h-9 px-5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-60 flex items-center gap-1.5"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {editingId ? 'Update semester dates' : 'Save semester dates'}
            </button>
          </div>
        </form>
      )}

      {!showForm && error && (
        <div className="px-5 py-2.5 bg-rose-50 border-b border-rose-200 text-xs text-rose-700">
          {error}
        </div>
      )}

      {semesterConfigs.length === 0 ? (
        <div className="px-5 py-7 text-center text-xs text-slate-500">
          No semester dates set yet. Add the start and end date for each semester so student reports automatically group attendance by semester dates.
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {semesterConfigs.map((cfg) => {
            const calc = calculateSemesterDeduction(0, cfg.startDate, cfg.endDate);
            return (
            <div
              key={cfg.id}
              className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70"
            >
              <div className="space-y-0.5 min-w-0">
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="text-sm font-semibold text-slate-900">
                    {cfg.label}
                  </span>
                  <span className="text-xs font-mono text-indigo-700">
                    Sem {cfg.sem} · {cfg.subject} ({cfg.subjectCode})
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs font-mono tabular-nums text-slate-600">
                  <span>
                    {formatShortDate(cfg.startDate)} → {formatShortDate(cfg.endDate)}
                  </span>
                  {calc.hasSemesterRange && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-indigo-800">
                        {calc.totalDays} days
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-rose-700">
                        −{formatPct(calc.lossPerMissPct)} per missed class
                      </span>
                    </>
                  )}
                </div>
              </div>

              {canEdit && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleOpenEdit(cfg)}
                    aria-label={`Edit ${cfg.label}`}
                    className="h-8 w-8 rounded-lg text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 flex items-center justify-center"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={busyId === cfg.id}
                    onClick={() => handleDelete(cfg.id)}
                    aria-label={`Delete ${cfg.label}`}
                    className="h-8 w-8 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-50 flex items-center justify-center"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
