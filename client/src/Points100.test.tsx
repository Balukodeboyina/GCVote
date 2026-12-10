import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ParticipantQuestionForm } from './components/participant/ParticipantQuestionForm.js';
import { Points100Chart } from './components/dashboard/ResultCharts.js';
import { LiveQuestionPayload } from '@pulsevote/shared';

describe('PulseVote v0.8 Phase 6 – 100-Point UI Tests', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: null }),
    }) as unknown as typeof fetch;
  });

  const ptsQuestion: LiveQuestionPayload = {
    id: 'q-pts-1',
    presentationId: 'pres-1',
    type: 'POINTS_100',
    questionText: 'Distribute 100 points',
    position: 0,
    settings: {},
    options: [
      { id: 'opt-1', text: 'R&D', orderIndex: 0 },
      { id: 'opt-2', text: 'Sales', orderIndex: 1 },
    ],
  };

  it('requires exact 100 points and submits allocations', () => {
    const onSubmitSocket = vi.fn().mockReturnValue(true);

    render(
      <ParticipantQuestionForm
        sessionId="sess-1"
        participantToken="tok-1"
        question={ptsQuestion}
        connectionStatus="connected"
        participantStatus={null}
        responseAck={null}
        responseError={null}
        onSubmitSocket={onSubmitSocket}
        onClearFeedback={() => {}}
      />
    );

    // Attempt submit before allocating 100
    fireEvent.click(screen.getByRole('button', { name: /Submit Response/i }));
    expect(onSubmitSocket).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('exactly 100 points');

    // Allocate 60 + 40 = 100
    fireEvent.change(screen.getByLabelText('R&D points'), { target: { value: '60' } });
    fireEvent.change(screen.getByLabelText('Sales points'), { target: { value: '40' } });
    fireEvent.click(screen.getByRole('button', { name: /Submit Response/i }));

    expect(onSubmitSocket).toHaveBeenCalledWith({
      sessionId: 'sess-1',
      questionId: 'q-pts-1',
      allocations: { 'opt-1': 60, 'opt-2': 40 },
    });
  });

  it('renders Points100Chart with average points and percentage', () => {
    render(
      <Points100Chart
        items={[
          { optionId: 'opt-1', text: 'R&D', averagePoints: 65, totalPoints: 130, percentage: 65 },
          { optionId: 'opt-2', text: 'Sales', averagePoints: 35, totalPoints: 70, percentage: 35 },
        ]}
      />
    );

    const chart = screen.getByTestId('chart-points-100');
    expect(chart).toHaveTextContent('R&D');
    expect(chart).toHaveTextContent('65 avg pts (65%)');
  });
});
