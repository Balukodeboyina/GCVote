import { useEffect, useState, useCallback } from 'react';
import { HistoricalSessionDetail, LeaderboardPayload } from '@pulsevote/shared';
import { LeaderboardPanel } from './LeaderboardPanel.js';
import { Card } from '../ui/Card.js';
import { Button } from '../ui/Button.js';
import { Badge } from '../ui/Badge.js';
import {
  History,
  Download,
  FileJson,
  ArrowLeft,
  Users,
  MessageSquare,
  Calendar,
  RefreshCw,
} from 'lucide-react';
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

interface HistorySessionItem {
  id: string;
  presentationId: string;
  presentationTitle: string;
  sessionCode: string;
  status: string;
  startedAt: string | null;
  endedAt: string | null;
  participantCount: number;
  totalResponses: number;
}

interface SessionHistoryPanelProps {
  token: string | null;
}

export function SessionHistoryPanel({ token }: SessionHistoryPanelProps) {
  const [sessions, setSessions] = useState<HistorySessionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDetail, setSelectedDetail] = useState<HistoricalSessionDetail | null>(null);
  const [selectedLeaderboard, setSelectedLeaderboard] = useState<LeaderboardPayload | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const authHeaders = useCallback((): Record<string, string> => {
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, [token]);

  const fetchHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/sessions/history', {
        headers: authHeaders(),
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Failed to load session history.');
      const data = await res.json();
      setSessions(data.sessions || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load session history.');
    } finally {
      setLoading(false);
    }
  }, [authHeaders]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  const handleOpenSession = async (sessionId: string) => {
    setDetailLoading(true);
    setError(null);
    setSelectedLeaderboard(null);
    try {
      const [res, lbRes] = await Promise.all([
        fetch(`/api/sessions/${sessionId}/results`, {
          headers: authHeaders(),
          credentials: 'include',
        }),
        fetch(`/api/sessions/${sessionId}/leaderboard`, {
          headers: authHeaders(),
          credentials: 'include',
        }),
      ]);
      if (!res.ok) throw new Error('Failed to load session results.');
      const data = (await res.json()) as HistoricalSessionDetail;
      setSelectedDetail(data);
      if (lbRes.ok) {
        const lbData = await lbRes.json();
        if (lbData?.leaderboard) {
          setSelectedLeaderboard(lbData.leaderboard);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load session results.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleExport = async (sessionId: string, format: 'csv' | 'json', sessionCode: string) => {
    try {
      const res = await fetch(`/api/sessions/${sessionId}/export?format=${format}`, {
        headers: authHeaders(),
        credentials: 'include',
      });
      if (!res.ok) throw new Error(`Failed to export ${format.toUpperCase()}.`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pulsevote-session-${sessionCode}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    }
  };

  if (selectedDetail) {
    const { session, questions } = selectedDetail;
    return (
      <Card className="p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E6E6F0]">
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSelectedDetail(null)}
              className="gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to History
            </Button>
            <div>
              <h3 className="text-base font-bold text-[#34334B]">{session.presentationTitle}</h3>
              <p className="text-xs text-[#6E6D85]">
                Code: <span className="font-mono text-[#5746F5] font-semibold">{session.sessionCode}</span> •{' '}
                {session.participantCount} participants • {session.totalResponses} responses
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleExport(session.id, 'csv', session.sessionCode)}
              className="gap-1.5 text-xs"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleExport(session.id, 'json', session.sessionCode)}
              className="gap-1.5 text-xs"
            >
              <FileJson className="w-3.5 h-3.5" />
              Export JSON
            </Button>
          </div>
        </div>

        <div className="space-y-4">
          {selectedLeaderboard &&
            selectedLeaderboard.entries.some((e) => e.totalScore > 0 || e.totalAnswered > 0) && (
              <LeaderboardPanel leaderboard={selectedLeaderboard} />
            )}
          {questions.map((q, idx) => (
            <div
              key={q.id}
              className="p-4 rounded-xl bg-[#FAFAFD] border border-[#E6E6F0] space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] font-mono uppercase text-[#5746F5] font-semibold">
                    Q{idx + 1} • {q.type.replace('_', ' ')}
                  </span>
                  <h4 className="text-sm font-bold text-[#34334B]">{q.questionText}</h4>
                </div>
                <Badge variant="default">{q.summary.totalResponses} responses</Badge>
              </div>

              {q.summary.totalResponses === 0 ? (
                <p className="text-xs text-[#6E6D85]">No responses recorded for this question.</p>
              ) : (
                <>
                  {(q.type === 'MULTIPLE_CHOICE' || q.type === 'POLL') && q.summary.options && (
                    <ChoiceChart
                      options={q.summary.options}
                      totalResponses={q.summary.totalResponses}
                      chartType="horizontal_bar"
                    />
                  )}
                  {q.type === 'TRUE_FALSE' && q.summary.options && (
                    <TrueFalseChart options={q.summary.options} />
                  )}
                  {q.type === 'RATING' && q.summary.rating && (
                    <RatingAnalyticsChart rating={q.summary.rating} />
                  )}
                  {q.type === 'OPEN_TEXT' && (
                    <OpenTextViewer
                      sessionId={session.id}
                      questionId={q.id}
                      token={token}
                      fallbackItems={q.summary.recentTexts ?? []}
                      totalResponses={q.summary.totalResponses}
                    />
                  )}
                  {q.type === 'WORD_CLOUD' && q.summary.wordCloud && (
                    <WordCloudChart terms={q.summary.wordCloud} />
                  )}
                  {q.type === 'Q_AND_A' && q.summary.qnaQuestions && (
                    <QnaManagementPanel questions={q.summary.qnaQuestions} />
                  )}
                  {q.type === 'RANKING' && q.summary.ranking && (
                    <RankingChart items={q.summary.ranking} />
                  )}
                  {q.type === 'GRID_2X2' && q.summary.grid2x2 && (
                    <Grid2x2Chart grid={q.summary.grid2x2} />
                  )}
                  {q.type === 'POINTS_100' && q.summary.points100 && (
                    <Points100Chart items={q.summary.points100} />
                  )}
                </>
              )}
            </div>
          ))}
        </div>
      </Card>
    );
  }

  return (
    <Card className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#FFF7DC] border border-[#F2E2A9] text-[#7F5A12] flex items-center justify-center">
            <History className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#34334B]">Completed Session History</h3>
            <p className="text-xs text-[#6E6D85]">
              Review past session analytics and export results as CSV or JSON.
            </p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={fetchHistory} className="gap-1.5 text-xs">
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </Button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-[#FFF1E5] border border-[#F7D7BE] text-[#B93829] text-xs">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-6 text-center text-xs text-[#6E6D85]">Loading completed sessions...</div>
      ) : sessions.length === 0 ? (
        <div className="py-6 text-center text-xs text-[#6E6D85] border border-dashed border-[#E6E6F0] rounded-xl bg-[#FAFAFD]">
          No completed sessions yet. End a live session to view its historical analytics here.
        </div>
      ) : (
        <div className="divide-y divide-[#E6E6F0]">
          {sessions.map((s) => (
            <div
              key={s.id}
              className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
            >
              <div className="space-y-0.5">
                <div className="font-semibold text-[#34334B]">{s.presentationTitle}</div>
                <div className="text-[#6E6D85] flex flex-wrap items-center gap-3 text-[11px]">
                  <span className="font-mono text-[#5746F5] font-semibold">{s.sessionCode}</span>
                  <span className="flex items-center gap-1">
                    <Users className="w-3 h-3" />
                    {s.participantCount}
                  </span>
                  <span className="flex items-center gap-1">
                    <MessageSquare className="w-3 h-3" />
                    {s.totalResponses} responses
                  </span>
                  {s.endedAt && (
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      {new Date(s.endedAt).toLocaleDateString()}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={detailLoading}
                  onClick={() => handleOpenSession(s.id)}
                  className="text-xs"
                >
                  View Results
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleExport(s.id, 'csv', s.sessionCode)}
                  className="text-xs gap-1"
                >
                  <Download className="w-3 h-3" />
                  CSV
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
