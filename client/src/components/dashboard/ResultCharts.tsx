import { useState, useEffect } from 'react';
import {
  ChartType,
  Grid2x2Summary,
  OptionVoteSummary,
  Points100ResultItem,
  QnAItemSummary,
  QuestionResponseSummary,
  RankingResultItem,
  TextResponseItem,
  WordCloudTermSummary,
} from '@pulsevote/shared';
import {
  Star,
  Search,
  ChevronLeft,
  ChevronRight,
  ThumbsUp,
  CheckCircle2,
  EyeOff,
  Eye,
  MessageSquare,
} from 'lucide-react';

const CHART_COLORS = [
  '#5746F5', // Primary Indigo
  '#1F9D76', // Sage Teal
  '#D9822B', // Warm Peach Accent
  '#3B7DDD', // Powder Blue Accent
  '#C98A1C', // Champagne Gold
  '#D94E67', // Soft Coral
  '#4F46E5', // Indigo Variant
  '#0D9488', // Mint Deep
];

export function ChoiceChart({
  options,
  totalResponses,
  chartType,
}: {
  options: OptionVoteSummary[];
  totalResponses: number;
  chartType: ChartType;
}) {
  if (chartType === 'horizontal_bar') {
    return (
      <div className="space-y-2.5" data-testid="chart-horizontal-bar">
        {options.map((opt, idx) => (
          <div key={opt.optionId} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#34334B] font-medium truncate pr-2">{opt.text}</span>
              <span className="text-[#6E6D85] font-mono shrink-0">
                {opt.count} ({opt.percentage}%)
              </span>
            </div>
            <div className="h-3 rounded-full bg-[#FAFAFD] overflow-hidden border border-[#E6E6F0]">
              <div
                className="h-full transition-all duration-300 rounded-full"
                style={{
                  width: `${opt.percentage}%`,
                  backgroundColor: CHART_COLORS[idx % CHART_COLORS.length],
                }}
              />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (chartType === 'vertical_bar') {
    const maxCount = Math.max(1, ...options.map((o) => o.count));
    return (
      <div className="space-y-3" data-testid="chart-vertical-bar">
        <div className="h-44 flex items-end justify-around gap-3 pt-4 px-2 border-b border-[#E6E6F0]">
          {options.map((opt, idx) => {
            const heightPct = Math.round((opt.count / maxCount) * 100);
            return (
              <div
                key={opt.optionId}
                className="flex-1 flex flex-col items-center h-full justify-end gap-1.5 max-w-[80px]"
              >
                <span className="text-[11px] font-mono text-[#34334B]">
                  {opt.count} ({opt.percentage}%)
                </span>
                <div className="w-full flex-1 flex items-end">
                  <div
                    className="w-full rounded-t-lg transition-all duration-300 min-h-[4px]"
                    style={{
                      height: `${Math.max(4, heightPct)}%`,
                      backgroundColor: CHART_COLORS[idx % CHART_COLORS.length],
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
        <div className="flex justify-around gap-3 px-2">
          {options.map((opt) => (
            <span
              key={opt.optionId}
              className="flex-1 text-center text-[11px] text-[#34334B] font-medium truncate max-w-[80px]"
              title={opt.text}
            >
              {opt.text}
            </span>
          ))}
        </div>
      </div>
    );
  }

  // Pie & Donut charts via SVG stroke-dasharray
  const sumCounts = options.reduce((acc, o) => acc + o.count, 0);
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  let cumulativeFraction = 0;

  return (
    <div
      className="flex flex-col sm:flex-row items-center gap-6 py-2"
      data-testid={chartType === 'donut' ? 'chart-donut' : 'chart-pie'}
    >
      <div className="relative w-36 h-36 shrink-0">
        <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
          {sumCounts === 0 ? (
            <circle
              cx="70"
              cy="70"
              r={radius}
              fill="transparent"
              stroke="#E6E6F0"
              strokeWidth={chartType === 'donut' ? 22 : 52}
            />
          ) : (
            options.map((opt, idx) => {
              const fraction = opt.count / sumCounts;
              const dashLength = fraction * circumference;
              const dashOffset = -cumulativeFraction * circumference;
              cumulativeFraction += fraction;
              if (opt.count === 0) return null;
              return (
                <circle
                  key={opt.optionId}
                  cx="70"
                  cy="70"
                  r={chartType === 'donut' ? radius : radius / 2}
                  fill="transparent"
                  stroke={CHART_COLORS[idx % CHART_COLORS.length]}
                  strokeWidth={chartType === 'donut' ? 22 : radius}
                  strokeDasharray={`${
                    chartType === 'donut' ? dashLength : fraction * 2 * Math.PI * (radius / 2)
                  } ${circumference}`}
                  strokeDashoffset={
                    chartType === 'donut'
                      ? dashOffset
                      : -(cumulativeFraction - fraction) * 2 * Math.PI * (radius / 2)
                  }
                />
              );
            })
          )}
        </svg>
        {chartType === 'donut' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <span className="text-lg font-extrabold text-[#34334B]">{totalResponses}</span>
            <span className="text-[10px] text-[#6E6D85] uppercase tracking-wider">Votes</span>
          </div>
        )}
      </div>

      <div className="flex-1 w-full space-y-2">
        {options.map((opt, idx) => (
          <div key={opt.optionId} className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-sm shrink-0"
                style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
              />
              <span className="text-[#34334B] font-medium truncate">{opt.text}</span>
            </div>
            <span className="font-mono text-[#6E6D85] shrink-0 ml-2">
              {opt.count} ({opt.percentage}%)
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function TrueFalseChart({ options }: { options: OptionVoteSummary[] }) {
  const trueOpt = options.find((o) => o.text.trim().toLowerCase() === 'true') ?? options[0];
  const falseOpt = options.find((o) => o.text.trim().toLowerCase() === 'false') ?? options[1];

  return (
    <div className="space-y-3" data-testid="chart-true-false">
      {trueOpt && falseOpt && (
        <>
          <div className="h-4 rounded-full bg-[#FAFAFD] overflow-hidden flex border border-[#E6E6F0]">
            <div
              className="h-full bg-[#1F9D76] transition-all duration-300"
              style={{ width: `${trueOpt.percentage}%` }}
            />
            <div
              className="h-full bg-[#D94E67] transition-all duration-300"
              style={{ width: `${falseOpt.percentage}%` }}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-xl bg-[#E8F6F0] border border-[#CBEAD9]">
              <div className="text-xs font-semibold text-[#1D6B4F]">{trueOpt.text}</div>
              <div className="text-lg font-extrabold text-[#34334B] mt-0.5">
                {trueOpt.percentage}%
              </div>
              <div className="text-[11px] text-[#1D6B4F] font-mono">{trueOpt.count} votes</div>
            </div>
            <div className="p-3 rounded-xl bg-[#FFF1E5] border border-[#F7D7BE]">
              <div className="text-xs font-semibold text-[#B93829]">{falseOpt.text}</div>
              <div className="text-lg font-extrabold text-[#34334B] mt-0.5">
                {falseOpt.percentage}%
              </div>
              <div className="text-[11px] text-[#B93829] font-mono">{falseOpt.count} votes</div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export function RatingAnalyticsChart({
  rating,
}: {
  rating: NonNullable<QuestionResponseSummary['rating']>;
}) {
  const maxDistCount = Math.max(1, ...rating.distribution.map((d) => d.count));

  return (
    <div className="space-y-3" data-testid="chart-rating">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div className="p-2.5 rounded-xl bg-[#FFF7DC] border border-[#F2E2A9]">
          <div className="text-[10px] uppercase tracking-wider text-[#7F5A12]">Average</div>
          <div className="text-base font-extrabold text-[#34334B] flex items-center gap-1 mt-0.5">
            <Star className="w-3.5 h-3.5 text-[#C98A1C] fill-[#C98A1C]" />
            {rating.average} / {rating.maxValue}
          </div>
        </div>
        <div className="p-2.5 rounded-xl bg-[#EAF3FF] border border-[#CFE1FA]">
          <div className="text-[10px] uppercase tracking-wider text-[#28568C]">Total Ratings</div>
          <div className="text-base font-extrabold text-[#34334B] mt-0.5">
            {rating.totalRatings ?? 0}
          </div>
        </div>
        <div className="p-2.5 rounded-xl bg-[#FAFAFD] border border-[#E6E6F0]">
          <div className="text-[10px] uppercase tracking-wider text-[#6E6D85]">Lowest</div>
          <div className="text-base font-extrabold text-[#34334B] mt-0.5">
            {rating.minRating ?? '—'}
          </div>
        </div>
        <div className="p-2.5 rounded-xl bg-[#FAFAFD] border border-[#E6E6F0]">
          <div className="text-[10px] uppercase tracking-wider text-[#6E6D85]">Highest</div>
          <div className="text-base font-extrabold text-[#34334B] mt-0.5">
            {rating.maxRating ?? '—'}
          </div>
        </div>
      </div>

      <div className="space-y-1.5">
        {rating.distribution.map((item) => {
          const widthPct = Math.round((item.count / maxDistCount) * 100);
          return (
            <div key={item.value} className="flex items-center gap-2 text-xs">
              <span className="w-6 font-mono text-[#34334B] text-right">{item.value}★</span>
              <div className="flex-1 h-2.5 rounded-full bg-[#FAFAFD] overflow-hidden border border-[#E6E6F0]">
                <div
                  className="h-full bg-[#C98A1C] transition-all duration-300"
                  style={{ width: `${item.count > 0 ? Math.max(4, widthPct) : 0}%` }}
                />
              </div>
              <span className="w-16 font-mono text-[11px] text-[#6E6D85] text-right">
                {item.count} ({item.percentage ?? 0}%)
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function WordCloudChart({ terms }: { terms: WordCloudTermSummary[] }) {
  const maxCount = Math.max(1, ...terms.map((t) => t.count));

  return (
    <div
      data-testid="chart-word-cloud"
      className="p-4 rounded-xl bg-[#FAFAFD] border border-[#E6E6F0] flex flex-wrap items-center justify-center gap-x-4 gap-y-2.5 min-h-[120px]"
    >
      {terms.map((term, idx) => {
        const ratio = term.count / maxCount;
        const fontSizePx = Math.round(13 + ratio * 19); // 13px..32px
        const color = CHART_COLORS[idx % CHART_COLORS.length];
        return (
          <span
            key={term.word}
            title={`${term.word}: ${term.count}`}
            style={{ fontSize: `${fontSizePx}px`, color }}
            className="font-bold leading-tight transition-all duration-300 hover:scale-105 cursor-default select-none"
          >
            {term.word}
            <span className="text-[10px] font-mono opacity-70 ml-1">({term.count})</span>
          </span>
        );
      })}
    </div>
  );
}

export function OpenTextViewer({
  sessionId,
  questionId,
  token,
  fallbackItems,
  totalResponses,
}: {
  sessionId: string;
  questionId: string;
  token: string | null;
  fallbackItems: TextResponseItem[];
  totalResponses: number;
}) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<TextResponseItem[]>(fallbackItems);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(totalResponses);

  useEffect(() => {
    setItems(fallbackItems);
    setTotal(totalResponses);
  }, [fallbackItems, totalResponses]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    const params = new URLSearchParams({
      page: String(page),
      pageSize: '10',
      ...(search.trim() ? { search: search.trim() } : {}),
    });
    fetch(`/api/sessions/${sessionId}/questions/${questionId}/open-text?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
      credentials: 'include',
    })
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data && Array.isArray(data.items)) {
          setItems(data.items);
          setTotalPages(data.totalPages || 1);
          setTotal(data.total ?? data.items.length);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [sessionId, questionId, token, page, search, totalResponses]);

  return (
    <div className="space-y-3" data-testid="open-text-viewer">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-[#6E6D85] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search responses..."
            className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-white border border-[#E6E6F0] text-xs text-[#34334B] placeholder-[#9B9AB0] focus:outline-none focus:border-[#5746F5]"
          />
        </div>
        <span className="text-[11px] text-[#6E6D85] font-mono shrink-0">{total} matching</span>
      </div>

      {items.length === 0 ? (
        <div className="py-4 text-center text-xs text-[#6E6D85]">No matching responses.</div>
      ) : (
        <div className="space-y-2 max-h-60 overflow-y-auto">
          {items.map((item) => (
            <div
              key={item.id}
              className="p-2.5 rounded-lg bg-[#FAFAFD] border border-[#E6E6F0] text-xs text-[#34334B] space-y-1"
            >
              <div className="flex items-start gap-2">
                <MessageSquare className="w-3.5 h-3.5 text-[#5746F5] shrink-0 mt-0.5" />
                <span className="break-words">{item.text}</span>
              </div>
              <div className="text-[10px] text-[#6E6D85] pl-5">
                {new Date(item.createdAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-[#6E6D85] pt-1">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="px-2 py-1 rounded bg-white border border-[#E6E6F0] disabled:opacity-40 flex items-center gap-1"
          >
            <ChevronLeft className="w-3 h-3" />
            Prev
          </button>
          <span>
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="px-2 py-1 rounded bg-white border border-[#E6E6F0] disabled:opacity-40 flex items-center gap-1"
          >
            Next
            <ChevronRight className="w-3 h-3" />
          </button>
        </div>
      )}
    </div>
  );
}

export function QnaManagementPanel({
  questions,
  onModerate,
}: {
  questions: QnAItemSummary[];
  onModerate?: (responseId: string, update: { isAnswered?: boolean; isHidden?: boolean }) => void;
}) {
  const [sortBy, setSortBy] = useState<'newest' | 'top'>('top');

  const sorted = [...questions].sort((a, b) => {
    if (sortBy === 'top') {
      return b.upvotesCount - a.upvotesCount || b.createdAt.localeCompare(a.createdAt);
    }
    return b.createdAt.localeCompare(a.createdAt);
  });

  return (
    <div className="space-y-3" data-testid="qna-management-panel">
      <div className="flex items-center justify-between text-xs">
        <span className="text-[#6E6D85]">{questions.length} audience questions</span>
        <div className="flex items-center gap-1 bg-[#FAFAFD] p-0.5 rounded-lg border border-[#E6E6F0]">
          <button
            type="button"
            onClick={() => setSortBy('top')}
            className={`px-2 py-1 rounded-md text-[11px] font-medium ${
              sortBy === 'top' ? 'bg-[#5746F5] text-white' : 'text-[#6E6D85] hover:text-[#34334B]'
            }`}
          >
            Most Upvoted
          </button>
          <button
            type="button"
            onClick={() => setSortBy('newest')}
            className={`px-2 py-1 rounded-md text-[11px] font-medium ${
              sortBy === 'newest' ? 'bg-[#5746F5] text-white' : 'text-[#6E6D85] hover:text-[#34334B]'
            }`}
          >
            Newest
          </button>
        </div>
      </div>

      <div className="space-y-2 max-h-64 overflow-y-auto">
        {sorted.map((q) => (
          <div
            key={q.id}
            className={`p-3 rounded-xl border text-xs space-y-2 ${
              q.isHidden
                ? 'bg-[#FAFAFD] border-[#E6E6F0] opacity-60'
                : q.isAnswered
                  ? 'bg-[#E8F6F0]/60 border-[#CBEAD9]'
                  : 'bg-white border-[#E6E6F0]'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <p className="text-[#34334B] font-medium break-words">{q.questionText}</p>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EAF3FF] border border-[#CFE1FA] text-[#5746F5] font-mono text-[11px] shrink-0">
                <ThumbsUp className="w-3 h-3" />
                {q.upvotesCount}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6E6D85]">
              <span>
                {q.authorName} •{' '}
                {new Date(q.createdAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
                {q.isAnswered && (
                  <span className="ml-2 text-[#1D6B4F] font-semibold">Answered</span>
                )}
                {q.isHidden && (
                  <span className="ml-2 text-[#B93829] font-semibold">Hidden</span>
                )}
              </span>

              {onModerate && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onModerate(q.id, { isAnswered: !q.isAnswered })}
                    className={`px-2 py-1 rounded border text-[11px] flex items-center gap-1 ${
                      q.isAnswered
                        ? 'border-[#CBEAD9] bg-[#E8F6F0] text-[#1D6B4F]'
                        : 'border-[#E6E6F0] bg-white text-[#34334B] hover:border-[#CFCFE0]'
                    }`}
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    {q.isAnswered ? 'Answered' : 'Mark Answered'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onModerate(q.id, { isHidden: !q.isHidden })}
                    className={`px-2 py-1 rounded border text-[11px] flex items-center gap-1 ${
                      q.isHidden
                        ? 'border-[#F7D7BE] bg-[#FFF1E5] text-[#B93829]'
                        : 'border-[#E6E6F0] bg-white text-[#34334B] hover:border-[#CFCFE0]'
                    }`}
                  >
                    {q.isHidden ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                    {q.isHidden ? 'Unhide' : 'Hide'}
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function RankingChart({ items }: { items: RankingResultItem[] }) {
  const maxScore = Math.max(1, ...items.map((i) => i.score));
  return (
    <div className="space-y-2.5" data-testid="chart-ranking">
      {items.map((item, idx) => {
        const widthPct = item.score > 0 ? Math.max(6, Math.round((item.score / maxScore) * 100)) : 0;
        return (
          <div key={item.optionId} className="space-y-1">
            <div className="flex items-center justify-between text-xs gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-5 h-5 rounded-md bg-[#F1EDFF] text-[#5746F5] font-mono font-bold text-[11px] flex items-center justify-center shrink-0">
                  #{idx + 1}
                </span>
                <span className="text-[#34334B] font-semibold truncate">{item.text}</span>
              </div>
              <span className="text-[#6E6D85] font-mono text-[11px] shrink-0">
                Avg #{item.averageRank || '—'} • {item.score} pts ({item.firstPlaceCount} 1st)
              </span>
            </div>
            <div className="h-3 rounded-full bg-[#FAFAFD] overflow-hidden border border-[#E6E6F0]">
              <div
                className="h-full transition-all duration-300 rounded-full"
                style={{
                  width: `${widthPct}%`,
                  backgroundColor: CHART_COLORS[idx % CHART_COLORS.length],
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function Grid2x2Chart({ grid }: { grid: Grid2x2Summary }) {
  const total = grid.points.length;
  return (
    <div className="space-y-3" data-testid="chart-grid-2x2">
      <div className="text-center text-[11px] font-semibold text-[#5746F5]">
        {grid.yHighLabel} • {grid.yAxisLabel}
      </div>

      <div className="relative w-full max-w-xs mx-auto aspect-square rounded-xl border border-[#E6E6F0] bg-[#FAFAFD] overflow-hidden">
        {/* Quadrant backgrounds & crosshairs */}
        <div className="absolute inset-0 grid grid-cols-2 grid-rows-2">
          <div className="border-r border-b border-[#E6E6F0] bg-[#EAF3FF]/35" />
          <div className="border-b border-[#E6E6F0] bg-[#E8F6F0]/35" />
          <div className="border-r border-[#E6E6F0] bg-[#FFF1E5]/35" />
          <div className="bg-[#FFF7DC]/35" />
        </div>

        {/* Individual participant points */}
        {grid.points.map((pt, idx) => (
          <div
            key={idx}
            title={`(${pt.x}, ${pt.y})`}
            className="absolute w-3 h-3 -ml-1.5 -mb-1.5 rounded-full bg-[#5746F5]/80 border border-white shadow-xs"
            style={{ left: `${pt.x}%`, bottom: `${pt.y}%` }}
          />
        ))}

        {/* Average centroid */}
        {total > 0 && (
          <div
            title={`Average (${grid.avgX}, ${grid.avgY})`}
            className="absolute w-5 h-5 -ml-2.5 -mb-2.5 rounded-full bg-[#C98A1C] border-2 border-white shadow-md flex items-center justify-center text-[9px] font-bold text-white"
            style={{ left: `${grid.avgX}%`, bottom: `${grid.avgY}%` }}
          >
            ★
          </div>
        )}
      </div>

      <div className="flex justify-between text-[11px] text-[#6E6D85] max-w-xs mx-auto">
        <span>{grid.xLowLabel}</span>
        <span className="font-semibold text-[#34334B]">{grid.xAxisLabel}</span>
        <span>{grid.xHighLabel}</span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
        <div className="p-2 rounded-lg bg-[#EAF3FF]/60 border border-[#CFE1FA] text-center">
          <div className="text-[10px] text-[#28568C]">Top-Left</div>
          <div className="font-bold text-[#34334B]">{grid.quadrants.topLeft}</div>
        </div>
        <div className="p-2 rounded-lg bg-[#E8F6F0]/60 border border-[#CBEAD9] text-center">
          <div className="text-[10px] text-[#1D6B4F]">Top-Right</div>
          <div className="font-bold text-[#34334B]">{grid.quadrants.topRight}</div>
        </div>
        <div className="p-2 rounded-lg bg-[#FFF1E5]/60 border border-[#F7D7BE] text-center">
          <div className="text-[10px] text-[#9A4B16]">Bottom-Left</div>
          <div className="font-bold text-[#34334B]">{grid.quadrants.bottomLeft}</div>
        </div>
        <div className="p-2 rounded-lg bg-[#FFF7DC]/60 border border-[#F2E2A9] text-center">
          <div className="text-[10px] text-[#7F5A12]">Bottom-Right</div>
          <div className="font-bold text-[#34334B]">{grid.quadrants.bottomRight}</div>
        </div>
      </div>
    </div>
  );
}

export function Points100Chart({ items }: { items: Points100ResultItem[] }) {
  return (
    <div className="space-y-2.5" data-testid="chart-points-100">
      {items.map((item, idx) => (
        <div key={item.optionId} className="space-y-1">
          <div className="flex items-center justify-between text-xs gap-2">
            <span className="text-[#34334B] font-semibold truncate">{item.text}</span>
            <span className="text-[#6E6D85] font-mono text-[11px] shrink-0">
              {item.averagePoints} avg pts ({item.percentage}%)
            </span>
          </div>
          <div className="h-3 rounded-full bg-[#FAFAFD] overflow-hidden border border-[#E6E6F0]">
            <div
              className="h-full transition-all duration-300 rounded-full"
              style={{
                width: `${item.percentage}%`,
                backgroundColor: CHART_COLORS[idx % CHART_COLORS.length],
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
