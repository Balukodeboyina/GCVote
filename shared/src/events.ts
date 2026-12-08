/**
 * PulseVote WebSocket Event Names and Protocol Payloads
 */

import {
  ParticipantQuestionStatus,
  QnAItemSummary,
  QuestionDetail,
  QuestionResponseSummary,
  QuestionType,
  SessionStatus,
} from './types.js';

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

  // Response Collection & Live Voting Events
  RESPONSE_SUBMIT: 'response:submit',
  RESPONSE_ACK: 'response:ack',
  RESPONSE_ERROR: 'response:error',
  RESPONSE_SUBMITTED: 'RESPONSE_SUBMITTED',
  RESPONSE_COUNT_UPDATED: 'RESPONSE_COUNT_UPDATED',
  QUESTION_RESPONSE_STATUS: 'QUESTION_RESPONSE_STATUS',
  WORD_CLOUD_RESPONSE_RECEIVED: 'WORD_CLOUD_RESPONSE_RECEIVED',
  QNA_QUESTION_RECEIVED: 'QNA_QUESTION_RECEIVED',

  // v0.6 Live Results, Visualization & Q&A Management Events
  RESULTS_UPDATED: 'RESULTS_UPDATED',
  CHART_DATA_UPDATED: 'CHART_DATA_UPDATED',
  RATING_RESULTS_UPDATED: 'RATING_RESULTS_UPDATED',
  WORD_CLOUD_UPDATED: 'WORD_CLOUD_UPDATED',
  QNA_QUESTION_UPDATED: 'QNA_QUESTION_UPDATED',
  QNA_UPVOTE_UPDATED: 'QNA_UPVOTE_UPDATED',
  QNA_STATUS_UPDATED: 'QNA_STATUS_UPDATED',
  RESULTS_VISIBILITY_UPDATED: 'RESULTS_VISIBILITY_UPDATED',
  SET_RESULTS_VISIBILITY: 'presenter:set_results_visibility',
  QNA_UPVOTE: 'qna:upvote',
  QNA_MODERATE: 'presenter:qna_moderate',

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
  resultsVisible?: boolean;
  revealAfterVote?: boolean;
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
  booleanValue?: boolean;
  textResponse?: string;
  ratingValue?: number;
  isAnonymous?: boolean;
}

export interface ResponseAckPayload {
  success: boolean;
  responseId?: string;
  sessionId: string;
  questionId: string;
  timestamp: string;
  message: string;
  participantStatus?: ParticipantQuestionStatus;
}

export interface ResponseSubmittedEventPayload {
  sessionId: string;
  questionId: string;
  questionType: QuestionType;
  totalResponses: number;
  uniqueRespondents: number;
  connectedParticipants: number;
  participationPercentage: number;
  summary: QuestionResponseSummary;
  timestamp: string;
}

export interface ResponseCountUpdatedPayload {
  sessionId: string;
  questionId: string;
  totalResponses: number;
  uniqueRespondents: number;
  connectedParticipants: number;
  participationPercentage: number;
  timestamp: string;
}

export interface WordCloudResponseReceivedPayload {
  sessionId: string;
  questionId: string;
  word: string;
  totalResponses: number;
  timestamp: string;
}

export interface QnAQuestionReceivedPayload {
  sessionId: string;
  questionId: string;
  item: QnAItemSummary;
  totalResponses: number;
  timestamp: string;
}

export interface ResultsUpdatedPayload {
  sessionId: string;
  questionId: string;
  questionType: QuestionType;
  summary: QuestionResponseSummary;
  sequence: number;
  timestamp: string;
}

export interface QnaUpvoteUpdatedPayload {
  sessionId: string;
  questionId: string;
  responseId: string;
  upvotesCount: number;
  timestamp: string;
}

export interface QnaStatusUpdatedPayload {
  sessionId: string;
  questionId: string;
  responseId: string;
  isAnswered: boolean;
  isHidden: boolean;
  timestamp: string;
}

export interface ResultsVisibilityUpdatedPayload {
  sessionId: string;
  resultsVisible: boolean;
  revealAfterVote: boolean;
  timestamp: string;
}
