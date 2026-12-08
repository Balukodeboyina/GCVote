import React, { useState, useRef, useEffect } from 'react';
import {
  Activity,
  LayoutDashboard,
  PlaySquare,
  Radio,
  BarChart3,
  MessageSquare,
  LayoutGrid,
  Settings,
  User,
  Search,
  Bell,
  ChevronDown,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { PresenterUser } from '../../context/AuthContext.js';

export type AppScreen =
  | 'dashboard'
  | 'presentations'
  | 'sessions'
  | 'results'
  | 'qna'
  | 'templates'
  | 'settings'
  | 'profile';

export interface AppNotification {
  id: string;
  title: string;
  time: string;
}

interface AppShellProps {
  activeScreen: AppScreen;
  onNavigate: (screen: AppScreen) => void;
  user: PresenterUser | null;
  onLogout: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  notifications?: AppNotification[];
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{
  id: AppScreen;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'presentations', label: 'My Presentations', icon: PlaySquare },
  { id: 'sessions', label: 'Sessions', icon: Radio },
  { id: 'results', label: 'Results', icon: BarChart3 },
  { id: 'qna', label: 'Q&A', icon: MessageSquare },
  { id: 'templates', label: 'Templates', icon: LayoutGrid },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'profile', label: 'Profile', icon: User },
];

export function AppShell({
  activeScreen,
  onNavigate,
  user,
  onLogout,
  searchQuery,
  onSearchChange,
  notifications = [],
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [notifMenuOpen, setNotifMenuOpen] = useState(false);

  const profileRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleNavClick = (screen: AppScreen) => {
    onNavigate(screen);
    setMobileMenuOpen(false);
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-white">
      {/* Brand Header */}
      <div className="px-6 py-5 flex items-center justify-between">
        <button
          type="button"
          onClick={() => handleNavClick('dashboard')}
          className="flex items-center gap-3 text-left focus:outline-none"
        >
          <div className="w-10 h-10 rounded-xl bg-[#5746F5] flex items-center justify-center shadow-sm shadow-[#5746F5]/25">
            <Activity className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="font-extrabold text-lg tracking-tight text-[#34334B] leading-none">
              Pulse<span className="text-[#5746F5]">Vote</span>
            </div>
            <p className="text-[11px] text-[#6E6D85] mt-1 font-medium">
              Engage &bull; Interact &bull; Inspire
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-[#6E6D85] hover:bg-[#FAFAFD]"
          aria-label="Close navigation menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 px-4 py-2 space-y-1 overflow-y-auto" aria-label="Main Navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeScreen === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm transition-all ${
                isActive
                  ? 'bg-[#F1EDFF] text-[#5746F5] font-semibold shadow-2xs'
                  : 'text-[#5A5973] hover:bg-[#FAFAFD] hover:text-[#34334B] font-medium'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  isActive ? 'text-[#5746F5]' : 'text-[#6E6D85]'
                }`}
              />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Bottom Workspace Status & Sign Out */}
      <div className="p-4 space-y-2 border-t border-[#E6E6F0]">
        <div className="p-3.5 rounded-2xl bg-gradient-to-br from-[#F1EDFF] via-[#EAF3FF] to-[#FFF1E5] border border-[#E6E6F0]">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2 h-2 rounded-full bg-[#1F9D76]" />
            <span className="text-xs font-bold text-[#34334B]">Live Engine Ready</span>
          </div>
          <p className="text-[11px] text-[#6E6D85] leading-relaxed">
            Real-time polling, Q&amp;A &amp; analytics active.
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center gap-2.5 px-4 py-2 rounded-xl text-xs font-semibold text-[#B93829] hover:bg-[#FFF1E5] transition-colors"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#FAFAFD] text-[#34334B] flex">
      {/* Desktop Permanent White Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 border-r border-[#E6E6F0] bg-white sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile / Tablet Slide-Over Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#34334B]/25 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] h-full bg-white border-r border-[#E6E6F0] shadow-xl z-10">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Navigation Bar */}
        <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-[#E6E6F0] px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1 max-w-md">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-[#E6E6F0] bg-white text-[#34334B] hover:bg-[#FAFAFD]"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Search Input */}
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#6E6D85] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search presentations, sessions..."
                aria-label="Search presentations and sessions"
                className="w-full pl-10 pr-4 py-2 rounded-full bg-[#FAFAFD] border border-[#E6E6F0] text-xs sm:text-sm text-[#34334B] placeholder-[#9B9AB0] focus:outline-none focus:bg-white focus:border-[#5746F5] focus:ring-2 focus:ring-[#5746F5]/10 transition-all"
              />
            </div>
          </div>

          {/* Right Controls: Notifications & Profile */}
          <div className="flex items-center gap-3">
            {/* Notifications Dropdown */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => setNotifMenuOpen((prev) => !prev)}
                aria-label="Notifications"
                className="relative p-2 rounded-full border border-[#E6E6F0] bg-white text-[#5A5973] hover:text-[#34334B] hover:bg-[#FAFAFD] transition-colors"
              >
                <Bell className="w-4 h-4" />
                {notifications.length > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#D94E67] text-white text-[10px] font-bold flex items-center justify-center">
                    {notifications.length > 9 ? '9+' : notifications.length}
                  </span>
                )}
              </button>

              {notifMenuOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-[#E6E6F0] bg-white shadow-xl p-3 z-50">
                  <div className="text-xs font-bold text-[#34334B] px-2 py-1.5 border-b border-[#E6E6F0]">
                    Recent Activity
                  </div>
                  {notifications.length === 0 ? (
                    <p className="text-xs text-[#6E6D85] py-4 text-center">
                      No new notifications.
                    </p>
                  ) : (
                    <div className="max-h-56 overflow-y-auto divide-y divide-[#E6E6F0]">
                      {notifications.map((n) => (
                        <div key={n.id} className="px-2 py-2 text-xs">
                          <div className="text-[#34334B] font-medium">{n.title}</div>
                          <div className="text-[10px] text-[#6E6D85] mt-0.5">{n.time}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Profile Dropdown */}
            <div className="relative" ref={profileRef}>
              <button
                type="button"
                onClick={() => setProfileMenuOpen((prev) => !prev)}
                className="flex items-center gap-2.5 pl-1.5 pr-3 py-1 rounded-full border border-[#E6E6F0] bg-white hover:bg-[#FAFAFD] transition-colors"
              >
                <div className="w-8 h-8 rounded-full bg-[#F1EDFF] border border-[#E0D7FF] text-[#5746F5] font-bold text-xs flex items-center justify-center">
                  {user?.name ? user.name[0].toUpperCase() : 'P'}
                </div>
                <div className="hidden sm:block text-left">
                  <div className="text-xs font-bold text-[#34334B] leading-tight">
                    {user?.name || 'Presenter'}
                  </div>
                  <div className="text-[10px] text-[#6E6D85] leading-tight">Presenter</div>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-[#6E6D85]" />
              </button>

              {profileMenuOpen && (
                <div className="absolute right-0 mt-2 w-48 rounded-2xl border border-[#E6E6F0] bg-white shadow-xl p-1.5 z-50">
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      handleNavClick('profile');
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs text-[#34334B] hover:bg-[#FAFAFD]"
                  >
                    <User className="w-3.5 h-3.5 text-[#5746F5]" />
                    Profile
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      handleNavClick('settings');
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs text-[#34334B] hover:bg-[#FAFAFD]"
                  >
                    <Settings className="w-3.5 h-3.5 text-[#6E6D85]" />
                    Settings
                  </button>
                  <div className="my-1 border-t border-[#E6E6F0]" />
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onLogout();
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs text-[#B93829] hover:bg-[#FFF1E5]"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Scrollable Viewport */}
        <main className="flex-1 p-4 sm:p-5 lg:px-6 lg:py-4 max-w-[1400px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
