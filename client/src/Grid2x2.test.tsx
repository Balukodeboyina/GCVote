import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ParticipantQuestionForm } from './components/participant/ParticipantQuestionForm.js';
import { Grid2x2Chart } from './components/dashboard/ResultCharts.js';
import { LiveQuestionPayload } from '@pulsevote/shared';

describe('PulseVote v0.8 Phase 5 – 2x2 Grid UI Tests', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: null }),
    }) as unknown as typeof fetch;
  });

  const gridQuestion: LiveQuestionPayload = {
    id: 'q-grid-1',
    presentationId: 'pres-1',
    type: 'GRID_2X2',
    questionText: 'Plot Effort vs Impact',
    position: 0,
    settings: {
      xAxisLabel: 'Effort',
      yAxisLabel: 'Impact',
      xLowLabel: 'Low',
      xHighLabel: 'High',
      yLowLabel: 'Low',
      yHighLabel: 'High',
    },
    options: [],
  };

  it('places marker via quadrant button and submits gridPoint', () => {
    const onSubmitSocket = vi.fn().mockReturnValue(true);

    render(
      <ParticipantQuestionForm
        sessionId="sess-1"
        participantToken="tok-1"
        question={gridQuestion}
        connectionStatus="connected"
        participantStatus={null}
        responseAck={null}
        responseError={null}
        onSubmitSocket={onSubmitSocket}
        onClearFeedback={() => {}}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Top-Right' }));
    expect(screen.getByTestId('grid-2x2-marker')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Submit Response/i }));
    expect(onSubmitSocket).toHaveBeenCalledWith({
      sessionId: 'sess-1',
      questionId: 'q-grid-1',
      gridPoint: { x: 75, y: 75 },
    });
  });

  it('renders Grid2x2Chart with axis labels and quadrant counts', () => {
    render(
      <Grid2x2Chart
        grid={{
          xAxisLabel: 'Effort',
          yAxisLabel: 'Impact',
          xLowLabel: 'Low',
          xHighLabel: 'High',
          yLowLabel: 'Low',
          yHighLabel: 'High',
          avgX: 50,
          avgY: 60,
          quadrants: { topLeft: 2, topRight: 3, bottomLeft: 1, bottomRight: 0 },
          points: [{ x: 25, y: 75, quadrant: 'TOP_LEFT' }],
        }}
      />
    );

    const chart = screen.getByTestId('chart-grid-2x2');
    expect(chart).toHaveTextContent('Effort');
    expect(chart).toHaveTextContent('Top-Right');
    expect(chart).toHaveTextContent('3');
  });
});
