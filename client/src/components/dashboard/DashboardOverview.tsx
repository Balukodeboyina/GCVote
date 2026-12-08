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
  Sparkles,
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

const THUMB_BG = [
  'bg-gradient-to-br from-[#5746F5] to-[#8F84FF]',
  'bg-gradient-to-br from-[#6BA4FF] to-[#A6C9FF]',
  'bg-gradient-to-br from-[#2EB88A] to-[#7BE0BA]',
  'bg-gradient-to-br from-[#F49D6E] to-[#FFD2B8]',
];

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

  // Compute real stats from backend records
  const totalPresentations = presentations.length;
  const sessionsRun = historySessions.length + activePresentationIds.size;
  const totalParticipants = historySessions.reduce((acc, s) => acc + s.participantCount, 0);
  const totalResponses = historySessions.reduce((acc, s) => acc + s.totalResponses, 0);
  const avgResponseRate =
    totalParticipants > 0
      ? Math.min(100, Math.round((totalResponses / totalParticipants) * 100))
      : null;

  // Performance chart points from actual completed sessions (chronological)
  const perfSessions = useMemo(() => {
    const ordered = [...historySessions].reverse();
    return perfFilter === 'recent' ? ordered.slice(-7) : ordered;
  }, [historySessions, perfFilter]);

  // Question types doughnut percentages
  const qTotal = questionBreakdown.total;
  const mcPct = qTotal > 0 ? Math.round((questionBreakdown.multipleChoice / qTotal) * 100) : 0;
  const pollPct = qTotal > 0 ? Math.round((questionBreakdown.poll / qTotal) * 100) : 0;
  const ratingPct = qTotal > 0 ? Math.round((questionBreakdown.rating / qTotal) * 100) : 0;
  const otherPct = qTotal > 0 ? Math.max(0, 100 - mcPct - pollPct - ratingPct) : 0;

  const donutRadius = 42;
  const donutCirc = 2 * Math.PI * donutRadius;
  const donutSegments = [
    { label: 'Multiple Choice', pct: mcPct, color: '#5746F5' },
    { label: 'Poll', pct: pollPct, color: '#3B7DDD' },
    { label: 'Rating', pct: ratingPct, color: '#F59E0B' },
    { label: 'Others', pct: otherPct, color: '#CFC9F8' },
  ];

  let donutOffset = 0;

  return (
    <div className="space-y-6">
      {/* C. Welcome Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-[#E6E6F0] bg-gradient-to-r from-[#F1EDFF] via-[#EAF3FF] to-[#FFF1E5]/70 p-6 sm:p-8 shadow-soft">
        {/* Subtle Aurora Decorative Waves */}
        <svg
          className="absolute right-0 top-0 h-full w-1/2 pointer-events-none opacity-60 hidden md:block"
          viewBox="0 0 500 220"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M40 220C110 120 200 160 280 90C360 20 440 40 500 10V220H40Z"
            fill="url(#auroraWave)"
          />
          <defs>
            <linearGradient id="auroraWave" x1="40" y1="220" x2="500" y2="10" gradientUnits="userSpaceOnUse">
              <stop stopColor="#5746F5" stopOpacity="0.14" />
              <stop offset="1" stopColor="#63A4FF" stopOpacity="0.18" />
            </linearGradient>
          </defs>
        </svg>

        <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-3 max-w-xl">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#34334B]">
              Welcome back, {firstName}!
            </h1>
            <p className="text-sm text-[#5A5973]">
              Create, manage and run engaging presentations.
            </p>
            <div className="pt-1">
              <button
                type="button"
                onClick={onCreatePresentation}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#5746F5] hover:bg-[#4838DB] text-white text-sm font-semibold shadow-sm shadow-[#5746F5]/25 transition-all active:scale-[0.98]"
              >
                <Plus className="w-4 h-4" />
                <span>Create Presentation</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Clean Presentation Illustration */}
          <div className="hidden md:flex items-center gap-3 pr-4">
            <div className="p-3 rounded-2xl bg-white/90 border border-white shadow-soft">
              <BarChart3 className="w-5 h-5 text-[#5746F5]" />
            </div>
            <div className="w-36 h-24 rounded-2xl bg-[#1F1B52] border-4 border-white shadow-lg flex items-center justify-center">
              <Sparkles className="w-8 h-8 text-[#9F95FF]" />
            </div>
            <div className="p-3 rounded-2xl bg-white/90 border border-white shadow-soft">
              <Users className="w-5 h-5 text-[#3B7DDD]" />
            </div>
          </div>
        </div>
      </section>

      {/* D. 4 Horizontally Aligned Statistic Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1: Total Presentations (Lavender) */}
        <div className="rounded-2xl border border-[#E6E6F0] bg-gradient-to-br from-white to-[#F1EDFF]/70 p-5 shadow-soft flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-[#F1EDFF] border border-[#E0D7FF] text-[#5746F5] flex items-center justify-center shrink-0">
            <PresentationIcon className="w-5 h-5" />
          </div>
          <div>
            <div className="text-2xl font-extrabold text-[#34334B]">
              {loading ? '—' : totalPresentations}
            </div>
            <div className="text-xs font-medium text-[#6E6D85]">Total Presentations</div>
          </div>
        </div>

        {/* Card 2: Sessions Run (Sage Mint) */}
        <div className="rounded-2xl border border-[#E6E6F0] bg-gradient-to-br from-white to-[#E8F6F0]/75 p-5 shadow-soft flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-[#E8F6F0] border border-[#CBEAD9] text-[#1F9D76] flex items-center justify-center shrink-0">
            <Play className="w-5 h-5 fill-current" />
          </div>
          <div>
            <div className="text-2xl font-extrabold text-[#34334B]">
              {loading ? '—' : sessionsRun}
            </div>
            <div className="text-xs font-medium text-[#6E6D85]">Sessions Run</div>
          </div>
        </div>

        {/* Card 3: Total Participants (Powder Blue) */}
        <div className="rounded-2xl border border-[#E6E6F0] bg-gradient-to-br from-white to-[#EAF3FF]/80 p-5 shadow-soft flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-[#EAF3FF] border border-[#CFE1FA] text-[#3B7DDD] flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <div className="text-2xl font-extrabold text-[#34334B]">
              {loading ? '—' : totalParticipants}
            </div>
            <div className="text-xs font-medium text-[#6E6D85]">Total Participants</div>
          </div>
        </div>

        {/* Card 4: Avg Response Rate (Soft Peach) */}
        <div className="rounded-2xl border border-[#E6E6F0] bg-gradient-to-br from-white to-[#FFF1E5]/80 p-5 shadow-soft flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-[#FFF1E5] border border-[#F7D7BE] text-[#D9822B] flex items-center justify-center shrink-0">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-2xl font-extrabold text-[#34334B]">
              {loading ? '—' : avgResponseRate !== null ? `${avgResponseRate}%` : '—'}
            </div>
            <div className="text-xs font-medium text-[#6E6D85]">Avg Response Rate</div>
          </div>
        </div>
      </section>

      {/* E & F. Recent Presentations + Start a Live Session Banner */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* E. Your Recent Presentations */}
        <div className="lg:col-span-7 rounded-2xl border border-[#E6E6F0] bg-white p-5 sm:p-6 shadow-soft flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#5746F5]" />
                <h2 className="text-base font-bold text-[#34334B]">Your Recent Presentations</h2>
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
              <div className="space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-14 rounded-xl bg-[#FAFAFD] animate-pulse" />
                ))}
              </div>
            ) : recentPresentations.length === 0 ? (
              <div className="py-10 text-center border border-dashed border-[#E6E6F0] rounded-2xl bg-[#FAFAFD]">
                <p className="text-sm font-semibold text-[#34334B]">
                  {searchQuery ? 'No matching presentations' : 'No presentations yet'}
                </p>
                <p className="text-xs text-[#6E6D85] mt-1 mb-4">
                  {searchQuery
                    ? 'Try a different search term.'
                    : 'Create your first interactive presentation to get started.'}
                </p>
                {!searchQuery && (
                  <button
                    type="button"
                    onClick={onCreatePresentation}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5746F5] text-white text-xs font-semibold"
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
                      className="py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 relative"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-14 h-10 rounded-xl ${THUMB_BG[idx % THUMB_BG.length]} flex items-center justify-center text-white shrink-0 shadow-2xs`}
                        >
                          <PresentationIcon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#34334B] truncate">
                            {pres.title}
                          </div>
                          <div className="text-[11px] text-[#6E6D85]">
                            {new Date(pres.updatedAt).toLocaleDateString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                            })}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 ml-auto">
                        <Badge variant={isLive ? 'success' : 'default'}>
                          {isLive ? 'Active' : 'Draft'}
                        </Badge>

                        {isLive ? (
                          <button
                            type="button"
                            onClick={() => onStartLiveSession(pres.id)}
                            className="px-3.5 py-1.5 rounded-full bg-[#5746F5] hover:bg-[#4838DB] text-white text-xs font-semibold transition-colors"
                          >
                            View Live
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onEditQuestions(pres)}
                            className="px-3.5 py-1.5 rounded-full bg-white border border-[#E6E6F0] hover:border-[#5746F5] text-[#34334B] text-xs font-semibold transition-colors"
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
                            className="p-1.5 rounded-lg text-[#6E6D85] hover:bg-[#FAFAFD] hover:text-[#34334B]"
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

        {/* F. Start a Live Session Promotional Banner */}
        <div className="lg:col-span-5 rounded-2xl bg-gradient-to-br from-[#5746F5] via-[#675AF7] to-[#63A4FF] p-6 text-white shadow-soft flex flex-col justify-between relative overflow-hidden">
          <div className="space-y-2.5 relative z-10 max-w-xs">
            <h2 className="text-xl font-extrabold tracking-tight">Start a Live Session</h2>
            <p className="text-xs text-white/85 leading-relaxed">
              Share your presentation code and let participants join instantly.
            </p>
          </div>

          <div className="pt-6 flex items-end justify-between gap-4 relative z-10">
            <button
              type="button"
              onClick={() => onStartLiveSession(presentations[0]?.id)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white text-[#5746F5] hover:bg-[#F1EDFF] text-xs sm:text-sm font-bold shadow-sm transition-all active:scale-[0.98]"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Start Live Session</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <div className="hidden sm:flex items-center gap-2 bg-white/15 backdrop-blur-xs border border-white/25 rounded-2xl p-3">
              <BarChart3 className="w-6 h-6 text-white" />
              <Users className="w-5 h-5 text-white/90" />
            </div>
          </div>
        </div>
      </section>

      {/* G. Three-Card Analytics Section */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* 1. Live Performance Line Chart */}
        <div className="lg:col-span-5 rounded-2xl border border-[#E6E6F0] bg-white p-5 shadow-soft flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 mb-3">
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
              className="px-2.5 py-1 rounded-lg bg-[#FAFAFD] border border-[#E6E6F0] text-[11px] text-[#34334B] focus:outline-none"
            >
              <option value="recent">Last 7 sessions</option>
              <option value="all">All sessions</option>
            </select>
          </div>

          {perfSessions.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#6E6D85] bg-[#FAFAFD] rounded-xl border border-dashed border-[#E6E6F0]">
              Run a live session to view participant &amp; response performance trends.
            </div>
          ) : (
            <div className="flex items-center gap-4">
              <div className="flex-1">
                <svg viewBox="0 0 240 100" className="w-full h-28 overflow-visible">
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
                      const y = 85 - Math.round((s.totalResponses / maxVal) * 70);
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
                          const y = 85 - Math.round((s.totalResponses / maxVal) * 70);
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

              <div className="space-y-3 shrink-0 w-28">
                <div>
                  <div className="text-lg font-extrabold text-[#34334B]">{totalParticipants}</div>
                  <div className="text-[11px] text-[#6E6D85]">Participants</div>
                </div>
                <div>
                  <div className="text-lg font-extrabold text-[#1D6B4F]">
                    {avgResponseRate !== null ? `${avgResponseRate}%` : '—'}
                  </div>
                  <div className="text-[11px] text-[#6E6D85]">Response Rate</div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 2. Popular Question Types Doughnut Chart */}
        <div className="lg:col-span-4 rounded-2xl border border-[#E6E6F0] bg-white p-5 shadow-soft flex flex-col justify-between">
          <h3 className="text-sm font-bold text-[#34334B] mb-3">Popular Question Types</h3>

          {qTotal === 0 ? (
            <div className="py-8 text-center text-xs text-[#6E6D85] bg-[#FAFAFD] rounded-xl border border-dashed border-[#E6E6F0]">
              Add questions to a presentation to see type distribution.
            </div>
          ) : (
            <div className="flex items-center gap-4">
              <div className="relative w-28 h-28 shrink-0">
                <svg viewBox="0 0 110 110" className="w-full h-full -rotate-90">
                  {donutSegments.map((seg) => {
                    if (seg.pct === 0) return null;
                    const len = (seg.pct / 100) * donutCirc;
                    const off = -(donutOffset / 100) * donutCirc;
                    donutOffset += seg.pct;
                    return (
                      <circle
                        key={seg.label}
                        cx="55"
                        cy="55"
                        r={donutRadius}
                        fill="transparent"
                        stroke={seg.color}
                        strokeWidth="16"
                        strokeDasharray={`${len} ${donutCirc}`}
                        strokeDashoffset={off}
                      />
                    );
                  })}
                </svg>
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <span className="text-sm font-extrabold text-[#34334B]">{mcPct}%</span>
                </div>
              </div>

              <div className="flex-1 space-y-2 text-xs">
                {donutSegments.map((seg) => (
                  <div key={seg.label} className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-[#34334B]">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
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

        {/* 3. Quick Actions */}
        <div className="lg:col-span-3 rounded-2xl border border-[#E6E6F0] bg-white p-5 shadow-soft flex flex-col justify-between">
          <h3 className="text-sm font-bold text-[#34334B] mb-3">Quick Actions</h3>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onCreatePresentation}
              className="p-3 rounded-xl bg-[#F1EDFF]/70 hover:bg-[#F1EDFF] border border-[#E0D7FF] flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
            >
              <div className="w-8 h-8 rounded-full bg-[#5746F5] text-white flex items-center justify-center">
                <Plus className="w-4 h-4" />
              </div>
              <span className="text-[11px] font-semibold text-[#34334B]">Create Presentation</span>
            </button>

            <button
              type="button"
              onClick={onOpenJoinView}
              className="p-3 rounded-xl bg-[#E8F6F0]/70 hover:bg-[#E8F6F0] border border-[#CBEAD9] flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
            >
              <div className="w-8 h-8 rounded-full bg-white text-[#1F9D76] border border-[#CBEAD9] flex items-center justify-center">
                <QrCode className="w-4 h-4" />
              </div>
              <span className="text-[11px] font-semibold text-[#34334B]">Join Session (QR)</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('results')}
              className="p-3 rounded-xl bg-[#EAF3FF]/70 hover:bg-[#EAF3FF] border border-[#CFE1FA] flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
            >
              <div className="w-8 h-8 rounded-full bg-white text-[#3B7DDD] border border-[#CFE1FA] flex items-center justify-center">
                <BarChart3 className="w-4 h-4" />
              </div>
              <span className="text-[11px] font-semibold text-[#34334B]">View Results</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('results')}
              className="p-3 rounded-xl bg-[#FFF1E5]/70 hover:bg-[#FFF1E5] border border-[#F7D7BE] flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
            >
              <div className="w-8 h-8 rounded-full bg-white text-[#D9822B] border border-[#F7D7BE] flex items-center justify-center">
                <Download className="w-4 h-4" />
              </div>
              <span className="text-[11px] font-semibold text-[#34334B]">Export Data</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
