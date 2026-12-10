import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SlideCanvas } from './components/editor/SlideCanvas.js';
import { ResponseMonitor } from './components/dashboard/ResponseMonitor.js';
import { EditorQuestion } from './components/editor/types.js';
import { LiveQuestionPayload } from '@pulsevote/shared';

describe('PulseVote v0.8 Phase 3 – Content Slide UI Tests', () => {
  const contentQuestion: EditorQuestion = {
    id: 'slide-content-1',
    presentationId: 'pres-1',
    type: 'CONTENT_SLIDE',
    questionText: 'Welcome to PulseVote',
    position: 0,
    settings: {
      bodyText: 'Key points for today:\n- Speed\n- Clarity',
      imageUrl: 'https://example.com/hero.png',
      layout: 'IMAGE_TOP',
    },
    options: [],
  };

  it('renders Content Slide in editor and preview modes', () => {
    const { rerender } = render(
      <SlideCanvas
        question={contentQuestion}
        mode="editor"
        onModeChange={() => {}}
        onUpdateQuestionText={() => {}}
        onUpdateOption={() => {}}
        onToggleCorrect={() => {}}
        onAddOption={() => {}}
        onRemoveOption={() => {}}
      />
    );

    expect(screen.getByText(/Information Slide \(Presentation Only\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Key points for today:/i)).toBeInTheDocument();
    expect(screen.getByAltText('Welcome to PulseVote')).toHaveAttribute(
      'src',
      'https://example.com/hero.png'
    );

    rerender(
      <SlideCanvas
        question={contentQuestion}
        mode="preview"
        onModeChange={() => {}}
        onUpdateQuestionText={() => {}}
        onUpdateOption={() => {}}
        onToggleCorrect={() => {}}
        onAddOption={() => {}}
        onRemoveOption={() => {}}
      />
    );

    expect(screen.getByText('Welcome to PulseVote')).toBeInTheDocument();
    expect(screen.getByText(/Key points for today:/i)).toBeInTheDocument();
  });

  it('renders presenter Content Slide view in ResponseMonitor', () => {
    const liveQ: LiveQuestionPayload = {
      id: 'slide-content-1',
      presentationId: 'pres-1',
      type: 'CONTENT_SLIDE',
      questionText: 'Welcome to PulseVote',
      position: 0,
      settings: contentQuestion.settings as Record<string, unknown>,
      options: [],
    };

    render(
      <ResponseMonitor
        sessionId="sess-1"
        currentQuestion={liveQ}
        liveSummary={null}
        token={null}
        connectedParticipants={5}
      />
    );

    expect(screen.getByTestId('presenter-content-slide')).toHaveTextContent(
      'Content Slide • Presentation Only'
    );
    expect(screen.getByTestId('presenter-content-slide')).toHaveTextContent(
      'Key points for today:'
    );
  });
});
