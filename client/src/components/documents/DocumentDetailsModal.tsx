import React, { useState, useEffect } from 'react';
import { api } from '../../lib/api';
import { DocumentItem } from './types';
import {
  X,
  FileText,
  Download,
  Calendar,
  User,
  Building2,
  Tag,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  FileCode,
  ExternalLink,
  Shield,
  Layers,
  Sparkles,
} from 'lucide-react';

interface DocumentDetailsModalProps {
  documentId: string | null;
  onClose: () => void;
  onDownload: (doc: DocumentItem) => void;
  onViewChunks?: () => void;
}

export const DocumentDetailsModal: React.FC<DocumentDetailsModalProps> = ({
  documentId,
  onClose,
  onDownload,
  onViewChunks,
}) => {
  const [doc, setDoc] = useState<any | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [copied, setCopied] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [viewLoading, setViewLoading] = useState<boolean>(false);

  useEffect(() => {
    if (!documentId) return;

    let isMounted = true;
    setLoading(true);
    setError(null);

    api
      .get(`/documents/${documentId}`)
      .then((res) => {
        if (isMounted) {
          setDoc(res.data);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (isMounted) {
          setError(err.response?.data?.message || 'Failed to load document details.');
          setLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [documentId]);

  if (!documentId) return null;

  const handleCopyText = () => {
    if (!doc?.extractedText) return;
    navigator.clipboard.writeText(doc.extractedText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleOpenSignedView = async () => {
    if (!doc) return;
    try {
      setViewLoading(true);
      const res = await api.get(`/documents/${doc.id}/view`);
      if (res.data?.signedUrl) {
        window.open(res.data.signedUrl, '_blank', 'noopener,noreferrer');
      }
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to generate signed viewing URL.');
    } finally {
      setViewLoading(false);
    }
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const isDocx = Boolean(
    doc?.originalName?.toLowerCase().endsWith('.docx') ||
    doc?.mimeType?.includes('wordprocessingml')
  );

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-panel"
        style={{ maxWidth: '640px', width: '100%', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="modal-header">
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
                className="modal-title"
                style={{
                  fontSize: '16px',
                  display: 'block',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {doc?.title || 'Document Details'}
              </span>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                {doc?.originalName || 'Loading metadata...'}
              </span>
            </div>
          </div>

          <button
            onClick={onClose}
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

        {/* Content */}
        <div className="modal-body" style={{ overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {loading ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div className="skeleton" style={{ height: '30px', width: '70%' }} />
              <div className="skeleton" style={{ height: '60px', width: '100%' }} />
              <div className="skeleton" style={{ height: '120px', width: '100%' }} />
            </div>
          ) : error ? (
            <div className="alert alert-error">
              <span>{error}</span>
            </div>
          ) : doc ? (
            <>
              {/* Processing Failure Banner */}
              {doc.processingError && (
                <div
                  className="alert alert-error"
                  style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}
                >
                  <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
                  <div>
                    <span style={{ fontWeight: 600, display: 'block', marginBottom: '2px' }}>
                      Processing Diagnostic Notice:
                    </span>
                    <span style={{ fontSize: '12.5px' }}>{doc.processingError}</span>
                  </div>
                </div>
              )}

              {/* Description if present */}
              {doc.description && (
                <div
                  style={{
                    backgroundColor: 'var(--bg-page)',
                    padding: '12px',
                    borderRadius: '6px',
                    border: '1px solid var(--border)',
                  }}
                >
                  <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                    Description
                  </span>
                  <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '4px', marginBottom: 0, lineHeight: 1.5 }}>
                    {doc.description}
                  </p>
                </div>
              )}

              {/* Metadata Grid */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, 1fr)',
                  gap: '12px',
                  backgroundColor: 'var(--bg-page)',
                  padding: '14px',
                  borderRadius: '6px',
                  border: '1px solid var(--border)',
                }}
              >
                <div>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <Tag size={12} /> Category
                  </span>
                  <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-primary)' }}>
                    {doc.category}
                  </span>
                </div>

                <div>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <Building2 size={12} /> Department Scope
                  </span>
                  <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-primary)' }}>
                    {doc.departmentName || 'Organization-wide'}
                  </span>
                </div>

                <div>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <User size={12} /> Uploaded By
                  </span>
                  <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-primary)' }}>
                    {doc.uploaderName || doc.uploaderEmail || 'Unknown'}
                  </span>
                </div>

                <div>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <Calendar size={12} /> Upload Date
                  </span>
                  <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-primary)' }}>
                    {new Date(doc.createdAt).toLocaleDateString(undefined, {
                      year: 'numeric',
                      month: 'short',
                      day: 'numeric',
                    })}
                  </span>
                </div>

                <div>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Semantic Chunks</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '2px' }}>
                    <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--brand)' }}>
                      {doc.chunkCount || 0} Chunks
                    </span>
                    {onViewChunks && doc.chunkCount && doc.chunkCount > 0 && (
                      <button
                        onClick={onViewChunks}
                        style={{
                          background: 'none',
                          border: 'none',
                          padding: 0,
                          fontSize: '11.5px',
                          color: 'var(--brand)',
                          textDecoration: 'underline',
                          cursor: 'pointer',
                        }}
                      >
                        Inspect Chunks
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>File Size & Format</span>
                  <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-primary)', display: 'block' }}>
                    {formatFileSize(doc.fileSize)} ({isDocx ? 'Microsoft Word .docx' : 'Adobe PDF .pdf'})
                  </span>
                </div>

                <div style={{ gridColumn: 'span 2' }}>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Storage Location</span>
                  <span
                    style={{
                      fontSize: '11.5px',
                      fontFamily: 'monospace',
                      color: 'var(--text-secondary)',
                      display: 'block',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                    title={doc.filePath || doc.storageKey}
                  >
                    knowsphere-documents/{doc.filePath || doc.storageKey}
                  </span>
                </div>
              </div>

              {/* Text Extraction Pipeline Preview */}
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <FileCode size={15} style={{ color: 'var(--brand)' }} />
                    <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
                      Text Extraction Layer
                    </span>
                    {doc.hasExtractedText ? (
                      <span className="badge badge-employee" style={{ fontSize: '11px', padding: '1px 6px' }}>
                        Ready for AI Retrieval
                      </span>
                    ) : (
                      <span className="badge" style={{ fontSize: '11px', padding: '1px 6px', backgroundColor: 'var(--bg-page)', color: 'var(--text-muted)' }}>
                        No text layer
                      </span>
                    )}
                  </div>

                  {doc.hasExtractedText && (
                    <button
                      onClick={handleCopyText}
                      style={{
                        background: 'none',
                        border: '1px solid var(--border)',
                        borderRadius: '4px',
                        padding: '3px 8px',
                        fontSize: '11px',
                        cursor: 'pointer',
                        color: 'var(--text-secondary)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px',
                        backgroundColor: 'var(--bg-page)',
                      }}
                    >
                      {copied ? <Check size={12} style={{ color: 'var(--brand)' }} /> : <Copy size={12} />}
                      {copied ? 'Copied' : 'Copy Text'}
                    </button>
                  )}
                </div>

                {doc.hasExtractedText ? (
                  <div
                    style={{
                      maxHeight: '180px',
                      overflowY: 'auto',
                      backgroundColor: 'var(--bg-page)',
                      border: '1px solid var(--border)',
                      borderRadius: '6px',
                      padding: '12px',
                      fontSize: '12px',
                      fontFamily: 'monospace',
                      color: 'var(--text-secondary)',
                      whiteSpace: 'pre-wrap',
                      lineHeight: 1.5,
                    }}
                  >
                    {doc.extractedText}
                  </div>
                ) : (
                  <div
                    style={{
                      padding: '12px',
                      border: '1px solid var(--border)',
                      borderRadius: '6px',
                      backgroundColor: 'var(--bg-page)',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '8px',
                    }}
                  >
                    <AlertTriangle size={15} style={{ color: 'var(--warning-text)', flexShrink: 0, marginTop: '2px' }} />
                    <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                      {doc.processingError || 'This document contains no extractable text stream.'}
                    </span>
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>

        {/* Footer */}
        <div className="modal-footer" style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Close
          </button>
          {doc && (
            <div style={{ display: 'flex', gap: '8px' }}>
              {onViewChunks && doc.chunkCount && doc.chunkCount > 0 && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={onViewChunks}
                  style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <Layers size={14} />
                  View Chunks ({doc.chunkCount})
                </button>
              )}
              <button
                type="button"
                className="btn-secondary"
                onClick={handleOpenSignedView}
                disabled={viewLoading}
                style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                <ExternalLink size={14} />
                {viewLoading ? 'Generating Link...' : 'Open Signed URL'}
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => onDownload(doc)}
                style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                <Download size={14} />
                Download Document
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
