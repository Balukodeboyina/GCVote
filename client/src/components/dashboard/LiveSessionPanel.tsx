import { useState, useEffect, useCallback, useMemo } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { LiveSessionSummary, SessionParticipantSummary, SessionStatus } from '@pulsevote/shared';
import { useLiveSessionSocket } from '../../hooks/useLiveSessionSocket.js';
import { ResponseMonitor } from './ResponseMonitor.js';
import { Card } from '../ui/Card.js';
import { Button } from '../ui/Button.js';
import { Badge } from '../ui/Badge.js';
import {
  Radio,
  Play,
  Pause,
  Square,
  Users,
  Copy,
  Check,
  QrCode,
  RefreshCw,
  Clock,
  AlertCircle,
  Wifi,
  WifiOff,
  ChevronLeft,
  ChevronRight,
  Bell,
} from 'lucide-react';

interface PresentationOption {
  id: string;
  title: string;
}

interface LiveSessionPanelProps {
  presentations: PresentationOption[];
  selectedPresentationId: string | null;
  onSelectPresentation: (id: string) => void;
  token: string | null;
}

function getStatusBadgeVariant(status: SessionStatus): 'default' | 'success' | 'warning' | 'info' {
  switch (status) {
    case 'ACTIVE':
      return 'success';
    case 'PAUSED':
      return 'warning';
    case 'WAITING':
      return 'info';
    case 'ENDED':
    default:
      return 'default';
  }
}

export function LiveSessionPanel({
  presentations,
  selectedPresentationId,
  onSelectPresentation,
  token,
}: LiveSessionPanelProps) {
  const [session, setSession] = useState<LiveSessionSummary | null>(null);
  const [participants, setParticipants] = useState<SessionParticipantSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const activePresId = selectedPresentationId || presentations[0]?.id || null;
  const activePresTitle =
    presentations.find((p) => p.id === activePresId)?.title || session?.presentationTitle || '';

  const authHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = {};
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
  }, [token]);

  const fetchActiveSession = useCallback(async () => {
    if (!activePresId) {
      setSession(null);
      setParticipants([]);
      return;
    }

    try {
      const res = await fetch(`/api/presentations/${activePresId}/sessions/active`, {
        headers: authHeaders(),
        credentials: 'include',
      });
      if (!res.ok) return;
      const data = await res.json();
      setSession(data.session || null);
      setParticipants(data.participants || []);
    } catch (_err) {
      // ignore background poll errors
    }
  }, [activePresId, authHeaders]);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetchActiveSession().finally(() => setLoading(false));
  }, [fetchActiveSession]);

  // Real-time WebSocket connection for active/waiting/paused session
  const socketAuth = useMemo(() => {
    if (!session || session.status === 'ENDED' || !token) return null;
    return {
      role: 'PRESENTER' as const,
      token,
      sessionId: session.id,
    };
  }, [session, token]);

  const {
    connectionStatus,
    connectionError,
    stateSync,
    notifications,
    latencyMs,
    responseSummary,
    nextQuestion,
    previousQuestion,
    setResultsVisibility,
    moderateQna,
  } = useLiveSessionSocket(socketAuth, Boolean(socketAuth));

  // Refresh participant list when live count changes
  useEffect(() => {
    if (stateSync?.connectedParticipants !== undefined && session && session.status !== 'ENDED') {
      fetchActiveSession();
    }
  }, [stateSync?.connectedParticipants, session, fetchActiveSession]);

  const handleStartSession = async () => {
    if (!activePresId) return;
    setActionLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/presentations/${activePresId}/sessions/start`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify({ startImmediately: false }),
        credentials: 'include',
      });

      const data = await res.json();
      if (!res.ok) {
        if (data.session) {
          setSession(data.session);
        }
        throw new Error(data.error || 'Failed to start session.');
      }

      setSession(data.session);
      setParticipants([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start session.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleTransition = async (action: 'activate' | 'pause' | 'resume' | 'end') => {
    if (!session) return;
    setActionLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/sessions/${session.id}/${action}`, {
        method: 'POST',
        headers: authHeaders(),
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Failed to ${action} session.`);
      }
      setSession(data.session);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to ${action} session.`);
    } finally {
      setActionLoading(false);
    }
  };

  const handleCopyCode = async () => {
    if (!session) return;
    try {
      await navigator.clipboard.writeText(session.sessionCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard unavailable
    }
  };

  const effectiveStatus: SessionStatus = stateSync?.status || session?.status || 'WAITING';
  const liveConnectedCount =
    stateSync?.connectedParticipants !== undefined
      ? stateSync.connectedParticipants
      : session?.participantCount ?? 0;

  const joinUrl =
    session?.joinUrl ||
    (session ? `${window.location.origin}/join/${session.sessionCode}` : '');

  return (
    <Card className="p-6 border-slate-800 bg-slate-900/70 space-y-5">
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-brand-950/90 border border-brand-800/60 text-brand-400">
            <Radio className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h3 className="text-lg font-bold text-white">Live Session</h3>
              {session && session.status !== 'ENDED' && (
                <Badge
                  variant={
                    connectionStatus === 'connected'
                      ? 'success'
                      : connectionStatus === 'reconnecting' || connectionStatus === 'connecting'
                      ? 'warning'
                      : 'default'
                  }
                  className="text-[11px]"
                >
                  {connectionStatus === 'connected' ? (
                    <>
                      <Wifi className="w-3 h-3" />
                      Live WS{latencyMs !== null ? ` (${latencyMs}ms)` : ''}
                    </>
                  ) : connectionStatus === 'reconnecting' || connectionStatus === 'connecting' ? (
                    <>Reconnecting...</>
                  ) : (
                    <>
                      <WifiOff className="w-3 h-3" />
                      Disconnected
                    </>
                  )}
                </Badge>
              )}
            </div>
            <p className="text-xs text-slate-400">
              Start a live room, broadcast questions in real time, and monitor connected participants
            </p>
          </div>
        </div>

        {presentations.length > 0 && (
          <div className="flex items-center gap-2">
            <label htmlFor="live-session-pres-select" className="text-xs text-slate-400">
              Presentation:
            </label>
            <select
              id="live-session-pres-select"
              value={activePresId || ''}
              onChange={(e) => onSelectPresentation(e.target.value)}
              className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-brand-500"
            >
              {presentations.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {(error || connectionError) && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-rose-950/80 border border-rose-800/80 text-rose-300 text-xs flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{error || connectionError}</span>
        </div>
      )}

      {loading ? (
        <div className="py-8 text-center text-xs text-slate-400">Loading live session status...</div>
      ) : presentations.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-400">
          Create a presentation first to start a live session.
        </div>
      ) : !session ? (
        /* No Active Session View */
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 py-4 px-2">
          <div>
            <p className="text-sm font-semibold text-white">
              Ready to present: <span className="text-brand-300">{activePresTitle}</span>
            </p>
            <p className="text-xs text-slate-400 mt-1">
              Starting a session generates a unique join code and QR code for your audience.
            </p>
          </div>
          <Button
            variant="primary"
            size="md"
            onClick={handleStartSession}
            disabled={actionLoading}
            className="gap-2 shrink-0"
          >
            <Play className="w-4 h-4" />
            {actionLoading ? 'Starting...' : 'Start Session'}
          </Button>
        </div>
      ) : (
        /* Active / Waiting / Paused / Ended Session Control View */
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Column 1: Session Info, Question Controls & Participants */}
          <div className="lg:col-span-2 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-slate-950/70 border border-slate-800/80">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Presentation Title
                </span>
                <h4 className="text-base font-bold text-white mt-0.5">
                  {session.presentationTitle || activePresTitle}
                </h4>
              </div>

              <div className="flex items-center gap-3">
                <Badge variant={getStatusBadgeVariant(effectiveStatus)}>
                  {effectiveStatus}
                </Badge>
                <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900 border border-slate-800 text-xs text-slate-200">
                  <Users className="w-3.5 h-3.5 text-brand-400" />
                  <span className="font-bold">{liveConnectedCount}</span>
                  <span className="text-slate-400">
                    {liveConnectedCount === 1 ? 'Connected' : 'Connected'}
                  </span>
                </div>
              </div>
            </div>

            {/* Session Code & Lifecycle Controls */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 p-4 rounded-xl bg-slate-950/70 border border-slate-800/80">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Session Code
                </span>
                <div className="flex items-center gap-2.5 mt-1">
                  <span className="text-2xl font-mono font-extrabold tracking-widest text-brand-300">
                    {session.sessionCode}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleCopyCode}
                    className="text-xs px-2.5 py-1"
                    title="Copy session code"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </Button>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-2">
                {effectiveStatus === 'WAITING' && (
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => handleTransition('activate')}
                    disabled={actionLoading}
                    className="gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Go Live
                  </Button>
                )}

                {effectiveStatus === 'ACTIVE' && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => handleTransition('pause')}
                    disabled={actionLoading}
                    className="gap-1.5"
                  >
                    <Pause className="w-3.5 h-3.5" />
                    Pause Session
                  </Button>
                )}

                {effectiveStatus === 'PAUSED' && (
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => handleTransition('resume')}
                    disabled={actionLoading}
                    className="gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Resume Session
                  </Button>
                )}

                {effectiveStatus !== 'ENDED' ? (
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => handleTransition('end')}
                    disabled={actionLoading}
                    className="gap-1.5"
                  >
                    <Square className="w-3.5 h-3.5" />
                    End Session
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={handleStartSession}
                    disabled={actionLoading}
                    className="gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Start New Session
                  </Button>
                )}
              </div>
            </div>

            {/* Live Question Synchronization Controls */}
            {effectiveStatus !== 'ENDED' && stateSync && (
              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800/80 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Current Question
                    </span>
                    <div className="text-xs text-slate-300 mt-0.5 font-medium">
                      {stateSync.totalQuestions > 0 ? (
                        <>
                          Question {stateSync.currentQuestionIndex + 1} of {stateSync.totalQuestions}
                          {stateSync.currentQuestion && (
                            <span className="text-brand-300 ml-2">
                              — {stateSync.currentQuestion.questionText}
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-slate-500">
                          No questions in this presentation yet. Add questions in the editor.
                        </span>
                      )}
                    </div>
                  </div>

                  {stateSync.totalQuestions > 0 && (
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={previousQuestion}
                        disabled={
                          connectionStatus !== 'connected' ||
                          stateSync.currentQuestionIndex <= 0
                        }
                        className="text-xs gap-1"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        Prev
                      </Button>
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={nextQuestion}
                        disabled={
                          connectionStatus !== 'connected' ||
                          stateSync.currentQuestionIndex >= stateSync.totalQuestions - 1
                        }
                        className="text-xs gap-1"
                      >
                        Next
                        <ChevronRight className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Real-Time Response Monitoring Area (v0.5 & v0.6) */}
            {effectiveStatus !== 'ENDED' && stateSync?.currentQuestion && (
              <ResponseMonitor
                sessionId={session.id}
                currentQuestion={stateSync.currentQuestion}
                liveSummary={responseSummary}
                token={token}
                connectedParticipants={stateSync.connectedParticipants}
                resultsVisible={stateSync.resultsVisible ?? true}
                revealAfterVote={stateSync.revealAfterVote ?? false}
                onSetVisibility={setResultsVisibility}
                onModerateQna={moderateQna}
              />
            )}

            {/* Live Activity Notifications */}
            {notifications.length > 0 && (
              <div className="p-3.5 rounded-xl bg-slate-950/50 border border-slate-800/60 space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <Bell className="w-3 h-3 text-brand-400" />
                  <span>Live Activity</span>
                </div>
                <div className="space-y-1 max-h-24 overflow-y-auto">
                  {notifications.map((n) => (
                    <div key={n.id} className="text-xs text-slate-300 flex items-center justify-between">
                      <span>{n.message}</span>
                      <span className="text-[10px] text-slate-500">
                        {new Date(n.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Participant List */}
            <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800/80 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Participant List ({participants.length})
                </h4>
                <button
                  type="button"
                  onClick={fetchActiveSession}
                  className="text-xs text-slate-400 hover:text-white flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  Refresh
                </button>
              </div>

              {participants.length === 0 ? (
                <p className="text-xs text-slate-500 py-3 text-center">
                  No participants have joined yet. Share the session code or QR code to invite your audience.
                </p>
              ) : (
                <div className="max-h-44 overflow-y-auto divide-y divide-slate-800/60">
                  {participants.map((p) => (
                    <div key={p.id} className="py-2 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-full bg-brand-950 border border-brand-800 text-brand-300 font-bold flex items-center justify-center text-[11px]">
                          {p.displayName[0]?.toUpperCase() || '?'}
                        </span>
                        <span className="font-medium text-slate-200">{p.displayName}</span>
                      </div>
                      <span className="text-[11px] text-slate-500 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {new Date(p.joinedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Column 2: QR Code Panel */}
          <div className="flex flex-col items-center justify-center p-5 rounded-xl bg-slate-950/70 border border-slate-800/80 text-center space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
              <QrCode className="w-4 h-4 text-brand-400" />
              <span>Scan to Join</span>
            </div>

            <div className="p-3 rounded-xl bg-white shadow-lg">
              <QRCodeSVG value={joinUrl} size={168} level="M" />
            </div>

            <div className="w-full">
              <p className="text-[11px] text-slate-400 truncate" title={joinUrl}>
                {joinUrl}
              </p>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
