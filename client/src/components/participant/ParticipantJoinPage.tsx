import React, { useState, useEffect, useMemo } from 'react';
import { Card } from '../ui/Card.js';
import { Button } from '../ui/Button.js';
import { Badge } from '../ui/Badge.js';
import { SessionStatus } from '@pulsevote/shared';
import { useLiveSessionSocket } from '../../hooks/useLiveSessionSocket.js';
import { ParticipantQuestionForm } from './ParticipantQuestionForm.js';
import { ChoiceChart, Grid2x2Chart, Points100Chart, RankingChart, TrueFalseChart, WordCloudChart } from '../dashboard/ResultCharts.js';
import { LeaderboardPanel } from '../dashboard/LeaderboardPanel.js';
import { ThumbsUp } from 'lucide-react';
import {
  Users,
  AlertCircle,
  ArrowRight,
  Clock,
  Radio,
  PauseCircle,
  CheckCircle2,
  LogOut,
  QrCode,
  Wifi,
  WifiOff,
} from 'lucide-react';

interface JoinedState {
  sessionId: string;
  sessionCode: string;
  presentationTitle: string;
  status: SessionStatus;
  participantId: string;
  displayName: string;
  participantToken: string;
}

interface ParticipantJoinPageProps {
  initialCode?: string;
  onBackToPresenter?: () => void;
}

function getStorageKey(code: string): string {
  return `pulsevote_participant_${code.toUpperCase()}`;
}

export function ParticipantJoinPage({
  initialCode = '',
  onBackToPresenter,
}: ParticipantJoinPageProps) {
  const [sessionCode, setSessionCode] = useState(initialCode.toUpperCase());
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(false);
  const [rejoining, setRejoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [joined, setJoined] = useState<JoinedState | null>(null);

  // Attempt automatic rejoin if initialCode has a saved participant token
  useEffect(() => {
    const cleanCode = initialCode.trim().toUpperCase();
    if (!cleanCode) return;

    const savedRaw = localStorage.getItem(getStorageKey(cleanCode));
    if (!savedRaw) return;

    try {
      const saved = JSON.parse(savedRaw) as {
        participantToken: string;
        displayName: string;
      };
      if (!saved.participantToken) return;

      setRejoining(true);
      fetch('/api/sessions/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionCode: cleanCode,
          displayName: saved.displayName || 'Participant',
          participantToken: saved.participantToken,
        }),
      })
        .then(async (res) => {
          const data = await res.json();
          if (!res.ok) {
            localStorage.removeItem(getStorageKey(cleanCode));
            if (res.status === 410) {
              setError(data.error || 'This session has ended.');
            }
            return;
          }
          setJoined({
            sessionId: data.session.id,
            sessionCode: data.session.sessionCode,
            presentationTitle: data.session.presentationTitle,
            status: data.session.status,
            participantId: data.participant.id,
            displayName: data.participant.displayName,
            participantToken: saved.participantToken,
          });
        })
        .catch(() => {
          // ignore silent rejoin network failure
        })
        .finally(() => {
          setRejoining(false);
        });
    } catch {
      localStorage.removeItem(getStorageKey(cleanCode));
    }
  }, [initialCode]);

  const socketAuth = useMemo(() => {
    if (!joined || joined.status === 'ENDED') return null;
    return {
      role: 'PARTICIPANT' as const,
      participantToken: joined.participantToken,
      sessionCode: joined.sessionCode,
    };
  }, [joined]);

  const {
    connectionStatus,
    connectionError,
    stateSync,
    responseSummary,
    participantQuestionStatus,
    responseAck,
    responseError,
    quizTimer,
    quizFeedback,
    closedCorrectOptionIds,
    leaderboard,
    submitResponse,
    clearResponseFeedback,
    upvoteQna,
  } = useLiveSessionSocket(socketAuth, Boolean(socketAuth));

  const effectiveStatus: SessionStatus = stateSync?.status || joined?.status || 'WAITING';
  const effectiveTitle = stateSync?.presentationTitle || joined?.presentationTitle || '';
  const currentQuestion = stateSync?.currentQuestion || null;
  const currentQuestionIndex = stateSync?.currentQuestionIndex ?? 0;
  const totalQuestions = stateSync?.totalQuestions ?? 0;

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanCode = sessionCode.trim().toUpperCase();
    const cleanName = displayName.trim();

    if (!cleanCode) {
      setError('Please enter a session code.');
      return;
    }

    if (!cleanName) {
      setError('Please enter your display name.');
      return;
    }

    // Check if we already have a stored token for this session code
    let existingToken: string | undefined;
    try {
      const savedRaw = localStorage.getItem(getStorageKey(cleanCode));
      if (savedRaw) {
        const parsed = JSON.parse(savedRaw);
        existingToken = parsed.participantToken;
      }
    } catch {
      existingToken = undefined;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/sessions/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionCode: cleanCode,
          displayName: cleanName,
          ...(existingToken ? { participantToken: existingToken } : {}),
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        if (res.status === 401 && existingToken) {
          localStorage.removeItem(getStorageKey(cleanCode));
        }
        const detailMsg = data.details?.map((d: { message: string }) => d.message).join(', ');
        throw new Error(detailMsg || data.error || 'Unable to join session.');
      }

      const activeToken = data.participantToken || existingToken;
      localStorage.setItem(
        getStorageKey(data.session.sessionCode),
        JSON.stringify({
          participantToken: activeToken,
          displayName: data.participant.displayName,
        })
      );

      setJoined({
        sessionId: data.session.id,
        sessionCode: data.session.sessionCode,
        presentationTitle: data.session.presentationTitle,
        status: data.session.status,
        participantId: data.participant.id,
        displayName: data.participant.displayName,
        participantToken: activeToken,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to join session.');
    } finally {
      setLoading(false);
    }
  };

  const handleLeaveSession = () => {
    if (joined) {
      localStorage.removeItem(getStorageKey(joined.sessionCode));
    }
    setJoined(null);
    setError(null);
  };

  if (rejoining) {
    return (
      <div className="w-full max-w-md mx-auto py-12 text-center">
        <Card className="p-8 flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-[#5746F5]/20 border-t-[#5746F5] rounded-full animate-spin" />
          <p className="text-sm text-[#34334B] font-medium">Reconnecting to live session...</p>
        </Card>
      </div>
    );
  }

  /* ==================== JOINED SESSION VIEW (WAITING / ACTIVE / PAUSED / ENDED) ==================== */
  if (joined) {
    return (
      <div className="w-full max-w-md mx-auto py-4 px-2">
        <Card className="p-6 sm:p-8 space-y-6">
          {/* Header Info */}
          <div className="flex items-start justify-between gap-2 border-b border-[#E6E6F0] pb-4">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6E6D85]">
                Session {joined.sessionCode}
              </span>
              <h2 className="text-base font-bold text-[#34334B] line-clamp-1">{effectiveTitle}</h2>
            </div>

            <div className="flex flex-col items-end gap-1.5">
              <Badge
                variant={
                  effectiveStatus === 'ACTIVE'
                    ? 'success'
                    : effectiveStatus === 'PAUSED'
                    ? 'warning'
                    : effectiveStatus === 'WAITING'
                    ? 'info'
                    : 'default'
                }
              >
                {effectiveStatus}
              </Badge>

              {effectiveStatus !== 'ENDED' && (
                <span className="text-[11px] flex items-center gap-1 text-[#6E6D85]">
                  {connectionStatus === 'connected' ? (
                    <>
                      <Wifi className="w-3 h-3 text-[#1F9D76]" />
                      <span className="text-[#1D6B4F]">Connected</span>
                    </>
                  ) : connectionStatus === 'reconnecting' || connectionStatus === 'connecting' ? (
                    <span className="text-[#7F5A12]">Reconnecting...</span>
                  ) : (
                    <>
                      <WifiOff className="w-3 h-3 text-[#D94E67]" />
                      <span className="text-[#B93829]">Disconnected</span>
                    </>
                  )}
                </span>
              )}
            </div>
          </div>

          {connectionError && effectiveStatus !== 'ENDED' && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-[#FFF1E5] border border-[#F7D7BE] text-[#B93829] text-xs flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 text-[#D94E67] shrink-0" />
              <span>{connectionError}</span>
            </div>
          )}

          {/* Status-Specific Body */}
          {effectiveStatus === 'WAITING' && (
            <div className="py-6 text-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-[#EAF3FF] border border-[#CFE1FA] text-[#5746F5] flex items-center justify-center mx-auto">
                <Clock className="w-8 h-8 animate-pulse" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-xl font-bold text-[#34334B]">You&apos;re in, {joined.displayName}!</h3>
                <p className="text-sm text-[#6E6D85] leading-relaxed">
                  Waiting for the presenter to start the presentation. This screen will update automatically in real time.
                </p>
              </div>
            </div>
          )}

          {effectiveStatus === 'ACTIVE' && (
            <div className="py-2 space-y-4">
              {currentQuestion ? (
                <div className="space-y-4">
                  <div className="flex items-center justify-between text-xs text-[#6E6D85]">
                    <span className="font-semibold text-[#5746F5]">
                      Question {currentQuestionIndex + 1} of {totalQuestions}
                    </span>
                    <span className="font-mono text-[11px] uppercase px-2 py-0.5 rounded-full bg-[#F1EDFF] text-[#5746F5]">
                      {currentQuestion.type.replace('_', ' ')}
                    </span>
                  </div>

                  <h3 className="text-lg font-bold text-[#34334B] leading-snug">
                    {currentQuestion.questionText}
                  </h3>

                  {currentQuestion.type === 'CONTENT_SLIDE' ? (
                    <div
                      data-testid="participant-content-slide"
                      className="space-y-3 pt-1"
                    >
                      {typeof currentQuestion.settings?.imageUrl === 'string' &&
                        /^(https?:\/\/|data:image\/)/i.test(
                          currentQuestion.settings.imageUrl.trim()
                        ) && (
                          <div className="rounded-xl overflow-hidden border border-[#E6E6F0] bg-[#FAFAFD]">
                            <img
                              src={currentQuestion.settings.imageUrl.trim()}
                              alt={currentQuestion.questionText}
                              className="w-full max-h-60 object-contain mx-auto"
                            />
                          </div>
                        )}
                      {typeof currentQuestion.settings?.bodyText === 'string' &&
                        currentQuestion.settings.bodyText.trim().length > 0 && (
                          <div className="p-4 rounded-xl bg-[#FAFAFD] border border-[#E6E6F0] text-sm text-[#34334B] whitespace-pre-line leading-relaxed">
                            {currentQuestion.settings.bodyText}
                          </div>
                        )}
                      <p className="text-[11px] text-[#6E6D85] text-center pt-1">
                        Presentation slide — follow along with the presenter.
                      </p>
                    </div>
                  ) : (
                    <ParticipantQuestionForm
                      sessionId={joined.sessionId}
                      participantToken={joined.participantToken}
                      question={currentQuestion}
                      connectionStatus={connectionStatus}
                      participantStatus={participantQuestionStatus}
                      responseAck={responseAck}
                      responseError={responseError}
                      quizTimer={quizTimer}
                      quizFeedback={quizFeedback}
                      closedCorrectOptionIds={closedCorrectOptionIds}
                      onSubmitSocket={submitResponse}
                      onClearFeedback={clearResponseFeedback}
                    />
                  )}

                  {/* Live Participant Q&A Upvoting & Visible Results (v0.6) */}
                  {responseSummary && responseSummary.questionId === currentQuestion.id && (
                    <>
                      {currentQuestion.type === 'Q_AND_A' &&
                        responseSummary.qnaQuestions &&
                        responseSummary.qnaQuestions.filter((q) => !q.isHidden).length > 0 && (
                          <div className="pt-4 border-t border-[#E6E6F0] space-y-2.5">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-[#6E6D85]">
                              Audience Questions
                            </h4>
                            <div className="space-y-2 max-h-52 overflow-y-auto">
                              {responseSummary.qnaQuestions
                                .filter((q) => !q.isHidden)
                                .sort((a, b) => b.upvotesCount - a.upvotesCount)
                                .map((q) => (
                                  <div
                                    key={q.id}
                                    className="p-2.5 rounded-xl bg-[#FAFAFD] border border-[#E6E6F0] flex items-center justify-between gap-2 text-xs"
                                  >
                                    <div className="min-w-0">
                                      <p className="text-[#34334B] break-words">{q.questionText}</p>
                                      <span className="text-[10px] text-[#6E6D85]">
                                        {q.authorName}
                                        {q.isAnswered ? ' • Answered' : ''}
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => upvoteQna(q.id)}
                                      className="px-2.5 py-1 rounded-lg bg-[#EAF3FF] border border-[#CFE1FA] hover:border-[#5746F5] text-[#34334B] flex items-center gap-1 shrink-0"
                                    >
                                      <ThumbsUp className="w-3 h-3 text-[#5746F5]" />
                                      <span className="font-mono">{q.upvotesCount}</span>
                                    </button>
                                  </div>
                                ))}
                            </div>
                          </div>
                        )}

                      {currentQuestion.type !== 'Q_AND_A' &&
                        (stateSync?.resultsVisible ||
                          (stateSync?.revealAfterVote && participantQuestionStatus?.hasSubmitted)) && (
                          <div className="pt-4 border-t border-[#E6E6F0] space-y-2.5">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-[#6E6D85]">
                              Live Results ({responseSummary.totalResponses})
                            </h4>
                            {(currentQuestion.type === 'MULTIPLE_CHOICE' ||
                              currentQuestion.type === 'POLL') &&
                              responseSummary.options && (
                                <ChoiceChart
                                  options={responseSummary.options}
                                  totalResponses={responseSummary.totalResponses}
                                  chartType="horizontal_bar"
                                />
                              )}
                            {currentQuestion.type === 'TRUE_FALSE' && responseSummary.options && (
                              <TrueFalseChart options={responseSummary.options} />
                            )}
                            {currentQuestion.type === 'WORD_CLOUD' && responseSummary.wordCloud && (
                              <WordCloudChart terms={responseSummary.wordCloud} />
                            )}
                            {currentQuestion.type === 'RANKING' && responseSummary.ranking && (
                              <RankingChart items={responseSummary.ranking} />
                            )}
                            {currentQuestion.type === 'GRID_2X2' && responseSummary.grid2x2 && (
                              <Grid2x2Chart grid={responseSummary.grid2x2} />
                            )}
                            {currentQuestion.type === 'POINTS_100' && responseSummary.points100 && (
                              <Points100Chart items={responseSummary.points100} />
                            )}
                          </div>
                        )}
                    </>
                  )}

                  {/* Participant Live Leaderboard (v0.8 Phase 2) */}
                  {leaderboard &&
                    (stateSync?.leaderboardVisible ?? leaderboard.leaderboardVisible) &&
                    leaderboard.entries.some((e) => e.totalScore > 0 || e.totalAnswered > 0) && (
                      <div className="pt-3">
                        <LeaderboardPanel
                          leaderboard={leaderboard}
                          highlightParticipantId={joined.participantId}
                        />
                      </div>
                    )}
                </div>
              ) : (
                <div className="py-6 text-center space-y-4">
                  <div className="w-16 h-16 rounded-2xl bg-[#E8F6F0] border border-[#CBEAD9] text-[#1F9D76] flex items-center justify-center mx-auto">
                    <Radio className="w-8 h-8 animate-pulse" />
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="text-xl font-bold text-[#34334B]">Session is Live!</h3>
                    <p className="text-sm text-[#6E6D85] leading-relaxed">
                      Connected as <span className="text-[#34334B] font-semibold">{joined.displayName}</span>.
                      Waiting for the presenter to display a question.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {effectiveStatus === 'PAUSED' && (
            <div className="py-6 text-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-[#FFF7DC] border border-[#F2E2A9] text-[#C98A1C] flex items-center justify-center mx-auto">
                <PauseCircle className="w-8 h-8" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-xl font-bold text-[#34334B]">Session Paused</h3>
                <p className="text-sm text-[#6E6D85] leading-relaxed">
                  The presenter has temporarily paused this session. Stay on this page to resume automatically.
                </p>
              </div>
            </div>
          )}

          {effectiveStatus === 'ENDED' && (
            <div className="py-6 text-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-[#E8F6F0] border border-[#CBEAD9] text-[#1F9D76] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-xl font-bold text-[#34334B]">Session Ended</h3>
                <p className="text-sm text-[#6E6D85] leading-relaxed">
                  Thank you for participating, <span className="text-[#34334B] font-semibold">{joined.displayName}</span>! This session has concluded.
                </p>
              </div>
              {leaderboard &&
                leaderboard.entries.some((e) => e.totalScore > 0 || e.totalAnswered > 0) && (
                  <div className="text-left pt-2">
                    <LeaderboardPanel
                      leaderboard={{ ...leaderboard, isFinal: true }}
                      highlightParticipantId={joined.participantId}
                    />
                  </div>
                )}
            </div>
          )}

          {/* Footer Actions */}
          <div className="pt-4 border-t border-[#E6E6F0] flex items-center justify-between gap-3">
            <span className="text-xs text-[#6E6D85]">
              Joined as <strong className="text-[#34334B]">{joined.displayName}</strong>
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={handleLeaveSession}
              className="text-xs gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              Leave Session
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  /* ==================== JOIN FORM VIEW ==================== */
  return (
    <div className="w-full max-w-md mx-auto py-4 px-2">
      <Card className="p-6 sm:p-8 space-y-6">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-[#EAF3FF] border border-[#CFE1FA] text-[#5746F5] flex items-center justify-center mx-auto">
            <Users className="w-6 h-6" />
          </div>
          <h2 className="text-2xl font-extrabold text-[#34334B]">Join a Live Session</h2>
          <p className="text-xs text-[#6E6D85] leading-relaxed">
            Enter the session code shown on screen or scan the presenter&apos;s QR code. No account required.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            aria-live="polite"
            className="p-3.5 rounded-xl bg-[#FFF1E5] border border-[#F7D7BE] text-[#B93829] text-xs flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 text-[#D94E67] shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleJoinSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="participant-session-code"
              className="block text-xs font-semibold text-[#34334B] mb-1.5"
            >
              Session Code
            </label>
            <div className="relative">
              <input
                id="participant-session-code"
                type="text"
                value={sessionCode}
                onChange={(e) => setSessionCode(e.target.value.toUpperCase())}
                placeholder="e.g. A7K9P2"
                maxLength={16}
                autoComplete="off"
                disabled={loading}
                className="w-full px-4 py-3 rounded-xl bg-white border border-[#E6E6F0] text-center font-mono text-lg font-bold tracking-widest text-[#34334B] placeholder-[#9B9AB0] focus:outline-none focus:border-[#5746F5] focus:ring-2 focus:ring-[#5746F5]/15 uppercase"
              />
              <QrCode className="w-4 h-4 text-[#9B9AB0] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          <div>
            <label
              htmlFor="participant-display-name"
              className="block text-xs font-semibold text-[#34334B] mb-1.5"
            >
              Your Display Name
            </label>
            <input
              id="participant-display-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. Alex"
              maxLength={50}
              disabled={loading}
              className="w-full px-4 py-3 rounded-xl bg-white border border-[#E6E6F0] text-sm text-[#34334B] placeholder-[#9B9AB0] focus:outline-none focus:border-[#5746F5] focus:ring-2 focus:ring-[#5746F5]/15"
            />
          </div>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            disabled={loading}
            className="w-full gap-2 text-sm font-semibold"
          >
            {loading ? (
              <span className="flex items-center gap-2">
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Joining Session...
              </span>
            ) : (
              <>
                Join Session
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </Button>
        </form>

        {onBackToPresenter && (
          <div className="pt-4 border-t border-[#E6E6F0] text-center">
            <button
              type="button"
              onClick={onBackToPresenter}
              className="text-xs text-[#6E6D85] hover:text-[#5746F5] transition-colors"
            >
              Are you a presenter? Sign in to your dashboard
            </button>
          </div>
        )}
      </Card>
    </div>
  );
}
