import { useEffect, useState } from 'react';
import { LiveQuestionPayload, QuestionResponseSummary } from '@pulsevote/shared';
import { BarChart3, MessageSquare, Star, Cloud, HelpCircle, Users, CheckCircle2 } from 'lucide-react';

interface ResponseMonitorProps {
  sessionId: string;
  currentQuestion: LiveQuestionPayload | null;
  liveSummary: QuestionResponseSummary | null;
  token: string | null;
  connectedParticipants: number;
}

export function ResponseMonitor({
  sessionId,
  currentQuestion,
  liveSummary,
  token,
  connectedParticipants,
}: ResponseMonitorProps) {
  const [fetchedSummary, setFetchedSummary] = useState<QuestionResponseSummary | null>(null);

  const currentQuestionId = currentQuestion?.id || null;

  useEffect(() => {
    if (!sessionId || !currentQuestionId || !token) {
      setFetchedSummary(null);
      return;
    }

    let cancelled = false;
    fetch(
      `/api/sessions/${sessionId}/responses/summary?questionId=${encodeURIComponent(currentQuestionId)}`,
      {
        headers: { Authorization: `Bearer ${token}` },
        credentials: 'include',
      }
    )
      .then(async (res) => {
        if (!res.ok) return null;
        return res.json();
      })
      .then((data) => {
        if (!cancelled && data?.summary) {
          setFetchedSummary(data.summary);
        }
      })
      .catch(() => {
        // ignore background fetch error
      });

    return () => {
      cancelled = true;
    };
  }, [sessionId, currentQuestionId, token]);

  if (!currentQuestion) {
    return null;
  }

  const activeSummary =
    liveSummary && liveSummary.questionId === currentQuestion.id
      ? liveSummary
      : fetchedSummary && fetchedSummary.questionId === currentQuestion.id
        ? fetchedSummary
        : null;

  const totalResponses = activeSummary?.totalResponses ?? 0;
  const uniqueRespondents = activeSummary?.uniqueRespondents ?? 0;
  const denom = Math.max(connectedParticipants, activeSummary?.connectedParticipants ?? 0);
  const participationPct =
    denom > 0 ? Math.min(100, Math.round((uniqueRespondents / denom) * 100)) : 0;

  return (
    <div
      data-testid="presenter-response-monitor"
      className="p-4 rounded-xl bg-slate-950/70 border border-slate-800/80 space-y-4"
    >
      {/* Header & Metrics */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-brand-400" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">
            Live Responses
          </h4>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-200 font-semibold">
            {totalResponses} {totalResponses === 1 ? 'response' : 'responses'}
          </span>
          {denom > 0 && (
            <span className="px-2.5 py-1 rounded-lg bg-brand-950/70 border border-brand-800/60 text-brand-300 font-semibold flex items-center gap-1">
              <Users className="w-3 h-3" />
              {participationPct}% participation
            </span>
          )}
        </div>
      </div>

      {/* Type-Specific Summary */}
      {!activeSummary || totalResponses === 0 ? (
        <div className="py-4 text-center text-xs text-slate-500 border border-dashed border-slate-800/80 rounded-lg">
          Waiting for participant responses to this question...
        </div>
      ) : (
        <>
          {/* Multiple Choice, Poll, True/False */}
          {(currentQuestion.type === 'MULTIPLE_CHOICE' ||
            currentQuestion.type === 'POLL' ||
            currentQuestion.type === 'TRUE_FALSE') &&
            activeSummary.options && (
              <div className="space-y-2.5">
                {activeSummary.options.map((opt) => (
                  <div key={opt.optionId} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-200 font-medium truncate pr-2">
                        {opt.text}
                      </span>
                      <span className="text-slate-400 font-mono shrink-0">
                        {opt.count} ({opt.percentage}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-900 overflow-hidden border border-slate-800/60">
                      <div
                        className="h-full bg-brand-500 transition-all duration-300"
                        style={{ width: `${opt.percentage}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

          {/* Rating */}
          {currentQuestion.type === 'RATING' && activeSummary.rating && (
            <div className="space-y-3">
              <div className="flex items-center justify-between p-3 rounded-lg bg-slate-900/80 border border-slate-800">
                <span className="text-xs text-slate-400 flex items-center gap-1.5">
                  <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                  Average Rating
                </span>
                <span className="text-base font-bold text-white">
                  {activeSummary.rating.average} / {activeSummary.rating.maxValue}
                </span>
              </div>
              <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
                {activeSummary.rating.distribution.map((item) => (
                  <div
                    key={item.value}
                    className="p-2 rounded-lg bg-slate-900/60 border border-slate-800/80 text-center"
                  >
                    <div className="text-[11px] font-bold text-slate-300">{item.value}</div>
                    <div className="text-xs font-mono text-brand-400 mt-0.5">{item.count}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Open Text */}
          {currentQuestion.type === 'OPEN_TEXT' && activeSummary.recentTexts && (
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {activeSummary.recentTexts.map((item) => (
                <div
                  key={item.id}
                  className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800/80 text-xs text-slate-200 flex items-start gap-2"
                >
                  <MessageSquare className="w-3.5 h-3.5 text-brand-400 shrink-0 mt-0.5" />
                  <span className="break-words">{item.text}</span>
                </div>
              ))}
            </div>
          )}

          {/* Word Cloud */}
          {currentQuestion.type === 'WORD_CLOUD' && activeSummary.wordCloud && (
            <div className="flex flex-wrap gap-2">
              {activeSummary.wordCloud.map((term) => (
                <span
                  key={term.word}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-brand-950/70 border border-brand-800/60 text-xs text-brand-200"
                >
                  <Cloud className="w-3 h-3 text-brand-400" />
                  <span>{term.word}</span>
                  <span className="font-mono text-[10px] text-brand-400">×{term.count}</span>
                </span>
              ))}
            </div>
          )}

          {/* Q&A */}
          {currentQuestion.type === 'Q_AND_A' && activeSummary.qnaQuestions && (
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {activeSummary.qnaQuestions.map((q) => (
                <div
                  key={q.id}
                  className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800/80 text-xs space-y-1"
                >
                  <div className="flex items-start gap-2 text-slate-200">
                    <HelpCircle className="w-3.5 h-3.5 text-brand-400 shrink-0 mt-0.5" />
                    <span className="break-words">{q.questionText}</span>
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-slate-500 pl-5">
                    <span>From: {q.authorName}</span>
                    <CheckCircle2 className="w-3 h-3 text-emerald-500/70" />
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
