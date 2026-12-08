import { useEffect, useState } from 'react';
import { ChartType, LiveQuestionPayload, QuestionResponseSummary } from '@pulsevote/shared';
import { BarChart3, Users, Eye, EyeOff } from 'lucide-react';
import {
  ChoiceChart,
  OpenTextViewer,
  QnaManagementPanel,
  RatingAnalyticsChart,
  TrueFalseChart,
  WordCloudChart,
} from './ResultCharts.js';

interface ResponseMonitorProps {
  sessionId: string;
  currentQuestion: LiveQuestionPayload | null;
  liveSummary: QuestionResponseSummary | null;
  token: string | null;
  connectedParticipants: number;
  resultsVisible?: boolean;
  revealAfterVote?: boolean;
  onSetVisibility?: (resultsVisible: boolean, revealAfterVote?: boolean) => void;
  onModerateQna?: (responseId: string, update: { isAnswered?: boolean; isHidden?: boolean }) => void;
}

const CHART_TYPE_LABELS: Array<{ id: ChartType; label: string }> = [
  { id: 'horizontal_bar', label: 'H-Bar' },
  { id: 'vertical_bar', label: 'V-Bar' },
  { id: 'pie', label: 'Pie' },
  { id: 'donut', label: 'Donut' },
];

export function ResponseMonitor({
  sessionId,
  currentQuestion,
  liveSummary,
  token,
  connectedParticipants,
  resultsVisible = true,
  revealAfterVote = false,
  onSetVisibility,
  onModerateQna,
}: ResponseMonitorProps) {
  const [fetchedSummary, setFetchedSummary] = useState<QuestionResponseSummary | null>(null);
  const [chartType, setChartType] = useState<ChartType>('horizontal_bar');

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

  const isChoiceQuestion =
    currentQuestion.type === 'MULTIPLE_CHOICE' || currentQuestion.type === 'POLL';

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
            Live Results &amp; Analytics
          </h4>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-200 font-semibold">
            {totalResponses} {totalResponses === 1 ? 'response' : 'responses'}
          </span>
          {denom > 0 && (
            <span className="px-2.5 py-1 rounded-lg bg-brand-950/70 border border-brand-800/60 text-brand-300 font-semibold flex items-center gap-1">
              <Users className="w-3 h-3" />
              {participationPct}% response rate
            </span>
          )}
        </div>
      </div>

      {/* Presenter Controls: Visibility & Chart Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 pb-2 border-b border-slate-800/70">
        {onSetVisibility && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => onSetVisibility(!resultsVisible, revealAfterVote)}
              className={`px-2.5 py-1 rounded-lg border font-medium flex items-center gap-1.5 transition-colors ${
                resultsVisible
                  ? 'border-emerald-700/70 bg-emerald-950/50 text-emerald-300'
                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600'
              }`}
            >
              {resultsVisible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
              {resultsVisible ? 'Results Visible' : 'Results Hidden'}
            </button>

            <button
              type="button"
              onClick={() => onSetVisibility(resultsVisible, !revealAfterVote)}
              className={`px-2.5 py-1 rounded-lg border font-medium transition-colors ${
                revealAfterVote
                  ? 'border-brand-500/70 bg-brand-950/60 text-brand-300'
                  : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
              }`}
            >
              {revealAfterVote ? 'Reveal After Vote: On' : 'Reveal After Vote: Off'}
            </button>
          </div>
        )}

        {isChoiceQuestion && (
          <div className="flex items-center gap-1 bg-slate-900 p-0.5 rounded-lg border border-slate-800">
            {CHART_TYPE_LABELS.map((ct) => (
              <button
                key={ct.id}
                type="button"
                onClick={() => setChartType(ct.id)}
                className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors ${
                  chartType === ct.id
                    ? 'bg-brand-500 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {ct.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Type-Specific Summary */}
      {!activeSummary || totalResponses === 0 ? (
        <div className="py-5 text-center text-xs text-slate-500 border border-dashed border-slate-800/80 rounded-lg">
          Waiting for participant responses to this question...
        </div>
      ) : (
        <>
          {isChoiceQuestion && activeSummary.options && (
            <ChoiceChart
              options={activeSummary.options}
              totalResponses={totalResponses}
              chartType={chartType}
            />
          )}

          {currentQuestion.type === 'TRUE_FALSE' && activeSummary.options && (
            <TrueFalseChart options={activeSummary.options} />
          )}

          {currentQuestion.type === 'RATING' && activeSummary.rating && (
            <RatingAnalyticsChart rating={activeSummary.rating} />
          )}

          {currentQuestion.type === 'OPEN_TEXT' && (
            <OpenTextViewer
              sessionId={sessionId}
              questionId={currentQuestion.id}
              token={token}
              fallbackItems={activeSummary.recentTexts ?? []}
              totalResponses={totalResponses}
            />
          )}

          {currentQuestion.type === 'WORD_CLOUD' && activeSummary.wordCloud && (
            <WordCloudChart terms={activeSummary.wordCloud} />
          )}

          {currentQuestion.type === 'Q_AND_A' && activeSummary.qnaQuestions && (
            <QnaManagementPanel
              questions={activeSummary.qnaQuestions}
              onModerate={onModerateQna}
            />
          )}
        </>
      )}
    </div>
  );
}
