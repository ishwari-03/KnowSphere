import React, { useEffect, useState, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../lib/api';
import {
  KnowledgeGapAnalytics,
  KnowledgeGapItem,
  KnowledgeGapStatus,
  KnowledgeGapsResponse,
  UnansweredQuestionItem,
} from './types';
import {
  AlertCircle,
  HelpCircle,
  Search,
  Filter,
  CheckCircle2,
  Clock,
  FileQuestion,
  FileText,
  Users,
  Building2,
  ChevronRight,
  X,
  Edit3,
  Save,
  CheckCircle,
  ArrowUpRight,
  TrendingUp,
  RefreshCw,
  Loader2,
  MessageSquare,
  ShieldAlert,
} from 'lucide-react';

interface KnowledgeGapsViewProps {
  initialDepartmentId?: string;
}

export const KnowledgeGapsView: React.FC<KnowledgeGapsViewProps> = ({ initialDepartmentId }) => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const isManager = user?.role === 'MANAGER';
  const isEmployee = user?.role === 'EMPLOYEE';

  // Filters & State
  const [analytics, setAnalytics] = useState<KnowledgeGapAnalytics | null>(null);
  const [gaps, setGaps] = useState<KnowledgeGapItem[]>([]);
  const [departments, setDepartments] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [analyticsLoading, setAnalyticsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedDepartmentId, setSelectedDepartmentId] = useState<string>(
    initialDepartmentId || (isManager && user?.departmentId ? user.departmentId : '')
  );
  const [selectedStatus, setSelectedStatus] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'lastSeenAt' | 'occurrences' | 'createdAt'>('lastSeenAt');

  // Pagination
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalGaps, setTotalGaps] = useState(0);

  // Selected Gap for Detail Drawer
  const [selectedGap, setSelectedGap] = useState<KnowledgeGapItem | null>(null);
  const [gapDetailsLoading, setGapDetailsLoading] = useState(false);
  const [editingNotes, setEditingNotes] = useState('');
  const [editingTitle, setEditingTitle] = useState('');
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [savingNotes, setSavingNotes] = useState(false);
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Employee-specific state
  const [employeeQuestions, setEmployeeQuestions] = useState<UnansweredQuestionItem[]>([]);
  const [employeeLoading, setEmployeeLoading] = useState(false);

  // Status Styling Config
  const statusConfig: Record<
    KnowledgeGapStatus,
    { label: string; bg: string; color: string; border: string; icon: React.ReactNode }
  > = {
    NEW: {
      label: 'New Gap',
      bg: '#EFF6FF',
      color: '#2563A6',
      border: '#BFDBFE',
      icon: <HelpCircle size={12} />,
    },
    UNDER_REVIEW: {
      label: 'Under Review',
      bg: '#FEF7ED',
      color: '#A15C00',
      border: '#FCDAAA',
      icon: <Clock size={12} />,
    },
    DOCUMENTATION_REQUIRED: {
      label: 'Docs Required',
      bg: '#FDF2F8',
      color: '#BE185D',
      border: '#FBCFE8',
      icon: <FileQuestion size={12} />,
    },
    RESOLVED: {
      label: 'Resolved',
      bg: '#F0FBF4',
      color: '#16803C',
      border: '#BBF0CE',
      icon: <CheckCircle2 size={12} />,
    },
    DISMISSED: {
      label: 'Dismissed',
      bg: '#F1F5F9',
      color: '#64748B',
      border: '#CBD5E1',
      icon: <X size={12} />,
    },
  };

  // Fetch departments list for admin filter
  useEffect(() => {
    if (isAdmin) {
      api
        .get('/departments')
        .then((res) => {
          setDepartments(res.data);
        })
        .catch((err) => console.error('Failed to load departments:', err));
    }
  }, [isAdmin]);

  // Fetch analytics
  const fetchAnalytics = useCallback(async () => {
    if (isEmployee) return;
    try {
      setAnalyticsLoading(true);
      const params: any = {};
      if (selectedDepartmentId) params.departmentId = selectedDepartmentId;
      const res = await api.get<KnowledgeGapAnalytics>('/knowledge-gaps/analytics', { params });
      setAnalytics(res.data);
    } catch (err: any) {
      console.error('Failed to fetch knowledge gap analytics:', err);
    } finally {
      setAnalyticsLoading(false);
    }
  }, [isEmployee, selectedDepartmentId]);

  // Fetch gaps list
  const fetchGaps = useCallback(async () => {
    if (isEmployee) return;
    try {
      setLoading(true);
      setError(null);
      const params: any = {
        page,
        limit: 10,
        sortBy,
        sortOrder: 'desc',
      };
      if (selectedDepartmentId) params.departmentId = selectedDepartmentId;
      if (selectedStatus) params.status = selectedStatus;
      if (searchQuery.trim()) params.search = searchQuery.trim();

      const res = await api.get<KnowledgeGapsResponse>('/knowledge-gaps', { params });
      setGaps(res.data.gaps);
      setTotalPages(res.data.totalPages || 1);
      setTotalGaps(res.data.total || 0);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to load knowledge gaps.');
    } finally {
      setLoading(false);
    }
  }, [isEmployee, page, sortBy, selectedDepartmentId, selectedStatus, searchQuery]);

  // Fetch employee questions if employee
  const fetchEmployeeQuestions = useCallback(async () => {
    if (!isEmployee) return;
    try {
      setEmployeeLoading(true);
      const res = await api.get<UnansweredQuestionItem[]>('/knowledge-gaps/my-questions');
      setEmployeeQuestions(res.data);
    } catch (err) {
      console.error('Failed to load employee questions:', err);
    } finally {
      setEmployeeLoading(false);
    }
  }, [isEmployee]);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  useEffect(() => {
    fetchGaps();
  }, [fetchGaps]);

  useEffect(() => {
    fetchEmployeeQuestions();
  }, [fetchEmployeeQuestions]);

  // Open Gap Details in Drawer
  const handleOpenGapDetails = async (gapId: string) => {
    try {
      setGapDetailsLoading(true);
      const res = await api.get<KnowledgeGapItem>(`/knowledge-gaps/${gapId}`);
      setSelectedGap(res.data);
      setEditingNotes(res.data.notes || '');
      setEditingTitle(res.data.title);
      setIsEditingTitle(false);
      setActionSuccess(null);
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Failed to load gap details');
    } finally {
      setGapDetailsLoading(false);
    }
  };

  // Update Status
  const handleStatusChange = async (newStatus: KnowledgeGapStatus) => {
    if (!selectedGap) return;
    try {
      setStatusUpdating(true);
      const res = await api.patch<KnowledgeGapItem>(`/knowledge-gaps/${selectedGap.id}`, {
        status: newStatus,
      });
      setSelectedGap(res.data);
      setActionSuccess(`Status updated to ${statusConfig[newStatus].label}`);
      setTimeout(() => setActionSuccess(null), 3000);
      fetchGaps();
      fetchAnalytics();
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Failed to update status');
    } finally {
      setStatusUpdating(false);
    }
  };

  // Save Notes
  const handleSaveNotes = async () => {
    if (!selectedGap) return;
    try {
      setSavingNotes(true);
      const res = await api.patch<KnowledgeGapItem>(`/knowledge-gaps/${selectedGap.id}`, {
        notes: editingNotes,
      });
      setSelectedGap(res.data);
      setActionSuccess('Internal notes saved successfully');
      setTimeout(() => setActionSuccess(null), 3000);
      fetchGaps();
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Failed to save notes');
    } finally {
      setSavingNotes(false);
    }
  };

  // Save Title
  const handleSaveTitle = async () => {
    if (!selectedGap || !editingTitle.trim()) return;
    try {
      const res = await api.patch<KnowledgeGapItem>(`/knowledge-gaps/${selectedGap.id}`, {
        title: editingTitle.trim(),
      });
      setSelectedGap(res.data);
      setIsEditingTitle(false);
      setActionSuccess('Topic title updated');
      setTimeout(() => setActionSuccess(null), 3000);
      fetchGaps();
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Failed to update title');
    }
  };

  // Format date helper
  const formatDate = (isoString?: string | null) => {
    if (!isoString) return '—';
    const d = new Date(isoString);
    return d.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  const formatRelativeTime = (isoString?: string | null) => {
    if (!isoString) return '—';
    const diffMs = Date.now() - new Date(isoString).getTime();
    const mins = Math.floor(diffMs / (60 * 1000));
    const hours = Math.floor(diffMs / (3600 * 1000));
    const days = Math.floor(diffMs / (86400 * 1000));

    if (mins < 2) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    if (hours < 24) return `${hours}h ago`;
    if (days === 1) return 'Yesterday';
    if (days < 30) return `${days}d ago`;
    return formatDate(isoString);
  };

  // ─── EMPLOYEE VIEW ──────────────────────────────────────────────────────────
  if (isEmployee) {
    return (
      <div className="page-enter">
        <div className="page-header">
          <h1 className="page-title">My Unanswered Questions</h1>
          <p className="page-subtitle">
            Questions you asked the AI Assistant where organizational documentation was missing or insufficient.
          </p>
        </div>

        <div className="ks-card">
          <div
            style={{
              padding: '16px 20px',
              borderBottom: '1px solid var(--border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <HelpCircle size={16} style={{ color: 'var(--brand)' }} />
              <span style={{ fontWeight: 600, fontSize: '13.5px', color: 'var(--text-primary)' }}>
                Questions Recorded ({employeeQuestions.length})
              </span>
            </div>
            <button
              onClick={fetchEmployeeQuestions}
              disabled={employeeLoading}
              className="btn-secondary"
              style={{ padding: '4px 10px', fontSize: '12px' }}
            >
              <RefreshCw size={12} className={employeeLoading ? 'animate-spin' : ''} />
              Refresh
            </button>
          </div>

          <div style={{ padding: '0' }}>
            {employeeLoading ? (
              <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>
                <Loader2 size={24} className="animate-spin" style={{ margin: '0 auto 8px' }} />
                <p style={{ fontSize: '13px' }}>Loading your questions...</p>
              </div>
            ) : employeeQuestions.length === 0 ? (
              <div style={{ padding: '48px 24px', textAlign: 'center', color: 'var(--text-muted)' }}>
                <CheckCircle size={32} style={{ color: 'var(--success-text)', margin: '0 auto 12px' }} />
                <p style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '4px' }}>
                  No unanswered questions recorded
                </p>
                <p style={{ fontSize: '13px', maxWidth: '380px', margin: '0 auto' }}>
                  When you ask questions in the AI Assistant that cannot be answered by existing documents, they
                  will be listed here so you can check when managers add the missing documentation.
                </p>
              </div>
            ) : (
              <div>
                {employeeQuestions.map((q) => {
                  const gap = q.knowledgeGap;
                  const isResolved = gap?.status === 'RESOLVED';
                  const gapStatusLabel =
                    gap?.status === 'UNDER_REVIEW'
                      ? 'Under Review by Team'
                      : gap?.status === 'DOCUMENTATION_REQUIRED'
                        ? 'Documentation Required'
                        : gap?.status === 'DISMISSED'
                          ? 'Dismissed'
                          : 'Awaiting Team Review';
                  return (
                    <div
                      key={q.id}
                      style={{
                        padding: '16px 20px',
                        borderBottom: '1px solid var(--border)',
                        display: 'flex',
                        alignItems: 'flex-start',
                        justifyContent: 'space-between',
                        gap: '16px',
                      }}
                    >
                      <div style={{ flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                          <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>
                            "{q.question}"
                          </span>
                        </div>

                        {gap && (
                          <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '6px' }}>
                            Associated Topic: <strong style={{ color: 'var(--text-primary)' }}>{gap.title}</strong>
                          </div>
                        )}

                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '12px', color: 'var(--text-muted)' }}>
                          <span>Asked {formatRelativeTime(q.createdAt)}</span>
                        </div>
                      </div>

                      <div>
                        {isResolved ? (
                          <span
                            className="badge badge-success"
                            style={{ display: 'flex', alignItems: 'center', gap: '4px' }}
                          >
                            <CheckCircle size={12} />
                            Documented & Resolved
                          </span>
                        ) : (
                          <span
                            className={`badge ${gap?.status === 'DISMISSED' ? '' : 'badge-warning'}`}
                            style={{ display: 'flex', alignItems: 'center', gap: '4px' }}
                          >
                            <Clock size={12} />
                            {gapStatusLabel}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ─── ADMIN & MANAGER VIEW ───────────────────────────────────────────────────
  return (
    <div className="page-enter">
      {/* Page Header */}
      <div
        className="page-header"
        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}
      >
        <div>
          <h1 className="page-title">Knowledge Gap Detection</h1>
          <p className="page-subtitle">
            AI-driven identification of missing, insufficient, or unavailable organizational knowledge based on employee queries.
          </p>
        </div>
        <button
          onClick={() => {
            fetchAnalytics();
            fetchGaps();
          }}
          disabled={loading || analyticsLoading}
          className="btn-secondary"
        >
          <RefreshCw size={14} className={loading || analyticsLoading ? 'animate-spin' : ''} />
          Refresh
        </button>
      </div>

      {/* Metrics Row */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: '12px',
          marginBottom: '20px',
        }}
      >
        <div className="metric-card">
          <span className="metric-label">Unanswered Questions</span>
          <div className="metric-value">
            {analyticsLoading ? '...' : analytics?.totalUnansweredQuestions || 0}
          </div>
          <div className="metric-sub">Questions with missing documentation</div>
        </div>

        <div className="metric-card">
          <span className="metric-label">Active Knowledge Gaps</span>
          <div className="metric-value" style={{ color: 'var(--brand)' }}>
            {analyticsLoading
              ? '...'
              : (analytics?.newGaps || 0) +
                (analytics?.underReviewGaps || 0) +
                (analytics?.docRequiredGaps || 0)}
          </div>
          <div className="metric-sub">
            {analytics?.newGaps || 0} new · {analytics?.underReviewGaps || 0} in review
          </div>
        </div>

        <div className="metric-card">
          <span className="metric-label">Documentation Required</span>
          <div className="metric-value" style={{ color: '#BE185D' }}>
            {analyticsLoading ? '...' : analytics?.docRequiredGaps || 0}
          </div>
          <div className="metric-sub">Marked as high priority for authors</div>
        </div>

        <div className="metric-card">
          <span className="metric-label">Resolved Topics</span>
          <div className="metric-value" style={{ color: 'var(--success-text)' }}>
            {analyticsLoading ? '...' : analytics?.resolvedGaps || 0}
          </div>
          <div className="metric-sub">Addressed by newly published docs</div>
        </div>
      </div>

      {/* Top Affected Departments (Admin view or multi-department) */}
      {isAdmin && analytics?.topAffectedDepartments && analytics.topAffectedDepartments.length > 0 && (
        <div className="ks-card" style={{ marginBottom: '20px', padding: '16px 20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
            <TrendingUp size={15} style={{ color: 'var(--brand)' }} />
            <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
              Departments with Highest Knowledge Deficits
            </span>
          </div>
          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
            {analytics.topAffectedDepartments.slice(0, 4).map((dept) => (
              <div
                key={dept.departmentId || 'org-wide'}
                onClick={() => {
                  setSelectedDepartmentId(dept.departmentId || '');
                  setPage(1);
                }}
                style={{
                  flex: '1 1 200px',
                  padding: '10px 14px',
                  borderRadius: '6px',
                  border:
                    selectedDepartmentId === (dept.departmentId || '')
                      ? '1px solid var(--brand)'
                      : '1px solid var(--border)',
                  backgroundColor:
                    selectedDepartmentId === (dept.departmentId || '')
                      ? 'var(--brand-subtle)'
                      : 'var(--bg-page)',
                  cursor: 'pointer',
                  transition: 'all 150ms ease',
                }}
              >
                <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
                  {dept.departmentName}
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                  {dept.gapCount} gap{dept.gapCount !== 1 ? 's' : ''} · {dept.questionCount} question
                  {dept.questionCount !== 1 ? 's' : ''}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div
        className="ks-card"
        style={{
          padding: '16px 20px',
          marginBottom: '16px',
          display: 'flex',
          gap: '12px',
          alignItems: 'center',
          flexWrap: 'wrap',
        }}
      >
        {/* Search */}
        <div style={{ flex: '1 1 240px', position: 'relative' }}>
          <Search
            size={14}
            style={{
              position: 'absolute',
              left: '10px',
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-muted)',
            }}
          />
          <input
            type="text"
            className="ks-input"
            placeholder="Search topics, questions, or notes..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            style={{ paddingLeft: '32px' }}
          />
        </div>

        {/* Status Filter */}
        <div style={{ width: '180px' }}>
          <select
            className="ks-select"
            value={selectedStatus}
            onChange={(e) => {
              setSelectedStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Statuses</option>
            <option value="NEW">New Gaps</option>
            <option value="UNDER_REVIEW">Under Review</option>
            <option value="DOCUMENTATION_REQUIRED">Documentation Required</option>
            <option value="RESOLVED">Resolved</option>
            <option value="DISMISSED">Dismissed</option>
          </select>
        </div>

        {/* Department Filter (Admin only) */}
        {isAdmin && (
          <div style={{ width: '180px' }}>
            <select
              className="ks-select"
              value={selectedDepartmentId}
              onChange={(e) => {
                setSelectedDepartmentId(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Sort By */}
        <div style={{ width: '160px' }}>
          <select
            className="ks-select"
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value as any);
              setPage(1);
            }}
          >
            <option value="lastSeenAt">Recently Asked</option>
            <option value="occurrences">Most Occurrences</option>
            <option value="createdAt">First Identified</option>
          </select>
        </div>

        {/* Clear Filters */}
        {(searchQuery || selectedStatus || (isAdmin && selectedDepartmentId)) && (
          <button
            className="btn-secondary"
            onClick={() => {
              setSearchQuery('');
              setSelectedStatus('');
              if (isAdmin) setSelectedDepartmentId('');
              setPage(1);
            }}
            style={{ padding: '8px 12px' }}
          >
            <X size={13} />
            Reset
          </button>
        )}
      </div>

      {/* Main Table / Gaps List */}
      <div className="ks-card" style={{ overflow: 'hidden' }}>
        <div
          style={{
            padding: '14px 20px',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text-primary)' }}>
            Identified Knowledge Topics ({totalGaps})
          </span>
          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
            Page {page} of {totalPages}
          </span>
        </div>

        {loading ? (
          <div style={{ padding: '48px', textAlign: 'center', color: 'var(--text-muted)' }}>
            <Loader2 size={24} className="animate-spin" style={{ margin: '0 auto 8px' }} />
            <p style={{ fontSize: '13px' }}>Analyzing knowledge gaps...</p>
          </div>
        ) : error ? (
          <div style={{ padding: '32px 24px', textAlign: 'center', color: 'var(--error-text)' }}>
            <AlertCircle size={28} style={{ margin: '0 auto 8px' }} />
            <p style={{ fontSize: '14px', fontWeight: 600 }}>{error}</p>
          </div>
        ) : gaps.length === 0 ? (
          <div style={{ padding: '60px 24px', textAlign: 'center', color: 'var(--text-muted)' }}>
            <CheckCircle2 size={36} style={{ color: 'var(--brand)', margin: '0 auto 12px' }} />
            <h3 style={{ fontSize: '15px', color: 'var(--text-primary)', marginBottom: '4px' }}>
              No Knowledge Gaps Found
            </h3>
            <p style={{ fontSize: '13px', maxWidth: '380px', margin: '0 auto' }}>
              {searchQuery || selectedStatus || selectedDepartmentId
                ? 'No gaps match the selected filters. Try broadening your search.'
                : 'Questions asked to the AI Knowledge Assistant currently find adequate answers in your published documents.'}
            </p>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="ks-table">
              <thead>
                <tr>
                  <th>Topic Title & Representative Question</th>
                  <th>Department</th>
                  <th>Frequency & Impact</th>
                  <th>Status</th>
                  <th>Last Occurrence</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {gaps.map((gap) => {
                  const cfg = statusConfig[gap.status] || statusConfig.NEW;
                  return (
                    <tr
                      key={gap.id}
                      onClick={() => handleOpenGapDetails(gap.id)}
                      style={{ cursor: 'pointer' }}
                    >
                      <td style={{ maxWidth: '360px' }}>
                        <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: '3px' }}>
                          {gap.title}
                        </div>
                        {gap.description && (
                          <div
                            style={{
                              fontSize: '12px',
                              color: 'var(--text-secondary)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            "{gap.description}"
                          </div>
                        )}
                        {gap.notes && (
                          <div
                            style={{
                              fontSize: '11px',
                              color: 'var(--text-muted)',
                              marginTop: '2px',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px',
                            }}
                          >
                            <FileText size={10} /> Note: {gap.notes.slice(0, 50)}...
                          </div>
                        )}
                      </td>

                      <td>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '2px 8px',
                            borderRadius: '4px',
                            backgroundColor: 'var(--bg-page)',
                            border: '1px solid var(--border)',
                            fontSize: '12px',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          <Building2 size={11} />
                          {gap.department?.name || 'Organization-wide'}
                        </span>
                      </td>

                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span
                            style={{
                              fontWeight: 700,
                              fontSize: '13.5px',
                              color: 'var(--text-primary)',
                            }}
                          >
                            {gap.occurrences}x
                          </span>
                          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                            ({gap.distinctUsersCount} employee{gap.distinctUsersCount !== 1 ? 's' : ''})
                          </span>
                        </div>
                      </td>

                      <td>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '3px 8px',
                            borderRadius: '4px',
                            fontSize: '11.5px',
                            fontWeight: 600,
                            backgroundColor: cfg.bg,
                            color: cfg.color,
                            border: `1px solid ${cfg.border}`,
                          }}
                        >
                          {cfg.icon}
                          {cfg.label}
                        </span>
                      </td>

                      <td style={{ color: 'var(--text-secondary)', fontSize: '12.5px' }}>
                        {formatRelativeTime(gap.lastSeenAt)}
                      </td>

                      <td style={{ textAlign: 'right' }}>
                        <button
                          className="btn-secondary"
                          style={{ padding: '4px 10px', fontSize: '12px' }}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenGapDetails(gap.id);
                          }}
                        >
                          Manage
                          <ChevronRight size={12} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination controls */}
        {totalPages > 1 && (
          <div
            style={{
              padding: '12px 20px',
              borderTop: '1px solid var(--border)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <button
              className="btn-secondary"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              style={{ padding: '6px 12px', fontSize: '12.5px' }}
            >
              Previous
            </button>
            <span style={{ fontSize: '12.5px', color: 'var(--text-secondary)' }}>
              Page {page} of {totalPages}
            </span>
            <button
              className="btn-secondary"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              style={{ padding: '6px 12px', fontSize: '12.5px' }}
            >
              Next
            </button>
          </div>
        )}
      </div>

      {/* ─── DETAIL DRAWER / MODAL ────────────────────────────────────────── */}
      {selectedGap && (
        <div
          className="modal-overlay"
          onClick={() => setSelectedGap(null)}
          style={{ zIndex: 1000 }}
        >
          <div
            className="modal-panel"
            style={{ maxWidth: '680px', width: '95%', maxHeight: '90vh', overflowY: 'auto' }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="modal-header">
              <div style={{ flex: 1, minWidth: 0, paddingRight: '12px' }}>
                {isEditingTitle ? (
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <input
                      type="text"
                      className="ks-input"
                      value={editingTitle}
                      onChange={(e) => setEditingTitle(e.target.value)}
                      style={{ fontSize: '14px', fontWeight: 600 }}
                    />
                    <button className="btn-primary" onClick={handleSaveTitle} style={{ padding: '6px 12px' }}>
                      <Save size={13} />
                    </button>
                    <button
                      className="btn-secondary"
                      onClick={() => setIsEditingTitle(false)}
                      style={{ padding: '6px 12px' }}
                    >
                      <X size={13} />
                    </button>
                  </div>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span className="modal-title" style={{ fontSize: '16px' }}>
                      {selectedGap.title}
                    </span>
                    <button
                      onClick={() => setIsEditingTitle(true)}
                      style={{
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        color: 'var(--text-muted)',
                        padding: '2px',
                      }}
                      title="Edit topic title"
                    >
                      <Edit3 size={13} />
                    </button>
                  </div>
                )}
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  Identified on {formatDate(selectedGap.firstSeenAt)} · Last asked {formatRelativeTime(selectedGap.lastSeenAt)}
                </div>
              </div>

              <button
                onClick={() => setSelectedGap(null)}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: 'var(--text-muted)',
                  padding: '4px',
                }}
              >
                <X size={18} />
              </button>
            </div>

            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Action feedback */}
              {actionSuccess && (
                <div className="alert alert-success" style={{ padding: '8px 12px', fontSize: '13px' }}>
                  <CheckCircle size={14} />
                  <span>{actionSuccess}</span>
                </div>
              )}

              {/* Status and Action Buttons */}
              <div
                style={{
                  padding: '14px',
                  borderRadius: '6px',
                  backgroundColor: 'var(--bg-page)',
                  border: '1px solid var(--border)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                  <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-secondary)' }}>
                    Current Status:
                  </span>
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '3px 10px',
                      borderRadius: '4px',
                      fontSize: '12px',
                      fontWeight: 600,
                      backgroundColor: statusConfig[selectedGap.status].bg,
                      color: statusConfig[selectedGap.status].color,
                      border: `1px solid ${statusConfig[selectedGap.status].border}`,
                    }}
                  >
                    {statusConfig[selectedGap.status].icon}
                    {statusConfig[selectedGap.status].label}
                  </span>
                </div>

                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginBottom: '8px' }}>
                  Change Governance Status:
                </div>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  <button
                    className="btn-secondary"
                    disabled={statusUpdating || selectedGap.status === 'UNDER_REVIEW'}
                    onClick={() => handleStatusChange('UNDER_REVIEW')}
                    style={{ padding: '5px 10px', fontSize: '12px' }}
                  >
                    Under Review
                  </button>
                  <button
                    className="btn-secondary"
                    disabled={statusUpdating || selectedGap.status === 'DOCUMENTATION_REQUIRED'}
                    onClick={() => handleStatusChange('DOCUMENTATION_REQUIRED')}
                    style={{ padding: '5px 10px', fontSize: '12px' }}
                  >
                    Mark Docs Required
                  </button>
                  <button
                    className="btn-primary"
                    disabled={statusUpdating || selectedGap.status === 'RESOLVED'}
                    onClick={() => handleStatusChange('RESOLVED')}
                    style={{
                      padding: '5px 10px',
                      fontSize: '12px',
                      backgroundColor: 'var(--success-text)',
                      borderColor: 'var(--success-text)',
                    }}
                  >
                    <CheckCircle2 size={13} />
                    Mark Resolved
                  </button>
                  <button
                    className="btn-secondary"
                    disabled={statusUpdating || selectedGap.status === 'DISMISSED'}
                    onClick={() => handleStatusChange('DISMISSED')}
                    style={{ padding: '5px 10px', fontSize: '12px', color: 'var(--text-muted)' }}
                  >
                    Dismiss
                  </button>
                </div>

                {selectedGap.resolvedAt && selectedGap.resolvedBy && (
                  <div
                    style={{
                      marginTop: '10px',
                      paddingTop: '8px',
                      borderTop: '1px solid var(--border)',
                      fontSize: '11.5px',
                      color: 'var(--success-text)',
                    }}
                  >
                    Resolved on {formatDate(selectedGap.resolvedAt)} by {selectedGap.resolvedBy.name}
                  </div>
                )}
              </div>

              {/* Topic Metadata Grid */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: '12px',
                }}
              >
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: '6px',
                    border: '1px solid var(--border)',
                    backgroundColor: 'var(--bg-content)',
                  }}
                >
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Department Context
                  </span>
                  <div style={{ fontWeight: 600, fontSize: '13px', marginTop: '3px' }}>
                    {selectedGap.department?.name || 'Organization-wide'}
                  </div>
                </div>

                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: '6px',
                    border: '1px solid var(--border)',
                    backgroundColor: 'var(--bg-content)',
                  }}
                >
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Frequency & Impact
                  </span>
                  <div style={{ fontWeight: 600, fontSize: '13px', marginTop: '3px' }}>
                    {selectedGap.occurrences} queries from {selectedGap.distinctUsersCount} unique employee
                    {selectedGap.distinctUsersCount !== 1 ? 's' : ''}
                  </div>
                </div>
              </div>

              {/* Internal Notes */}
              <div>
                <label className="ks-label" style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Internal Governance Notes</span>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 'normal' }}>
                    Visible only to Admins & Managers
                  </span>
                </label>
                <textarea
                  className="ks-input"
                  rows={3}
                  placeholder="Add notes about who owns this documentation, planned wiki articles, or review decisions..."
                  value={editingNotes}
                  onChange={(e) => setEditingNotes(e.target.value)}
                  style={{ resize: 'vertical', fontSize: '13px', lineHeight: 1.5 }}
                />
                <div style={{ marginTop: '6px', display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    className="btn-secondary"
                    onClick={handleSaveNotes}
                    disabled={savingNotes}
                    style={{ padding: '5px 12px', fontSize: '12px' }}
                  >
                    {savingNotes ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}
                    Save Notes
                  </button>
                </div>
              </div>

              {/* Related Questions List */}
              <div>
                <span className="ks-label" style={{ marginBottom: '8px' }}>
                  Related Employee Questions ({selectedGap.questions?.length || 0})
                </span>

                <div
                  style={{
                    border: '1px solid var(--border)',
                    borderRadius: '6px',
                    maxHeight: '260px',
                    overflowY: 'auto',
                    backgroundColor: 'var(--bg-page)',
                  }}
                >
                  {selectedGap.questions && selectedGap.questions.length > 0 ? (
                    selectedGap.questions.map((q, idx) => (
                      <div
                        key={q.id}
                        style={{
                          padding: '10px 14px',
                          borderBottom:
                            idx < (selectedGap.questions?.length || 0) - 1
                              ? '1px solid var(--border)'
                              : 'none',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                          <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
                            "{q.question}"
                          </span>
                          <span style={{ fontSize: '11px', color: 'var(--text-muted)', flexShrink: 0 }}>
                            {formatRelativeTime(q.createdAt)}
                          </span>
                        </div>
                        <div
                          style={{
                            fontSize: '11.5px',
                            color: 'var(--text-muted)',
                            marginTop: '4px',
                            display: 'flex',
                            gap: '12px',
                          }}
                        >
                          <span>Asked by: {q.user?.name || 'Employee'}</span>
                          {q.department?.name && <span>Dept: {q.department.name}</span>}
                        </div>
                      </div>
                    ))
                  ) : (
                    <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
                      No question records found.
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="modal-footer">
              <button className="btn-secondary" onClick={() => setSelectedGap(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
