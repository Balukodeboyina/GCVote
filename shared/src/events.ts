/**
 * PulseVote WebSocket Event Names and Protocol Payloads
 */

import { QuestionDetail, SessionStatus } from './types.js';

export const WS_EVENTS = {
  // Connection & Heartbeat (shared across / and /live)
  PING: 'pulse:ping',
  PONG: 'pulse:pong',

  // Connection & Presence Events (Server -> Client)
  PRESENTER_CONNECTED: 'PRESENTER_CONNECTED',
  PRESENTER_DISCONNECTED: 'PRESENTER_DISCONNECTED',
  PARTICIPANT_CONNECTED: 'PARTICIPANT_CONNECTED',
  PARTICIPANT_DISCONNECTED: 'PARTICIPANT_DISCONNECTED',
  PARTICIPANT_COUNT_UPDATED: 'PARTICIPANT_COUNT_UPDATED',

  // Session Lifecycle Events (Server -> Client)
  SESSION_STARTED: 'SESSION_STARTED',
  SESSION_PAUSED: 'SESSION_PAUSED',
  SESSION_RESUMED: 'SESSION_RESUMED',
  SESSION_ENDED: 'SESSION_ENDED',

  // Question & State Sync Events (Server -> Client)
  QUESTION_CHANGED: 'QUESTION_CHANGED',
  PRESENTATION_STATE_SYNC: 'PRESENTATION_STATE_SYNC',

  // Client -> Server Control & Sync Events
  REQUEST_STATE_SYNC: 'presentation:request_sync',
  START_PRESENTATION: 'presenter:start_session',
  PAUSE_SESSION: 'presenter:pause_session',
  RESUME_SESSION: 'presenter:resume_session',
  END_SESSION: 'presenter:end_session',
  NEXT_QUESTION: 'presenter:next_question',
  PREVIOUS_QUESTION: 'presenter:previous_question',
  GO_TO_QUESTION: 'presenter:go_to_question',

  // Future Response Infrastructure (v0.4 validation & ack skeleton only)
  RESPONSE_SUBMIT: 'response:submit',
  RESPONSE_ACK: 'response:ack',
  RESPONSE_ERROR: 'response:error',

  // Error Event
  EVENT_ERROR: 'pulse:error',
} as const;

export interface LiveQuestionPayload {
  id: string;
  presentationId: string;
  type: QuestionDetail['type'];
  questionText: string;
  position: number;
  settings: Record<string, unknown>;
  options: Array<{
    id: string;
    text: string;
    orderIndex: number;
  }>;
}

export interface PresentationStateSyncPayload {
  sessionId: string;
  sessionCode: string;
  presentationId: string;
  presentationTitle: string;
  status: SessionStatus;
  currentQuestionIndex: number;
  totalQuestions: number;
  currentQuestion: LiveQuestionPayload | null;
  connectedParticipants: number;
  presenterConnected: boolean;
  timestamp: string;
}

export interface QuestionChangedPayload {
  sessionId: string;
  currentQuestionIndex: number;
  totalQuestions: number;
  currentQuestion: LiveQuestionPayload | null;
  timestamp: string;
}

export interface SessionLifecyclePayload {
  sessionId: string;
  sessionCode: string;
  status: SessionStatus;
  timestamp: string;
}

export interface ParticipantPresencePayload {
  sessionId: string;
  participantId: string;
  displayName: string;
  connectedParticipants: number;
  timestamp: string;
}

export interface ParticipantCountPayload {
  sessionId: string;
  connectedParticipants: number;
  timestamp: string;
}

export interface PresenterPresencePayload {
  sessionId: string;
  presenterId: string;
  presenterName: string;
  timestamp: string;
}

export interface ResponseSubmitPayload {
  sessionId: string;
  questionId: string;
  optionIds?: string[];
  textResponse?: string;
  ratingValue?: number;
}

export interface ResponseAckPayload {
  success: boolean;
  sessionId: string;
  questionId: string;
  timestamp: string;
  message: string;
}
