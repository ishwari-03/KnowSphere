import React, { createContext, useContext, useState, useEffect } from 'react';
import { api } from '../lib/api';

export type Role = 'ADMIN' | 'MANAGER' | 'EMPLOYEE';

export interface DepartmentMembership {
  id: string;
  name: string;
  role: Exclude<Role, 'ADMIN'>;
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  isPrimaryAdmin: boolean;
  organizationId: string;
  organizationName?: string;
  departmentId?: string | null;
  departmentName?: string | null;
  departmentMemberships: DepartmentMembership[];
  mustChangePassword?: boolean;
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (orgName: string, adminName: string, email: string, password: string) => Promise<void>;
  logout: () => void;
  refetchUser: () => Promise<void>;
  switchDepartment: (departmentId: string) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(localStorage.getItem('knowsphere_token'));
  const [loading, setLoading] = useState<boolean>(true);

  const setAuthenticatedUser = (userData: User) => {
    const storedDepartmentId = localStorage.getItem('knowsphere_department_id');
    const memberships = userData.departmentMemberships || [];
    const activeMembership =
      memberships.find((membership) => membership.id === storedDepartmentId) ||
      memberships[0];

    if (activeMembership) {
      localStorage.setItem('knowsphere_department_id', activeMembership.id);
    } else {
      localStorage.removeItem('knowsphere_department_id');
    }

    setUser({
      ...userData,
      role: userData.role === 'ADMIN' ? 'ADMIN' : activeMembership?.role || 'EMPLOYEE',
      isPrimaryAdmin: userData.isPrimaryAdmin,
      departmentId: activeMembership?.id || null,
      departmentName: activeMembership?.name || null,
      departmentMemberships: memberships,
    });
  };

  const fetchCurrentUser = async () => {
    try {
      const response = await api.get('/auth/me');
      setAuthenticatedUser(response.data);
    } catch (error) {
      console.error('Failed to fetch user session:', error);
      localStorage.removeItem('knowsphere_token');
      setToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token) {
      fetchCurrentUser();
    } else {
      setLoading(false);
    }
  }, [token]);

  const login = async (email: string, password: string) => {
    setLoading(true);
    try {
      const response = await api.post('/auth/login', { email, password });
      const { token: newToken, user: userData } = response.data;

      localStorage.setItem('knowsphere_token', newToken);
      localStorage.removeItem('knowsphere_department_id');
      setToken(newToken);
      setAuthenticatedUser(userData);
    } finally {
      setLoading(false);
    }
  };

  const register = async (orgName: string, adminName: string, email: string, password: string) => {
    setLoading(true);
    try {
      const response = await api.post('/auth/register', {
        orgName,
        adminName,
        email,
        password,
      });
      const { token: newToken, user: userData } = response.data;

      localStorage.setItem('knowsphere_token', newToken);
      localStorage.removeItem('knowsphere_department_id');
      setToken(newToken);
      setAuthenticatedUser(userData);
    } finally {
      setLoading(false);
    }
  };

  const logout = () => {
    localStorage.removeItem('knowsphere_token');
    localStorage.removeItem('knowsphere_department_id');
    setToken(null);
    setUser(null);
  };

  const switchDepartment = (departmentId: string) => {
    const membership = user?.departmentMemberships.find((item) => item.id === departmentId);
    if (!membership || user?.role === 'ADMIN') return;

    localStorage.setItem('knowsphere_department_id', membership.id);
    setUser((currentUser) =>
      currentUser
        ? {
            ...currentUser,
            role: membership.role,
            departmentId: membership.id,
            departmentName: membership.name,
          }
        : currentUser
    );
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        login,
        register,
        logout,
        refetchUser: fetchCurrentUser,
        switchDepartment,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
