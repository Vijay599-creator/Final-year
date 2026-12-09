import { useState } from 'react';
import { api } from './api';
import { cardDate } from './SharedDemoCard';

type ShareLink = { token: string; expiresAt: string };

export function DemoCardSharing({ endpoint, csrfToken }: { endpoint: string; csrfToken: string }) {
  const [link, setLink] = useState<ShareLink | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const url = link ? new URL(import.meta.env.BASE_URL + 'shared-card#' + link.token, window.location.origin).href : '';

  async function createLink() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      setLink(await api<ShareLink>(endpoint + '/card/share', csrfToken, {}));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function copyLink() {
    setNotice('');
    try {
      await navigator.clipboard.writeText(url);
      setNotice('Demo link copied.');
    } catch {
      setNotice('Select the link and copy it manually.');
    }
  }

  async function shareLink() {
    setNotice('');
    try {
      await navigator.share({ title: 'BIS Workflow Lab demonstration card', url });
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setNotice('Sharing is unavailable. You can copy the link instead.');
      }
    }
  }

  return <div className="case-form demo-card-sharing">
    <h3>Share demo card</h3>
    <p className="muted">Anyone with the link can open the demo preview for 10 minutes. A new link replaces your previous link for this card.</p>
    <button className="outline" disabled={busy} onClick={() => void createLink()}>
      {link ? 'Replace share link' : 'Create share link'}
    </button>
    {link && <>
      <label htmlFor="demo-share-url">Share link</label>
      <input id="demo-share-url" value={url} readOnly onFocus={event => event.currentTarget.select()} />
      <p className="field-note">Expires {cardDate.format(new Date(link.expiresAt))} IST</p>
      <div className="demo-share-actions">
        <button className="outline" onClick={() => void copyLink()}>Copy share link</button>
        {typeof navigator.share === 'function' &&
          <button className="outline" onClick={() => void shareLink()}>Share link</button>}
      </div>
    </>}
    {notice && <p role="status" className="field-note">{notice}</p>}
    {error && <p role="alert" className="error">{error}</p>}
  </div>;
}
