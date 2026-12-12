import React, { useState, useEffect, useRef } from 'react';
import { supabase } from './integrations/supabase/client';
import { useCopy } from './lang';
import { Upload, Download, ShieldCheck, ShieldAlert, CheckCircle2, Eye, EyeOff, Loader2 } from 'lucide-react';

export function DocumentVault({ session }) {
  const c = useCopy();
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [selectedDocument, setSelectedDocument] = useState(null);
  const [verifying, setVerifying] = useState(false);
  const [showingRevoke, setShowingRevoke] = useState(false);
  const fileInputRef = useRef(null);

  // Load documents on mount
  useEffect(() => {
    loadDocuments();
  }, []);

  async function loadDocuments() {
    setLoading(true);
    setError('');
    try {
      const { data, error } = await supabase
        .from('secure_documents')
        .select('*')
        .eq('owner_user_id', session.user.id)
        .eq('document_status', 'active')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setDocuments(data || []);
    } catch (err) {
      setError(err.message || c.eligError);
    } finally {
      setLoading(false);
    }
  }

  async function handleUpload(event) {
    event.preventDefault();
    if (!fileInputRef.current?.files?.length) return;

    const file = fileInputRef.current.files[0];
    if (file.size > 10 * 1024 * 1024) {
      setError(c.fileTooLarge);
      return;
    }

    // Check MIME type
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

    try {
      // Upload to Supabase Storage (private bucket)
      const fileExt = file.name.split('.').pop();
      const fileName = `${session.user.id}/${Date.now()}.${fileExt}`;
      const { error: uploadError } = await supabase.storage
        .from('secure-documents')
        .upload(fileName, file, { cacheControl: 'public, max-age=31536000' });

      if (uploadError) throw uploadError;

      // Calculate hashes
      const originalHash = await calculateHash(file);
      const encryptedHash = await calculateHash(file); // Will be encrypted on backend

      // Register on blockchain via backend API
      const response = await fetch('/api/documents/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          documentCategory: 'identity_document',
          fileName,
          originalHash,
          encryptedHash,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || 'Upload failed');
      }

      const result = await response.json();
      await loadDocuments();
      setError(null);
    } catch (err) {
      console.error('Upload error:', err);
      setError(err.message || c.uploadError);
    } finally {
      setUploading(false);
    }
  }

  async function calculateHash(data) {
    // Use Web Crypto API for SHA-256
    const buffer = typeof data === 'string' ? new TextEncoder().encode(data) : await data.arrayBuffer();
    const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  }

  async function viewDocument(document) {
    setSelectedDocument(document);
  }

  async function verifyDocumentIntegrity(document) {
    setVerifying(true);
    setError('');

    try {
      const response = await fetch(`/api/documents/${document.id}/verify`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${session.access_token}`,
        },
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || 'Verification failed');
      }

      const result = await response.json();
      setError(null);
    } catch (err) {
      console.error('Verification error:', err);
      setError(err.message || c.verifyFailed);
    } finally {
      setVerifying(false);
    }
  }

  async function revokeDocument(document) {
    setShowingRevoke(true);
  }

  async function confirmRevoke(document) {
    try {
      const response = await fetch(`/api/documents/${document.id}/revoke`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${session.access_token}`,
        },
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || 'Revoke failed');
      }

      await loadDocuments();
      setShowingRevoke(false);
      setSelectedDocument(null);
    } catch (err) {
      setError(err.message || c.revokeError);
    }
  }

  return (
    <main className="wrap inner-page narrow" id="main">
      <p className="section-label"><span />{c.documentVaultTitle}</p>
      <h1>{c.documentVaultTitle}</h1>

      {loading && <p role="status">{c.loading}</p>}

      {error && <p className="error" role="alert">{error}</p>}

      {!loading && !error && (
        <section className="panel">
          <h2>{c.documentsHeader}</h2>

          {!documents.length && (
            <p className="muted">{c.noDocuments}</p>
          )}

          {documents.length > 0 && (
            <div className="document-list">
              {documents.map((doc) => (
                <div
                  key={doc.id}
                  className="document-item"
                  onClick={() => viewDocument(doc)}
                >
                  <div className="document-info">
                    <strong>{doc.document_category}</strong>
                    <small>{doc.created_at ? new Date(doc.created_at).toLocaleDateString() : ''}</small>
                  </div>
                  <div className={`document-status pill ${doc.document_status}`}>
                    {doc.document_status}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Upload Section */}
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
                  <Upload size={16} /> {c.upload}
                }
              </button>
            </form>
          </div>
        </section>
      )}

      {/* Document Details Section */}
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
            </div>
          </div>

          {/* Actions */}
          <div className="actions">
            <button
              className="secondary"
              onClick={() => verifyDocumentIntegrity(selectedDocument)}
              disabled={verifying}
            >
              {verifying ? (
                <Loader2 size={16} className="spin" />
              ) : (
                <ShieldCheck size={16} /> {c.verifyIntegrity}
              }
            </button>

            <button
              className="secondary"
              onClick={() => revokeDocument(selectedDocument)}
            >
              {c.revokeDocument}
            </button>
          </div>
        </section>
      )}
    </main>
  );
}
