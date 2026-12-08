import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { PresenterDashboard } from './components/dashboard/PresenterDashboard.js';

vi.mock('./context/AuthContext.js', () => ({
  useAuth: () => ({
    user: { id: 'u-1', name: 'Sarah Johnson', email: 'sarah@pulsevote.com' },
    token: 'mock-jwt-token',
    loading: false,
    error: null,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    clearError: vi.fn(),
  }),
}));

vi.mock('./hooks/useLiveSessionSocket.js', () => ({
  useLiveSessionSocket: () => ({
    connectionStatus: 'idle',
    connectionError: null,
    stateSync: null,
    notifications: [],
    latencyMs: null,
    responseSummary: null,
    participantQuestionStatus: null,
    responseAck: null,
    responseError: null,
    startPresentation: vi.fn(),
    pauseSession: vi.fn(),
    resumeSession: vi.fn(),
    endSession: vi.fn(),
    nextQuestion: vi.fn(),
    previousQuestion: vi.fn(),
    goToQuestion: vi.fn(),
    submitResponse: vi.fn(),
    clearResponseFeedback: vi.fn(),
    setResultsVisibility: vi.fn(),
    upvoteQna: vi.fn(),
    moderateQna: vi.fn(),
  }),
}));

describe('PulseVote Crystal Aurora AppShell & Dashboard Tests', () => {
  beforeEach(() => {
    globalThis.fetch = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/presentations') {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              presentations: [
                {
                  id: 'pres-1',
                  title: 'Team Sync 2026',
                  description: 'Weekly team pulse',
                  ownerId: 'u-1',
                  createdAt: '2026-12-01T10:00:00Z',
                  updatedAt: '2026-12-08T10:00:00Z',
                },
                {
                  id: 'pres-2',
                  title: 'Product Launch',
                  description: 'Q4 roadmap',
                  ownerId: 'u-1',
                  createdAt: '2026-12-02T10:00:00Z',
                  updatedAt: '2026-12-07T10:00:00Z',
                },
              ],
            }),
        });
      }
      if (url === '/api/sessions/history') {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              sessions: [
                {
                  id: 'sess-1',
                  presentationId: 'pres-1',
                  presentationTitle: 'Team Sync 2026',
                  sessionCode: 'ABC123',
                  status: 'ENDED',
                  participantCount: 10,
                  totalResponses: 9,
                  endedAt: '2026-12-08T09:00:00Z',
                  createdAt: '2026-12-08T08:00:00Z',
                },
              ],
            }),
        });
      }
      if (url.includes('/questions')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              questions: [{ type: 'MULTIPLE_CHOICE' }, { type: 'POLL' }],
            }),
        });
      }
      if (url.includes('/sessions/active')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ session: null, participants: [] }),
        });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    }) as unknown as typeof fetch;
  });

  it('renders Welcome banner, 4 KPI cards with real stats, and navigates across sidebar screens', async () => {
    render(<PresenterDashboard />);

    expect(await screen.findByText('Welcome back, Sarah!')).toBeInTheDocument();
    expect(screen.getByText('Total Presentations')).toBeInTheDocument();
    expect(screen.getByText('Sessions Run')).toBeInTheDocument();
    expect(screen.getByText('Total Participants')).toBeInTheDocument();
    expect(screen.getByText('Avg Response Rate')).toBeInTheDocument();
    expect(screen.getByText('Your Recent Presentations')).toBeInTheDocument();
    expect(screen.getByText('Start a Live Session')).toBeInTheDocument();

    // Navigate to My Presentations
    fireEvent.click(screen.getByRole('button', { name: 'My Presentations' }));
    expect(await screen.findByRole('heading', { name: 'My Presentations' })).toBeInTheDocument();

    // Search filters presentations
    const searchInput = screen.getByLabelText('Search presentations and sessions');
    fireEvent.change(searchInput, { target: { value: 'Launch' } });
    expect(screen.getByText('Product Launch')).toBeInTheDocument();
    expect(screen.queryByText('Team Sync 2026')).not.toBeInTheDocument();

    // Navigate to Templates
    fireEvent.click(screen.getByRole('button', { name: 'Templates' }));
    expect(await screen.findByRole('heading', { name: 'Presentation Templates' })).toBeInTheDocument();

    // Navigate to Sessions (Live Presenter Screen)
    fireEvent.click(screen.getByRole('button', { name: 'Sessions' }));
    expect(await screen.findByRole('heading', { name: 'Live Presenter Screen' })).toBeInTheDocument();

    // Navigate to Results
    fireEvent.click(screen.getByRole('button', { name: 'Results' }));
    expect(await screen.findByRole('heading', { name: /Results & Analytics/i })).toBeInTheDocument();

    // Navigate to Q&A
    fireEvent.click(screen.getByRole('button', { name: 'Q&A' }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Q&A Moderation/i })).toBeInTheDocument();
    });
  });
});
