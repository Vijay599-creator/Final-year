import React from 'react';

export default function OtpInput({ value, onChange, length = 6, disabled = false }) {
  return (
    <input
      type="text"
      inputMode="numeric"
      autoComplete="one-time-code"
      className="form-input"
      aria-label="SMS verification code"
      placeholder={`${length}-digit code`}
      value={value}
      onChange={(event) => onChange(event.target.value.replace(/\D/g, '').slice(0, length))}
      disabled={disabled}
      style={{ textAlign: 'center', letterSpacing: '0.15em' }}
    />
  );
}
