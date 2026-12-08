import { useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.js';
import { Navbar } from './components/Navbar.js';
import { AuthView } from './components/auth/AuthView.js';
import { PresenterDashboard } from './components/dashboard/PresenterDashboard.js';
import { ParticipantJoinPage } from './components/participant/ParticipantJoinPage.js';
import { StatusIndicator } from './components/StatusIndicator.js';
import { Layers, Database, Cpu, CheckCircle } from 'lucide-react';

function getInitialJoinRoute(): { isJoin: boolean; code: string } {
  if (typeof window === 'undefined') return { isJoin: false, code: '' };
  const path = window.location.pathname;
  const match = path.match(/^\/join(?:\/([A-Za-z0-9]+))?\/?$/);
  if (match) {
    return { isJoin: true, code: (match[1] || '').toUpperCase() };
  }
  const params = new URLSearchParams(window.location.search);
  const codeParam = params.get('code');
  if (codeParam) {
    return { isJoin: true, code: codeParam.toUpperCase() };
  }
  return { isJoin: false, code: '' };
}

function AppContent() {
  const { user, loading } = useAuth();
  const initialJoin = getInitialJoinRoute();
  const [showJoinPage, setShowJoinPage] = useState(initialJoin.isJoin);
  const [joinCode] = useState(initialJoin.code);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAFAFD] flex flex-col items-center justify-center">
        <div className="w-10 h-10 border-4 border-[#5746F5]/20 border-t-[#5746F5] rounded-full animate-spin mb-4" />
        <p className="text-xs text-[#6E6D85] font-medium">Initializing PulseVote Engine...</p>
      </div>
    );
  }

  if (showJoinPage) {
    return (
      <div className="min-h-screen bg-[#FAFAFD] text-[#34334B] flex flex-col">
        <Navbar
          isParticipantView={true}
          onToggleParticipantView={() => {
            setShowJoinPage(false);
            if (window.location.pathname.startsWith('/join')) {
              window.history.replaceState({}, '', '/');
            }
          }}
        />
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col items-center">
          <ParticipantJoinPage
            initialCode={joinCode}
            onBackToPresenter={() => {
              setShowJoinPage(false);
              if (window.location.pathname.startsWith('/join')) {
                window.history.replaceState({}, '', '/');
              }
            }}
          />
        </main>
      </div>
    );
  }

  if (user) {
    return <PresenterDashboard onOpenJoinView={() => setShowJoinPage(true)} />;
  }

  return (
    <div className="min-h-screen bg-[#FAFAFD] text-[#34334B] flex flex-col">
      <Navbar
        isParticipantView={showJoinPage}
        onToggleParticipantView={() => setShowJoinPage((prev) => !prev)}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col items-center">
          {/* Unauthenticated Landing & Presenter Auth Flow */}
          <div className="w-full flex flex-col items-center space-y-12">
            {/* Hero Section */}
            <div className="text-center max-w-3xl space-y-4 pt-4">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#EAF3FF] border border-[#CFE1FA] text-[#28568C] text-xs font-semibold mb-1">
                <span className="w-2 h-2 rounded-full bg-[#5746F5] animate-pulse" />
                PulseVote v0.1 Foundation Active
              </div>

              <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-[#34334B] leading-tight">
                Engage Your Audience <br />
                <span className="text-[#5746F5]">
                  In Real Time With PulseVote
                </span>
              </h1>

              <p className="text-[#6E6D85] text-base sm:text-lg leading-relaxed">
                Secure presenter authentication and interactive presentation management.
                Sign in below or create an account to start creating presentations.
              </p>
            </div>

            {/* Auth Component (Sign In / Register) */}
            <AuthView />

            {/* Live Core Diagnostics */}
            <div className="w-full flex flex-col items-center pt-8 border-t border-[#E6E6F0]">
              <div className="text-left w-full max-w-4xl mb-4 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-[#34334B]">
                    System Infrastructure Health
                  </h3>
                  <p className="text-xs text-[#6E6D85]">Live API and WebSocket connection monitor</p>
                </div>
                <span className="text-xs text-[#6E6D85] font-mono">v0.1 Foundation</span>
              </div>

              <StatusIndicator />
            </div>

            {/* Architectural Modules */}
            <div className="w-full max-w-4xl">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-5 rounded-2xl border border-[#E6E6F0] bg-white text-[#34334B] shadow-soft">
                  <div className="flex items-center gap-3 mb-3">
                    <div className="p-2.5 rounded-xl bg-[#EAF3FF] text-[#28568C] border border-[#CFE1FA]">
                      <Cpu className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="font-semibold text-sm text-[#34334B]">Full-Stack Core</h4>
                      <p className="text-xs text-[#6E6D85]">Vite React + Express</p>
                    </div>
                  </div>
                  <ul className="text-xs text-[#34334B] space-y-1.5">
                    <li className="flex items-center gap-1.5 text-[#1D6B4F]">
                      <CheckCircle className="w-3.5 h-3.5" /> Presenter registration &amp; login
                    </li>
                    <li className="flex items-center gap-1.5 text-[#1D6B4F]">
                      <CheckCircle className="w-3.5 h-3.5" /> Bcrypt password hashing
                    </li>
                    <li className="flex items-center gap-1.5 text-[#1D6B4F]">
                      <CheckCircle className="w-3.5 h-3.5" /> JWT authentication cookies
                    </li>
                  </ul>
                </div>

                <div className="p-5 rounded-2xl border border-[#E6E6F0] bg-white text-[#34334B] shadow-soft">
                  <div className="flex items-center gap-3 mb-3">
                    <div className="p-2.5 rounded-xl bg-[#E8F6F0] text-[#1D6B4F] border border-[#CBEAD9]">
                      <Layers className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="font-semibold text-sm text-[#34334B]">Presentation CRUD</h4>
                      <p className="text-xs text-[#6E6D85]">Complete Management</p>
                    </div>
                  </div>
                  <ul className="text-xs text-[#34334B] space-y-1.5">
                    <li className="flex items-center gap-1.5 text-[#1D6B4F]">
                      <CheckCircle className="w-3.5 h-3.5" /> Create &amp; list presentations
                    </li>
                    <li className="flex items-center gap-1.5 text-[#1D6B4F]">
                      <CheckCircle className="w-3.5 h-3.5" /> Edit presentation details
                    </li>
                    <li className="flex items-center gap-1.5 text-[#1D6B4F]">
                      <CheckCircle className="w-3.5 h-3.5" /> Protected delete confirmation
                    </li>
                  </ul>
                </div>

                <div className="p-5 rounded-2xl border border-[#E6E6F0] bg-white text-[#34334B] shadow-soft">
                  <div className="flex items-center gap-3 mb-3">
                    <div className="p-2.5 rounded-xl bg-[#FFF1E5] text-[#9A4B16] border border-[#F7D7BE]">
                      <Database className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="font-semibold text-sm text-[#34334B]">Security &amp; Data</h4>
                      <p className="text-xs text-[#6E6D85]">Prisma ORM SQLite</p>
                    </div>
                  </div>
                  <ul className="text-xs text-[#34334B] space-y-1.5">
                    <li className="flex items-center gap-1.5 text-[#1D6B4F]">
                      <CheckCircle className="w-3.5 h-3.5" /> Strict ownership isolation
                    </li>
                    <li className="flex items-center gap-1.5 text-[#1D6B4F]">
                      <CheckCircle className="w-3.5 h-3.5" /> Foreign keys &amp; cascade delete
                    </li>
                    <li className="flex items-center gap-1.5 text-[#1D6B4F]">
                      <CheckCircle className="w-3.5 h-3.5" /> Parameterized ORM queries
                    </li>
                  </ul>
                </div>
              </div>
            </div>
          </div>
      </main>

      <footer className="w-full border-t border-[#E6E6F0] bg-white py-6 mt-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between text-xs text-[#6E6D85] gap-2">
          <span>PulseVote Platform &bull; Crystal Aurora Design</span>
          <span>Live Audience Engagement &amp; Analytics</span>
        </div>
      </footer>
    </div>
  );
}

export function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}

export default App;
