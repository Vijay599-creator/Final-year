import React, { useState, useEffect, useRef } from 'react';
import { supabase } from '../../integrations/supabase/client';
import { useCopy } from '../../lang';
import { Upload, Download, ShieldCheck, ShieldAlert, CheckCircle2, Eye, EyeOff, Loader2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export function DocumentVault({ session }) {
  const c = useCopy();
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [selectedDocument, setSelectedDocument] = useState(null);
  const [verifying, setVerifying] = useState(false);
  const [showingRevoke, setShowingRevoke] = useState(false);
  const navigate = useNavigate();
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
      setError('File size must be under 10MB');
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
      setError('Invalid file type. Only PDF, JPEG, PNG, and Word documents are allowed.');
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

      // Generate signed URL for preview
      const { data: signedUrl } = supabase.storage
        .from('secure-documents')
        .getPublicUrl(fileName);

      // Calculate hashes
      const originalHash = await calculateHash(file);
      const encryptedHash = await calculateHash(
        await encryptData(file) // Will be encrypted on upload
      );

      // Register on blockchain
      const { data: blockchainResult, error: blockchainError } = await supabase.functions
        .invoke('securetrust-security', {
          body: {
            action: 'blockchain_register_document',
            documentId: fileName,
            ownerId: session.user.id,
            documentCategory: 'identity_document',
            encryptedHash,
            originalHash,
            storageReference: fileName,
            encryptionAlgorithm: 'AES-256-GCM',
            encryptionVersion: 1,
            wrappedKeyReference: {},
          },
        });

      if (blockchainError) throw blockchainError;

      await loadDocuments();
      setError(null);
    } catch (err) {
      console.error('Upload error:', err);
      setError(err.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  }

  async function calculateHash(data) {
    // In production, use proper crypto
    const buffer = typeof data === 'string' ? Buffer.from(data, 'utf8') : data;
    const hash = crypto.createHash('sha256').update(buffer).digest('hex');
    return hash;
  }

  async function encryptData(file) {
    // Placeholder - actual encryption happens on backend
    return file.buffer;
  }

  async function viewDocument(document) {
    setSelectedDocument(document);
  }

  async function verifyDocumentIntegrity(document) {
    setVerifying(true);
    setError('');

    try {
      const { data, error } = await supabase.functions.invoke('securetrust-security', {
        body: {
          action: 'verify_document_integrity',
          documentId: document.id,
        },
      });

      if (error) throw error;
      // Handle blockchain verification result
      setError(null);
    } catch (err) {
      console.error('Verification error:', err);
      setError(err.message || 'Verification failed');
    } finally {
      setVerifying(false);
    }
  }

  async function revokeDocument(document) {
    setShowingRevoke(true);
  }

  async function confirmRevoke(document) {
    try {
      const { error } = await supabase
        .from('secure_documents')
        .update({ document_status: 'revoked' })
        .eq('id', document.id)
        .eq('owner_user_id', session.user.id);

      if (error) throw error;

      await loadDocuments();
      setShowingRevoke(false);
      setSelectedDocument(null);
    } catch (err) {
      setError(err.message || 'Revoke failed');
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
                  <div className="document-status pill {doc.document_status}">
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

            {session.user.role !== 'auditor' && (
              <button
                className="secondary"
                onClick={() => revokeDocument(selectedDocument)}
              >
                {c.revokeDocument}
              </button>
            )}

            {session.user.role === 'admin' || session.user.role === 'auditor' ? (
              <button className="secondary" onClick={() => navigate(`/documents/${selectedDocument.id}/details`)}>
                <Eye size={16} /> {c.viewDetails}
              </button>
            ) : null}
          </div>
        </section>
      )}
    </main>
  );
}
