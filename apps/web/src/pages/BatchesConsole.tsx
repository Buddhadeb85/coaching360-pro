import React, { useEffect, useState } from 'react';
import {
  BatchConflict,
  BatchRow,
  checkBatchConflict,
  createBatch,
  enrollStudentInBatch,
  fetchBatches,
} from '../api/batchesApi';
import { fetchStudents, StudentSummary } from '../api/feesApi';

interface Props {
  token: string;
}

const ALL_DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

export const BatchesConsole: React.FC<Props> = ({ token }) => {
  const [batches, setBatches] = useState<BatchRow[]>([]);
  const [students, setStudents] = useState<StudentSummary[]>([]);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [standard, setStandard] = useState('Class 10');
  const [days, setDays] = useState<string[]>(['MON', 'WED', 'FRI']);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:30');
  const [room, setRoom] = useState('Room A1');
  const [facultyName, setFacultyName] = useState('');
  const [capacity, setCapacity] = useState('35');
  const [conflicts, setConflicts] = useState<BatchConflict[]>([]);
  const [enrollStudentByBatch, setEnrollStudentByBatch] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = async () => {
    if (!token) return;
    setErr(null);
    try {
      const [b, s] = await Promise.all([fetchBatches(token), fetchStudents(token).catch(() => [])]);
      setBatches(b);
      setStudents(s);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to load batches.');
    }
  };

  useEffect(() => {
    load();
  }, [token]);

  const toggleDay = (d: string) => {
    setDays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]));
  };

  const runConflictCheck = async () => {
    setErr(null);
    try {
      const res = await checkBatchConflict(token, {
        days,
        startTime,
        endTime,
        room: room.trim() || undefined,
        facultyName: facultyName.trim() || undefined,
      });
      setConflicts(res.conflicts || []);
      setMsg(res.hasConflict ? 'Conflict detected — review warnings below.' : 'No room or faculty conflicts found.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Conflict check failed.');
    }
  };

  const onCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    try {
      const created = await createBatch(token, {
        code: code.trim(),
        name: name.trim(),
        standard: standard.trim(),
        days: days.length > 0 ? days : ['MON', 'WED', 'FRI'],
        startTime,
        endTime,
        room: room.trim() || undefined,
        facultyName: facultyName.trim() || undefined,
        capacity: Number(capacity),
      });
      setMsg(`Created batch ${created.code} (${created.capacity} seats).`);
      setCode('');
      setName('');
      setConflicts([]);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not create batch.');
    }
  };

  const onEnroll = async (batchId: string) => {
    const studentId = enrollStudentByBatch[batchId];
    if (!studentId) return;
    setErr(null);
    setMsg(null);
    try {
      await enrollStudentInBatch(token, batchId, studentId);
      setMsg('Student enrolled in batch.');
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Enrollment failed.');
    }
  };

  return (
    <div style={{ maxWidth: 1100, margin: '0 auto', padding: 24, fontFamily: 'system-ui, sans-serif' }}>
      <h2>COACHING360 PRO — Batches &amp; Timetable</h2>
      {err && <div style={{ color: '#dc2626', background: '#fef2f2', border: '1px solid #fecaca', padding: 10, borderRadius: 6, marginBottom: 12 }}>{err}</div>}
      {msg && <div style={{ color: '#16a34a', background: '#f0fdf4', border: '1px solid #bbf7d0', padding: 10, borderRadius: 6, marginBottom: 12 }}>{msg}</div>}

      <form onSubmit={onCreate} style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: 18, marginBottom: 20, display: 'grid', gap: 12 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
          <input placeholder="Code (e.g. SCI-10A)" value={code} onChange={(e) => setCode(e.target.value)} required />
          <input placeholder="Batch Name" value={name} onChange={(e) => setName(e.target.value)} required />
          <input placeholder="Standard" value={standard} onChange={(e) => setStandard(e.target.value)} required />
          <input type="number" min={1} placeholder="Capacity" value={capacity} onChange={(e) => setCapacity(e.target.value)} required />
        </div>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          {ALL_DAYS.map((d) => (
            <label key={d} style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 4 }}>
              <input type="checkbox" checked={days.includes(d)} onChange={() => toggleDay(d)} />
              {d}
            </label>
          ))}
          <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} required />
          <span>to</span>
          <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} required />
          <input placeholder="Room" value={room} onChange={(e) => setRoom(e.target.value)} />
          <input placeholder="Faculty Name" value={facultyName} onChange={(e) => setFacultyName(e.target.value)} />
        </div>

        {conflicts.length > 0 && (
          <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 6, padding: 10, fontSize: 13, color: '#92400e' }}>
            {conflicts.map((c, idx) => (
              <div key={`${c.batchId}-${idx}`}>{c.detail}</div>
            ))}
          </div>
        )}

        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" onClick={runConflictCheck}>Check Conflicts</button>
          <button type="submit" style={{ background: '#2563eb', color: '#fff', border: 'none', padding: '8px 14px', borderRadius: 6, fontWeight: 600 }}>
            Create Batch
          </button>
        </div>
      </form>

      <div style={{ display: 'grid', gap: 12 }}>
        {batches.map((b) => {
          const pct = b.capacity > 0 ? Math.min(100, Math.round((b.enrolledCount / b.capacity) * 100)) : 0;
          return (
            <div key={b.id} style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <strong>{b.code}</strong> — {b.name} ({b.standard})
                  <div style={{ fontSize: 13, color: '#475569' }}>
                    {b.days.join(', ')} • {b.startTime}–{b.endTime} • {b.room || 'No room'} • {b.facultyName || 'TBD'}
                  </div>
                </div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>
                  {b.enrolledCount}/{b.capacity} seats ({b.seatsRemaining} left)
                </div>
              </div>
              <div style={{ height: 6, background: '#e2e8f0', borderRadius: 999, overflow: 'hidden', margin: '10px 0' }}>
                <div style={{ width: `${pct}%`, height: '100%', background: pct >= 100 ? '#dc2626' : '#2563eb' }} />
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <select
                  value={enrollStudentByBatch[b.id] || ''}
                  onChange={(e) => setEnrollStudentByBatch((prev) => ({ ...prev, [b.id]: e.target.value }))}
                >
                  <option value="">Select student to enroll...</option>
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName} ({s.studentCode})
                    </option>
                  ))}
                </select>
                <button type="button" disabled={b.seatsRemaining <= 0} onClick={() => onEnroll(b.id)}>
                  Enroll
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};