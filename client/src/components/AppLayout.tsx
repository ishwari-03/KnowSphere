import React, { useState } from 'react';
import { Sidebar } from './Sidebar';
import { useAuth } from '../context/AuthContext';
import { Building2, Bell } from 'lucide-react';

interface AppLayoutProps {
  children: React.ReactNode;
  activePage?: string;
  pageTitle?: string;
  pageSubtitle?: string;
  headerActions?: React.ReactNode;
  onNavigate?: (page: string) => void;
  fullHeight?: boolean;
}

export const AppLayout: React.FC<AppLayoutProps> = ({
  children,
  activePage = 'overview',
  pageTitle,
  pageSubtitle,
  headerActions,
  onNavigate,
  fullHeight = false,
}) => {
  const { user, switchDepartment } = useAuth();

  if (!user) return null;

  const roleBadgeClass =
    user.role === 'ADMIN'
      ? 'badge badge-admin'
      : user.role === 'MANAGER'
      ? 'badge badge-manager'
      : 'badge badge-employee';

  return (
    <div className="app-shell">
      {/* Sidebar */}
      <Sidebar activePage={activePage} onNavigate={onNavigate} />

      {/* Main area */}
      <div className="app-main">
        {/* Header */}
        <header className="app-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {pageTitle ? (
              <>
                <span style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)', fontFamily: 'DM Sans, sans-serif' }}>
                  {pageTitle}
                </span>
                {pageSubtitle && (
                  <>
                    <span style={{ color: 'var(--border)', margin: '0 2px' }}>/</span>
                    <span style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>{pageSubtitle}</span>
                  </>
                )}
              </>
            ) : null}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            {!user.isPrimaryAdmin && user.departmentMemberships.length > 1 && (
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '4px 8px',
                  border: '1px solid var(--border)',
                  borderRadius: '6px',
                  backgroundColor: 'var(--bg-page)',
                  color: 'var(--text-secondary)',
                  fontSize: '12px',
                }}
              >
                <Building2 size={13} style={{ color: 'var(--brand)' }} />
                <select
                  aria-label="Active department"
                  value={user.departmentId || ''}
                  onChange={(event) => switchDepartment(event.target.value)}
                  style={{
                    border: 'none',
                    outline: 'none',
                    background: 'transparent',
                    color: 'var(--text-primary)',
                    font: 'inherit',
                    maxWidth: '180px',
                  }}
                >
                  {user.departmentMemberships.map((membership) => (
                    <option key={membership.id} value={membership.id}>
                      {membership.name} · {membership.role === 'MANAGER' ? 'Manager' : 'Employee'}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {/* Org chip */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '5px 10px',
              border: '1px solid var(--border)',
              borderRadius: '6px',
              fontSize: '13px',
              color: 'var(--text-secondary)',
              backgroundColor: 'var(--bg-page)',
            }}>
              <Building2 size={14} style={{ color: 'var(--text-muted)' }} />
              <span style={{ fontWeight: 500, color: 'var(--text-primary)' }}>
                {user.organizationName || 'Organization'}
              </span>
            </div>

            {/* Notifications placeholder */}
            <button
              title="Notifications"
              style={{
                width: '32px',
                height: '32px',
                border: '1px solid var(--border)',
                borderRadius: '6px',
                backgroundColor: 'var(--bg-content)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                color: 'var(--text-muted)',
                transition: 'background-color 150ms ease',
              }}
            >
              <Bell size={15} />
            </button>

            {/* User chip */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '4px 10px 4px 4px',
              border: '1px solid var(--border)',
              borderRadius: '6px',
              backgroundColor: 'var(--bg-page)',
            }}>
              <div style={{
                width: '26px',
                height: '26px',
                backgroundColor: 'var(--brand-subtle)',
                borderRadius: '4px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '12px',
                fontWeight: 600,
                color: 'var(--brand-text)',
                fontFamily: 'DM Sans, sans-serif',
                flexShrink: 0,
              }}>
                {user.name.charAt(0).toUpperCase()}
              </div>
              <div>
                <div style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-primary)', lineHeight: 1.2 }}>
                  {user.name}
                </div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', lineHeight: 1.2 }}>
                  {user.email}
                </div>
              </div>
              <span className={roleBadgeClass} style={{ marginLeft: '4px' }}>
                {user.role.charAt(0) + user.role.slice(1).toLowerCase()}
              </span>
            </div>

            {headerActions}
          </div>
        </header>

        {/* Page content */}
        <main
          className={fullHeight ? '' : 'app-content page-enter'}
          style={fullHeight ? { flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column', backgroundColor: 'var(--bg-page)' } : undefined}
        >
          {children}
        </main>
      </div>
    </div>
  );
};
