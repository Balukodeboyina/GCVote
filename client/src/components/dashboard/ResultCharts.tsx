import { useState, useEffect } from 'react';
import {
  ChartType,
  OptionVoteSummary,
  QnAItemSummary,
  QuestionResponseSummary,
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
  '#6366f1', // indigo
  '#10b981', // emerald
  '#f59e0b', // amber
  '#ec4899', // pink
  '#06b6d4', // cyan
  '#8b5cf6', // violet
  '#f97316', // orange
  '#14b8a6', // teal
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
              <span className="text-slate-200 font-medium truncate pr-2">{opt.text}</span>
              <span className="text-slate-400 font-mono shrink-0">
                {opt.count} ({opt.percentage}%)
              </span>
            </div>
            <div className="h-3 rounded-full bg-slate-900 overflow-hidden border border-slate-800/60">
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
        <div className="h-44 flex items-end justify-around gap-3 pt-4 px-2 border-b border-slate-800">
          {options.map((opt, idx) => {
            const heightPct = Math.round((opt.count / maxCount) * 100);
            return (
              <div key={opt.optionId} className="flex-1 flex flex-col items-center h-full justify-end gap-1.5 max-w-[80px]">
                <span className="text-[11px] font-mono text-slate-300">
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
              className="flex-1 text-center text-[11px] text-slate-300 truncate max-w-[80px]"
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
              stroke="#1e293b"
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
            <span className="text-lg font-extrabold text-white">{totalResponses}</span>
            <span className="text-[10px] text-slate-400 uppercase tracking-wider">Votes</span>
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
              <span className="text-slate-200 truncate">{opt.text}</span>
            </div>
            <span className="font-mono text-slate-400 shrink-0 ml-2">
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
          <div className="h-4 rounded-full bg-slate-900 overflow-hidden flex border border-slate-800">
            <div
              className="h-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${trueOpt.percentage}%` }}
            />
            <div
              className="h-full bg-rose-500 transition-all duration-300"
              style={{ width: `${falseOpt.percentage}%` }}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-800/50">
              <div className="text-xs font-semibold text-emerald-300">{trueOpt.text}</div>
              <div className="text-lg font-extrabold text-white mt-0.5">
                {trueOpt.percentage}%
              </div>
              <div className="text-[11px] text-slate-400 font-mono">{trueOpt.count} votes</div>
            </div>
            <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-800/50">
              <div className="text-xs font-semibold text-rose-300">{falseOpt.text}</div>
              <div className="text-lg font-extrabold text-white mt-0.5">
                {falseOpt.percentage}%
              </div>
              <div className="text-[11px] text-slate-400 font-mono">{falseOpt.count} votes</div>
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
        <div className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800">
          <div className="text-[10px] uppercase tracking-wider text-slate-400">Average</div>
          <div className="text-base font-extrabold text-amber-400 flex items-center gap-1 mt-0.5">
            <Star className="w-3.5 h-3.5 fill-amber-400" />
            {rating.average} / {rating.maxValue}
          </div>
        </div>
        <div className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800">
          <div className="text-[10px] uppercase tracking-wider text-slate-400">Total Ratings</div>
          <div className="text-base font-extrabold text-white mt-0.5">
            {rating.totalRatings ?? 0}
          </div>
        </div>
        <div className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800">
          <div className="text-[10px] uppercase tracking-wider text-slate-400">Lowest</div>
          <div className="text-base font-extrabold text-slate-200 mt-0.5">
            {rating.minRating ?? '—'}
          </div>
        </div>
        <div className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800">
          <div className="text-[10px] uppercase tracking-wider text-slate-400">Highest</div>
          <div className="text-base font-extrabold text-slate-200 mt-0.5">
            {rating.maxRating ?? '—'}
          </div>
        </div>
      </div>

      <div className="space-y-1.5">
        {rating.distribution.map((item) => {
          const widthPct = Math.round((item.count / maxDistCount) * 100);
          return (
            <div key={item.value} className="flex items-center gap-2 text-xs">
              <span className="w-6 font-mono text-slate-300 text-right">{item.value}★</span>
              <div className="flex-1 h-2.5 rounded-full bg-slate-900 overflow-hidden border border-slate-800/60">
                <div
                  className="h-full bg-amber-400 transition-all duration-300"
                  style={{ width: `${item.count > 0 ? Math.max(4, widthPct) : 0}%` }}
                />
              </div>
              <span className="w-16 font-mono text-[11px] text-slate-400 text-right">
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
      className="p-4 rounded-xl bg-slate-900/50 border border-slate-800/80 flex flex-wrap items-center justify-center gap-x-4 gap-y-2.5 min-h-[120px]"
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
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search responses..."
            className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-brand-500"
          />
        </div>
        <span className="text-[11px] text-slate-400 font-mono shrink-0">{total} matching</span>
      </div>

      {items.length === 0 ? (
        <div className="py-4 text-center text-xs text-slate-500">No matching responses.</div>
      ) : (
        <div className="space-y-2 max-h-60 overflow-y-auto">
          {items.map((item) => (
            <div
              key={item.id}
              className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800/80 text-xs text-slate-200 space-y-1"
            >
              <div className="flex items-start gap-2">
                <MessageSquare className="w-3.5 h-3.5 text-brand-400 shrink-0 mt-0.5" />
                <span className="break-words">{item.text}</span>
              </div>
              <div className="text-[10px] text-slate-500 pl-5">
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
        <div className="flex items-center justify-between text-xs text-slate-400 pt-1">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="px-2 py-1 rounded bg-slate-900 border border-slate-800 disabled:opacity-40 flex items-center gap-1"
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
            className="px-2 py-1 rounded bg-slate-900 border border-slate-800 disabled:opacity-40 flex items-center gap-1"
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
        <span className="text-slate-400">{questions.length} audience questions</span>
        <div className="flex items-center gap-1 bg-slate-900 p-0.5 rounded-lg border border-slate-800">
          <button
            type="button"
            onClick={() => setSortBy('top')}
            className={`px-2 py-1 rounded-md text-[11px] font-medium ${
              sortBy === 'top' ? 'bg-brand-500 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Most Upvoted
          </button>
          <button
            type="button"
            onClick={() => setSortBy('newest')}
            className={`px-2 py-1 rounded-md text-[11px] font-medium ${
              sortBy === 'newest' ? 'bg-brand-500 text-white' : 'text-slate-400 hover:text-white'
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
                ? 'bg-slate-950/50 border-slate-800/50 opacity-60'
                : q.isAnswered
                  ? 'bg-emerald-950/20 border-emerald-800/50'
                  : 'bg-slate-900/70 border-slate-800/80'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <p className="text-slate-200 font-medium break-words">{q.questionText}</p>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-800 text-brand-300 font-mono text-[11px] shrink-0">
                <ThumbsUp className="w-3 h-3" />
                {q.upvotesCount}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
              <span>
                {q.authorName} •{' '}
                {new Date(q.createdAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
                {q.isAnswered && (
                  <span className="ml-2 text-emerald-400 font-semibold">Answered</span>
                )}
                {q.isHidden && (
                  <span className="ml-2 text-rose-400 font-semibold">Hidden</span>
                )}
              </span>

              {onModerate && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onModerate(q.id, { isAnswered: !q.isAnswered })}
                    className={`px-2 py-1 rounded border text-[11px] flex items-center gap-1 ${
                      q.isAnswered
                        ? 'border-emerald-700 bg-emerald-950/60 text-emerald-300'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600'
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
                        ? 'border-rose-700 bg-rose-950/60 text-rose-300'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600'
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
