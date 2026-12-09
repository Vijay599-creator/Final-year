import { useRef, useState, type FormEvent } from 'react';
import { Repeat2 } from 'lucide-react';
import type { Role } from './api';

export const roleLabels: Record<Role, string> = {
  BENEFICIARY: 'Beneficiary', OPERATOR: 'PMAM operator', CSC: 'CSC operator', ISA: 'ISA reviewer',
  SHA: 'SHA reviewer', AGENCY: 'Agency operator',
};

export function RoleSwitch({ current, assigned, onSwitch }: {
  current: Role; assigned: Role[]; onSwitch: (role: Role) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState<Role | ''>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const staffRoles = assigned.filter(role => role !== 'BENEFICIARY');
  if (current === 'BENEFICIARY' || staffRoles.length < 2) return null;

  async function proceed(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || selected === current || busy) return;
    setBusy(true);
    setError('');
    try {
      await onSwitch(selected);
      dialog.current?.close();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="role-switch-control">
      <button type="button" className="outline" onClick={() => {
        setSelected('');
        setError('');
        dialog.current?.showModal();
      }}><Repeat2 size={16} /> Switch role</button>
      <dialog ref={dialog} className="role-switch-dialog" aria-labelledby="role-switch-title"
        onCancel={event => { if (busy) event.preventDefault(); }}>
        <h2 id="role-switch-title">Switch role</h2>
        <p className="muted">Current role · {roleLabels[current]}</p>
        <form onSubmit={proceed}>
          <label htmlFor="assigned-role">Assigned role</label>
          <select id="assigned-role" autoFocus value={selected} required disabled={busy}
            onChange={event => setSelected(event.target.value as Role | '')}>
            <option value="">Choose a workspace</option>
            {staffRoles.map(role => <option key={role} value={role} disabled={role === current}>
              {roleLabels[role]}{role === current ? ' (current)' : ''}
            </option>)}
          </select>
          {error && <p role="alert" className="error">{error}</p>}
          <div className="role-switch-buttons">
            <button type="button" className="outline" disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button>
            <button className="primary" disabled={busy || !selected}>{busy ? 'Switching…' : 'Proceed'}</button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
