import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { LiveSessionPanel } from './components/dashboard/LiveSessionPanel.js';
import { ParticipantJoinPage } from './components/participant/ParticipantJoinPage.js';

describe('PulseVote v0.3 Live Session UI Tests', () => {
  beforeEach(() => {
    localStorage.clear();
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

  it('LiveSessionPanel displays session code, status, QR code, and participant list for active session', async () => {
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
    expect(screen.getByText('ACTIVE')).toBeInTheDocument();
    expect(screen.getByText('Alice Participant')).toBeInTheDocument();
    expect(screen.getByText('Scan to Join')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Pause Session/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /End Session/i })).toBeInTheDocument();
  });

  it('ParticipantJoinPage joins a WAITING session and renders the waiting screen', async () => {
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

    const joinBtn = screen.getByRole('button', { name: /Join Session/i });
    fireEvent.click(joinBtn);

    expect(await screen.findByText(/You're in, Jordan!/i)).toBeInTheDocument();
    expect(screen.getByText('WAITING')).toBeInTheDocument();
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
