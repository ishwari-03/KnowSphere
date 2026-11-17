import React, { useState, useEffect } from 'react';
import { api } from '../../lib/api';
import { DocumentChunksResponse, DocumentChunkItem } from './types';
import {
  X,
  Layers,
  Copy,
  Check,
  FileText,
  AlertCircle,
  RefreshCw,
  Search,
} from 'lucide-react';

interface DocumentChunksModalProps {
  documentId: string | null;
  onClose: () => void;
  onReprocess?: () => void;
}

export const DocumentChunksModal: React.FC<DocumentChunksModalProps> = ({
  documentId,
  onClose,
  onReprocess,
}) => {
  const [data, setData] = useState<DocumentChunksResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [filterQuery, setFilterQuery] = useState<string>('');

  useEffect(() => {
    if (!documentId) return;

    let isMounted = true;
    setLoading(true);
    setError(null);

    api
      .get(`/documents/${documentId}/chunks`)
      .then((res) => {
        if (isMounted) {
          setData(res.data);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (isMounted) {
          setError(
            err.response?.data?.message || 'Failed to load document chunks.'
          );
          setLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [documentId]);

  if (!documentId) return null;

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const filteredChunks = (data?.chunks || []).filter((chunk) => {
    if (!filterQuery.trim()) return true;
    return chunk.chunkText.toLowerCase().includes(filterQuery.toLowerCase());
  });

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-panel"
        style={{
          maxWidth: '800px',
          width: '100%',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
        }}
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
                backgroundColor: 'var(--brand-subtle)',
                color: 'var(--brand-text)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Layers size={18} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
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
                  Document Chunks & Vector Ready Slices
                </span>
                {data && (
                  <span
                    className="badge badge-employee"
                    style={{ fontSize: '11px', padding: '2px 8px' }}
                  >
                    {data.totalChunks} {data.totalChunks === 1 ? 'Chunk' : 'Chunks'}
                  </span>
                )}
              </div>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                {data?.documentTitle || data?.originalName || 'Loading document chunks...'}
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

        {/* Filter bar */}
        {data && data.chunks.length > 0 && (
          <div
            style={{
              padding: '10px 16px',
              borderBottom: '1px solid var(--border)',
              backgroundColor: 'var(--bg-content)',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <Search size={14} style={{ color: 'var(--text-muted)' }} />
            <input
              type="text"
              className="ks-input"
              style={{ height: '32px', fontSize: '12.5px' }}
              placeholder="Filter chunks by keyword..."
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
            />
          </div>
        )}

        {/* Body */}
        <div
          className="modal-body"
          style={{
            overflowY: 'auto',
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
            padding: '16px',
          }}
        >
          {loading ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="skeleton"
                  style={{ height: '110px', borderRadius: '8px' }}
                />
              ))}
            </div>
          ) : error ? (
            <div className="alert alert-error" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          ) : !data || data.chunks.length === 0 ? (
            <div
              style={{
                padding: '48px 24px',
                textAlign: 'center',
                color: 'var(--text-muted)',
              }}
            >
              <Layers size={36} style={{ margin: '0 auto 12px', color: 'var(--border)' }} />
              <p
                style={{
                  fontSize: '14px',
                  fontWeight: 600,
                  color: 'var(--text-secondary)',
                  marginBottom: '4px',
                }}
              >
                No Chunks Available
              </p>
              <p style={{ fontSize: '12.5px', maxWidth: '360px', margin: '0 auto 16px' }}>
                This document has not been chunked yet or contains no extractable text layer.
              </p>
              {onReprocess && (
                <button
                  className="btn-primary"
                  onClick={onReprocess}
                  style={{ fontSize: '12.5px', padding: '6px 14px' }}
                >
                  <RefreshCw size={13} style={{ marginRight: '6px', display: 'inline' }} />
                  Process Document Now
                </button>
              )}
            </div>
          ) : (
            filteredChunks.map((chunk) => {
              const wordCount = chunk.chunkText.split(/\s+/).filter(Boolean).length;

              return (
                <div
                  key={chunk.id}
                  style={{
                    backgroundColor: 'var(--bg-page)',
                    border: '1px solid var(--border)',
                    borderRadius: '8px',
                    padding: '14px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                    transition: 'border-color 150ms ease',
                  }}
                >
                  {/* Chunk Header */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span
                        style={{
                          fontSize: '12px',
                          fontWeight: 700,
                          color: 'var(--brand)',
                          backgroundColor: 'var(--brand-subtle)',
                          padding: '2px 8px',
                          borderRadius: '4px',
                        }}
                      >
                        Chunk #{chunk.chunkIndex + 1}
                      </span>

                      {chunk.startPage !== null && chunk.startPage !== undefined &&
                      chunk.endPage !== null && chunk.endPage !== undefined ? (
                        <span
                          style={{
                            fontSize: '11.5px',
                            fontWeight: 500,
                            color: 'var(--text-secondary)',
                            backgroundColor: 'var(--bg-content)',
                            border: '1px solid var(--border)',
                            padding: '2px 6px',
                            borderRadius: '4px',
                          }}
                        >
                          {chunk.startPage === chunk.endPage
                            ? `Page ${chunk.startPage}`
                            : `Pages ${chunk.startPage}-${chunk.endPage}`}
                        </span>
                      ) : chunk.pageNumber !== null && chunk.pageNumber !== undefined ? (
                        <span
                          style={{
                            fontSize: '11.5px',
                            fontWeight: 500,
                            color: 'var(--text-secondary)',
                            backgroundColor: 'var(--bg-content)',
                            border: '1px solid var(--border)',
                            padding: '2px 6px',
                            borderRadius: '4px',
                          }}
                        >
                          Page {chunk.pageNumber}
                        </span>
                      ) : null}

                      <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        {wordCount} words • ~{chunk.tokenCount || Math.round(wordCount * 1.3)} tokens
                      </span>
                    </div>

                    <button
                      onClick={() => handleCopy(chunk.id, chunk.chunkText)}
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
                        backgroundColor: 'var(--bg-content)',
                      }}
                      title="Copy chunk text"
                    >
                      {copiedId === chunk.id ? (
                        <>
                          <Check size={12} style={{ color: 'var(--brand)' }} />
                          <span style={{ color: 'var(--brand)' }}>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy size={12} />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Chunk Text Content */}
                  <div
                    style={{
                      fontSize: '12.5px',
                      color: 'var(--text-primary)',
                      lineHeight: 1.6,
                      whiteSpace: 'pre-wrap',
                      backgroundColor: 'var(--bg-content)',
                      padding: '10px 12px',
                      borderRadius: '6px',
                      border: '1px solid var(--border)',
                      fontFamily: 'inherit',
                    }}
                  >
                    {chunk.chunkText}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div
          className="modal-footer"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
            Prepared for embedding generation and pgvector semantic retrieval.
          </span>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
