import React, { useState } from 'react';
import { Key, Trash2, Edit2, Check, X, Shield, Clock } from 'lucide-react';

export default function PasskeyCard({ credential, onRevoke, onRename }) {
  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(credential.name);
  const [loading, setLoading] = useState(false);

  const handleSaveRename = async () => {
    if (!name.trim()) return;
    setLoading(true);
    try {
      await onRename(credential.id, name.trim());
      setIsEditing(false);
    } finally {
      setLoading(false);
    }
  };

  const formattedCreated = credential.createdAt
    ? new Date(credential.createdAt).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : 'Unknown';

  const formattedUsed = credential.lastUsedAt
    ? new Date(credential.lastUsedAt).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Never';

  return (
    <div className="passkey-item">
      <div className="passkey-info">
        <div style={{
          width: '40px',
          height: '40px',
          borderRadius: 'var(--radius-md)',
          background: 'var(--gov-blue-soft)',
          color: 'var(--gov-blue-dark)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}>
          <Key size={20} />
        </div>

        <div>
          {isEditing ? (
            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
              <input
                type="text"
                className="form-input"
                style={{ padding: '0.35rem 0.5rem', fontSize: '0.9rem' }}
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={50}
              />
              <button
                type="button"
                className="btn btn-primary"
                style={{ minHeight: '32px', padding: '0.25rem 0.5rem' }}
                onClick={handleSaveRename}
                disabled={loading}
              >
                <Check size={14} />
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ minHeight: '32px', padding: '0.25rem 0.5rem' }}
                onClick={() => { setName(credential.name); setIsEditing(false); }}
              >
                <X size={14} />
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <strong style={{ fontSize: '0.95rem', color: 'var(--text-primary)' }}>{credential.name}</strong>
              <button
                type="button"
                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
                onClick={() => setIsEditing(true)}
                title="Rename passkey"
              >
                <Edit2 size={13} />
              </button>
            </div>
          )}

          <div className="passkey-meta" style={{ display: 'flex', gap: '1rem', marginTop: '0.25rem' }}>
            <span>Created: {formattedCreated}</span>
            <span>•</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
              <Clock size={12} /> Last used: {formattedUsed}
            </span>
          </div>
        </div>
      </div>

      <div>
        <button
          type="button"
          className="btn btn-danger"
          style={{ minHeight: '34px', padding: '0.35rem 0.75rem', fontSize: '0.8rem' }}
          onClick={() => onRevoke(credential.id)}
          title="Revoke passkey"
        >
          <Trash2 size={14} />
          <span>Revoke</span>
        </button>
      </div>
    </div>
  );
}
