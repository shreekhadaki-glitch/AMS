import { useState } from 'react';
import { Plus, ScanFace, Trash2, X } from 'lucide-react';
import type { ClassRoom } from '../types/attendance';

interface ClassesViewProps {
  classes: ClassRoom[];
  canEdit: boolean;
  canScan?: boolean;
  teacherEmail?: string;
  onCreateClass: (payload: {
    name: string;
    code: string;
    room: string;
    schedule: string;
    teacherEmail?: string;
  }) => Promise<void>;
  onDeleteClass: (classId: string) => Promise<void>;
  onStartScanForClass: (classId: string) => void;
}

export function ClassesView({
  classes,
  canEdit,
  canScan = false,
  teacherEmail = '',
  onCreateClass,
  onDeleteClass,
  onStartScanForClass,
}: ClassesViewProps) {
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [room, setRoom] = useState('');
  const [schedule, setSchedule] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !code.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await onCreateClass({
        name,
        code,
        room,
        schedule,
        teacherEmail: teacherEmail.trim().toLowerCase() || undefined,
      });
      setName('');
      setCode('');
      setRoom('');
      setSchedule('');
      setShowForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create class.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-slate-500 tabular-nums">
          {classes.length} {classes.length === 1 ? 'class section' : 'class sections'}
          {!canEdit && (
            <span className="ml-2 text-slate-400">
              · View only (classes are created by teachers)
            </span>
          )}
        </p>
        {canEdit && (
          <button
            type="button"
            onClick={() => {
              setShowForm((prev) => !prev);
              setError(null);
            }}
            className="h-9 px-3.5 rounded-md bg-gradient-to-r from-teal-600 to-emerald-600 text-white text-xs font-medium hover:from-teal-500 hover:to-emerald-500 flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            {showForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{showForm ? 'Cancel' : 'Add class'}</span>
          </button>
        )}
      </div>

      {canEdit && showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4"
        >
          <label className="space-y-1">
            <span className="text-xs font-medium text-slate-600">Course code</span>
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="CS-201"
              maxLength={24}
              required
              className="w-full h-9 px-3 rounded-md bg-slate-50 border border-slate-200 text-sm font-mono outline-none focus:border-teal-600"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-medium text-slate-600">Class name</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Data Structures & Algorithms"
              maxLength={100}
              required
              className="w-full h-9 px-3 rounded-md bg-slate-50 border border-slate-200 text-sm outline-none focus:border-teal-600"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-medium text-slate-600">Room</span>
            <input
              type="text"
              value={room}
              onChange={(e) => setRoom(e.target.value)}
              placeholder="Hall B · 204"
              maxLength={60}
              className="w-full h-9 px-3 rounded-md bg-slate-50 border border-slate-200 text-sm outline-none focus:border-teal-600"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-medium text-slate-600">Schedule</span>
            <input
              type="text"
              value={schedule}
              onChange={(e) => setSchedule(e.target.value)}
              placeholder="Mon / Wed · 10:00"
              maxLength={80}
              className="w-full h-9 px-3 rounded-md bg-slate-50 border border-slate-200 text-sm outline-none focus:border-teal-600"
            />
          </label>
          <p className="text-[11px] text-slate-500 md:col-span-2 lg:col-span-4">
            This class will be saved privately under your teacher account
            {teacherEmail ? (
              <> (<span className="font-mono text-teal-700">{teacherEmail}</span>)</>
            ) : null}
            .
          </p>
          {error && <p className="text-xs text-rose-600 md:col-span-2 lg:col-span-4">{error}</p>}
          <div className="md:col-span-2 lg:col-span-4 flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="h-9 px-4 rounded-md bg-gradient-to-r from-teal-600 to-emerald-600 text-white text-sm font-medium hover:from-teal-500 hover:to-emerald-500 disabled:opacity-60 transition-colors"
            >
              {busy ? 'Creating...' : 'Create class'}
            </button>
          </div>
        </form>
      )}

      {!showForm && error && (
        <p className="text-xs text-rose-600">{error}</p>
      )}

      {classes.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <p className="text-sm font-medium text-slate-800">No classes created yet</p>
          <p className="text-xs text-slate-500">
            {canEdit
              ? 'Click "Add class" above to create your first class section in your private teacher database.'
              : 'Classes are created by teachers from their Teacher Portal. Any classes created by teachers will appear here.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {classes.map((cls) => (
            <div
              key={cls.id}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-5"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-mono font-medium text-slate-500">
                    {cls.code}
                  </span>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => onDeleteClass(cls.id)}
                      aria-label={`Delete ${cls.name}`}
                      className="w-7 h-7 rounded-md flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-slate-100 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <h3 className="text-base font-semibold text-slate-900 font-display leading-snug">
                  {cls.name}
                </h3>
                <div className="text-xs text-slate-500 space-y-0.5">
                  {cls.room && <div>{cls.room}</div>}
                  {cls.schedule && <div>{cls.schedule}</div>}
                </div>

                <div className="pt-2 text-xs text-slate-600 truncate">
                  <span className="text-slate-400">Teacher: </span>
                  {cls.teacherEmail ? (
                    <span className="font-mono text-teal-700">{cls.teacherEmail}</span>
                  ) : (
                    <span className="text-amber-700">Unassigned</span>
                  )}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                <span className="text-xs text-slate-600 font-mono tabular-nums">
                  {cls.studentCount} {cls.studentCount === 1 ? 'student' : 'students'}
                </span>
                {canScan && (
                  <button
                    type="button"
                    onClick={() => onStartScanForClass(cls.id)}
                    className="h-8 px-3 rounded-md bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <ScanFace className="w-3.5 h-3.5" />
                    Take attendance
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
