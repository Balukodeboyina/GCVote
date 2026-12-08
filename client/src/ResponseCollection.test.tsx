import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ParticipantQuestionForm } from './components/participant/ParticipantQuestionForm.js';
import { ResponseMonitor } from './components/dashboard/ResponseMonitor.js';
import { LiveQuestionPayload, QuestionResponseSummary } from '@pulsevote/shared';

describe('PulseVote v0.5 Response Collection UI Tests', () => {
  beforeEach(() => {
    globalThis.fetch = vi.fn().mockImplementation(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ status: null, summary: null }),
      })
    ) as unknown as typeof fetch;
  });

  it('ParticipantQuestionForm submits Multiple Choice via WebSocket when connected', async () => {
    const onSubmitSocket = vi.fn().mockReturnValue(true);
    const question: LiveQuestionPayload = {
      id: 'q-mc-1',
      presentationId: 'pres-1',
      type: 'MULTIPLE_CHOICE',
      questionText: 'Favorite language?',
      position: 0,
      settings: { allowMultiple: false },
      options: [
        { id: 'opt-1', text: 'TypeScript', orderIndex: 0 },
        { id: 'opt-2', text: 'Rust', orderIndex: 1 },
      ],
    };

    render(
      <ParticipantQuestionForm
        sessionId="sess-1"
        participantToken="tok-1"
        question={question}
        connectionStatus="connected"
        participantStatus={null}
        responseAck={null}
        responseError={null}
        onSubmitSocket={onSubmitSocket}
        onClearFeedback={vi.fn()}
      />
    );

    fireEvent.click(screen.getByText('TypeScript'));
    fireEvent.click(screen.getByRole('button', { name: /Submit Response/i }));

    expect(onSubmitSocket).toHaveBeenCalledWith({
      sessionId: 'sess-1',
      questionId: 'q-mc-1',
      optionIds: ['opt-1'],
    });
  });

  it('ParticipantQuestionForm validates empty Open Text and shows error', async () => {
    const onSubmitSocket = vi.fn().mockReturnValue(true);
    const question: LiveQuestionPayload = {
      id: 'q-open-1',
      presentationId: 'pres-1',
      type: 'OPEN_TEXT',
      questionText: 'Any thoughts?',
      position: 0,
      settings: { maxChars: 100 },
      options: [],
    };

    render(
      <ParticipantQuestionForm
        sessionId="sess-1"
        participantToken="tok-1"
        question={question}
        connectionStatus="connected"
        participantStatus={null}
        responseAck={null}
        responseError={null}
        onSubmitSocket={onSubmitSocket}
        onClearFeedback={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Submit Response/i }));
    expect(await screen.findByText(/Please enter a response/i)).toBeInTheDocument();
    expect(onSubmitSocket).not.toHaveBeenCalled();
  });

  it('ParticipantQuestionForm falls back to HTTP POST when WebSocket is disconnected', async () => {
    const mockFetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/responses')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              success: true,
              message: 'Response submitted successfully.',
              participantStatus: {
                questionId: 'q-rate-1',
                submittedCount: 1,
                maxAllowed: 1,
                canSubmitMore: false,
                hasSubmitted: true,
                lastSubmittedAt: '2026-12-08T10:00:00Z',
              },
            }),
        });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ status: null }) });
    });
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const question: LiveQuestionPayload = {
      id: 'q-rate-1',
      presentationId: 'pres-1',
      type: 'RATING',
      questionText: 'Rate us',
      position: 0,
      settings: { scaleMax: 5 },
      options: [],
    };

    render(
      <ParticipantQuestionForm
        sessionId="sess-1"
        participantToken="tok-1"
        question={question}
        connectionStatus="reconnecting"
        participantStatus={null}
        responseAck={null}
        responseError={null}
        onSubmitSocket={vi.fn().mockReturnValue(false)}
        onClearFeedback={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Rate 5' }));
    fireEvent.click(screen.getByRole('button', { name: /Submit Response/i }));

    await waitFor(() => {
      expect(screen.getByText('Response submitted successfully.')).toBeInTheDocument();
    });
  });

  it('ResponseMonitor renders live response counts, participation %, and option breakdown', async () => {
    const question: LiveQuestionPayload = {
      id: 'q-mc-1',
      presentationId: 'pres-1',
      type: 'MULTIPLE_CHOICE',
      questionText: 'Favorite language?',
      position: 0,
      settings: {},
      options: [
        { id: 'opt-1', text: 'TypeScript', orderIndex: 0 },
        { id: 'opt-2', text: 'Rust', orderIndex: 1 },
      ],
    };

    const liveSummary: QuestionResponseSummary = {
      sessionId: 'sess-1',
      questionId: 'q-mc-1',
      questionType: 'MULTIPLE_CHOICE',
      totalResponses: 4,
      uniqueRespondents: 4,
      connectedParticipants: 5,
      participationPercentage: 80,
      options: [
        { optionId: 'opt-1', text: 'TypeScript', orderIndex: 0, count: 3, percentage: 75 },
        { optionId: 'opt-2', text: 'Rust', orderIndex: 1, count: 1, percentage: 25 },
      ],
      updatedAt: '2026-12-08T10:00:00Z',
    };

    render(
      <ResponseMonitor
        sessionId="sess-1"
        currentQuestion={question}
        liveSummary={liveSummary}
        token="mock-token"
        connectedParticipants={5}
      />
    );

    expect(screen.getByText('4 responses')).toBeInTheDocument();
    expect(screen.getByText(/80%\s+(participation|response rate)/i)).toBeInTheDocument();
    expect(screen.getByText('3 (75%)')).toBeInTheDocument();
    expect(screen.getByText('1 (25%)')).toBeInTheDocument();
  });
});
