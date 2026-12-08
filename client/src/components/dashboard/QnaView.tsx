import { useEffect, useState, useCallback } from 'react';
import { HistoricalSessionDetail, QnAItemSummary } from '@pulsevote/shared';
import { Card } from '../ui/Card.js';
import { Button } from '../ui/Button.js';
import { QnaManagementPanel } from './ResultCharts.js';
import { MessageSquare, RefreshCw } from 'lucide-react';
import { DashboardSessionItem } from './DashboardOverview.js';

interface QnaViewProps {
  token: string | null;
  sessions: DashboardSessionItem[];
}

export function QnaView({ token, sessions }: QnaViewProps) {
  const [selectedSessionId, setSelectedSessionId] = useState<string>(sessions[0]?.id || '');
  const [qnaItems, setQnaItems] = useState<QnAItemSummary[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!selectedSessionId && sessions.length > 0) {
      setSelectedSessionId(sessions[0].id);
    }
  }, [sessions, selectedSessionId]);

  const fetchQnaForSession = useCallback(async () => {
    if (!selectedSessionId || !token) {
      setQnaItems([]);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`/api/sessions/${selectedSessionId}/results`, {
        headers: { Authorization: `Bearer ${token}` },
        credentials: 'include',
      });
      if (!res.ok) {
        setQnaItems([]);
        return;
      }
      const data = (await res.json()) as HistoricalSessionDetail;
      const items = data.questions
        .filter((q) => q.type === 'Q_AND_A')
        .flatMap((q) => q.summary.qnaQuestions || []);
      setQnaItems(items);
    } catch {
      setQnaItems([]);
    } finally {
      setLoading(false);
    }
  }, [selectedSessionId, token]);

  useEffect(() => {
    fetchQnaForSession();
  }, [fetchQnaForSession]);

  const handleModerate = async (
    responseId: string,
    update: { isAnswered?: boolean; isHidden?: boolean }
  ) => {
    if (!selectedSessionId || !token) return;
    try {
      const res = await fetch(`/api/sessions/${selectedSessionId}/qna/${responseId}/moderate`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(update),
        credentials: 'include',
      });
      if (res.ok) {
        const updated = await res.json();
        setQnaItems((prev) =>
          prev.map((q) =>
            q.id === responseId
              ? { ...q, isAnswered: updated.isAnswered, isHidden: updated.isHidden }
              : q
          )
        );
      }
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#34334B]">Q&amp;A Moderation</h1>
          <p className="text-xs text-[#6E6D85] mt-1">
            Review audience questions, sort by upvotes, mark answered, or hide inappropriate entries.
          </p>
        </div>

        {sessions.length > 0 && (
          <div className="flex items-center gap-2">
            <select
              value={selectedSessionId}
              onChange={(e) => setSelectedSessionId(e.target.value)}
              className="px-3 py-2 rounded-xl bg-white border border-[#E6E6F0] text-xs text-[#34334B] focus:outline-none focus:border-[#5746F5]"
            >
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.presentationTitle} ({s.sessionCode})
                </option>
              ))}
            </select>
            <Button variant="outline" size="sm" onClick={fetchQnaForSession} className="gap-1.5">
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </Button>
          </div>
        )}
      </div>

      <Card className="p-6">
        {sessions.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-[#F1EDFF] text-[#5746F5] flex items-center justify-center mx-auto">
              <MessageSquare className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-bold text-[#34334B]">No sessions available</h3>
            <p className="text-xs text-[#6E6D85]">
              Run a live session with a Q&amp;A slide to collect and moderate audience questions.
            </p>
          </div>
        ) : loading ? (
          <div className="py-8 text-center text-xs text-[#6E6D85]">Loading Q&amp;A questions...</div>
        ) : qnaItems.length === 0 ? (
          <div className="py-8 text-center text-xs text-[#6E6D85]">
            No Q&amp;A questions were submitted in this session.
          </div>
        ) : (
          <QnaManagementPanel questions={qnaItems} onModerate={handleModerate} />
        )}
      </Card>
    </div>
  );
}
