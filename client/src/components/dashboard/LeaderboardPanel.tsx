import { LeaderboardPayload } from '@pulsevote/shared';
import { Trophy, Eye, EyeOff, Medal } from 'lucide-react';
import { Badge } from '../ui/Badge.js';

interface LeaderboardPanelProps {
  leaderboard: LeaderboardPayload | null;
  isPresenter?: boolean;
  highlightParticipantId?: string;
  onToggleVisibility?: (visible: boolean) => void;
}

export function LeaderboardPanel({
  leaderboard,
  isPresenter = false,
  highlightParticipantId,
  onToggleVisibility,
}: LeaderboardPanelProps) {
  if (!leaderboard || leaderboard.entries.length === 0) {
    if (!isPresenter) return null;
    return (
      <div
        data-testid="leaderboard-panel"
        className="p-4 rounded-xl bg-white border border-[#E6E6F0] shadow-soft space-y-2"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-[#C98A1C]" />
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#34334B]">
              Quiz Leaderboard
            </h4>
          </div>
          {onToggleVisibility && (
            <button
              type="button"
              onClick={() => onToggleVisibility(!(leaderboard?.leaderboardVisible ?? true))}
              className="px-2.5 py-1 rounded-lg border border-[#E6E6F0] bg-[#FAFAFD] text-[11px] font-medium text-[#6E6D85] hover:text-[#34334B] flex items-center gap-1"
            >
              {(leaderboard?.leaderboardVisible ?? true) ? (
                <>
                  <Eye className="w-3 h-3" />
                  Visible to Audience
                </>
              ) : (
                <>
                  <EyeOff className="w-3 h-3" />
                  Hidden from Audience
                </>
              )}
            </button>
          )}
        </div>
        <p className="text-xs text-[#6E6D85] py-3 text-center">
          No quiz scores recorded yet.
        </p>
      </div>
    );
  }

  return (
    <div
      data-testid="leaderboard-panel"
      className="p-4 rounded-xl bg-white border border-[#E6E6F0] shadow-soft space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Trophy className="w-4 h-4 text-[#C98A1C]" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#34334B]">
            {leaderboard.isFinal ? 'Final Leaderboard' : 'Live Leaderboard'}
          </h4>
          {leaderboard.isFinal && <Badge variant="success">Final</Badge>}
        </div>

        {isPresenter && onToggleVisibility && (
          <button
            type="button"
            onClick={() => onToggleVisibility(!leaderboard.leaderboardVisible)}
            className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium flex items-center gap-1.5 transition-colors ${
              leaderboard.leaderboardVisible
                ? 'border-[#CBEAD9] bg-[#E8F6F0] text-[#1D6B4F]'
                : 'border-[#E6E6F0] bg-[#FAFAFD] text-[#6E6D85] hover:text-[#34334B]'
            }`}
          >
            {leaderboard.leaderboardVisible ? (
              <>
                <Eye className="w-3 h-3" />
                Leaderboard Visible
              </>
            ) : (
              <>
                <EyeOff className="w-3 h-3" />
                Leaderboard Hidden
              </>
            )}
          </button>
        )}
      </div>

      <div className="divide-y divide-[#E6E6F0] max-h-64 overflow-y-auto">
        {leaderboard.entries.slice(0, 20).map((entry) => {
          const isMe = highlightParticipantId === entry.participantId;
          const rankStyle =
            entry.rank === 1
              ? 'bg-[#FFF7DC] border-[#F2E2A9] text-[#7F5A12]'
              : entry.rank === 2
                ? 'bg-[#F1F3F9] border-[#D7DCE8] text-[#34334B]'
                : entry.rank === 3
                  ? 'bg-[#FFF1E5] border-[#F7D7BE] text-[#9A4B16]'
                  : 'bg-[#FAFAFD] border-[#E6E6F0] text-[#6E6D85]';

          return (
            <div
              key={entry.participantId}
              className={`py-2.5 px-2.5 flex items-center justify-between gap-2 text-xs rounded-lg ${
                isMe ? 'bg-[#EAF3FF]/70 font-semibold' : ''
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`w-6 h-6 rounded-lg border font-mono font-bold text-[11px] flex items-center justify-center shrink-0 ${rankStyle}`}
                >
                  {entry.rank <= 3 ? <Medal className="w-3 h-3 mr-0.5 inline" /> : null}
                  {entry.rank}
                </span>
                <span className="text-[#34334B] truncate">
                  {entry.displayName}
                  {isMe && <span className="ml-1.5 text-[10px] text-[#5746F5]">(You)</span>}
                </span>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                {entry.totalAnswered > 0 && (
                  <span className="text-[11px] text-[#6E6D85]">
                    {entry.correctCount}/{entry.totalAnswered} correct
                  </span>
                )}
                <span className="font-mono font-bold text-[#5746F5]">
                  {entry.totalScore.toLocaleString()} pts
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
