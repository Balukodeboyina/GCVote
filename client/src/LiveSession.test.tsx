import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { LiveSessionPanel } from './components/dashboard/LiveSessionPanel.js';
import { ParticipantJoinPage } from './components/participant/ParticipantJoinPage.js';

const mockNextQuestion = vi.fn();
const mockPrevQuestion = vi.fn();

vi.mock('./hooks/useLiveSessionSocket.js', () => ({
  useLiveSessionSocket: (auth: any) => {
    if (!auth) {
      return {
        connectionStatus: 'idle',
        connectionError: null,
        stateSync: null,
        notifications: [],
        latencyMs: null,
        startPresentation: vi.fn(),
        pauseSession: vi.fn(),
        resumeSession: vi.fn(),
        endSession: vi.fn(),
        nextQuestion: mockNextQuestion,
        previousQuestion: mockPrevQuestion,
        goToQuestion: vi.fn(),
      };
    }

    return {
      connectionStatus: 'connected',
      connectionError: null,
      stateSync: {
        sessionId: 'sess-1',
        sessionCode: 'K7M9P2',
        presentationId: 'pres-1',
        presentationTitle: 'Tech Talk 2026',
        status: auth.role === 'PRESENTER' ? 'ACTIVE' : 'WAITING',
        currentQuestionIndex: 0,
        totalQuestions: 2,
        currentQuestion: {
          id: 'q-1',
          presentationId: 'pres-1',
          type: 'MULTIPLE_CHOICE',
          questionText: 'What is your favorite architecture?',
          position: 0,
          settings: {},
          options: [
            { id: 'opt-1', text: 'Event-Driven', orderIndex: 0 },
            { id: 'opt-2', text: 'Monolithic', orderIndex: 1 },
          ],
        },
        connectedParticipants: 1,
        presenterConnected: true,
        timestamp: '2026-12-07T10:01:00Z',
      },
      notifications: [
        {
          id: 'notif-1',
          message: 'Alice Participant joined the session',
          type: 'join',
          timestamp: '2026-12-07T10:01:00Z',
        },
      ],
      latencyMs: 8,
      startPresentation: vi.fn(),
      pauseSession: vi.fn(),
      resumeSession: vi.fn(),
      endSession: vi.fn(),
      nextQuestion: mockNextQuestion,
      previousQuestion: mockPrevQuestion,
      goToQuestion: vi.fn(),
    };
  },
}));

describe('PulseVote v0.3 & v0.4 Live Session UI Tests', () => {
  beforeEach(() => {
    localStorage.clear();
    mockNextQuestion.mockClear();
    mockPrevQuestion.mockClear();
  });

  it('LiveSessionPanel renders Start Session button when no active session exists', async () => {
    globalThis.fetch = vi.fn().mockImplementation(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ session: null, participants: [] }),
      })
    ) as unknown as typeof fetch;

    render(
      <LiveSessionPanel
        presentations={[{ id: 'pres-1', title: 'Tech Talk 2026' }]}
        selectedPresentationId="pres-1"
        onSelectPresentation={vi.fn()}
        token="mock_token"
      />
    );

    expect(await screen.findByText('Tech Talk 2026')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Start Session/i })).toBeInTheDocument();
  });

  it('LiveSessionPanel displays WS status, current question controls, notifications, QR, and participants', async () => {
    globalThis.fetch = vi.fn().mockImplementation(() =>
      Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            session: {
              id: 'sess-1',
              presentationId: 'pres-1',
              presentationTitle: 'Tech Talk 2026',
              presenterId: 'user-1',
              sessionCode: 'K7M9P2',
              status: 'ACTIVE',
              currentQuestionIndex: 0,
              startedAt: '2026-12-07T10:00:00Z',
              endedAt: null,
              createdAt: '2026-12-07T09:55:00Z',
              updatedAt: '2026-12-07T10:00:00Z',
              participantCount: 1,
              joinUrl: 'http://localhost:5173/join/K7M9P2',
            },
            participants: [
              {
                id: 'part-1',
                sessionId: 'sess-1',
                displayName: 'Alice Participant',
                joinedAt: '2026-12-07T10:01:00Z',
                lastSeenAt: '2026-12-07T10:01:00Z',
              },
            ],
          }),
      })
    ) as unknown as typeof fetch;

    render(
      <LiveSessionPanel
        presentations={[{ id: 'pres-1', title: 'Tech Talk 2026' }]}
        selectedPresentationId="pres-1"
        onSelectPresentation={vi.fn()}
        token="mock_token"
      />
    );

    expect(await screen.findByText('K7M9P2')).toBeInTheDocument();
    expect(screen.getByText(/Live WS \(8ms\)/i)).toBeInTheDocument();
    expect(screen.getByText('ACTIVE')).toBeInTheDocument();
    expect(screen.getByText('Alice Participant')).toBeInTheDocument();
    expect(screen.getByText('Alice Participant joined the session')).toBeInTheDocument();
    expect(screen.getByText(/Question 1 of 2/i)).toBeInTheDocument();
    expect(screen.getByText(/What is your favorite architecture\?/i)).toBeInTheDocument();
    expect(screen.getByText('Scan to Join')).toBeInTheDocument();

    const nextBtn = screen.getByRole('button', { name: /Next/i });
    fireEvent.click(nextBtn);
    expect(mockNextQuestion).toHaveBeenCalledTimes(1);
  });

  it('ParticipantJoinPage joins a WAITING session and renders connected WS status + waiting screen', async () => {
    globalThis.fetch = vi.fn().mockImplementation(() =>
      Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            message: 'Joined session successfully.',
            rejoined: false,
            participantToken: 'secret_participant_token_abc123',
            participant: {
              id: 'part-1',
              sessionId: 'sess-1',
              displayName: 'Jordan',
              joinedAt: '2026-12-07T10:01:00Z',
              lastSeenAt: '2026-12-07T10:01:00Z',
            },
            session: {
              id: 'sess-1',
              sessionCode: 'K7M9P2',
              status: 'WAITING',
              presentationTitle: 'Tech Talk 2026',
              startedAt: null,
            },
          }),
      })
    ) as unknown as typeof fetch;

    render(<ParticipantJoinPage initialCode="K7M9P2" />);

    const codeInput = screen.getByLabelText(/Session Code/i) as HTMLInputElement;
    expect(codeInput.value).toBe('K7M9P2');

    const nameInput = screen.getByLabelText(/Your Display Name/i);
    fireEvent.change(nameInput, { target: { value: 'Jordan' } });

    fireEvent.click(screen.getByRole('button', { name: /Join Session/i }));

    expect(await screen.findByText(/You're in, Jordan!/i)).toBeInTheDocument();
    expect(screen.getByText('WAITING')).toBeInTheDocument();
    expect(screen.getByText('Connected')).toBeInTheDocument();
  });

  it('ParticipantJoinPage shows clear error when joining an invalid or ended session', async () => {
    globalThis.fetch = vi.fn().mockImplementation(() =>
      Promise.resolve({
        ok: false,
        status: 410,
        json: () =>
          Promise.resolve({
            error: 'This session has ended and is no longer accepting participants.',
          }),
      })
    ) as unknown as typeof fetch;

    render(<ParticipantJoinPage />);

    fireEvent.change(screen.getByLabelText(/Session Code/i), {
      target: { value: 'OLD999' },
    });
    fireEvent.change(screen.getByLabelText(/Your Display Name/i), {
      target: { value: 'Jordan' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Join Session/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'This session has ended and is no longer accepting participants.'
      );
    });
  });
});
