import { useEffect, useState } from 'react';
import { ChartType, LiveQuestionPayload, QuestionResponseSummary } from '@pulsevote/shared';
import { BarChart3, Users, Eye, EyeOff } from 'lucide-react';
import {
  ChoiceChart,
  Grid2x2Chart,
  OpenTextViewer,
  Points100Chart,
  QnaManagementPanel,
  RankingChart,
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

  if (currentQuestion.type === 'CONTENT_SLIDE') {
    const bodyText =
      typeof currentQuestion.settings?.bodyText === 'string'
        ? currentQuestion.settings.bodyText
        : '';
    const imageUrl =
      typeof currentQuestion.settings?.imageUrl === 'string'
        ? currentQuestion.settings.imageUrl.trim()
        : '';
    return (
      <div
        data-testid="presenter-content-slide"
        className="p-4 rounded-xl bg-white border border-[#E6E6F0] shadow-soft space-y-3"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-[#5746F5]">
            Content Slide • Presentation Only
          </span>
        </div>
        {imageUrl && /^(https?:\/\/|data:image\/)/i.test(imageUrl) && (
          <img
            src={imageUrl}
            alt={currentQuestion.questionText}
            className="w-full max-h-48 object-contain rounded-lg border border-[#E6E6F0] bg-[#FAFAFD]"
          />
        )}
        {bodyText && (
          <p className="text-xs text-[#34334B] whitespace-pre-line leading-relaxed bg-[#FAFAFD] p-3 rounded-lg border border-[#E6E6F0]">
            {bodyText}
          </p>
        )}
      </div>
    );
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
      className="p-4 rounded-xl bg-white border border-[#E6E6F0] shadow-soft space-y-4"
    >
      {/* Header & Metrics */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-[#5746F5]" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#34334B]">
            Live Results &amp; Analytics
          </h4>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="px-2.5 py-1 rounded-lg bg-[#EAF3FF] border border-[#CFE1FA] text-[#28568C] font-semibold">
            {totalResponses} {totalResponses === 1 ? 'response' : 'responses'}
          </span>
          {denom > 0 && (
            <span className="px-2.5 py-1 rounded-lg bg-[#E8F6F0] border border-[#CBEAD9] text-[#1D6B4F] font-semibold flex items-center gap-1">
              <Users className="w-3 h-3" />
              {participationPct}% response rate
            </span>
          )}
        </div>
      </div>

      {/* Presenter Controls: Visibility & Chart Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 pb-2 border-b border-[#E6E6F0]">
        {onSetVisibility && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => onSetVisibility(!resultsVisible, revealAfterVote)}
              className={`px-2.5 py-1 rounded-lg border font-medium flex items-center gap-1.5 transition-colors ${
                resultsVisible
                  ? 'border-[#CBEAD9] bg-[#E8F6F0] text-[#1D6B4F]'
                  : 'border-[#E6E6F0] bg-[#FAFAFD] text-[#6E6D85] hover:text-[#34334B]'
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
                  ? 'border-[#CFE1FA] bg-[#EAF3FF] text-[#28568C]'
                  : 'border-[#E6E6F0] bg-[#FAFAFD] text-[#6E6D85] hover:text-[#34334B]'
              }`}
            >
              {revealAfterVote ? 'Reveal After Vote: On' : 'Reveal After Vote: Off'}
            </button>
          </div>
        )}

        {isChoiceQuestion && (
          <div className="flex items-center gap-1 bg-[#FAFAFD] p-0.5 rounded-lg border border-[#E6E6F0]">
            {CHART_TYPE_LABELS.map((ct) => (
              <button
                key={ct.id}
                type="button"
                onClick={() => setChartType(ct.id)}
                className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors ${
                  chartType === ct.id
                    ? 'bg-[#5746F5] text-white'
                    : 'text-[#6E6D85] hover:text-[#34334B]'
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
        <div className="py-5 text-center text-xs text-[#6E6D85] border border-dashed border-[#E6E6F0] rounded-lg bg-[#FAFAFD]">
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

          {currentQuestion.type === 'RANKING' && activeSummary.ranking && (
            <RankingChart items={activeSummary.ranking} />
          )}

          {currentQuestion.type === 'GRID_2X2' && activeSummary.grid2x2 && (
            <Grid2x2Chart grid={activeSummary.grid2x2} />
          )}

          {currentQuestion.type === 'POINTS_100' && activeSummary.points100 && (
            <Points100Chart items={activeSummary.points100} />
          )}
        </>
      )}
    </div>
  );
}
