import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { DocumentItem, DocumentCategory, DocumentStatus } from './types';
import { DocumentUploadModal } from './DocumentUploadModal';
import { DocumentDetailsModal } from './DocumentDetailsModal';
import { DocumentChunksModal } from './DocumentChunksModal';
import {
  FileText,
  Upload,
  Search,
  Download,
  Eye,
  Archive,
  Trash2,
  CheckCircle,
  AlertCircle,
  Building2,
  RefreshCw,
  FolderOpen,
  FileCheck,
  ExternalLink,
  Layers,
  Sparkles,
  AlertTriangle,
  X,
} from 'lucide-react';

interface Department {
  id: string;
  name: string;
}

export const DocumentLibrary: React.FC = () => {
  const { user } = useAuth();

  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [total, setTotal] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(1);

  // Filters
  const [search, setSearch] = useState<string>('');
  const [category, setCategory] = useState<string>('');
  const [departmentId, setDepartmentId] = useState<string>('');
  const [status, setStatus] = useState<string>('');

  // Modals
  const [isUploadOpen, setIsUploadOpen] = useState<boolean>(false);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [selectedChunksDocId, setSelectedChunksDocId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    type: 'archive' | 'delete';
    doc: DocumentItem;
  } | null>(null);

  // Action loading state
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);

  // Feedback notifications
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const isAdmin = user?.role === 'ADMIN';

  // Load departments list for filtering and upload scoping
  const fetchDepartments = useCallback(async () => {
    try {
      const res = await api.get('/departments');
      setDepartments(res.data);
    } catch (err) {
      console.error('Failed to load departments:', err);
    }
  }, []);

  // Load documents
  const fetchDocuments = useCallback(async () => {
    setLoading(true);
    try {
      const params: any = { page, limit: 10 };
      if (search.trim()) params.search = search.trim();
      if (category) params.category = category;
      if (isAdmin) {
        if (departmentId) params.departmentId = departmentId;
      }
      if (status) params.status = status;

      const res = await api.get('/documents', { params });
      setDocuments(res.data.documents || []);
      setTotal(res.data.total || 0);
      setTotalPages(res.data.totalPages || 1);
    } catch (err: any) {
      console.error('Failed to fetch documents:', err);
      setFeedback({
        type: 'error',
        message: err.response?.data?.message || 'Failed to load documents.',
      });
    } finally {
      setLoading(false);
    }
  }, [page, search, category, departmentId, status, isAdmin, user?.departmentId]);

  useEffect(() => {
    fetchDepartments();
  }, [fetchDepartments]);

  useEffect(() => {
    fetchDocuments();
  }, [fetchDocuments]);

  useEffect(() => {
    if (!isAdmin) {
      setPage(1);
    }
  }, [isAdmin, user?.departmentId]);

  // Handle Processing & Text Chunking
  const handleProcess = async (doc: DocumentItem) => {
    try {
      setProcessingId(doc.id);
      setFeedback(null);
      const res = await api.post(`/documents/${doc.id}/process`);

      if (res.data?.success) {
        setFeedback({
          type: 'success',
          message: `"${doc.title}" processed successfully into ${res.data.chunkCount} semantic chunks.`,
        });
      } else {
        setFeedback({
          type: 'error',
          message: res.data?.error || `Failed to process "${doc.title}".`,
        });
      }

      fetchDocuments();
    } catch (err: any) {
      console.error('Processing error:', err);
      setFeedback({
        type: 'error',
        message: err.response?.data?.message || 'Failed to process document.',
      });
      fetchDocuments();
    } finally {
      setProcessingId(null);
    }
  };

  // Handle View via temporary signed URL
  const handleView = async (doc: DocumentItem) => {
    try {
      setActionLoadingId(doc.id);
      setFeedback(null);
      const res = await api.get(`/documents/${doc.id}/view`);
      if (res.data?.signedUrl) {
        window.open(res.data.signedUrl, '_blank', 'noopener,noreferrer');
      } else {
        setSelectedDocId(doc.id);
      }
    } catch (err: any) {
      console.error('View error:', err);
      setFeedback({
        type: 'error',
        message: err.response?.data?.message || 'Failed to generate view URL for document.',
      });
    } finally {
      setActionLoadingId(null);
    }
  };

  // Handle Download securely using Supabase temporary signed URL
  const handleDownload = async (doc: DocumentItem) => {
    try {
      setActionLoadingId(doc.id);
      setFeedback(null);
      const res = await api.get(`/documents/${doc.id}/download`);

      if (res.data?.signedUrl) {
        // Trigger browser download via temporary signed URL
        const link = document.createElement('a');
        link.href = res.data.signedUrl;
        link.setAttribute('download', doc.originalName || `${doc.title}.pdf`);
        link.target = '_blank';
        document.body.appendChild(link);
        link.click();
        link.remove();
      } else {
        // Fallback: Direct binary stream
        const streamRes = await api.get(`/documents/${doc.id}/download?stream=true`, {
          responseType: 'blob',
        });
        const blob = new Blob([streamRes.data], { type: doc.mimeType || 'application/octet-stream' });
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', doc.originalName || `${doc.title}.pdf`);
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.URL.revokeObjectURL(url);
      }
    } catch (err: any) {
      console.error('Download error:', err);
      setFeedback({
        type: 'error',
        message: err.response?.data?.message || 'Failed to download document.',
      });
    } finally {
      setActionLoadingId(null);
    }
  };

  // Handle Archive
  const handleArchive = async (doc: DocumentItem) => {
    try {
      await api.patch(`/documents/${doc.id}/archive`);
      setFeedback({
        type: 'success',
        message: `"${doc.title}" has been archived successfully.`,
      });
      setConfirmAction(null);
      fetchDocuments();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err.response?.data?.message || 'Failed to archive document.',
      });
    }
  };

  const handleRequestOrganizationShare = async (doc: DocumentItem) => {
    try {
      await api.post(`/documents/${doc.id}/share-request`);
      setFeedback({
        type: 'success',
        message: `Organization-wide sharing requested for "${doc.title}".`,
      });
      fetchDocuments();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err.response?.data?.message || 'Failed to request organization-wide sharing.',
      });
    }
  };

  const handleOrganizationShareDecision = async (doc: DocumentItem, approved: boolean) => {
    try {
      await api.patch(`/documents/${doc.id}/share-request`, { approved });
      setFeedback({
        type: 'success',
        message: approved
          ? `"${doc.title}" is now available organization-wide.`
          : `Sharing request for "${doc.title}" was declined.`,
      });
      fetchDocuments();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err.response?.data?.message || 'Failed to update the sharing request.',
      });
    }
  };

  // Handle Delete permanently (Supabase storage file + PostgreSQL metadata)
  const handleDelete = async (doc: DocumentItem) => {
    try {
      await api.delete(`/documents/${doc.id}`);
      setFeedback({
        type: 'success',
        message: `"${doc.title}" was permanently deleted from Supabase Storage and database.`,
      });
      setConfirmAction(null);
      fetchDocuments();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err.response?.data?.message || 'Failed to delete document.',
      });
    }
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  // Check if current user has permission to manage (archive/delete) a doc
  const canManageDoc = (doc: DocumentItem): boolean => {
    if (!user) return false;
    if (user.isPrimaryAdmin) return true;
    const membership = user.departmentMemberships.find(
      (item) => item.id === doc.departmentId
    );
    if (doc.departmentId && !membership) return false;
    return membership?.role === 'MANAGER' || doc.uploaderId === user.id;
  };

  const canDeleteDoc = (doc: DocumentItem): boolean => {
    if (!user) return false;
    if (user.isPrimaryAdmin) return true;
    return Boolean(
      doc.departmentId &&
      user.departmentMemberships.some(
        (membership) => membership.id === doc.departmentId && membership.role === 'MANAGER'
      )
    );
  };

  const canProcessDoc = (doc: DocumentItem): boolean =>
    Boolean(
      user?.isPrimaryAdmin ||
      user?.departmentMemberships.some(
        (membership) => membership.id === doc.departmentId && membership.role === 'MANAGER'
      )
    );

  const canRequestOrganizationShare = (doc: DocumentItem): boolean =>
    Boolean(
      doc.departmentId &&
      !doc.organizationShareRequested &&
      user?.departmentMemberships.some(
        (membership) => membership.id === doc.departmentId && membership.role === 'MANAGER'
      )
    );

  const isDocx = (filename: string, mimeType?: string): boolean => {
    return filename.toLowerCase().endsWith('.docx') || Boolean(mimeType?.includes('wordprocessingml'));
  };

  // Renders appropriate processing status badge
  const renderStatusBadge = (doc: DocumentItem) => {
    const isProc = doc.status === 'PROCESSING' || processingId === doc.id;
    if (isProc) {
      return (
        <span
          className="badge badge-manager"
          style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px' }}
        >
          <RefreshCw size={11} className="animate-spin" />
          Processing...
        </span>
      );
    }

    if (doc.status === 'FAILED') {
      return (
        <span
          className="badge"
          title={doc.processingError || 'Processing error'}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            fontSize: '11px',
            backgroundColor: '#FEE2E2',
            color: '#DC2626',
            border: '1px solid #FECACA',
          }}
        >
          <AlertCircle size={11} />
          Failed
        </span>
      );
    }

    if (doc.status === 'PUBLISHED' || doc.status === 'PROCESSED') {
      return (
        <span
          className="badge badge-employee"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            fontSize: '11px',
          }}
        >
          <FileCheck size={11} />
          Processed {doc.chunkCount ? `(${doc.chunkCount})` : ''}
        </span>
      );
    }

    if (doc.status === 'ARCHIVED') {
      return (
        <span className="badge" style={{ fontSize: '11px' }}>
          Archived
        </span>
      );
    }

    return (
      <span
        className="badge"
        style={{
          fontSize: '11px',
          backgroundColor: '#FEF3C7',
          color: '#D97706',
          border: '1px solid #FDE68A',
        }}
      >
        Uploaded
      </span>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Page Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h1 style={{ fontSize: '22px', fontWeight: 700, color: 'var(--text-primary)', margin: 0, fontFamily: 'DM Sans, sans-serif' }}>
            Document Governance & Chunking Pipeline
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '4px', marginBottom: 0 }}>
            Upload, inspect text extraction, and manage semantic chunks in PostgreSQL for AI search.
          </p>
        </div>

        <button
          className="btn-primary"
          onClick={() => setIsUploadOpen(true)}
          style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 16px', fontSize: '13px' }}
        >
          <Upload size={15} />
          Upload Document (PDF / DOCX)
        </button>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`alert ${feedback.type === 'success' ? 'alert-success' : 'alert-error'}`}
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {feedback.type === 'success' ? <CheckCircle size={16} /> : <AlertCircle size={16} />}
            <span style={{ fontSize: '13px' }}>{feedback.message}</span>
          </div>
          <button
            onClick={() => setFeedback(null)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', fontSize: '16px' }}
          >
            &times;
          </button>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div
        className="ks-card"
        style={{
          padding: '14px 16px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: '12px',
          backgroundColor: 'var(--bg-content)',
        }}
      >
        {/* Search input */}
        <div style={{ position: 'relative', flex: '1 1 220px', minWidth: '180px' }}>
          <Search
            size={14}
            style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
          />
          <input
            type="text"
            className="ks-input"
            style={{ paddingLeft: '32px', height: '36px', fontSize: '13px' }}
            placeholder="Search documents by name or content..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>

        {/* Category Filter */}
        <div style={{ width: '150px' }}>
          <select
            className="ks-select"
            style={{ height: '36px', fontSize: '13px' }}
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Categories</option>
            <option value="GENERAL">General</option>
            <option value="POLICY">Policy</option>
            <option value="TECHNICAL">Technical</option>
            <option value="OPERATIONS">Operations</option>
            <option value="TRAINING">Training</option>
            <option value="FINANCIAL">Financial</option>
          </select>
        </div>

        {/* Department Filter (Admins only) */}
        {isAdmin && (
          <div style={{ width: '160px' }}>
            <select
              className="ks-select"
              style={{ height: '36px', fontSize: '13px' }}
              value={departmentId}
              onChange={(e) => {
                setDepartmentId(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Departments</option>
              <option value="org-wide">Organization-wide</option>
              {departments.map((dept) => (
                <option key={dept.id} value={dept.id}>
                  {dept.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Status Filter */}
        <div style={{ width: '130px' }}>
          <select
            className="ks-select"
            style={{ height: '36px', fontSize: '13px' }}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Statuses</option>
            <option value="PUBLISHED">Processed</option>
            <option value="FAILED">Failed</option>
            <option value="PROCESSING">Processing</option>
            <option value="ARCHIVED">Archived</option>
          </select>
        </div>

        {/* Refresh button */}
        <button
          className="btn-secondary"
          onClick={() => fetchDocuments()}
          title="Refresh document list"
          style={{ height: '36px', padding: '0 10px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      {/* Documents Table View */}
      <div className="ks-card" style={{ padding: 0, overflow: 'hidden' }}>
        {loading && documents.length === 0 ? (
          <div style={{ padding: '24px' }}>
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="skeleton" style={{ height: '48px', borderRadius: '6px', marginBottom: '8px' }} />
            ))}
          </div>
        ) : documents.length === 0 ? (
          <div style={{ padding: '48px 24px', textAlign: 'center', color: 'var(--text-muted)' }}>
            <FolderOpen size={40} style={{ margin: '0 auto 12px', color: 'var(--border)' }} />
            <p style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>
              No documents found
            </p>
            <p style={{ fontSize: '13px', maxWidth: '380px', margin: '0 auto 16px' }}>
              {search || category || departmentId || status
                ? 'No documents matched your active search or filters. Try adjusting your filter parameters.'
                : 'Your organization has not uploaded any documents yet. Upload your first PDF or DOCX to begin.'}
            </p>
            <button className="btn-primary" onClick={() => setIsUploadOpen(true)} style={{ fontSize: '13px' }}>
              <Upload size={14} style={{ marginRight: '6px', display: 'inline' }} />
              Upload Document
            </button>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="ks-table">
              <thead>
                <tr>
                  <th style={{ minWidth: '240px' }}>Document Name</th>
                  <th>Format</th>
                  <th>Category</th>
                  <th>Scope</th>
                  <th>Chunks</th>
                  <th>Size</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right', minWidth: '180px' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {documents.map((doc) => {
                  const docxFile = isDocx(doc.originalName, doc.mimeType);

                  return (
                    <tr key={doc.id}>
                      {/* Document Title & Original filename */}
                      <td>
                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                          <div
                            style={{
                              width: '32px',
                              height: '32px',
                              borderRadius: '6px',
                              backgroundColor: docxFile ? '#DBEAFE' : '#FEE2E2',
                              color: docxFile ? '#1D4ED8' : '#DC2626',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                              marginTop: '2px',
                              fontWeight: 700,
                              fontSize: '10px',
                            }}
                          >
                            {docxFile ? 'DOCX' : 'PDF'}
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <span
                              onClick={() => setSelectedDocId(doc.id)}
                              style={{
                                fontSize: '13.5px',
                                fontWeight: 600,
                                color: 'var(--text-primary)',
                                cursor: 'pointer',
                                display: 'block',
                              }}
                              title="Click to view details"
                            >
                              {doc.title}
                            </span>
                            <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block' }}>
                              {doc.originalName} • {new Date(doc.createdAt).toLocaleDateString()}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* File Format Badge */}
                      <td>
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            padding: '2px 6px',
                            borderRadius: '4px',
                            backgroundColor: docxFile ? '#EFF6FF' : '#FEF2F2',
                            color: docxFile ? '#1D4ED8' : '#DC2626',
                            border: `1px solid ${docxFile ? '#BFDBFE' : '#FECACA'}`,
                          }}
                        >
                          {docxFile ? 'DOCX' : 'PDF'}
                        </span>
                      </td>

                      {/* Category */}
                      <td>
                        <span
                          style={{
                            fontSize: '11.5px',
                            fontWeight: 500,
                            padding: '2px 8px',
                            borderRadius: '4px',
                            backgroundColor: 'var(--bg-page)',
                            border: '1px solid var(--border)',
                            color: 'var(--text-secondary)',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {doc.category}
                        </span>
                      </td>

                      {/* Scope / Department */}
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', color: 'var(--text-secondary)' }}>
                          <Building2 size={13} style={{ color: 'var(--text-muted)' }} />
                          <span>
                            {doc.departmentName || 'Org-wide'}
                            {doc.organizationShareRequested && (
                              <span style={{ display: 'block', fontSize: '10px', color: 'var(--warning-text)' }}>
                                Org-wide share pending
                              </span>
                            )}
                          </span>
                        </div>
                      </td>

                      {/* Chunks count */}
                      <td>
                        {doc.chunkCount && doc.chunkCount > 0 ? (
                          <button
                            onClick={() => setSelectedChunksDocId(doc.id)}
                            style={{
                              background: 'none',
                              border: '1px solid var(--border)',
                              borderRadius: '4px',
                              padding: '2px 8px',
                              fontSize: '11.5px',
                              fontWeight: 600,
                              color: 'var(--brand)',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                            }}
                            title="Inspect generated chunks"
                          >
                            <Layers size={11} />
                            {doc.chunkCount} {doc.chunkCount === 1 ? 'chunk' : 'chunks'}
                          </button>
                        ) : (
                          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>0 chunks</span>
                        )}
                      </td>

                      {/* Size */}
                      <td>
                        <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                          {formatFileSize(doc.fileSize)}
                        </span>
                      </td>

                      {/* Status */}
                      <td>{renderStatusBadge(doc)}</td>

                      {/* Actions */}
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          {doc.organizationShareRequested && isAdmin && (
                            <>
                              <button
                                onClick={() => handleOrganizationShareDecision(doc, true)}
                                className="btn-secondary"
                                title="Approve organization-wide sharing"
                                aria-label={`Approve organization-wide sharing for ${doc.title}`}
                                style={{ padding: '5px 8px', height: '28px', color: 'var(--success-text)' }}
                              >
                                <CheckCircle size={13} />
                              </button>
                              <button
                                onClick={() => handleOrganizationShareDecision(doc, false)}
                                className="btn-secondary"
                                title="Decline sharing request"
                                aria-label={`Decline organization-wide sharing for ${doc.title}`}
                                style={{ padding: '5px 8px', height: '28px', color: 'var(--error-text)' }}
                              >
                                <X size={13} />
                              </button>
                            </>
                          )}

                          {canRequestOrganizationShare(doc) && (
                            <button
                              onClick={() => handleRequestOrganizationShare(doc)}
                              className="btn-secondary"
                              title="Request organization-wide sharing"
                              aria-label={`Request organization-wide sharing for ${doc.title}`}
                              style={{ padding: '5px 8px', height: '28px', color: 'var(--brand)' }}
                            >
                              <Building2 size={13} />
                            </button>
                          )}

                          {/* Process / Reprocess Action */}
                          {canProcessDoc(doc) && (
                            <button
                              onClick={() => handleProcess(doc)}
                              className="btn-secondary"
                              title={
                                doc.chunkCount && doc.chunkCount > 0
                                  ? 'Reprocess and re-chunk document'
                                  : 'Extract text and generate chunks'
                              }
                              disabled={processingId === doc.id || doc.status === 'PROCESSING'}
                              style={{
                                padding: '5px 8px',
                                height: '28px',
                                color: 'var(--brand)',
                              }}
                            >
                              <Sparkles
                                size={13}
                                className={processingId === doc.id ? 'animate-spin' : ''}
                              />
                            </button>
                          )}

                          {/* View Chunks Modal */}
                          <button
                            onClick={() => setSelectedChunksDocId(doc.id)}
                            className="btn-secondary"
                            title="View text chunks"
                            style={{ padding: '5px 8px', height: '28px' }}
                          >
                            <Layers size={13} />
                          </button>

                          {/* View via Signed URL */}
                          <button
                            onClick={() => handleView(doc)}
                            className="btn-secondary"
                            title="View document via temporary signed URL"
                            disabled={actionLoadingId === doc.id}
                            style={{ padding: '5px 8px', height: '28px' }}
                          >
                            <ExternalLink size={13} />
                          </button>

                          {/* View Details modal */}
                          <button
                            onClick={() => setSelectedDocId(doc.id)}
                            className="btn-secondary"
                            title="View metadata and text extraction"
                            style={{ padding: '5px 8px', height: '28px' }}
                          >
                            <Eye size={13} />
                          </button>

                          {/* Download via Signed URL */}
                          <button
                            onClick={() => handleDownload(doc)}
                            className="btn-secondary"
                            title="Download document from Supabase Storage"
                            disabled={actionLoadingId === doc.id}
                            style={{ padding: '5px 8px', height: '28px' }}
                          >
                            <Download size={13} />
                          </button>

                          {/* Archive */}
                          {canManageDoc(doc) && doc.status !== 'ARCHIVED' && (
                            <button
                              onClick={() => setConfirmAction({ type: 'archive', doc })}
                              className="btn-secondary"
                              title="Archive document"
                              style={{ padding: '5px 8px', height: '28px', color: 'var(--warning-text)' }}
                            >
                              <Archive size={13} />
                            </button>
                          )}

                          {/* Delete */}
                          {canDeleteDoc(doc) && (
                            <button
                              onClick={() => setConfirmAction({ type: 'delete', doc })}
                              className="btn-secondary"
                              title="Permanently delete from Supabase and database"
                              style={{ padding: '5px 8px', height: '28px', color: 'var(--error-text)' }}
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Bar */}
        {totalPages > 1 && (
          <div
            style={{
              padding: '12px 16px',
              borderTop: '1px solid var(--border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              backgroundColor: 'var(--bg-content)',
            }}
          >
            <span style={{ fontSize: '12.5px', color: 'var(--text-secondary)' }}>
              Showing {documents.length} of {total} documents
            </span>
            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                className="btn-secondary"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                style={{ padding: '4px 10px', fontSize: '12px' }}
              >
                Previous
              </button>
              <button
                className="btn-secondary"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                style={{ padding: '4px 10px', fontSize: '12px' }}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Upload Modal */}
      {isUploadOpen && (
        <DocumentUploadModal
          isOpen={isUploadOpen}
          onClose={() => setIsUploadOpen(false)}
          onSuccess={(organizationShareRequested) => {
            fetchDocuments();
            setFeedback({
              type: 'success',
              message: organizationShareRequested
                ? 'Document uploaded and queued for processing. Organization-wide sharing is pending Admin approval.'
                : 'Document successfully uploaded and queued for processing.',
            });
          }}
          departments={departments}
        />
      )}

      {/* Details Modal */}
      {selectedDocId && (
        <DocumentDetailsModal
          documentId={selectedDocId}
          onClose={() => setSelectedDocId(null)}
          onDownload={handleDownload}
          onViewChunks={() => {
            const docId = selectedDocId;
            setSelectedDocId(null);
            setSelectedChunksDocId(docId);
          }}
        />
      )}

      {/* Chunks Inspection Modal */}
      {selectedChunksDocId && (
        <DocumentChunksModal
          documentId={selectedChunksDocId}
          onClose={() => setSelectedChunksDocId(null)}
          onReprocess={(() => {
            const doc = documents.find((item) => item.id === selectedChunksDocId);
            return doc && canProcessDoc(doc)
              ? () => {
                  setSelectedChunksDocId(null);
                  handleProcess(doc);
                }
              : undefined;
          })()}
        />
      )}

      {/* Confirmation Dialog */}
      {confirmAction && (
        <div className="modal-overlay" onClick={() => setConfirmAction(null)}>
          <div
            className="modal-panel"
            style={{ maxWidth: '420px', width: '100%' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <span className="modal-title" style={{ fontSize: '15px' }}>
                {confirmAction.type === 'delete' ? 'Delete Document' : 'Archive Document'}
              </span>
            </div>
            <div className="modal-body" style={{ padding: '16px' }}>
              <p style={{ fontSize: '13px', color: 'var(--text-primary)', margin: 0 }}>
                {confirmAction.type === 'delete' ? (
                  <>
                    Are you sure you want to permanently delete <strong>{confirmAction.doc.title}</strong>?
                    This will delete the file from Supabase Storage and remove all associated text chunks from PostgreSQL.
                  </>
                ) : (
                  <>
                    Are you sure you want to archive <strong>{confirmAction.doc.title}</strong>? It will no longer be visible in general listings.
                  </>
                )}
              </p>
            </div>
            <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button className="btn-secondary" onClick={() => setConfirmAction(null)}>
                Cancel
              </button>
              <button
                className={confirmAction.type === 'delete' ? 'btn-danger' : 'btn-primary'}
                onClick={() => {
                  if (confirmAction.type === 'delete') {
                    handleDelete(confirmAction.doc);
                  } else {
                    handleArchive(confirmAction.doc);
                  }
                }}
                style={{
                  backgroundColor: confirmAction.type === 'delete' ? 'var(--error-text)' : undefined,
                  color: '#fff',
                }}
              >
                {confirmAction.type === 'delete' ? 'Delete Permanently' : 'Confirm Archive'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
