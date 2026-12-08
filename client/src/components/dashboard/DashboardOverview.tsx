import { useMemo, useState } from 'react';
import {
  Plus,
  Play,
  Users,
  BarChart3,
  Presentation as PresentationIcon,
  ArrowRight,
  MoreVertical,
  QrCode,
  Download,
  Edit2,
  Radio,
  Trash2,
  Zap,
  Calendar,
} from 'lucide-react';
import { Badge } from '../ui/Badge.js';
import { AppScreen } from '../layout/AppShell.js';

export interface DashboardPresentation {
  id: string;
  title: string;
  description: string | null;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardSessionItem {
  id: string;
  presentationId: string;
  presentationTitle: string;
  sessionCode: string;
  status: string;
  participantCount: number;
  totalResponses: number;
  endedAt: string | null;
  createdAt: string;
}

export interface QuestionTypeBreakdown {
  multipleChoice: number;
  poll: number;
  rating: number;
  others: number;
  total: number;
}

interface DashboardOverviewProps {
  userName: string;
  presentations: DashboardPresentation[];
  historySessions: DashboardSessionItem[];
  activePresentationIds: Set<string>;
  questionBreakdown: QuestionTypeBreakdown;
  loading: boolean;
  searchQuery: string;
  onNavigate: (screen: AppScreen) => void;
  onCreatePresentation: () => void;
  onEditQuestions: (pres: DashboardPresentation) => void;
  onStartLiveSession: (presentationId?: string) => void;
  onRenamePresentation: (pres: DashboardPresentation) => void;
  onDeletePresentation: (pres: DashboardPresentation) => void;
  onOpenJoinView: () => void;
}

function PresentationThumbnail({ index }: { index: number }) {
  const variant = index % 4;
  if (variant === 0) {
    return (
      <svg viewBox="0 0 80 44" className="w-16 sm:w-20 h-11 rounded-xl shrink-0 shadow-2xs">
        <defs>
          <linearGradient id="thumb0" x1="0" y1="0" x2="80" y2="44" gradientUnits="userSpaceOnUse">
            <stop stopColor="#5746F5" />
            <stop offset="1" stopColor="#A999FF" />
          </linearGradient>
        </defs>
        <rect width="80" height="44" rx="10" fill="url(#thumb0)" />
        <path d="M0 32C18 18 38 36 56 20C66 12 74 16 80 12V44H0Z" fill="#FFFFFF" fillOpacity="0.22" />
        <circle cx="20" cy="14" r="5" fill="#FFFFFF" fillOpacity="0.28" />
      </svg>
    );
  }
  if (variant === 1) {
    return (
      <svg viewBox="0 0 80 44" className="w-16 sm:w-20 h-11 rounded-xl shrink-0 shadow-2xs">
        <defs>
          <linearGradient id="thumb1" x1="0" y1="0" x2="80" y2="44" gradientUnits="userSpaceOnUse">
            <stop stopColor="#3B7DDD" />
            <stop offset="1" stopColor="#B8D8FF" />
          </linearGradient>
        </defs>
        <rect width="80" height="44" rx="10" fill="url(#thumb1)" />
        <rect x="14" y="20" width="8" height="24" rx="2" fill="#FFFFFF" fillOpacity="0.35" />
        <rect x="28" y="13" width="10" height="31" rx="2" fill="#FFFFFF" fillOpacity="0.45" />
        <rect x="44" y="17" width="9" height="27" rx="2" fill="#FFFFFF" fillOpacity="0.3" />
        <rect x="58" y="23" width="8" height="21" rx="2" fill="#FFFFFF" fillOpacity="0.25" />
      </svg>
    );
  }
  if (variant === 2) {
    return (
      <svg viewBox="0 0 80 44" className="w-16 sm:w-20 h-11 rounded-xl shrink-0 shadow-2xs">
        <defs>
          <linearGradient id="thumb2" x1="0" y1="0" x2="80" y2="44" gradientUnits="userSpaceOnUse">
            <stop stopColor="#1F9D76" />
            <stop offset="1" stopColor="#8DE4C3" />
          </linearGradient>
        </defs>
        <rect width="80" height="44" rx="10" fill="url(#thumb2)" />
        <path d="M10 38C24 14 52 10 72 24C56 34 30 40 10 38Z" fill="#FFFFFF" fillOpacity="0.3" />
        <circle cx="58" cy="14" r="6" fill="#FFFFFF" fillOpacity="0.25" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 80 44" className="w-16 sm:w-20 h-11 rounded-xl shrink-0 shadow-2xs">
      <defs>
        <linearGradient id="thumb3" x1="0" y1="0" x2="80" y2="44" gradientUnits="userSpaceOnUse">
          <stop stopColor="#D9822B" />
          <stop offset="1" stopColor="#FFD8B8" />
        </linearGradient>
      </defs>
      <rect width="80" height="44" rx="10" fill="url(#thumb3)" />
      <path d="M0 36L24 18L44 30L64 14L80 26V44H0Z" fill="#FFFFFF" fillOpacity="0.28" />
    </svg>
  );
}

export function DashboardOverview({
  userName,
  presentations,
  historySessions,
  activePresentationIds,
  questionBreakdown,
  loading,
  searchQuery,
  onNavigate,
  onCreatePresentation,
  onEditQuestions,
  onStartLiveSession,
  onRenamePresentation,
  onDeletePresentation,
  onOpenJoinView,
}: DashboardOverviewProps) {
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [perfFilter, setPerfFilter] = useState<'recent' | 'all'>('recent');

  const firstName = userName.trim().split(/\s+/)[0] || 'Presenter';

  const filteredPresentations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return presentations;
    return presentations.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        (p.description && p.description.toLowerCase().includes(q))
    );
  }, [presentations, searchQuery]);

  const recentPresentations = filteredPresentations.slice(0, 4);

  const totalPresentations = presentations.length;
  const sessionsRun = historySessions.length + activePresentationIds.size;
  const totalParticipants = historySessions.reduce((acc, s) => acc + s.participantCount, 0);
  const totalResponses = historySessions.reduce((acc, s) => acc + s.totalResponses, 0);
  const avgResponseRate =
    totalParticipants > 0
      ? Math.min(100, Math.round((totalResponses / totalParticipants) * 100))
      : null;

  const perfSessions = useMemo(() => {
    const ordered = [...historySessions].reverse();
    return perfFilter === 'recent' ? ordered.slice(-7) : ordered;
  }, [historySessions, perfFilter]);

  const qTotal = questionBreakdown.total;
  const mcPct = qTotal > 0 ? Math.round((questionBreakdown.multipleChoice / qTotal) * 100) : 0;
  const pollPct = qTotal > 0 ? Math.round((questionBreakdown.poll / qTotal) * 100) : 0;
  const ratingPct = qTotal > 0 ? Math.round((questionBreakdown.rating / qTotal) * 100) : 0;
  const otherPct = qTotal > 0 ? Math.max(0, 100 - mcPct - pollPct - ratingPct) : 0;

  const donutRadius = 38;
  const donutCirc = 2 * Math.PI * donutRadius;
  const donutSegments = [
    { label: 'Multiple Choice', pct: mcPct, color: '#5746F5' },
    { label: 'Poll', pct: pollPct, color: '#3B7DDD' },
    { label: 'Rating', pct: ratingPct, color: '#F59E0B' },
    { label: 'Others', pct: otherPct, color: '#CFC9F8' },
  ];

  let donutOffset = 0;

  return (
    <div className="space-y-4">
      {/* 2. Compact Welcome Banner with Rich Laptop & Aurora Illustration */}
      <section className="relative overflow-hidden rounded-2xl border border-[#E6E6F0] bg-gradient-to-r from-[#EDE8FF] via-[#E9F2FF] to-[#FFF1E5] px-6 py-5 shadow-soft">
        {/* Layered Aurora Waves */}
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none"
          viewBox="0 0 1100 180"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M420 180C520 110 620 140 740 80C860 20 980 55 1100 15V180H420Z"
            fill="#5746F5"
            fillOpacity="0.09"
          />
          <path
            d="M520 180C640 120 760 155 880 95C970 50 1045 75 1100 55V180H520Z"
            fill="#3B7DDD"
            fillOpacity="0.08"
          />
        </svg>

        <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-2 max-w-lg z-10">
            <h1 className="text-2xl sm:text-[26px] font-extrabold tracking-tight text-[#34334B] leading-tight">
              Welcome back, {firstName}! <span aria-hidden="true">👋</span>
            </h1>
            <p className="text-xs sm:text-sm text-[#5A5973]">
              Create, manage and run engaging presentations.
            </p>
            <div className="pt-1">
              <button
                type="button"
                onClick={onCreatePresentation}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#5746F5] hover:bg-[#4838DB] text-white text-xs sm:text-sm font-semibold shadow-sm shadow-[#5746F5]/25 transition-all active:scale-[0.98]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Presentation</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Art-Directed Laptop + Floating Analytics & Audience Illustration */}
          <div className="hidden md:flex items-center justify-end pr-2 z-10 shrink-0">
            <svg width="310" height="124" viewBox="0 0 310 124" fill="none" aria-hidden="true">
              {/* Soft Glow */}
              <ellipse cx="165" cy="112" rx="95" ry="9" fill="#34334B" fillOpacity="0.12" />

              {/* Left Floating Analytics Card */}
              <g filter="url(#floatShadow)">
                <rect x="14" y="28" width="46" height="42" rx="11" fill="#FFFFFF" fillOpacity="0.92" />
                <rect x="23" y="48" width="6" height="13" rx="2" fill="#5746F5" />
                <rect x="33" y="40" width="6" height="21" rx="2" fill="#3B7DDD" />
                <rect x="43" y="44" width="6" height="17" rx="2" fill="#7B69FA" />
              </g>

              {/* Tilted 3D Laptop Screen */}
              <g transform="rotate(-4 165 60)">
                <rect x="92" y="10" width="136" height="86" rx="8" fill="#1F1B52" stroke="#E6E6F0" strokeWidth="2.5" />
                <rect x="98" y="16" width="124" height="72" rx="4" fill="url(#laptopScreen)" />
                {/* PulseVote Wave Logo on Laptop */}
                <path
                  d="M138 52H146L151 39L158 65L165 34L172 60L177 52H184"
                  stroke="#9F95FF"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
              {/* Laptop Base */}
              <path d="M74 99H242L252 108C252 110 249 112 245 112H71C67 112 64 110 64 108L74 99Z" fill="#E2E5F1" />
              <rect x="140" y="101" width="36" height="3" rx="1.5" fill="#B8BED4" />

              {/* Right Floating Audience Card */}
              <g filter="url(#floatShadow)">
                <rect x="248" y="24" width="48" height="44" rx="12" fill="#FFFFFF" fillOpacity="0.92" />
                <circle cx="266" cy="40" r="5" fill="#5746F5" />
                <circle cx="279" cy="42" r="4" fill="#7B69FA" />
                <path d="M257 56C257 51 261 48 266 48C271 48 275 51 275 56" fill="#5746F5" />
                <path d="M273 56C273 52 276 50 279 50C283 50 286 52 286 56" fill="#7B69FA" />
              </g>

              <defs>
                <linearGradient id="laptopScreen" x1="98" y1="16" x2="222" y2="88" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#262066" />
                  <stop offset="1" stopColor="#14113D" />
                </linearGradient>
                <filter id="floatShadow" x="0" y="0" width="310" height="124" filterUnits="userSpaceOnUse">
                  <feDropShadow dx="0" dy="4" stdDeviation="4" floodColor="#34334B" floodOpacity="0.1" />
                </filter>
              </defs>
            </svg>
          </div>
        </div>
      </section>

      {/* 3. Compact 4 Horizontally Aligned KPI Cards */}
      <section className="grid grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="rounded-2xl border border-[#E6E6F0] bg-gradient-to-br from-white to-[#F1EDFF]/80 px-4 py-3.5 shadow-soft flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#F1EDFF] border border-[#E0D7FF] text-[#5746F5] flex items-center justify-center shrink-0">
            <PresentationIcon className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xl font-extrabold text-[#34334B] leading-tight">
              {loading ? '—' : totalPresentations}
            </div>
            <div className="text-[11px] font-medium text-[#6E6D85] truncate">
              Total Presentations
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-[#E6E6F0] bg-gradient-to-br from-white to-[#E8F6F0]/80 px-4 py-3.5 shadow-soft flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#E8F6F0] border border-[#CBEAD9] text-[#1F9D76] flex items-center justify-center shrink-0">
            <Play className="w-4 h-4 fill-current" />
          </div>
          <div className="min-w-0">
            <div className="text-xl font-extrabold text-[#34334B] leading-tight">
              {loading ? '—' : sessionsRun}
            </div>
            <div className="text-[11px] font-medium text-[#6E6D85] truncate">Sessions Run</div>
          </div>
        </div>

        <div className="rounded-2xl border border-[#E6E6F0] bg-gradient-to-br from-white to-[#EAF3FF]/85 px-4 py-3.5 shadow-soft flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#EAF3FF] border border-[#CFE1FA] text-[#3B7DDD] flex items-center justify-center shrink-0">
            <Users className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xl font-extrabold text-[#34334B] leading-tight">
              {loading ? '—' : totalParticipants}
            </div>
            <div className="text-[11px] font-medium text-[#6E6D85] truncate">
              Total Participants
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-[#E6E6F0] bg-gradient-to-br from-white to-[#FFF1E5]/85 px-4 py-3.5 shadow-soft flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#FFF1E5] border border-[#F7D7BE] text-[#D9822B] flex items-center justify-center shrink-0">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xl font-extrabold text-[#34334B] leading-tight">
              {loading ? '—' : avgResponseRate !== null ? `${avgResponseRate}%` : '—'}
            </div>
            <div className="text-[11px] font-medium text-[#6E6D85] truncate">
              Avg Response Rate
            </div>
          </div>
        </div>
      </section>

      {/* 4 & 5. Recent Presentations + Start a Live Session Banner */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Your Recent Presentations */}
        <div className="lg:col-span-7 rounded-2xl border border-[#E6E6F0] bg-white p-4 sm:p-5 shadow-soft flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#5746F5]" />
                <h2 className="text-sm font-bold text-[#34334B]">Your Recent Presentations</h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('presentations')}
                className="text-xs font-semibold text-[#5746F5] hover:text-[#4838DB] inline-flex items-center gap-1"
              >
                <span>View All</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {loading ? (
              <div className="space-y-2.5">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-12 rounded-xl bg-[#FAFAFD] animate-pulse" />
                ))}
              </div>
            ) : recentPresentations.length === 0 ? (
              <div className="py-7 text-center border border-dashed border-[#E6E6F0] rounded-xl bg-[#FAFAFD]">
                <p className="text-xs font-semibold text-[#34334B]">
                  {searchQuery ? 'No matching presentations' : 'No presentations yet'}
                </p>
                <p className="text-[11px] text-[#6E6D85] mt-1 mb-3">
                  {searchQuery
                    ? 'Try a different search term.'
                    : 'Create your first interactive presentation to get started.'}
                </p>
                {!searchQuery && (
                  <button
                    type="button"
                    onClick={onCreatePresentation}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#5746F5] text-white text-xs font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Create Presentation
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-[#E6E6F0]">
                {recentPresentations.map((pres, idx) => {
                  const isLive = activePresentationIds.has(pres.id);
                  return (
                    <div
                      key={pres.id}
                      className="py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 relative"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <PresentationThumbnail index={idx} />
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-bold text-[#34334B] truncate">
                            {pres.title}
                          </div>
                          <div className="text-[11px] text-[#6E6D85] flex items-center gap-1 mt-0.5">
                            <Calendar className="w-3 h-3" />
                            <span>
                              {new Date(pres.updatedAt).toLocaleDateString('en-US', {
                                month: 'short',
                                day: 'numeric',
                                year: 'numeric',
                              })}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 ml-auto">
                        <Badge variant={isLive ? 'success' : 'default'}>
                          {isLive ? 'Active' : 'Draft'}
                        </Badge>

                        {isLive ? (
                          <button
                            type="button"
                            onClick={() => onStartLiveSession(pres.id)}
                            className="px-3 py-1 rounded-full bg-[#5746F5] hover:bg-[#4838DB] text-white text-xs font-semibold transition-colors"
                          >
                            View Live
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onEditQuestions(pres)}
                            className="px-3 py-1 rounded-full bg-white border border-[#E6E6F0] hover:border-[#5746F5] text-[#34334B] text-xs font-semibold transition-colors"
                          >
                            Edit
                          </button>
                        )}

                        <div className="relative">
                          <button
                            type="button"
                            aria-label={`More actions for ${pres.title}`}
                            onClick={() =>
                              setOpenMenuId((prev) => (prev === pres.id ? null : pres.id))
                            }
                            className="p-1 rounded-lg text-[#6E6D85] hover:bg-[#FAFAFD] hover:text-[#34334B]"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>

                          {openMenuId === pres.id && (
                            <div className="absolute right-0 mt-1 w-44 rounded-xl border border-[#E6E6F0] bg-white shadow-lg p-1 z-20">
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  onEditQuestions(pres);
                                }}
                                className="w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs text-[#34334B] hover:bg-[#FAFAFD]"
                              >
                                <Edit2 className="w-3.5 h-3.5 text-[#5746F5]" />
                                Edit Questions
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  onStartLiveSession(pres.id);
                                }}
                                className="w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs text-[#34334B] hover:bg-[#FAFAFD]"
                              >
                                <Radio className="w-3.5 h-3.5 text-[#1F9D76]" />
                                Live Session
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  onRenamePresentation(pres);
                                }}
                                className="w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs text-[#34334B] hover:bg-[#FAFAFD]"
                              >
                                <Edit2 className="w-3.5 h-3.5 text-[#6E6D85]" />
                                Rename Details
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  onDeletePresentation(pres);
                                }}
                                className="w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs text-[#B93829] hover:bg-[#FFF1E5]"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Delete
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* 5. Start a Live Session Promotional Banner with Monitor & Avatars Illustration */}
        <div className="lg:col-span-5 rounded-2xl bg-gradient-to-br from-[#4F40F0] via-[#6268F8] to-[#77B3FF] p-5 text-white shadow-soft flex items-center justify-between gap-3 relative overflow-hidden">
          {/* Soft Warm Aurora Glow */}
          <div className="absolute -bottom-10 -right-10 w-44 h-44 rounded-full bg-[#FFF1E5]/25 blur-2xl pointer-events-none" />

          <div className="space-y-2.5 relative z-10 max-w-[220px]">
            <h2 className="text-lg sm:text-xl font-extrabold tracking-tight flex items-center gap-1.5">
              <Zap className="w-5 h-5 text-[#FFE066] fill-[#FFE066] shrink-0" />
              <span>Start a Live Session</span>
            </h2>
            <p className="text-xs text-white/85 leading-relaxed">
              Share your presentation code and let participants join instantly.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => onStartLiveSession(presentations[0]?.id)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white text-[#5746F5] hover:bg-[#F1EDFF] text-xs font-bold shadow-sm transition-all active:scale-[0.98]"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Start Live Session</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Right Illustration: Monitor + Live Bar Chart + Participant Avatars */}
          <div className="hidden sm:block relative z-10 shrink-0">
            <svg width="195" height="145" viewBox="0 0 195 145" fill="none" aria-hidden="true">
              {/* Monitor Stand */}
              <rect x="88" y="108" width="22" height="16" rx="2" fill="#E2E5F1" />
              <ellipse cx="99" cy="126" rx="28" ry="5" fill="#FFFFFF" fillOpacity="0.45" />

              {/* Monitor Frame */}
              <rect x="34" y="16" width="130" height="94" rx="10" fill="#FFFFFF" stroke="#E6E6F0" strokeWidth="2" />
              <rect x="42" y="24" width="114" height="74" rx="6" fill="#F6F7FC" />

              {/* Live Bar Chart Inside Monitor */}
              <rect x="55" y="66" width="13" height="24" rx="3" fill="#A999FF" />
              <rect x="74" y="54" width="13" height="36" rx="3" fill="#7B69FA" />
              <rect x="93" y="44" width="13" height="46" rx="3" fill="#5746F5" />
              <rect x="112" y="34" width="13" height="56" rx="3" fill="#4838DB" />
              <rect x="131" y="48" width="13" height="42" rx="3" fill="#6BA4FF" />

              {/* Participant Avatars */}
              <circle cx="24" cy="54" r="13" fill="#FFE4CE" stroke="#FFFFFF" strokeWidth="2.5" />
              <circle cx="24" cy="51" r="4" fill="#34334B" />
              <path d="M17 62C17 58 20 56 24 56C28 56 31 58 31 62" fill="#5746F5" />

              <circle cx="34" cy="108" r="13" fill="#D5E9FF" stroke="#FFFFFF" strokeWidth="2.5" />
              <circle cx="34" cy="105" r="4" fill="#34334B" />
              <path d="M27 116C27 112 30 110 34 110C38 110 41 112 41 116" fill="#1F9D76" />

              <circle cx="172" cy="40" r="13" fill="#E8F6F0" stroke="#FFFFFF" strokeWidth="2.5" />
              <circle cx="172" cy="37" r="4" fill="#34334B" />
              <path d="M165 48C165 44 168 42 172 42C176 42 179 44 179 48" fill="#D9822B" />

              <circle cx="170" cy="86" r="13" fill="#F1EDFF" stroke="#FFFFFF" strokeWidth="2.5" />
              <circle cx="170" cy="83" r="4" fill="#34334B" />
              <path d="M163 94C163 90 166 88 170 88C174 88 177 90 177 94" fill="#3B7DDD" />

              {/* Frosted Audience Badge */}
              <rect x="128" y="106" width="44" height="32" rx="9" fill="#FFFFFF" fillOpacity="0.95" />
              <circle cx="144" cy="118" r="3.5" fill="#5746F5" />
              <circle cx="155" cy="119" r="3" fill="#7B69FA" />
              <path d="M137 130C137 126 140 124 144 124C148 124 151 126 151 130" fill="#5746F5" />
              <path d="M150 130C150 127 152 125 155 125C158 125 160 127 160 130" fill="#7B69FA" />
            </svg>
          </div>
        </div>
      </section>

      {/* 6. Compact Three-Card Analytics Section */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* A. Live Performance */}
        <div className="lg:col-span-5 rounded-2xl border border-[#E6E6F0] bg-white p-4 shadow-soft flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-[#34334B]">Live Performance</h3>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#E8F6F0] text-[#1D6B4F] text-[10px] font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-[#1F9D76]" />
                Live
              </span>
            </div>

            <select
              aria-label="Live performance timeframe"
              value={perfFilter}
              onChange={(e) => setPerfFilter(e.target.value as 'recent' | 'all')}
              className="px-2 py-1 rounded-lg bg-[#FAFAFD] border border-[#E6E6F0] text-[11px] text-[#34334B] focus:outline-none"
            >
              <option value="recent">Last 7 sessions</option>
              <option value="all">All sessions</option>
            </select>
          </div>

          {perfSessions.length === 0 ? (
            <div className="py-6 text-center text-xs text-[#6E6D85] bg-[#FAFAFD] rounded-xl border border-dashed border-[#E6E6F0]">
              Run a live session to view participant &amp; response trends.
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <div className="flex-1">
                <svg viewBox="0 0 240 90" className="w-full h-24 overflow-visible">
                  {(() => {
                    const maxVal = Math.max(
                      1,
                      ...perfSessions.map((s) => Math.max(s.participantCount, s.totalResponses))
                    );
                    const pts = perfSessions.map((s, i) => {
                      const x =
                        perfSessions.length === 1
                          ? 120
                          : Math.round((i / (perfSessions.length - 1)) * 220) + 10;
                      const y = 76 - Math.round((s.totalResponses / maxVal) * 62);
                      return `${x},${y}`;
                    });
                    return (
                      <>
                        <polyline
                          fill="none"
                          stroke="#5746F5"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          points={pts.join(' ')}
                        />
                        {perfSessions.map((s, i) => {
                          const x =
                            perfSessions.length === 1
                              ? 120
                              : Math.round((i / (perfSessions.length - 1)) * 220) + 10;
                          const y = 76 - Math.round((s.totalResponses / maxVal) * 62);
                          return (
                            <circle
                              key={s.id}
                              cx={x}
                              cy={y}
                              r="3.5"
                              fill="#FFFFFF"
                              stroke="#5746F5"
                              strokeWidth="2"
                            />
                          );
                        })}
                      </>
                    );
                  })()}
                </svg>
              </div>

              <div className="space-y-2.5 shrink-0 w-24">
                <div>
                  <div className="text-base font-extrabold text-[#34334B]">{totalParticipants}</div>
                  <div className="text-[10px] text-[#6E6D85]">Participants</div>
                </div>
                <div>
                  <div className="text-base font-extrabold text-[#1D6B4F]">
                    {avgResponseRate !== null ? `${avgResponseRate}%` : '—'}
                  </div>
                  <div className="text-[10px] text-[#6E6D85]">Response Rate</div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* B. Popular Question Types */}
        <div className="lg:col-span-4 rounded-2xl border border-[#E6E6F0] bg-white p-4 shadow-soft flex flex-col justify-between">
          <h3 className="text-sm font-bold text-[#34334B] mb-2">Popular Question Types</h3>

          {qTotal === 0 ? (
            <div className="py-6 text-center text-xs text-[#6E6D85] bg-[#FAFAFD] rounded-xl border border-dashed border-[#E6E6F0]">
              Add questions to see type distribution.
            </div>
          ) : (
            <div className="flex items-center gap-4">
              <div className="relative w-24 h-24 shrink-0">
                <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
                  {donutSegments.map((seg) => {
                    if (seg.pct === 0) return null;
                    const len = (seg.pct / 100) * donutCirc;
                    const off = -(donutOffset / 100) * donutCirc;
                    donutOffset += seg.pct;
                    return (
                      <circle
                        key={seg.label}
                        cx="50"
                        cy="50"
                        r={donutRadius}
                        fill="transparent"
                        stroke={seg.color}
                        strokeWidth="14"
                        strokeDasharray={`${len} ${donutCirc}`}
                        strokeDashoffset={off}
                      />
                    );
                  })}
                </svg>
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <span className="text-xs font-extrabold text-[#34334B]">{mcPct}%</span>
                </div>
              </div>

              <div className="flex-1 space-y-1.5 text-[11px]">
                {donutSegments.map((seg) => (
                  <div key={seg.label} className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-[#34334B]">
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: seg.color }}
                      />
                      {seg.label}
                    </span>
                    <span className="font-bold text-[#34334B]">{seg.pct}%</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* C. Quick Actions */}
        <div className="lg:col-span-3 rounded-2xl border border-[#E6E6F0] bg-white p-4 shadow-soft flex flex-col justify-between">
          <h3 className="text-sm font-bold text-[#34334B] mb-2">Quick Actions</h3>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onCreatePresentation}
              className="p-2.5 rounded-xl bg-[#F1EDFF]/70 hover:bg-[#F1EDFF] border border-[#E0D7FF] flex flex-col items-center justify-center gap-1 text-center transition-colors"
            >
              <div className="w-7 h-7 rounded-full bg-[#5746F5] text-white flex items-center justify-center">
                <Plus className="w-3.5 h-3.5" />
              </div>
              <span className="text-[10px] font-semibold text-[#34334B]">Create Presentation</span>
            </button>

            <button
              type="button"
              onClick={onOpenJoinView}
              className="p-2.5 rounded-xl bg-[#E8F6F0]/70 hover:bg-[#E8F6F0] border border-[#CBEAD9] flex flex-col items-center justify-center gap-1 text-center transition-colors"
            >
              <div className="w-7 h-7 rounded-full bg-white text-[#1F9D76] border border-[#CBEAD9] flex items-center justify-center">
                <QrCode className="w-3.5 h-3.5" />
              </div>
              <span className="text-[10px] font-semibold text-[#34334B]">Join Session</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('results')}
              className="p-2.5 rounded-xl bg-[#EAF3FF]/70 hover:bg-[#EAF3FF] border border-[#CFE1FA] flex flex-col items-center justify-center gap-1 text-center transition-colors"
            >
              <div className="w-7 h-7 rounded-full bg-white text-[#3B7DDD] border border-[#CFE1FA] flex items-center justify-center">
                <BarChart3 className="w-3.5 h-3.5" />
              </div>
              <span className="text-[10px] font-semibold text-[#34334B]">View Results</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('results')}
              className="p-2.5 rounded-xl bg-[#FFF1E5]/70 hover:bg-[#FFF1E5] border border-[#F7D7BE] flex flex-col items-center justify-center gap-1 text-center transition-colors"
            >
              <div className="w-7 h-7 rounded-full bg-white text-[#D9822B] border border-[#F7D7BE] flex items-center justify-center">
                <Download className="w-3.5 h-3.5" />
              </div>
              <span className="text-[10px] font-semibold text-[#34334B]">Export Data</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
