import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ParticipantQuestionForm } from './components/participant/ParticipantQuestionForm.js';
import { LiveQuestionPayload, QuizTimerState, ParticipantQuizFeedback } from '@pulsevote/shared';

describe('PulseVote v0.8 Phase 1 – Quiz UI Tests', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: null }),
    }) as unknown as typeof fetch;
  });

  const quizQuestion: LiveQuestionPayload = {
    id: 'q-quiz-1',
    presentationId: 'pres-1',
    type: 'MULTIPLE_CHOICE',
    questionText: 'Which protocol enables full-duplex real-time comms?',
    position: 0,
    settings: { isQuiz: true, timeLimitSeconds: 30, points: 1000 },
    options: [
      { id: 'opt-1', text: 'HTTP Polling', orderIndex: 0 },
      { id: 'opt-2', text: 'WebSockets', orderIndex: 1 },
    ],
  };

  it('renders synchronized countdown timer and quiz answer feedback', () => {
    const timer: QuizTimerState = {
      questionId: 'q-quiz-1',
      isQuiz: true,
      timeLimitSeconds: 30,
      startedAt: new Date().toISOString(),
      closesAt: new Date(Date.now() + 20_000).toISOString(),
      isClosed: false,
      remainingSeconds: 20,
    };

    const feedback: ParticipantQuizFeedback = {
      questionId: 'q-quiz-1',
      isQuiz: true,
      isCorrect: true,
      pointsAwarded: 850,
      totalScore: 850,
      responseTimeMs: 9000,
      correctOptionIds: ['opt-2'],
    };

    render(
      <ParticipantQuestionForm
        sessionId="sess-1"
        participantToken="tok-1"
        question={quizQuestion}
        connectionStatus="connected"
        participantStatus={{
          questionId: 'q-quiz-1',
          submittedCount: 1,
          maxAllowed: 1,
          canSubmitMore: false,
          hasSubmitted: true,
          lastSubmittedAt: new Date().toISOString(),
          quizFeedback: feedback,
        }}
        responseAck={null}
        responseError={null}
        quizTimer={timer}
        quizFeedback={feedback}
        onSubmitSocket={() => true}
        onClearFeedback={() => {}}
      />
    );

    expect(screen.getByTestId('participant-quiz-timer')).toHaveTextContent('20s');
    expect(screen.getByTestId('participant-quiz-feedback')).toHaveTextContent('Correct! +850 pts');
    expect(screen.getByTestId('participant-quiz-feedback')).toHaveTextContent('850 pts');
  });

  it('disables submission when timer has expired', () => {
    const expiredTimer: QuizTimerState = {
      questionId: 'q-quiz-1',
      isQuiz: true,
      timeLimitSeconds: 30,
      startedAt: new Date(Date.now() - 35_000).toISOString(),
      closesAt: new Date(Date.now() - 5_000).toISOString(),
      isClosed: true,
      remainingSeconds: 0,
    };

    render(
      <ParticipantQuestionForm
        sessionId="sess-1"
        participantToken="tok-1"
        question={quizQuestion}
        connectionStatus="connected"
        participantStatus={null}
        responseAck={null}
        responseError={null}
        quizTimer={expiredTimer}
        onSubmitSocket={() => true}
        onClearFeedback={() => {}}
      />
    );

    expect(screen.getByTestId('participant-quiz-timer')).toHaveTextContent('Time is up');
    expect(screen.getByRole('button', { name: /Time Expired/i })).toBeDisabled();
  });
});
