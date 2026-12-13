import React, { useState, useEffect, useRef } from 'react';
import { supabase } from './integrations/supabase/client';
import { useCopy } from './lang';
import { Upload, ShieldCheck, Loader2, FileText, XCircle, CheckCircle2, Download } from 'lucide-react';

const API_BASE = import.meta.env.VITE_SECURETRUST_API_URL || '';

export function DocumentVault({ session }) {
  const c = useCopy();
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [uploading, setUploading] = useState(false);
  const [selectedDocument, setSelectedDocument] = useState(null);
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState(null);
  const [revoking, setRevoking] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    loadDocuments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function loadDocuments() {
    setLoading(true);
    setError('');
    try {
      const { data, error: dbError } = await supabase
        .from('st_secure_documents')
        .select('id,document_category,document_status,original_file_hash,encrypted_file_hash,encryption_algorithm,encryption_version,blockchain_transaction_id,created_at,updated_at')
        .eq('owner_user_id', session.user.id)
        .eq('document_status', 'active')
        .order('created_at', { ascending: false });

      if (dbError) throw dbError;
      setDocuments(data || []);
    } catch (err) {
      setError(err.message || c.eligError);
    } finally {
      setLoading(false);
    }
  }

  async function handleUpload(event) {
    event.preventDefault();
    if (!fileInputRef.current?.files?.length) {
      setError(c.noFileSelected);
      return;
    }

    const file = fileInputRef.current.files[0];
    if (file.size > 10 * 1024 * 1024) {
      setError(c.fileTooLarge);
      return;
    }

    const allowedTypes = [
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/jpg',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ];
    if (!allowedTypes.includes(file.type)) {
      setError(c.invalidFileType);
      return;
    }

    setUploading(true);
    setError('');
    setNotice('');

    try {
      // Send the file ONCE as multipart to the backend. The backend encrypts
      // it with envelope encryption (KMS-wrapped DEK) before any storage.
      // The plaintext file is never uploaded to Supabase Storage from here.
      const form = new FormData();
      form.append('document', file);
      form.append('documentCategory', 'identity_document');

      const response = await fetch(`${API_BASE}/api/documents/upload`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
        body: form,
      });

      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.message || result.error || c.uploadError);
      }

      setNotice(result.blockchainCommitted ? c.uploadSuccess : c.uploadPending);
      if (fileInputRef.current) fileInputRef.current.value = '';
      await loadDocuments();
    } catch (err) {
      console.error('Upload error:', err);
      setError(err.message || c.uploadError);
    } finally {
      setUploading(false);
    }
  }

  async function downloadDocument(document) {
    setDownloading(true);
    setError('');
    try {
      const response = await fetch(`${API_BASE}/api/documents/${document.id}/download`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (!response.ok) throw new Error(c.downloadFailed || c.verifyFailed);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = window.document.createElement('a');
      link.href = url;
      link.download = `securetrust-${document.id}.bin`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message || c.downloadFailed || c.verifyFailed);
    } finally {
      setDownloading(false);
    }
  }

  async function verifyDocumentIntegrity(document) {
    setVerifying(true);
    setError('');
    setVerifyResult(null);

    try {
      const response = await fetch(`${API_BASE}/api/documents/${document.id}/verify`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.message || result.error || c.verifyFailed);
      }

      setVerifyResult(result);
      setNotice(result.integrityStatus === 'verified' ? c.verifySuccess : c.verifyFailed);
    } catch (err) {
      console.error('Verification error:', err);
      setError(err.message || c.verifyFailed);
    } finally {
      setVerifying(false);
    }
  }

  async function confirmRevoke(document) {
    if (!window.confirm(c.revokeConfirm)) return;
    setRevoking(true);
    setError('');
    try {
      const response = await fetch(`${API_BASE}/api/documents/${document.id}/revoke`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.message || result.error || c.revokeError);
      }

      setNotice(c.revokeDone);
      setSelectedDocument(null);
      setVerifyResult(null);
      await loadDocuments();
    } catch (err) {
      setError(err.message || c.revokeError);
    } finally {
      setRevoking(false);
    }
  }

  return (
    <main className="wrap inner-page narrow" id="main">
      <p className="section-label"><span />{c.documentVaultTitle}</p>
      <h1>{c.documentVaultTitle}</h1>
      <p className="muted">{c.documentVaultIntro}</p>

      {loading && <p role="status">{c.loading}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}

      {!loading && (
        <section className="panel">
          <h2>{c.documentsHeader}</h2>

          {!documents.length && <p className="muted">{c.noDocuments}</p>}

          {documents.length > 0 && (
            <div className="document-list">
              {documents.map((doc) => (
                <button
                  type="button"
                  key={doc.id}
                  className="document-item"
                  onClick={() => { setSelectedDocument(doc); setVerifyResult(null); }}
                >
                  <span className="document-info">
                    <strong>{doc.document_category}</strong>
                    <small>{doc.created_at ? new Date(doc.created_at).toLocaleDateString() : ''}</small>
                  </span>
                  <span className={`document-status pill ${doc.document_status}`}>
                    {doc.document_status}
                  </span>
                </button>
              ))}
            </div>
          )}

          <div className="upload-section">
            <h3>{c.uploadDocument}</h3>
            <form className="stack" onSubmit={handleUpload}>
              <label>
                {c.selectDocument}
                <input
                  type="file"
                  ref={fileInputRef}
                  accept=".pdf,.jpg,.png,.jpeg,.doc,.docx"
                  required
                />
              </label>
              <button type="submit" disabled={uploading}>
                {uploading ? (
                  <Loader2 size={16} className="spin" />
                ) : (
                  <>
                    <Upload size={16} /> {c.upload}
                  </>
                )}
              </button>
            </form>
          </div>
        </section>
      )}

      {selectedDocument && (
        <section className="panel">
          <h2>{c.documentDetails}</h2>
          <div className="document-detail-grid">
            <div>
              <strong>{c.documentCategory}</strong>
              <p>{selectedDocument.document_category}</p>
              <strong>{c.documentStatus}</strong>
              <p>{selectedDocument.document_status}</p>
              <strong>{c.createdAt}</strong>
              <p>{selectedDocument.created_at ? new Date(selectedDocument.created_at).toLocaleString() : ''}</p>
            </div>
            <div>
              <strong>{c.originalFileHash}</strong>
              <p>{selectedDocument.original_file_hash}</p>
              <strong>{c.encryptedFileHash}</strong>
              <p>{selectedDocument.encrypted_file_hash}</p>
              <strong>{c.encryptionAlgorithm}</strong>
              <p>{selectedDocument.encryption_algorithm}</p>
              <strong>{c.encryptionVersion}</strong>
              <p>{selectedDocument.encryption_version}</p>
              <strong>{c.blockchainTx || 'Blockchain transaction'}</strong>
              <p>{selectedDocument.blockchain_transaction_id || c.blockchainUnavailable}</p>
            </div>
          </div>

          {verifyResult && (
            <p role="status">
              {verifyResult.integrityStatus === 'verified' ? (
                <><CheckCircle2 size={16} /> {c.verifySuccess}</>
              ) : (
                <><XCircle size={16} /> {c.verifyFailed}</>
              )}
            </p>
          )}

          <div className="actions">
            <button type="button" className="secondary" onClick={() => downloadDocument(selectedDocument)} disabled={downloading}>
              {downloading ? <Loader2 size={16} className="spin" /> : <Download size={16} />}
              {c.downloadDocument || 'Download encrypted-vault document'}
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => verifyDocumentIntegrity(selectedDocument)}
              disabled={verifying}
            >
              {verifying ? (
                <Loader2 size={16} className="spin" />
              ) : (
                <><ShieldCheck size={16} /> {c.verifyIntegrity}</>
              )}
            </button>

            <button
              type="button"
              className="secondary"
              onClick={() => confirmRevoke(selectedDocument)}
              disabled={revoking}
            >
              {revoking ? <Loader2 size={16} className="spin" /> : <FileText size={16} />}
              {c.revokeDocument}
            </button>
          </div>
        </section>
      )}
    </main>
  );
}
