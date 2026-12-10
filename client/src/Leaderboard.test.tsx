import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { LeaderboardPanel } from './components/dashboard/LeaderboardPanel.js';
import { LeaderboardPayload } from '@pulsevote/shared';

describe('PulseVote v0.8 Phase 2 – Leaderboard UI Tests', () => {
  it('renders live/final leaderboard with tie ranks, score, accuracy, and visibility toggle', () => {
    const onToggle = vi.fn();
    const leaderboard: LeaderboardPayload = {
      sessionId: 'sess-1',
      totalParticipants: 3,
      leaderboardVisible: true,
      isFinal: true,
      timestamp: new Date().toISOString(),
      entries: [
        {
          rank: 1,
          participantId: 'p1',
          displayName: 'Alice',
          totalScore: 1000,
          correctCount: 1,
          totalAnswered: 1,
        },
        {
          rank: 1,
          participantId: 'p2',
          displayName: 'Bob',
          totalScore: 1000,
          correctCount: 1,
          totalAnswered: 1,
        },
        {
          rank: 3,
          participantId: 'p3',
          displayName: 'Carol',
          totalScore: 0,
          correctCount: 0,
          totalAnswered: 1,
        },
      ],
    };

    render(
      <LeaderboardPanel
        leaderboard={leaderboard}
        isPresenter={true}
        highlightParticipantId="p2"
        onToggleVisibility={onToggle}
      />
    );

    const panel = screen.getByTestId('leaderboard-panel');
    expect(panel).toHaveTextContent('Final Leaderboard');
    expect(panel).toHaveTextContent('Alice');
    expect(panel).toHaveTextContent('Bob');
    expect(panel).toHaveTextContent('(You)');
    expect(panel).toHaveTextContent('1,000 pts');
    expect(panel).toHaveTextContent('1/1 correct');

    fireEvent.click(screen.getByRole('button', { name: /Leaderboard Visible/i }));
    expect(onToggle).toHaveBeenCalledWith(false);
  });
});
