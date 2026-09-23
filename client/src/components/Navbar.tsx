import React from 'react';
import { useAuth } from '../context/AuthContext';
import { LogOut, Building2, User as UserIcon, Shield } from 'lucide-react';

export const Navbar: React.FC = () => {
  const { user, logout } = useAuth();

  if (!user) return null;

  return (
    <header className="border-b border-[#E2E8F0] bg-white sticky top-0 z-50 shadow-xs">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        {/* Brand - Restrained Teal */}
        <div className="flex items-center space-x-3">
          <div className="w-9 h-9 rounded-lg bg-[#0D9488] flex items-center justify-center text-white shadow-xs">
            <Shield className="w-5 h-5 stroke-[2.5]" />
          </div>
          <span className="text-xl font-display font-bold tracking-tight text-[#0F172A]">
            KnowSphere
          </span>
        </div>

        {/* User Info & Actions */}
        <div className="flex items-center space-x-4">
          <div className="hidden md:flex items-center space-x-2 text-sm text-[#64748B] bg-[#F8FAFC] px-3.5 py-1.5 rounded-lg border border-[#E2E8F0]">
            <Building2 className="w-4 h-4 text-[#0D9488]" />
            <span className="font-medium text-[#0F172A]">{user.organizationName || 'Acme Corp'}</span>
          </div>

          <div className="flex items-center space-x-3 bg-[#F8FAFC] px-3.5 py-1.5 rounded-lg border border-[#E2E8F0]">
            <div className="w-8 h-8 rounded-md bg-white border border-[#E2E8F0] flex items-center justify-center text-[#64748B]">
              <UserIcon className="w-4 h-4" />
            </div>
            <div className="text-left">
              <div className="text-sm font-semibold text-[#0F172A] leading-none">{user.name}</div>
              <div className="text-xs text-[#64748B] mt-1 leading-none">{user.email}</div>
            </div>

            {/* Current User Role Badge */}
            <span
              className={`text-xs font-bold px-2.5 py-0.5 rounded-full border transition-all ${
                user.role === 'ADMIN'
                  ? 'bg-[#0D9488]/10 text-[#0D9488] border-[#0D9488]/30 font-mono'
                  : 'bg-slate-100 text-slate-700 border-slate-200'
              }`}
            >
              {user.role}
            </span>
          </div>

          <button
            onClick={logout}
            className="flex items-center space-x-1.5 text-sm text-[#64748B] hover:text-[#0F172A] px-3 py-1.5 rounded-lg hover:bg-slate-100 transition-colors duration-150 cursor-pointer"
            title="Logout"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline font-medium">Logout</span>
          </button>
        </div>
      </div>
    </header>
  );
};
