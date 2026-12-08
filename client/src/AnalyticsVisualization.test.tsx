import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ResponseMonitor } from './components/dashboard/ResponseMonitor.js';
import { SessionHistoryPanel } from './components/dashboard/SessionHistoryPanel.js';
import { LiveQuestionPayload, QuestionResponseSummary } from '@pulsevote/shared';

describe('PulseVote v0.6 Visualization, Q&A & History UI Tests', () => {
  beforeEach(() => {
    globalThis.fetch = vi.fn().mockImplementation(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ summary: null, items: [], total: 0, totalPages: 1 }),
      })
    ) as unknown as typeof fetch;
  });

  it('ResponseMonitor switches between H-Bar, V-Bar, Pie, and Donut charts and toggles visibility', () => {
    const onSetVisibility = vi.fn();
    const question: LiveQuestionPayload = {
      id: 'q-mc-1',
      presentationId: 'pres-1',
      type: 'MULTIPLE_CHOICE',
      questionText: 'Pick a chart',
      position: 0,
      settings: {},
      options: [
        { id: 'opt-1', text: 'Alpha', orderIndex: 0 },
        { id: 'opt-2', text: 'Beta', orderIndex: 1 },
      ],
    };
    const summary: QuestionResponseSummary = {
      sessionId: 'sess-1',
      questionId: 'q-mc-1',
      questionType: 'MULTIPLE_CHOICE',
      totalResponses: 10,
      uniqueRespondents: 10,
      connectedParticipants: 10,
      participationPercentage: 100,
      options: [
        { optionId: 'opt-1', text: 'Alpha', orderIndex: 0, count: 7, percentage: 70 },
        { optionId: 'opt-2', text: 'Beta', orderIndex: 1, count: 3, percentage: 30 },
      ],
      updatedAt: '2026-12-08T10:00:00Z',
    };

    render(
      <ResponseMonitor
        sessionId="sess-1"
        currentQuestion={question}
        liveSummary={summary}
        token="mock-tok"
        connectedParticipants={10}
        resultsVisible={true}
        revealAfterVote={false}
        onSetVisibility={onSetVisibility}
      />
    );

    expect(screen.getByTestId('chart-horizontal-bar')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'V-Bar' }));
    expect(screen.getByTestId('chart-vertical-bar')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Pie' }));
    expect(screen.getByTestId('chart-pie')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Donut' }));
    expect(screen.getByTestId('chart-donut')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Results Visible/i }));
    expect(onSetVisibility).toHaveBeenCalledWith(false, false);
  });

  it('ResponseMonitor renders Rating analytics, Word Cloud, and Q&A moderation actions', () => {
    const onModerateQna = vi.fn();
    const ratingQuestion: LiveQuestionPayload = {
      id: 'q-rate-1',
      presentationId: 'pres-1',
      type: 'RATING',
      questionText: 'Rate us',
      position: 0,
      settings: { scaleMax: 5 },
      options: [],
    };
    const ratingSummary: QuestionResponseSummary = {
      sessionId: 'sess-1',
      questionId: 'q-rate-1',
      questionType: 'RATING',
      totalResponses: 4,
      uniqueRespondents: 4,
      connectedParticipants: 4,
      participationPercentage: 100,
      rating: {
        minValue: 1,
        maxValue: 5,
        average: 4.25,
        minRating: 3,
        maxRating: 5,
        totalRatings: 4,
        distribution: [
          { value: 1, count: 0, percentage: 0 },
          { value: 2, count: 0, percentage: 0 },
          { value: 3, count: 1, percentage: 25 },
          { value: 4, count: 1, percentage: 25 },
          { value: 5, count: 2, percentage: 50 },
        ],
      },
      updatedAt: '2026-12-08T10:00:00Z',
    };

    const { rerender } = render(
      <ResponseMonitor
        sessionId="sess-1"
        currentQuestion={ratingQuestion}
        liveSummary={ratingSummary}
        token="mock-tok"
        connectedParticipants={4}
      />
    );

    expect(screen.getByTestId('chart-rating')).toBeInTheDocument();
    expect(screen.getByText('4.25 / 5')).toBeInTheDocument();

    const qnaQuestion: LiveQuestionPayload = {
      id: 'q-qna-1',
      presentationId: 'pres-1',
      type: 'Q_AND_A',
      questionText: 'Q&A',
      position: 1,
      settings: {},
      options: [],
    };
    const qnaSummary: QuestionResponseSummary = {
      sessionId: 'sess-1',
      questionId: 'q-qna-1',
      questionType: 'Q_AND_A',
      totalResponses: 1,
      uniqueRespondents: 1,
      connectedParticipants: 4,
      participationPercentage: 25,
      qnaQuestions: [
        {
          id: 'resp-1',
          questionText: 'How does real-time sync work?',
          authorName: 'Alice',
          upvotesCount: 3,
          isAnswered: false,
          isHidden: false,
          createdAt: '2026-12-08T10:00:00Z',
        },
      ],
      updatedAt: '2026-12-08T10:00:00Z',
    };

    rerender(
      <ResponseMonitor
        sessionId="sess-1"
        currentQuestion={qnaQuestion}
        liveSummary={qnaSummary}
        token="mock-tok"
        connectedParticipants={4}
        onModerateQna={onModerateQna}
      />
    );

    expect(screen.getByTestId('qna-management-panel')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Mark Answered/i }));
    expect(onModerateQna).toHaveBeenCalledWith('resp-1', { isAnswered: true });
  });

  it('SessionHistoryPanel loads completed sessions and opens historical details', async () => {
    globalThis.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/api/sessions/history')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              sessions: [
                {
                  id: 'sess-hist-1',
                  presentationId: 'pres-1',
                  presentationTitle: 'Past Tech Talk',
                  sessionCode: 'XYZ123',
                  status: 'ENDED',
                  startedAt: '2026-12-07T10:00:00Z',
                  endedAt: '2026-12-07T11:00:00Z',
                  participantCount: 15,
                  totalResponses: 42,
                },
              ],
            }),
        });
      }
      if (url.includes('/results')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              session: {
                id: 'sess-hist-1',
                presentationId: 'pres-1',
                presentationTitle: 'Past Tech Talk',
                sessionCode: 'XYZ123',
                status: 'ENDED',
                participantCount: 15,
                totalResponses: 42,
              },
              questions: [],
            }),
        });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    }) as unknown as typeof fetch;

    render(<SessionHistoryPanel token="mock-tok" />);

    expect(await screen.findByText('Past Tech Talk')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /View Results/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Export CSV/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Export JSON/i })).toBeInTheDocument();
    });
  });
});
