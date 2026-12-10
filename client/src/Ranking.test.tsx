import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ParticipantQuestionForm } from './components/participant/ParticipantQuestionForm.js';
import { RankingChart } from './components/dashboard/ResultCharts.js';
import { LiveQuestionPayload } from '@pulsevote/shared';

describe('PulseVote v0.8 Phase 4 – Ranking UI Tests', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: null }),
    }) as unknown as typeof fetch;
  });

  const rankingQuestion: LiveQuestionPayload = {
    id: 'q-rank-1',
    presentationId: 'pres-1',
    type: 'RANKING',
    questionText: 'Rank priorities',
    position: 0,
    settings: {},
    options: [
      { id: 'opt-1', text: 'Speed', orderIndex: 0 },
      { id: 'opt-2', text: 'Quality', orderIndex: 1 },
      { id: 'opt-3', text: 'Cost', orderIndex: 2 },
    ],
  };

  it('reorders options with touch-friendly arrows and submits rankedOptionIds', () => {
    const onSubmitSocket = vi.fn().mockReturnValue(true);

    render(
      <ParticipantQuestionForm
        sessionId="sess-1"
        participantToken="tok-1"
        question={rankingQuestion}
        connectionStatus="connected"
        participantStatus={null}
        responseAck={null}
        responseError={null}
        onSubmitSocket={onSubmitSocket}
        onClearFeedback={() => {}}
      />
    );

    // Move "Quality" up to 1st place
    fireEvent.click(screen.getByRole('button', { name: 'Move Quality up' }));
    fireEvent.click(screen.getByRole('button', { name: /Submit Response/i }));

    expect(onSubmitSocket).toHaveBeenCalledWith({
      sessionId: 'sess-1',
      questionId: 'q-rank-1',
      rankedOptionIds: ['opt-2', 'opt-1', 'opt-3'],
    });
  });

  it('renders RankingChart with average rank, score, and 1st place count', () => {
    render(
      <RankingChart
        items={[
          {
            optionId: 'opt-2',
            text: 'Quality',
            averageRank: 1.2,
            score: 14,
            firstPlaceCount: 4,
            totalVotes: 5,
          },
          {
            optionId: 'opt-1',
            text: 'Speed',
            averageRank: 2.0,
            score: 10,
            firstPlaceCount: 1,
            totalVotes: 5,
          },
        ]}
      />
    );

    const chart = screen.getByTestId('chart-ranking');
    expect(chart).toHaveTextContent('#1');
    expect(chart).toHaveTextContent('Quality');
    expect(chart).toHaveTextContent('Avg #1.2 • 14 pts (4 1st)');
  });
});
