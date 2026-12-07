import { useState, useEffect, useCallback } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { LiveSessionSummary, SessionParticipantSummary, SessionStatus } from '@pulsevote/shared';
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

  // Poll participants and session state every 4 seconds while session is open (no WebSockets in v0.3)
  useEffect(() => {
    if (!session || session.status === 'ENDED') return;
    const timer = setInterval(() => {
      fetchActiveSession();
    }, 4000);
    return () => clearInterval(timer);
  }, [session, fetchActiveSession]);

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
            <h3 className="text-lg font-bold text-white">Live Session</h3>
            <p className="text-xs text-slate-400">
              Start a live room, share the code or QR code, and manage participant access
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

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-950/80 border border-rose-800/80 text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{error}</span>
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
          {/* Column 1: Session Info & Controls */}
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
                <Badge variant={getStatusBadgeVariant(session.status)}>
                  {session.status}
                </Badge>
                <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900 border border-slate-800 text-xs text-slate-200">
                  <Users className="w-3.5 h-3.5 text-brand-400" />
                  <span className="font-bold">{session.participantCount}</span>
                  <span className="text-slate-400">
                    {session.participantCount === 1 ? 'Participant' : 'Participants'}
                  </span>
                </div>
              </div>
            </div>

            {/* Session Code & Controls */}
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
                {session.status === 'WAITING' && (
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

                {session.status === 'ACTIVE' && (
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

                {session.status === 'PAUSED' && (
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

                {session.status !== 'ENDED' ? (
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
