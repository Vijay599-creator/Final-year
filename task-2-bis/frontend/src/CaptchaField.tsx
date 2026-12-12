import { RefreshCcw } from 'lucide-react';
import { useId } from 'react';

export function CaptchaField({ digits, value, busy, onChange, onRefresh }: {
  digits: string;
  value: string;
  busy: boolean;
  onChange: (value: string) => void;
  onRefresh?: () => void;
}) {
  const id = useId();
  return (
    <div className="captcha-field">
      <label htmlFor={id}>Enter CAPTCHA code</label>
      <div className="input-action captcha-row">
        <input id={id} value={value} onChange={event => onChange(event.target.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase())} maxLength={5}
          autoCapitalize="characters" autoComplete="off" disabled={busy} required />
        <b className="captcha-value" aria-label={'CAPTCHA code ' + digits}>{digits}</b>
        {onRefresh && <button type="button" className="outline compact" aria-label="Refresh verification challenge"
          disabled={busy} onClick={onRefresh}><RefreshCcw size={17} /></button>}
      </div>
    </div>
  );
}
