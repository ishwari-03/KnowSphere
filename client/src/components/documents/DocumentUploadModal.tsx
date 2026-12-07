import React, { useState, useRef } from 'react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { DocumentCategory } from './types';
import {
  X,
  Upload,
  FileText,
  AlertCircle,
  CheckCircle2,
  Lock,
  Layers,
  FileCode,
} from 'lucide-react';

interface Department {
  id: string;
  name: string;
}

interface DocumentUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (organizationShareRequested: boolean) => void;
  departments: Department[];
}

export const DocumentUploadModal: React.FC<DocumentUploadModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  departments,
}) => {
  const { user } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<DocumentCategory>('GENERAL');
  const [departmentId, setDepartmentId] = useState<string>(
    user?.role === 'ADMIN' ? '' : (user?.departmentId || '')
  );
  const [requestOrganizationShare, setRequestOrganizationShare] = useState(false);

  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen || !user) return null;

  const isAdmin = user.role === 'ADMIN';

  const getFileExtension = (filename: string): string => {
    const parts = filename.split('.');
    return parts.length > 1 ? `.${parts.pop()?.toLowerCase()}` : '';
  };

  const isSupportedFile = (selectedFile: File): boolean => {
    const ext = getFileExtension(selectedFile.name);
    return ext === '.pdf' || ext === '.docx';
  };

  const handleFileChange = (selectedFile: File | null) => {
    setErrorMsg(null);
    if (!selectedFile) return;

    if (!isSupportedFile(selectedFile)) {
      setErrorMsg('Invalid file type. Only PDF (.pdf) and Word (.docx) documents are permitted.');
      return;
    }

    const maxBytes = 10 * 1024 * 1024; // 10 MB
    if (selectedFile.size > maxBytes) {
      setErrorMsg('File exceeds 10 MB limit. Please select a document smaller than 10 MB.');
      return;
    }

    setFile(selectedFile);
    // Autofill title if empty
    if (!title) {
      const cleanName = selectedFile.name.replace(/\.(pdf|docx)$/i, '').replace(/[-_]/g, ' ');
      setTitle(cleanName);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setErrorMsg('Please select a PDF or DOCX document to upload.');
      return;
    }

    if (!title.trim()) {
      setErrorMsg('Please provide a document title.');
      return;
    }

    setUploading(true);
    setUploadProgress(0);
    setErrorMsg(null);

    const formData = new FormData();
    formData.append('file', file);
    formData.append('title', title.trim());
    formData.append('name', title.trim());
    if (description.trim()) {
      formData.append('description', description.trim());
    }
    formData.append('category', category);
    if (departmentId) {
      formData.append('departmentId', departmentId);
    }
    if (requestOrganizationShare) {
      formData.append('requestOrganizationShare', 'true');
    }

    try {
      await api.post('/documents/upload', formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
        onUploadProgress: (progressEvent) => {
          if (progressEvent.total) {
            const pct = Math.round((progressEvent.loaded * 100) / progressEvent.total);
            setUploadProgress(pct);
          }
        },
      });

      onSuccess(requestOrganizationShare);
      onClose();
    } catch (err: any) {
      console.error('Document upload error:', err);
      const msg = err.response?.data?.message || err.message || 'Failed to upload document.';
      setErrorMsg(msg);
    } finally {
      setUploading(false);
    }
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const fileExt = file ? getFileExtension(file.name) : '';
  const isDocx = fileExt === '.docx';

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-panel"
        style={{ maxWidth: '540px', width: '100%' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '6px',
                backgroundColor: 'var(--brand-subtle)',
                color: 'var(--brand-text)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Upload size={18} />
            </div>
            <div>
              <span className="modal-title" style={{ fontSize: '16px' }}>
                Upload Organization Document
              </span>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: 0 }}>
                Store securely in Supabase Storage with department-level governance.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={uploading}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--text-muted)',
              display: 'flex',
              alignItems: 'center',
              padding: '4px',
              borderRadius: '4px',
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit}>
          <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {errorMsg && (
              <div className="alert alert-error" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span style={{ fontSize: '13px' }}>{errorMsg}</span>
              </div>
            )}

            {/* Dropzone */}
            <div>
              <label className="ks-label" style={{ marginBottom: '6px', display: 'block' }}>
                Document File (PDF or DOCX) <span style={{ color: 'var(--error-text)' }}>*</span>
              </label>

              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                style={{ display: 'none' }}
                onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
                disabled={uploading}
              />

              {!file ? (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    handleFileChange(e.dataTransfer.files?.[0] || null);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  style={{
                    border: `1.5px dashed ${isDragging ? 'var(--brand)' : 'var(--border)'}`,
                    borderRadius: '8px',
                    padding: '24px 16px',
                    textAlign: 'center',
                    cursor: uploading ? 'not-allowed' : 'pointer',
                    backgroundColor: isDragging ? 'var(--brand-subtle)' : 'var(--bg-page)',
                    transition: 'border-color 150ms ease, background-color 150ms ease',
                  }}
                >
                  <FileText
                    size={32}
                    style={{
                      margin: '0 auto 8px',
                      color: isDragging ? 'var(--brand)' : 'var(--text-muted)',
                    }}
                  />
                  <p style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-primary)', marginBottom: '4px' }}>
                    Click to browse or drag and drop your document
                  </p>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: 0 }}>
                    Supports <strong>PDF (.pdf)</strong> and <strong>Word (.docx)</strong> up to 10 MB
                  </p>
                </div>
              ) : (
                <div
                  style={{
                    border: '1px solid var(--border)',
                    borderRadius: '8px',
                    padding: '12px 14px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    backgroundColor: 'var(--bg-page)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                    <div
                      style={{
                        width: '36px',
                        height: '36px',
                        borderRadius: '6px',
                        backgroundColor: isDocx ? '#DBEAFE' : '#FEE2E2',
                        color: isDocx ? '#1D4ED8' : '#DC2626',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        fontWeight: 700,
                        fontSize: '11px',
                      }}
                    >
                      {isDocx ? 'DOCX' : 'PDF'}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <span
                        style={{
                          fontSize: '13px',
                          fontWeight: 600,
                          color: 'var(--text-primary)',
                          display: 'block',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {file.name}
                      </span>
                      <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                        {formatFileSize(file.size)} • {isDocx ? 'Word Document' : 'PDF Document'}
                      </span>
                    </div>
                  </div>

                  {!uploading && (
                    <button
                      type="button"
                      onClick={() => setFile(null)}
                      style={{
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        color: 'var(--text-muted)',
                        padding: '4px',
                      }}
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Upload Progress Bar */}
            {uploading && (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                  <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                    Uploading to Supabase Storage & indexing...
                  </span>
                  <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--brand)' }}>
                    {uploadProgress}%
                  </span>
                </div>
                <div style={{ width: '100%', height: '6px', backgroundColor: 'var(--border)', borderRadius: '3px', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${uploadProgress}%`,
                      height: '100%',
                      backgroundColor: 'var(--brand)',
                      transition: 'width 200ms ease',
                    }}
                  />
                </div>
              </div>
            )}

            {/* Document Title */}
            <div>
              <label className="ks-label" style={{ marginBottom: '6px', display: 'block' }}>
                Document Title <span style={{ color: 'var(--error-text)' }}>*</span>
              </label>
              <input
                type="text"
                className="ks-input"
                placeholder="e.g. Q3 Engineering Architecture Guidelines"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={uploading}
                required
              />
            </div>

            {/* Description */}
            <div>
              <label className="ks-label" style={{ marginBottom: '6px', display: 'block' }}>
                Description (Optional)
              </label>
              <textarea
                className="ks-input"
                style={{ minHeight: '65px', resize: 'vertical' }}
                placeholder="Brief summary of document contents and guidelines..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={uploading}
              />
            </div>

            {/* Row: Category and Department */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label className="ks-label" style={{ marginBottom: '6px', display: 'block' }}>
                  Category
                </label>
                <select
                  className="ks-select"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as DocumentCategory)}
                  disabled={uploading}
                >
                  <option value="GENERAL">General</option>
                  <option value="POLICY">Policy</option>
                  <option value="TECHNICAL">Technical</option>
                  <option value="OPERATIONS">Operations</option>
                  <option value="TRAINING">Training</option>
                  <option value="FINANCIAL">Financial</option>
                </select>
              </div>

              <div>
                <label className="ks-label" style={{ marginBottom: '6px', display: 'block' }}>
                  Department Scope
                </label>
                {isAdmin ? (
                  <select
                    className="ks-select"
                    value={departmentId}
                    onChange={(e) => setDepartmentId(e.target.value)}
                    disabled={uploading}
                  >
                    <option value="">Organization-wide (All Staff)</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    className="ks-input"
                    value={
                      departments.find((d) => d.id === user.departmentId)?.name ||
                      'Assigned Department'
                    }
                    disabled
                    style={{ backgroundColor: 'var(--bg-page)', cursor: 'not-allowed' }}
                  />
                )}
              </div>
            </div>

            {user.role === 'MANAGER' && (
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', cursor: uploading ? 'default' : 'pointer' }}>
                <input
                  type="checkbox"
                  checked={requestOrganizationShare}
                  onChange={(event) => setRequestOrganizationShare(event.target.checked)}
                  disabled={uploading}
                  style={{ marginTop: '3px' }}
                />
                <span>
                  <span style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
                    Request organization-wide sharing
                  </span>
                  <span style={{ display: 'block', fontSize: '11.5px', color: 'var(--text-muted)' }}>
                    An Admin must approve. Until then, the document stays available only to your department.
                  </span>
                </span>
              </label>
            )}

            <div
              style={{
                padding: '10px 12px',
                backgroundColor: 'var(--bg-page)',
                borderRadius: '6px',
                border: '1px solid var(--border)',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <Lock size={14} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
              <span style={{ fontSize: '11.5px', color: 'var(--text-secondary)' }}>
                Encrypted in private Supabase bucket <code>knowsphere-documents</code>. Accessible only through temporary signed URLs.
              </span>
            </div>
          </div>

          {/* Footer */}
          <div className="modal-footer">
            <button
              type="button"
              className="btn-secondary"
              onClick={onClose}
              disabled={uploading}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-primary"
              disabled={uploading || !file || !title.trim()}
              style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <Upload size={15} />
              {uploading ? 'Uploading...' : 'Upload Document'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
