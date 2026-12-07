import React from 'react';
import {
  LayoutDashboard,
  Sparkles,
  BookOpen,
  FileText,
  Building2,
  Users,
  Star,
  ClipboardList,
  AlertCircle,
  Settings,
  LogOut,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface SidebarProps {
  activePage?: string;
  onNavigate?: (page: string) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ activePage = 'overview', onNavigate }) => {
  const { user, logout } = useAuth();

  if (!user) return null;

  const isAdmin = user.role === 'ADMIN';
  const isManager = user.role === 'MANAGER';
  const isEmployee = user.role === 'EMPLOYEE';

  const navigate = (page: string) => {
    if (onNavigate) onNavigate(page);
  };

  return (
    <aside className="app-sidebar">
      {/* Brand */}
      <div className="sidebar-brand">
        <div className="sidebar-brand-icon">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 2L2 7l10 5 10-5-10-5z"/>
            <path d="M2 17l10 5 10-5"/>
            <path d="M2 12l10 5 10-5"/>
          </svg>
        </div>
        <span className="sidebar-brand-name">KnowSphere</span>
      </div>

      {/* Navigation */}
      <nav className="sidebar-nav">

        {/* WORKSPACE */}
        <span className="sidebar-section-label">Workspace</span>

        <button
          className={`sidebar-nav-item ${activePage === 'overview' ? 'active' : ''}`}
          onClick={() => navigate('overview')}
        >
          <LayoutDashboard size={16} />
          Overview
        </button>

        {(isEmployee || isManager) && (
          <button
            className={`sidebar-nav-item ${activePage === 'assistant' ? 'active' : ''}`}
            onClick={() => navigate('assistant')}
          >
            <Sparkles size={16} />
            AI Assistant
          </button>
        )}

        <button
          className={`sidebar-nav-item ${activePage === 'knowledge' ? 'active' : ''}`}
          onClick={() => navigate('knowledge')}
        >
          <BookOpen size={16} />
          Knowledge
        </button>

        {isEmployee && (
          <button
            className={`sidebar-nav-item ${activePage === 'gaps' ? 'active' : ''}`}
            onClick={() => navigate('gaps')}
          >
            <AlertCircle size={16} />
            My Questions
          </button>
        )}

        <button
          className={`sidebar-nav-item ${activePage === 'documents' ? 'active' : ''}`}
          onClick={() => navigate('documents')}
        >
          <FileText size={16} />
          Documents
        </button>

        {/* ORGANIZATION — Admin & Manager */}
        {(isAdmin || isManager) && (
          <>
            <span className="sidebar-section-label">Organization</span>

            {isAdmin && (
              <button
                className={`sidebar-nav-item ${activePage === 'departments' ? 'active' : ''}`}
                onClick={() => navigate('departments')}
              >
                <Building2 size={16} />
                Departments
              </button>
            )}

            <button
              className={`sidebar-nav-item ${activePage === 'members' ? 'active' : ''}`}
              onClick={() => navigate('members')}
            >
              <Users size={16} />
              Members
            </button>

            <button
              className={`sidebar-nav-item ${activePage === 'experts' ? 'active' : ''}`}
              onClick={() => navigate('experts')}
            >
              <Star size={16} />
              Experts
            </button>
          </>
        )}

        {/* GOVERNANCE — Admin & Manager */}
        {(isAdmin || isManager) && (
          <>
            <span className="sidebar-section-label">Governance</span>

            <button
              className={`sidebar-nav-item ${activePage === 'reviews' ? 'active' : ''}`}
              onClick={() => navigate('reviews')}
            >
              <ClipboardList size={16} />
              Pending Reviews
            </button>

            <button
              className={`sidebar-nav-item ${activePage === 'gaps' ? 'active' : ''}`}
              onClick={() => navigate('gaps')}
            >
              <AlertCircle size={16} />
              Knowledge Gaps
            </button>
          </>
        )}

        {/* SYSTEM */}
        <span className="sidebar-section-label">System</span>

        <button
          className={`sidebar-nav-item ${activePage === 'settings' ? 'active' : ''}`}
          onClick={() => navigate('settings')}
        >
          <Settings size={16} />
          Settings
        </button>
      </nav>

      {/* User profile footer */}
      <div style={{
        borderTop: '1px solid var(--border)',
        padding: '12px',
        marginTop: 'auto',
      }}>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          padding: '8px',
          borderRadius: '6px',
          cursor: 'default',
        }}>
          {/* Avatar */}
          <div style={{
            width: '32px',
            height: '32px',
            borderRadius: '6px',
            backgroundColor: 'var(--brand-subtle)',
            border: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            fontFamily: 'DM Sans, sans-serif',
            fontWeight: 600,
            fontSize: '13px',
            color: 'var(--brand-text)',
          }}>
            {user.name.charAt(0).toUpperCase()}
          </div>

          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{
              fontSize: '13px',
              fontWeight: 600,
              color: 'var(--text-primary)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}>
              {user.name}
            </div>
            <div style={{
              fontSize: '11px',
              color: 'var(--text-muted)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}>
              {user.role.charAt(0) + user.role.slice(1).toLowerCase()}
            </div>
          </div>

          <button
            onClick={logout}
            title="Sign out"
            style={{
              width: '28px',
              height: '28px',
              border: 'none',
              background: 'none',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--text-muted)',
              borderRadius: '4px',
              transition: 'background-color 150ms ease, color 150ms ease',
              flexShrink: 0,
            }}
            onMouseEnter={e => {
              (e.currentTarget as HTMLButtonElement).style.backgroundColor = 'var(--bg-hover)';
              (e.currentTarget as HTMLButtonElement).style.color = 'var(--text-secondary)';
            }}
            onMouseLeave={e => {
              (e.currentTarget as HTMLButtonElement).style.backgroundColor = 'transparent';
              (e.currentTarget as HTMLButtonElement).style.color = 'var(--text-muted)';
            }}
          >
            <LogOut size={15} />
          </button>
        </div>
      </div>
    </aside>
  );
};
