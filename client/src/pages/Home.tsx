import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { AppLayout } from '../components/AppLayout';
import { DocumentLibrary } from '../components/documents/DocumentLibrary';
import { AiAssistant } from '../components/AiAssistant';
import { KnowledgeGapsView } from '../components/knowledge-gaps/KnowledgeGapsView';
import {
  Users,
  Building2,
  CheckCircle,
  AlertCircle,
  X,
  Plus,
  Search,
  ClipboardList,
  BookOpen,
  Sparkles,
  FileText,
  ArrowRight,
  ChevronRight,
} from 'lucide-react';

// ─── Data Types ─────────────────────────────────────────────────────────────

interface Department {
  id: string;
  name: string;
  manager: { id: string; name: string; email: string; role: string } | null;
  memberCount: number;
}

interface UserItem {
  id: string;
  name: string;
  email: string;
  role: string;
  departmentName?: string | null;
  isPrimaryAdmin?: boolean;
  departmentMemberships: Array<{
    departmentId: string;
    departmentName: string;
    role: 'MANAGER' | 'EMPLOYEE';
  }>;
}

interface DashboardAiSource {
  documentId: string;
  documentTitle: string;
  pageNumber?: number | null;
  startPage?: number | null;
  endPage?: number | null;
  chunkIndex: number;
}

interface DashboardAiAnswer {
  answer: string;
  hasSufficientEvidence: boolean;
  sources: DashboardAiSource[];
  confidence: string;
  provider: string;
}

// ─── Role badge helper ────────────────────────────────────────────────────────

const RoleBadge: React.FC<{ role: string }> = ({ role }) => {
  const cls =
    role === 'ADMIN'
      ? 'badge badge-admin'
      : role === 'MANAGER'
      ? 'badge badge-manager'
      : 'badge badge-employee';
  return (
    <span className={cls}>
      {role.charAt(0) + role.slice(1).toLowerCase()}
    </span>
  );
};

// ─── Metric card helper ──────────────────────────────────────────────────────

interface MetricProps {
  label: string;
  value: string | number;
  sub?: string;
}

const Metric: React.FC<MetricProps> = ({ label, value, sub }) => (
  <div className="metric-card">
    <span className="metric-label">{label}</span>
    <div className="metric-value">{value}</div>
    {sub && <div className="metric-sub">{sub}</div>}
  </div>
);

// ─── Skeleton loader ─────────────────────────────────────────────────────────

const SkeletonRow: React.FC = () => (
  <tr>
    {[60, 40, 20, 20, 15].map((w, i) => (
      <td key={i} style={{ padding: '12px 14px' }}>
        <div className="skeleton" style={{ height: '14px', width: `${w}%` }} />
      </td>
    ))}
  </tr>
);

// ─── Empty state helper ──────────────────────────────────────────────────────

const EmptyState: React.FC<{ icon: React.ReactNode; title: string; body: string }> = ({ icon, title, body }) => (
  <div style={{
    padding: '48px 24px',
    textAlign: 'center',
    color: 'var(--text-muted)',
  }}>
    <div style={{ marginBottom: '12px', color: 'var(--border)' }}>{icon}</div>
    <p style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>{title}</p>
    <p style={{ fontSize: '13px', maxWidth: '340px', margin: '0 auto' }}>{body}</p>
  </div>
);

// ─── Feedback banner ─────────────────────────────────────────────────────────

const FeedbackBanner: React.FC<{
  msg: { type: 'success' | 'error'; text: string } | null;
  onDismiss: () => void;
}> = ({ msg, onDismiss }) => {
  if (!msg) return null;
  return (
    <div className={`alert ${msg.type === 'success' ? 'alert-success' : 'alert-error'}`}
      style={{ marginBottom: '20px' }}
    >
      {msg.type === 'success'
        ? <CheckCircle size={15} style={{ flexShrink: 0 }} />
        : <AlertCircle size={15} style={{ flexShrink: 0 }} />
      }
      <span style={{ flex: 1 }}>{msg.text}</span>
      <button
        onClick={onDismiss}
        style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '0', color: 'inherit', opacity: 0.7 }}
      >
        <X size={14} />
      </button>
    </div>
  );
};

// ─── Main Component ──────────────────────────────────────────────────────────

export const Home: React.FC = () => {
  const { user, refetchUser } = useAuth();
  const [activePage, setActivePage] = useState('overview');
  const [departments, setDepartments] = useState<Department[]>([]);
  const [usersList, setUsersList] = useState<UserItem[]>([]);
  const [gapCount, setGapCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Invite modal state
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [invitePassword, setInvitePassword] = useState('');
  const [inviteMemberships, setInviteMemberships] = useState<Array<{
    departmentId: string;
    role: 'MANAGER' | 'EMPLOYEE';
  }>>([{ departmentId: '', role: 'EMPLOYEE' }]);
  const [membershipUserId, setMembershipUserId] = useState<string | null>(null);
  const [newMembershipDepartmentId, setNewMembershipDepartmentId] = useState('');
  const [newMembershipRole, setNewMembershipRole] = useState<'MANAGER' | 'EMPLOYEE'>('EMPLOYEE');

  // Add Department modal state
  const [showDeptModal, setShowDeptModal] = useState(false);
  const [newDeptName, setNewDeptName] = useState('');

  // Member search
  const [memberSearch, setMemberSearch] = useState('');
  const [assistantQuestion, setAssistantQuestion] = useState('');
  const [assistantAnswer, setAssistantAnswer] = useState<DashboardAiAnswer | null>(null);
  const [assistantError, setAssistantError] = useState('');
  const [assistantLoading, setAssistantLoading] = useState(false);

  const handleAssistantAsk = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const question = assistantQuestion.trim();
    if (!question || assistantLoading) return;

    setAssistantLoading(true);
    setAssistantError('');
    setAssistantAnswer(null);
    try {
      const { data } = await api.post<DashboardAiAnswer>('/ai/ask', { question });
      setAssistantAnswer(data);
    } catch (error: any) {
      setAssistantError(error.response?.data?.message || 'Could not get an answer. Please try again.');
    } finally {
      setAssistantLoading(false);
    }
  };

  const fetchData = async () => {
    try {
      setLoading(true);
      const [deptsRes, usersRes] = await Promise.all([
        api.get('/departments'),
        api.get('/users'),
      ]);
      setDepartments(deptsRes.data);
      setUsersList(usersRes.data);

      if (user?.role === 'ADMIN' || user?.role === 'MANAGER') {
        try {
          const gapRes = await api.get('/knowledge-gaps/analytics');
          setGapCount(gapRes.data.totalGaps || 0);
        } catch {
          // Non-critical metric fetch
        }
      }
    } catch (err) {
      console.error('Failed to load data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [user?.departmentId, user?.role]);

  const handleCreateDept = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/departments', { name: newDeptName });
      setFeedback({ type: 'success', text: `Department "${newDeptName}" created successfully.` });
      setNewDeptName('');
      setShowDeptModal(false);
      fetchData();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.response?.data?.message || 'Failed to create department.' });
      setShowDeptModal(false);
    }
  };

  const handleInviteUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const memberships = user?.role === 'MANAGER'
        ? [{ departmentId: user.departmentId || '', role: 'EMPLOYEE' as const }]
        : inviteMemberships.filter((membership) => membership.departmentId);
      await api.post('/users/invite', {
        name: inviteName,
        email: inviteEmail,
        password: invitePassword,
        role: memberships[0]?.role || 'EMPLOYEE',
        memberships,
      });
      setFeedback({ type: 'success', text: `${inviteName} has been added to KnowSphere.` });
      setInviteName(''); setInviteEmail(''); setInvitePassword('');
      setInviteMemberships([{ departmentId: '', role: 'EMPLOYEE' }]);
      setShowInviteModal(false);
      fetchData();
      refetchUser();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.response?.data?.message || 'Failed to invite user.' });
      setShowInviteModal(false);
    }
  };

  const handleAddMembership = async () => {
    if (!membershipUserId || !newMembershipDepartmentId) return;
    try {
      await api.post(`/users/${membershipUserId}/departments`, {
        departmentId: newMembershipDepartmentId,
        role: newMembershipRole,
      });
      setNewMembershipDepartmentId('');
      setFeedback({ type: 'success', text: 'Department membership added.' });
      await fetchData();
    } catch (error: any) {
      setFeedback({ type: 'error', text: error.response?.data?.message || 'Could not add membership.' });
    }
  };

  const handleChangeMembershipRole = async (userId: string, departmentId: string, role: 'MANAGER' | 'EMPLOYEE') => {
    try {
      await api.patch(`/users/${userId}/departments/${departmentId}`, { role });
      setFeedback({ type: 'success', text: 'Department role updated.' });
      await fetchData();
    } catch (error: any) {
      setFeedback({ type: 'error', text: error.response?.data?.message || 'Could not update department role.' });
    }
  };

  const handleRemoveMembership = async (userId: string, departmentId: string) => {
    try {
      await api.delete(`/users/${userId}/departments/${departmentId}`);
      setFeedback({ type: 'success', text: 'Department membership removed.' });
      await fetchData();
    } catch (error: any) {
      setFeedback({ type: 'error', text: error.response?.data?.message || 'Could not remove membership.' });
    }
  };

  if (!user) return null;

  const isAdmin = user.role === 'ADMIN';
  const isManager = user.role === 'MANAGER';
  const isEmployee = user.role === 'EMPLOYEE';

  const filteredMembers = usersList.filter(m =>
    m.name.toLowerCase().includes(memberSearch.toLowerCase()) ||
    m.email.toLowerCase().includes(memberSearch.toLowerCase())
  );

  const adminCount = usersList.filter(u => u.role === 'ADMIN').length;
  const managerCount = usersList.filter(u =>
    u.departmentMemberships.some((membership) => membership.role === 'MANAGER')
  ).length;

  const pageTitles: Record<string, string> = {
    overview: 'Overview',
    members: 'Members',
    departments: 'Departments',
    assistant: 'AI Assistant',
    knowledge: 'Knowledge',
    documents: 'Documents',
    experts: 'Experts',
    reviews: 'Pending Reviews',
    gaps: 'Knowledge Gaps',
    settings: 'Settings',
  };

  // ─── ADMIN DASHBOARD ────────────────────────────────────────────────────────

  const renderAdminOverview = () => (
    <div className="page-enter">
      <FeedbackBanner msg={feedback} onDismiss={() => setFeedback(null)} />

      <div className="page-header" style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
        <div>
          <h1 className="page-title">
            {getGreeting()}, {user.name.split(' ')[0]}.
          </h1>
          <p className="page-subtitle">{user.organizationName || 'Organization'} · Organization Overview</p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button className="btn-secondary" onClick={() => setShowDeptModal(true)}>
            <Plus size={14} />
            Add Department
          </button>
          <button className="btn-primary" onClick={() => setShowInviteModal(true)}>
            <Plus size={14} />
            Invite Member
          </button>
        </div>
      </div>

      {/* Metrics */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '24px' }}>
        <Metric label="Total Members" value={usersList.length} sub="Across all departments" />
        <Metric label="Departments" value={departments.length} sub="Active units" />
        <Metric label="Managers" value={managerCount} sub={`${adminCount} admin${adminCount !== 1 ? 's' : ''}`} />
        <Metric label="Pending Reviews" value={0} sub="Knowledge items" />
      </div>

      {/* Knowledge health + Departments */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '16px', marginBottom: '24px' }}>
        {/* Knowledge Health */}
        <div className="ks-card">
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)' }}>
            <h3 style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>
              Knowledge Health
            </h3>
          </div>
          <div style={{ padding: '16px 20px' }}>
            {[
              { label: 'Published', value: 0, color: 'var(--success-text)', bg: 'var(--success-bg)' },
              { label: 'Pending Review', value: 0, color: 'var(--warning-text)', bg: 'var(--warning-bg)' },
              { label: 'Flagged', value: 0, color: 'var(--error-text)', bg: 'var(--error-bg)' },
              { label: 'Knowledge Gaps', value: gapCount, color: 'var(--info-text)', bg: 'var(--info-bg)' },
            ].map((item, idx, arr) => (
              <div key={item.label} style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: idx === arr.length - 1 ? '10px 0 0' : '10px 0',
                borderBottom: idx === arr.length - 1 ? 'none' : '1px solid var(--border)',
              }}>
                <span style={{ fontSize: '13.5px', color: 'var(--text-secondary)' }}>{item.label}</span>
                <span style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  padding: '2px 10px',
                  borderRadius: '4px',
                  fontSize: '12px',
                  fontWeight: 600,
                  color: item.color,
                  backgroundColor: item.bg,
                }}>{item.value}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Department overview */}
        <div className="ks-card">
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>
              Department Overview
            </h3>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{departments.length} departments</span>
          </div>
          <div style={{ overflow: 'hidden' }}>
            {loading ? (
              <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {[1, 2, 3].map(i => (
                  <div key={i} className="skeleton" style={{ height: '48px', borderRadius: '6px' }} />
                ))}
              </div>
            ) : departments.length === 0 ? (
              <EmptyState
                icon={<Building2 size={32} />}
                title="No departments yet"
                body="Create the first department using the button above."
              />
            ) : (
              <table className="ks-table">
                <thead>
                  <tr>
                    <th>Department</th>
                    <th>Manager</th>
                    <th style={{ textAlign: 'right' }}>Members</th>
                  </tr>
                </thead>
                <tbody>
                  {departments.map(dept => (
                    <tr key={dept.id}>
                      <td style={{ fontWeight: 500 }}>{dept.name}</td>
                      <td style={{ color: 'var(--text-secondary)' }}>
                        {dept.manager?.name || <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>Unassigned</span>}
                      </td>
                      <td style={{ textAlign: 'right', color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}>
                        {dept.memberCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      {/* Members table */}
      <div className="ks-card">
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>
            All Members
          </h3>
          <div style={{ position: 'relative' }}>
            <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              type="text"
              placeholder="Search members..."
              value={memberSearch}
              onChange={e => setMemberSearch(e.target.value)}
              className="ks-input"
              style={{ paddingLeft: '32px', width: '220px', fontSize: '13px' }}
            />
          </div>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="ks-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Department roles</th>
                <th>Memberships</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <>{[1, 2, 3, 4].map(i => <SkeletonRow key={i} />)}</>
              ) : filteredMembers.length === 0 ? (
                <tr><td colSpan={4}>
                  <EmptyState icon={<Users size={28} />} title="No members found" body="Try adjusting your search." />
                </td></tr>
              ) : (
                filteredMembers.map(member => (
                  <tr key={member.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <div style={{
                          width: '28px',
                          height: '28px',
                          borderRadius: '6px',
                          backgroundColor: 'var(--brand-subtle)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '12px',
                          fontWeight: 600,
                          color: 'var(--brand-text)',
                          flexShrink: 0,
                          fontFamily: 'DM Sans, sans-serif',
                        }}>
                          {member.name.charAt(0).toUpperCase()}
                        </div>
                        <span style={{ fontWeight: 500 }}>{member.name}</span>
                        {member.id === user.id && (
                          <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginLeft: '2px' }}>(you)</span>
                        )}
                      </div>
                    </td>
                    <td style={{ color: 'var(--text-secondary)' }}>{member.email}</td>
                    <td>
                      {member.isPrimaryAdmin ? (
                        <span className="badge badge-admin">Primary Admin</span>
                      ) : member.departmentMemberships.length > 0 ? (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                          {member.departmentMemberships.map((membership) => (
                            <span key={membership.departmentId} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                              <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{membership.departmentName}</span>
                              <RoleBadge role={membership.role} />
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>No department membership</span>
                      )}
                    </td>
                    <td>
                      {isAdmin && !member.isPrimaryAdmin && (
                        <button
                          className="btn-secondary"
                          style={{ padding: '4px 8px', fontSize: '12px' }}
                          onClick={() => setMembershipUserId(member.id)}
                        >
                          Manage
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );

  // ─── MANAGER DASHBOARD ───────────────────────────────────────────────────────

  const renderManagerOverview = () => (
    <div className="page-enter">
      <FeedbackBanner msg={feedback} onDismiss={() => setFeedback(null)} />

      <div className="page-header" style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
        <div>
          <h1 className="page-title">
            {getGreeting()}, {user.name.split(' ')[0]}.
          </h1>
          <p className="page-subtitle">
            {user.departmentName || 'Department'} · Knowledge Workspace
          </p>
        </div>
        <button className="btn-primary" onClick={() => setShowInviteModal(true)}>
          <Plus size={14} />
          Invite Employee
        </button>
      </div>

      {/* Metrics */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '24px' }}>
        <Metric label="Team Members" value={usersList.length} sub="In your department" />
        <Metric label="Knowledge Items" value={0} sub="Published" />
        <Metric label="Pending Reviews" value={0} sub="Awaiting approval" />
        <Metric label="Knowledge Gaps" value={gapCount} sub="Identified gaps" />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
        {/* Pending Reviews — primary action */}
        <div className="ks-card">
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text-primary)', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <ClipboardList size={15} style={{ color: 'var(--brand)' }} />
              Pending Knowledge Reviews
            </h3>
          </div>
          <EmptyState
            icon={<ClipboardList size={28} />}
            title="No pending reviews"
            body="Knowledge submitted by your team will appear here when it requires review."
          />
        </div>

        {/* Team members */}
        <div className="ks-card">
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>My Team</h3>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{usersList.length} members</span>
          </div>
          {loading ? (
            <div style={{ padding: '16px 20px' }}>
              {[1, 2, 3].map(i => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 0' }}>
                  <div className="skeleton" style={{ width: '30px', height: '30px', borderRadius: '6px', flexShrink: 0 }} />
                  <div style={{ flex: 1 }}>
                    <div className="skeleton" style={{ height: '12px', width: '60%', marginBottom: '4px' }} />
                    <div className="skeleton" style={{ height: '10px', width: '40%' }} />
                  </div>
                </div>
              ))}
            </div>
          ) : usersList.length === 0 ? (
            <EmptyState
              icon={<Users size={28} />}
              title="No team members yet"
              body="Invite employees to your department using the button above."
            />
          ) : (
            <div style={{ padding: '8px 12px' }}>
              {usersList.map(member => (
                <div key={member.id} style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  padding: '8px',
                  borderRadius: '6px',
                  transition: 'background-color 150ms ease',
                }}
                  onMouseEnter={e => (e.currentTarget.style.backgroundColor = 'var(--bg-hover)')}
                  onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
                >
                  <div style={{
                    width: '30px',
                    height: '30px',
                    borderRadius: '6px',
                    backgroundColor: 'var(--brand-subtle)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '12px',
                    fontWeight: 600,
                    color: 'var(--brand-text)',
                    flexShrink: 0,
                    fontFamily: 'DM Sans, sans-serif',
                  }}>
                    {member.name.charAt(0).toUpperCase()}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '13.5px', fontWeight: 500, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {member.name}
                      {member.id === user.id && <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginLeft: '6px' }}>(you)</span>}
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {member.email}
                    </div>
                  </div>
                  <RoleBadge role={member.role} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  // ─── EMPLOYEE DASHBOARD ──────────────────────────────────────────────────────

  const renderEmployeeOverview = () => (
    <div className="page-enter">
      <div className="page-header">
        <h1 className="page-title">{getGreeting()}, {user.name.split(' ')[0]}.</h1>
        <p className="page-subtitle">
          {user.departmentName ? `${user.departmentName} · ` : ''}KnowSphere Knowledge Platform
        </p>
      </div>

      {/* AI Knowledge Assistant — primary element */}
      <div className="ks-card" style={{ marginBottom: '20px', padding: '28px 32px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
          <Sparkles size={16} style={{ color: 'var(--brand)' }} />
          <span style={{ fontSize: '12px', fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--brand)' }}>
            AI Knowledge Assistant
          </span>
        </div>
        <h2 style={{ fontFamily: 'DM Sans, sans-serif', fontSize: '22px', fontWeight: 700, color: 'var(--text-primary)', margin: '6px 0 16px' }}>
          Ask KnowSphere
        </h2>
        <p style={{ fontSize: '14px', color: 'var(--text-secondary)', marginBottom: '20px' }}>
          Search your organization's approved knowledge base.
        </p>

        <form onSubmit={handleAssistantAsk} style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
          <div style={{ flex: 1, position: 'relative' }}>
            <Search size={15} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              type="text"
              placeholder="What would you like to know?"
              className="ks-input"
              value={assistantQuestion}
              onChange={e => setAssistantQuestion(e.target.value)}
              style={{ paddingLeft: '38px', fontSize: '14px', padding: '10px 14px 10px 38px' }}
            />
          </div>
          <button className="btn-primary" type="submit" disabled={!assistantQuestion.trim() || assistantLoading} style={{ padding: '10px 20px' }}>
            {assistantLoading ? 'Asking...' : 'Ask'}
            <ArrowRight size={14} />
          </button>
        </form>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Try:</span>
          {['Leave policy', 'Production deployment', 'VPN access', 'Git workflow'].map(q => (
            <button
              key={q}
              style={{
                padding: '3px 10px',
                border: '1px solid var(--border)',
                borderRadius: '4px',
                fontSize: '12.5px',
                color: 'var(--text-secondary)',
                backgroundColor: 'var(--bg-page)',
                cursor: 'pointer',
                transition: 'border-color 150ms ease, background-color 150ms ease',
              }}
              type="button"
              onClick={() => {
               setAssistantQuestion(q);
               setAssistantError('');
              }}
              onMouseEnter={e => {
                (e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--brand)';
                (e.currentTarget as HTMLButtonElement).style.backgroundColor = 'var(--brand-subtle)';
                (e.currentTarget as HTMLButtonElement).style.color = 'var(--brand-text)';
              }}
              onMouseLeave={e => {
                (e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--border)';
                (e.currentTarget as HTMLButtonElement).style.backgroundColor = 'var(--bg-page)';
                (e.currentTarget as HTMLButtonElement).style.color = 'var(--text-secondary)';
              }}
            >
              {q}
            </button>
          ))}
        </div>

        {(assistantLoading || assistantError || assistantAnswer) && (
          <div style={{ marginTop: '20px', paddingTop: '16px', borderTop: '1px solid var(--border)' }}>
            {assistantLoading && (
              <p role="status" style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '13px' }}>
                Searching your approved knowledge base…
              </p>
            )}
            {assistantError && (
              <p role="alert" style={{ margin: 0, color: 'var(--error-text)', fontSize: '13px' }}>
                {assistantError}
              </p>
            )}
            {assistantAnswer && (
              <div>
                <p style={{ margin: '0 0 8px', color: 'var(--text-primary)', fontSize: '14px', lineHeight: 1.65, whiteSpace: 'pre-wrap' }}>
                  {assistantAnswer.answer}
                </p>
                {assistantAnswer.sources?.length > 0 && (
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }} aria-label="Answer sources">
                    {assistantAnswer.sources.map(source => (
                      <span
                        key={`${source.documentId}-${source.chunkIndex}`}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          padding: '4px 8px',
                          border: '1px solid var(--border)',
                          borderRadius: '4px',
                          color: 'var(--text-secondary)',
                          background: 'var(--bg-page)',
                          fontSize: '12px',
                        }}
                      >
                        <FileText size={12} style={{ color: 'var(--brand)' }} />
                        {source.documentTitle}
                        {(source.startPage || source.endPage || source.pageNumber) && (
                          <span>
                            {source.startPage && source.endPage
                              ? source.startPage === source.endPage
                                ? `· p.${source.startPage}`
                                : `· pp.${source.startPage}-${source.endPage}`
                              : `· p.${source.pageNumber}`}
                          </span>
                        )}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
        {/* Recent knowledge */}
        <div className="ks-card">
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text-primary)', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <BookOpen size={14} style={{ color: 'var(--text-muted)' }} />
              Recent Knowledge
            </h3>
            <button style={{ fontSize: '12px', color: 'var(--brand)', background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '3px' }}>
              Browse all <ChevronRight size={12} />
            </button>
          </div>
          {[
            { title: 'Production Deployment SOP', dept: 'Engineering', updated: '2 days ago' },
            { title: 'Engineering Coding Standards', dept: 'Engineering', updated: '4 days ago' },
            { title: 'IT Security Policy', dept: 'IT', updated: '1 week ago' },
          ].map((item, i) => (
            <div key={i} style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 20px',
              borderBottom: i < 2 ? '1px solid var(--border)' : 'none',
              cursor: 'pointer',
              transition: 'background-color 150ms ease',
            }}
              onMouseEnter={e => (e.currentTarget.style.backgroundColor = 'var(--bg-hover)')}
              onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
            >
              <div>
                <div style={{ fontSize: '13.5px', fontWeight: 500, color: 'var(--text-primary)', marginBottom: '2px' }}>{item.title}</div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{item.dept} · Updated {item.updated}</div>
              </div>
              <span className="badge badge-success">Published</span>
            </div>
          ))}
        </div>

        {/* My contributions */}
        <div className="ks-card">
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text-primary)', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <FileText size={14} style={{ color: 'var(--text-muted)' }} />
              My Contributions
            </h3>
            <button className="btn-secondary" style={{ padding: '4px 10px', fontSize: '12px' }}>
              <Plus size={12} />
              New
            </button>
          </div>
          <EmptyState
            icon={<FileText size={28} />}
            title="No contributions yet"
            body="Knowledge documents you submit will appear here once they are submitted for review."
          />
        </div>
      </div>
    </div>
  );

  // ─── Generic placeholder pages ───────────────────────────────────────────────

  const renderPlaceholderPage = ({ title, desc, icon }: { title: string; desc: string; icon: React.ReactNode }) => (
    <div className="page-enter">
      <div className="page-header">
        <h1 className="page-title">{title}</h1>
        <p className="page-subtitle">{desc}</p>
      </div>
      <div className="ks-card" style={{ padding: 0 }}>
        <EmptyState icon={icon} title={`${title} is coming soon`} body={`This section will be available in a future update.`} />
      </div>
    </div>
  );

  // ─── Page rendering ──────────────────────────────────────────────────────────

  const renderPage = () => {
    if (activePage === 'overview') {
      if (isAdmin) return renderAdminOverview();
      if (isManager) return renderManagerOverview();
      return renderEmployeeOverview();
    }
    if (activePage === 'members') return (
      <div className="page-enter">
        <FeedbackBanner msg={feedback} onDismiss={() => setFeedback(null)} />
        <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <h1 className="page-title">Members</h1>
            <p className="page-subtitle">
              Manage people and access within {isAdmin ? 'your organization' : 'your department'}.
            </p>
          </div>
          {(isAdmin || isManager) && (
            <button className="btn-primary" onClick={() => setShowInviteModal(true)}>
              <Plus size={14} />
              {isManager ? 'Invite Employee' : 'Add Member'}
            </button>
          )}
        </div>
        <div className="ks-card">
          <div style={{ padding: '12px 20px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ position: 'relative' }}>
              <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="text"
                placeholder="Search members..."
                value={memberSearch}
                onChange={e => setMemberSearch(e.target.value)}
                className="ks-input"
                style={{ paddingLeft: '32px', width: '260px', fontSize: '13px' }}
              />
            </div>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="ks-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Department</th>
                </tr>
              </thead>
              <tbody>
                {loading
                  ? [1, 2, 3, 4, 5].map(i => <SkeletonRow key={i} />)
                  : filteredMembers.length === 0
                  ? <tr><td colSpan={4}><EmptyState icon={<Users size={28} />} title="No members found" body="Try adjusting your search." /></td></tr>
                  : filteredMembers.map(member => (
                    <tr key={member.id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <div style={{
                            width: '28px', height: '28px', borderRadius: '6px',
                            backgroundColor: 'var(--brand-subtle)', display: 'flex', alignItems: 'center',
                            justifyContent: 'center', fontSize: '12px', fontWeight: 600,
                            color: 'var(--brand-text)', flexShrink: 0, fontFamily: 'DM Sans, sans-serif',
                          }}>
                            {member.name.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div style={{ fontWeight: 500, fontSize: '13.5px' }}>
                              {member.name}
                              {member.id === user.id && <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginLeft: '6px' }}>(you)</span>}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td style={{ color: 'var(--text-secondary)' }}>{member.email}</td>
                      <td><RoleBadge role={member.role} /></td>
                      <td style={{ color: 'var(--text-secondary)' }}>{member.departmentName || '—'}</td>
                    </tr>
                  ))
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );

    if (activePage === 'departments' && isAdmin) return (
      <div className="page-enter">
        <FeedbackBanner msg={feedback} onDismiss={() => setFeedback(null)} />
        <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <h1 className="page-title">Departments</h1>
            <p className="page-subtitle">Manage organizational units and their managers.</p>
          </div>
          <button className="btn-primary" onClick={() => setShowDeptModal(true)}>
            <Plus size={14} />
            Add Department
          </button>
        </div>
        <div className="ks-card">
          {loading ? (
            <div style={{ padding: '20px' }}>{[1, 2, 3].map(i => <div key={i} className="skeleton" style={{ height: '48px', borderRadius: '6px', marginBottom: '8px' }} />)}</div>
          ) : departments.length === 0 ? (
            <EmptyState icon={<Building2 size={32} />} title="No departments yet" body="Create the first department using the button above." />
          ) : (
            <table className="ks-table">
              <thead>
                <tr>
                  <th>Department</th>
                  <th>Manager</th>
                  <th style={{ textAlign: 'right' }}>Members</th>
                </tr>
              </thead>
              <tbody>
                {departments.map(dept => (
                  <tr key={dept.id}>
                    <td style={{ fontWeight: 500 }}>{dept.name}</td>
                    <td style={{ color: 'var(--text-secondary)' }}>
                      {dept.manager?.name || <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>Unassigned</span>}
                    </td>
                    <td style={{ textAlign: 'right', color: 'var(--text-secondary)' }}>{dept.memberCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    );

    if (activePage === 'assistant') return <AiAssistant />;
    if (activePage === 'knowledge') return renderPlaceholderPage({ title: 'Knowledge Base', desc: 'Browse and search all published knowledge across your organization.', icon: <BookOpen size={32} /> });
    if (activePage === 'documents') return <DocumentLibrary />;
    if (activePage === 'reviews') return renderPlaceholderPage({ title: 'Pending Reviews', desc: 'Review and approve knowledge submissions from your team.', icon: <ClipboardList size={32} /> });
    if (activePage === 'experts') return renderPlaceholderPage({ title: 'Expert Directory', desc: 'Find subject-matter experts across your organization.', icon: <Users size={32} /> });
    if (activePage === 'gaps') return <KnowledgeGapsView />;
    if (activePage === 'settings') return renderPlaceholderPage({ title: 'Settings', desc: 'Manage your account and organizational settings.', icon: <Building2 size={32} /> });

    // Fallback to overview
    if (isAdmin) return renderAdminOverview();
    if (isManager) return renderManagerOverview();
    return renderEmployeeOverview();
  };

  return (
    <AppLayout
      activePage={activePage}
      pageTitle={
        activePage === 'gaps' && isEmployee
          ? 'My Questions'
          : pageTitles[activePage] || 'Overview'
      }
      onNavigate={setActivePage}
    >
      <React.Fragment key={activePage}>{renderPage()}</React.Fragment>

      {/* ─── Modal: Invite User ──────────────────────────────────────────────── */}
      {showInviteModal && (
        <div className="modal-overlay" onClick={() => setShowInviteModal(false)}>
          <div className="modal-panel" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <span className="modal-title">
                {isManager ? 'Invite Employee' : 'Invite New Member'}
              </span>
              <button
                onClick={() => setShowInviteModal(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', borderRadius: '4px', padding: '4px' }}
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleInviteUser}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {isManager && (
                  <div className="alert alert-info">
                    <span style={{ fontSize: '13px' }}>
                      New employees will be added as <strong>Employee</strong> to{' '}
                      <strong>{user.departmentName || 'your department'}</strong>.
                    </span>
                  </div>
                )}

                <div>
                  <label className="ks-label" htmlFor="inv-name">Full name</label>
                  <input id="inv-name" type="text" required className="ks-input" placeholder="Jane Doe"
                    value={inviteName} onChange={e => setInviteName(e.target.value)} />
                </div>

                <div>
                  <label className="ks-label" htmlFor="inv-email">Email address</label>
                  <input id="inv-email" type="email" required className="ks-input" placeholder="jane@organization.com"
                    value={inviteEmail} onChange={e => setInviteEmail(e.target.value)} />
                </div>

                <div>
                  <label className="ks-label" htmlFor="inv-pass">Initial password</label>
                  <input id="inv-pass" type="text" required className="ks-input" placeholder="Temporary password"
                    value={invitePassword} onChange={e => setInvitePassword(e.target.value)} />
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                    The user will be prompted to change this on first sign-in.
                  </p>
                </div>

                {isAdmin && (
                  <div>
                    <label className="ks-label">Department memberships</label>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {inviteMemberships.map((membership, index) => (
                        <div key={index} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: '8px' }}>
                          <select
                            className="ks-select"
                            aria-label={`Department membership ${index + 1}`}
                            value={membership.departmentId}
                            onChange={(event) => setInviteMemberships((current) =>
                              current.map((item, itemIndex) =>
                                itemIndex === index ? { ...item, departmentId: event.target.value } : item
                              )
                            )}
                          >
                            <option value="">No department</option>
                            {departments
                              .filter((department) =>
                                !inviteMemberships.some(
                                  (item, itemIndex) => itemIndex !== index && item.departmentId === department.id
                                )
                              )
                              .map((department) => (
                                <option key={department.id} value={department.id}>{department.name}</option>
                              ))}
                          </select>
                          <select
                            className="ks-select"
                            aria-label={`Role in department ${index + 1}`}
                            value={membership.role}
                            onChange={(event) => setInviteMemberships((current) =>
                              current.map((item, itemIndex) =>
                                itemIndex === index
                                  ? { ...item, role: event.target.value as 'MANAGER' | 'EMPLOYEE' }
                                  : item
                              )
                            )}
                          >
                            <option value="EMPLOYEE">Employee</option>
                            <option value="MANAGER">Manager</option>
                          </select>
                          <button
                            type="button"
                            className="btn-secondary"
                            aria-label={`Remove department membership ${index + 1}`}
                            disabled={inviteMemberships.length === 1}
                            onClick={() => setInviteMemberships((current) =>
                              current.filter((_item, itemIndex) => itemIndex !== index)
                            )}
                          >
                            <X size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ marginTop: '8px', padding: '5px 9px', fontSize: '12px' }}
                      disabled={inviteMemberships.length >= 20 || departments.length <= inviteMemberships.length}
                      onClick={() => setInviteMemberships((current) => [
                        ...current,
                        { departmentId: '', role: 'EMPLOYEE' },
                      ])}
                    >
                      <Plus size={12} /> Add department
                    </button>
                  </div>
                )}
              </div>

              <div className="modal-footer">
                <button type="button" className="btn-secondary" onClick={() => setShowInviteModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  {isManager ? 'Invite Employee' : 'Invite Member'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {membershipUserId && (
        <div className="modal-overlay" onClick={() => setMembershipUserId(null)}>
          <div className="modal-panel" style={{ maxWidth: '560px' }} onClick={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <span className="modal-title">Department memberships</span>
              <button
                type="button"
                onClick={() => setMembershipUserId(null)}
                aria-label="Close department memberships"
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}
              >
                <X size={16} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '13px' }}>
                {usersList.find((member) => member.id === membershipUserId)?.name}
              </p>
              {(usersList.find((member) => member.id === membershipUserId)?.departmentMemberships || []).map((membership) => (
                <div key={membership.departmentId} style={{ display: 'grid', gridTemplateColumns: '1fr 150px auto', gap: '8px', alignItems: 'center' }}>
                  <span style={{ fontSize: '13px', color: 'var(--text-primary)' }}>{membership.departmentName}</span>
                  <select
                    className="ks-select"
                    aria-label={`Role in ${membership.departmentName}`}
                    value={membership.role}
                    onChange={(event) => handleChangeMembershipRole(
                      membershipUserId,
                      membership.departmentId,
                      event.target.value as 'MANAGER' | 'EMPLOYEE'
                    )}
                  >
                    <option value="EMPLOYEE">Employee</option>
                    <option value="MANAGER">Manager</option>
                  </select>
                  <button
                    type="button"
                    className="btn-secondary"
                    aria-label={`Remove ${membership.departmentName} membership`}
                    onClick={() => handleRemoveMembership(membershipUserId, membership.departmentId)}
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
              <div style={{ borderTop: '1px solid var(--border)', paddingTop: '14px', display: 'grid', gridTemplateColumns: '1fr 150px auto', gap: '8px' }}>
                <select
                  className="ks-select"
                  aria-label="Add department"
                  value={newMembershipDepartmentId}
                  onChange={(event) => setNewMembershipDepartmentId(event.target.value)}
                >
                  <option value="">Select department</option>
                  {departments
                    .filter((department) =>
                      !usersList.find((member) => member.id === membershipUserId)
                        ?.departmentMemberships.some((membership) => membership.departmentId === department.id)
                    )
                    .map((department) => (
                      <option key={department.id} value={department.id}>{department.name}</option>
                    ))}
                </select>
                <select
                  className="ks-select"
                  aria-label="Role in new department"
                  value={newMembershipRole}
                  onChange={(event) => setNewMembershipRole(event.target.value as 'MANAGER' | 'EMPLOYEE')}
                >
                  <option value="EMPLOYEE">Employee</option>
                  <option value="MANAGER">Manager</option>
                </select>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={!newMembershipDepartmentId}
                  onClick={handleAddMembership}
                >
                  <Plus size={13} /> Add
                </button>
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn-secondary" onClick={() => setMembershipUserId(null)}>Done</button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Modal: Add Department ───────────────────────────────────────────── */}
      {showDeptModal && (
        <div className="modal-overlay" onClick={() => setShowDeptModal(false)}>
          <div className="modal-panel" style={{ maxWidth: '400px' }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <span className="modal-title">Create Department</span>
              <button
                onClick={() => setShowDeptModal(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', borderRadius: '4px', padding: '4px' }}
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleCreateDept}>
              <div className="modal-body">
                <label className="ks-label" htmlFor="dept-name">Department name</label>
                <input
                  id="dept-name"
                  type="text"
                  required
                  className="ks-input"
                  placeholder="e.g. Legal & Governance"
                  value={newDeptName}
                  onChange={e => setNewDeptName(e.target.value)}
                />
              </div>

              <div className="modal-footer">
                <button type="button" className="btn-secondary" onClick={() => setShowDeptModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  Create Department
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppLayout>
  );
};

// ─── Utility ─────────────────────────────────────────────────────────────────

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}
