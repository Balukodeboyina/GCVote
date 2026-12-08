import { useEffect, useState, useCallback, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import {
  WS_EVENTS,
  PresentationStateSyncPayload,
  QuestionChangedPayload,
  SessionLifecyclePayload,
  ParticipantPresencePayload,
  ParticipantCountPayload,
  QuestionResponseSummary,
  ParticipantQuestionStatus,
  ResponseSubmitPayload,
  ResponseAckPayload,
  ResponseSubmittedEventPayload,
  ResponseCountUpdatedPayload,
  WordCloudResponseReceivedPayload,
  QnAQuestionReceivedPayload,
  ResultsUpdatedPayload,
  QnaUpvoteUpdatedPayload,
  QnaStatusUpdatedPayload,
  ResultsVisibilityUpdatedPayload,
} from '@pulsevote/shared';

export type LiveConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected'
  | 'error';

export interface LiveNotification {
  id: string;
  message: string;
  type: 'join' | 'leave' | 'info' | 'error';
  timestamp: string;
}

export type LiveSocketAuth =
  | {
      role: 'PRESENTER';
      token: string;
      sessionId: string;
    }
  | {
      role: 'PARTICIPANT';
      participantToken: string;
      sessionCode: string;
    };

export function useLiveSessionSocket(auth: LiveSocketAuth | null, enabled = true) {
  const [connectionStatus, setConnectionStatus] = useState<LiveConnectionStatus>('idle');
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [stateSync, setStateSync] = useState<PresentationStateSyncPayload | null>(null);
  const [notifications, setNotifications] = useState<LiveNotification[]>([]);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [responseSummary, setResponseSummary] = useState<QuestionResponseSummary | null>(null);
  const [participantQuestionStatus, setParticipantQuestionStatus] =
    useState<ParticipantQuestionStatus | null>(null);
  const [responseAck, setResponseAck] = useState<ResponseAckPayload | null>(null);
  const [responseError, setResponseError] = useState<string | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const pingSentRef = useRef<number | null>(null);

  const addNotification = useCallback(
    (message: string, type: LiveNotification['type'] = 'info') => {
      const item: LiveNotification = {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        message,
        type,
        timestamp: new Date().toISOString(),
      };
      setNotifications((prev) => [item, ...prev].slice(0, 6));
    },
    []
  );

  const authKey = auth
    ? auth.role === 'PRESENTER'
      ? `PRESENTER:${auth.sessionId}:${auth.token}`
      : `PARTICIPANT:${auth.sessionCode}:${auth.participantToken}`
    : '';

  useEffect(() => {
    if (!enabled || !auth) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      setConnectionStatus('idle');
      setStateSync(null);
      return;
    }

    setConnectionStatus('connecting');
    setConnectionError(null);

    const socket = io('/live', {
      auth,
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: 15,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      transports: ['websocket', 'polling'],
    });

    socketRef.current = socket;

    const sendHeartbeat = () => {
      if (socket.connected) {
        pingSentRef.current = Date.now();
        socket.emit(WS_EVENTS.PING);
      }
    };

    socket.on('connect', () => {
      setConnectionStatus('connected');
      setConnectionError(null);
      sendHeartbeat();
      socket.emit(WS_EVENTS.REQUEST_STATE_SYNC);
    });

    socket.on('disconnect', (reason) => {
      if (reason === 'io server disconnect' || reason === 'io client disconnect') {
        setConnectionStatus('disconnected');
      } else {
        setConnectionStatus('reconnecting');
      }
    });

    socket.io.on('reconnect_attempt', () => {
      setConnectionStatus('reconnecting');
    });

    socket.io.on('reconnect', () => {
      setConnectionStatus('connected');
      setConnectionError(null);
      socket.emit(WS_EVENTS.REQUEST_STATE_SYNC);
    });

    socket.io.on('reconnect_failed', () => {
      setConnectionStatus('disconnected');
      setConnectionError('Unable to reconnect to the live session.');
    });

    socket.on('connect_error', (err) => {
      setConnectionStatus('error');
      setConnectionError(err.message || 'WebSocket connection failed.');
    });

    socket.on(WS_EVENTS.PONG, () => {
      if (pingSentRef.current) {
        setLatencyMs(Date.now() - pingSentRef.current);
        pingSentRef.current = null;
      }
    });

    socket.on(WS_EVENTS.PRESENTATION_STATE_SYNC, (payload: PresentationStateSyncPayload) => {
      setStateSync(payload);
    });

    socket.on(WS_EVENTS.QUESTION_CHANGED, (payload: QuestionChangedPayload) => {
      setResponseSummary(null);
      setParticipantQuestionStatus(null);
      setResponseAck(null);
      setResponseError(null);
      setStateSync((prev) =>
        prev
          ? {
              ...prev,
              currentQuestionIndex: payload.currentQuestionIndex,
              totalQuestions: payload.totalQuestions,
              currentQuestion: payload.currentQuestion,
              timestamp: payload.timestamp,
            }
          : prev
      );
    });

    const handleLifecycle = (payload: SessionLifecyclePayload) => {
      setStateSync((prev) =>
        prev ? { ...prev, status: payload.status, timestamp: payload.timestamp } : prev
      );
    };

    socket.on(WS_EVENTS.SESSION_STARTED, handleLifecycle);
    socket.on(WS_EVENTS.SESSION_PAUSED, handleLifecycle);
    socket.on(WS_EVENTS.SESSION_RESUMED, handleLifecycle);
    socket.on(WS_EVENTS.SESSION_ENDED, (payload: SessionLifecyclePayload) => {
      handleLifecycle(payload);
      addNotification('Live session has ended.', 'info');
    });

    socket.on(WS_EVENTS.PARTICIPANT_CONNECTED, (payload: ParticipantPresencePayload) => {
      addNotification(`${payload.displayName} joined the session`, 'join');
      setStateSync((prev) =>
        prev ? { ...prev, connectedParticipants: payload.connectedParticipants } : prev
      );
    });

    socket.on(WS_EVENTS.PARTICIPANT_DISCONNECTED, (payload: ParticipantPresencePayload) => {
      addNotification(`${payload.displayName} disconnected`, 'leave');
      setStateSync((prev) =>
        prev ? { ...prev, connectedParticipants: payload.connectedParticipants } : prev
      );
    });

    socket.on(WS_EVENTS.PARTICIPANT_COUNT_UPDATED, (payload: ParticipantCountPayload) => {
      setStateSync((prev) =>
        prev ? { ...prev, connectedParticipants: payload.connectedParticipants } : prev
      );
    });

    socket.on(WS_EVENTS.EVENT_ERROR, (payload: { error?: string }) => {
      if (payload?.error) {
        setConnectionError(payload.error);
        addNotification(payload.error, 'error');
      }
    });

    socket.on(WS_EVENTS.RESPONSE_SUBMITTED, (payload: ResponseSubmittedEventPayload) => {
      setResponseSummary(payload.summary);
      addNotification(
        `New response received (${payload.totalResponses} total)`,
        'info'
      );
    });

    socket.on(WS_EVENTS.RESPONSE_COUNT_UPDATED, (payload: ResponseCountUpdatedPayload) => {
      setResponseSummary((prev) =>
        prev && prev.questionId === payload.questionId
          ? {
              ...prev,
              totalResponses: payload.totalResponses,
              uniqueRespondents: payload.uniqueRespondents,
              connectedParticipants: payload.connectedParticipants,
              participationPercentage: payload.participationPercentage,
              updatedAt: payload.timestamp,
            }
          : prev
      );
    });

    socket.on(WS_EVENTS.QUESTION_RESPONSE_STATUS, (payload: ParticipantQuestionStatus) => {
      setParticipantQuestionStatus(payload);
    });

    socket.on(WS_EVENTS.RESPONSE_ACK, (payload: ResponseAckPayload) => {
      setResponseAck(payload);
      setResponseError(null);
      if (payload.participantStatus) {
        setParticipantQuestionStatus(payload.participantStatus);
      }
    });

    socket.on(WS_EVENTS.RESPONSE_ERROR, (payload: { error?: string }) => {
      if (payload?.error) {
        setResponseError(payload.error);
      }
    });

    socket.on(WS_EVENTS.WORD_CLOUD_RESPONSE_RECEIVED, (_payload: WordCloudResponseReceivedPayload) => {
      // Summary is already updated via RESPONSE_SUBMITTED
    });

    socket.on(WS_EVENTS.QNA_QUESTION_RECEIVED, (_payload: QnAQuestionReceivedPayload) => {
      // Summary is already updated via RESPONSE_SUBMITTED
    });

    const handleResultsUpdate = (payload: ResultsUpdatedPayload) => {
      if (!payload?.summary) return;
      setResponseSummary((prev) => {
        if (
          prev &&
          prev.questionId === payload.questionId &&
          typeof prev.sequence === 'number' &&
          typeof payload.sequence === 'number' &&
          payload.sequence < prev.sequence
        ) {
          return prev; // Discard stale update
        }
        return payload.summary;
      });
    };

    socket.on(WS_EVENTS.RESULTS_UPDATED, handleResultsUpdate);
    socket.on(WS_EVENTS.CHART_DATA_UPDATED, handleResultsUpdate);
    socket.on(WS_EVENTS.RATING_RESULTS_UPDATED, handleResultsUpdate);
    socket.on(WS_EVENTS.WORD_CLOUD_UPDATED, handleResultsUpdate);

    socket.on(WS_EVENTS.QNA_UPVOTE_UPDATED, (payload: QnaUpvoteUpdatedPayload) => {
      setResponseSummary((prev) => {
        if (!prev || prev.questionId !== payload.questionId || !prev.qnaQuestions) {
          return prev;
        }
        return {
          ...prev,
          qnaQuestions: prev.qnaQuestions.map((q) =>
            q.id === payload.responseId ? { ...q, upvotesCount: payload.upvotesCount } : q
          ),
        };
      });
    });

    socket.on(WS_EVENTS.QNA_STATUS_UPDATED, (payload: QnaStatusUpdatedPayload) => {
      setResponseSummary((prev) => {
        if (!prev || prev.questionId !== payload.questionId || !prev.qnaQuestions) {
          return prev;
        }
        return {
          ...prev,
          qnaQuestions: prev.qnaQuestions.map((q) =>
            q.id === payload.responseId
              ? { ...q, isAnswered: payload.isAnswered, isHidden: payload.isHidden }
              : q
          ),
        };
      });
    });

    socket.on(WS_EVENTS.RESULTS_VISIBILITY_UPDATED, (payload: ResultsVisibilityUpdatedPayload) => {
      setStateSync((prev) =>
        prev
          ? {
              ...prev,
              resultsVisible: payload.resultsVisible,
              revealAfterVote: payload.revealAfterVote,
            }
          : prev
      );
    });

    const heartbeatInterval = setInterval(sendHeartbeat, 20000);

    return () => {
      clearInterval(heartbeatInterval);
      socket.disconnect();
      socketRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authKey, enabled, addNotification]);

  const emitPresenterEvent = useCallback((event: string, payload?: Record<string, unknown>) => {
    if (socketRef.current?.connected) {
      socketRef.current.emit(event, payload || {});
    }
  }, []);

  const startPresentation = useCallback(
    () => emitPresenterEvent(WS_EVENTS.START_PRESENTATION),
    [emitPresenterEvent]
  );
  const pauseSession = useCallback(
    () => emitPresenterEvent(WS_EVENTS.PAUSE_SESSION),
    [emitPresenterEvent]
  );
  const resumeSession = useCallback(
    () => emitPresenterEvent(WS_EVENTS.RESUME_SESSION),
    [emitPresenterEvent]
  );
  const endSession = useCallback(
    () => emitPresenterEvent(WS_EVENTS.END_SESSION),
    [emitPresenterEvent]
  );
  const nextQuestion = useCallback(
    () => emitPresenterEvent(WS_EVENTS.NEXT_QUESTION),
    [emitPresenterEvent]
  );
  const previousQuestion = useCallback(
    () => emitPresenterEvent(WS_EVENTS.PREVIOUS_QUESTION),
    [emitPresenterEvent]
  );
  const goToQuestion = useCallback(
    (questionIndex: number) => emitPresenterEvent(WS_EVENTS.GO_TO_QUESTION, { questionIndex }),
    [emitPresenterEvent]
  );

  const submitResponse = useCallback((payload: ResponseSubmitPayload) => {
    setResponseError(null);
    if (socketRef.current?.connected) {
      socketRef.current.emit(WS_EVENTS.RESPONSE_SUBMIT, payload);
      return true;
    }
    return false;
  }, []);

  const clearResponseFeedback = useCallback(() => {
    setResponseAck(null);
    setResponseError(null);
  }, []);

  const setResultsVisibility = useCallback(
    (resultsVisible: boolean, revealAfterVote?: boolean) =>
      emitPresenterEvent(WS_EVENTS.SET_RESULTS_VISIBILITY, {
        resultsVisible,
        ...(typeof revealAfterVote === 'boolean' ? { revealAfterVote } : {}),
      }),
    [emitPresenterEvent]
  );

  const upvoteQna = useCallback((responseId: string) => {
    if (socketRef.current?.connected) {
      socketRef.current.emit(WS_EVENTS.QNA_UPVOTE, { responseId });
      return true;
    }
    return false;
  }, []);

  const moderateQna = useCallback(
    (responseId: string, update: { isAnswered?: boolean; isHidden?: boolean }) => {
      emitPresenterEvent(WS_EVENTS.QNA_MODERATE, { responseId, ...update });
    },
    [emitPresenterEvent]
  );

  return {
    connectionStatus,
    connectionError,
    stateSync,
    notifications,
    latencyMs,
    responseSummary,
    participantQuestionStatus,
    responseAck,
    responseError,
    startPresentation,
    pauseSession,
    resumeSession,
    endSession,
    nextQuestion,
    previousQuestion,
    goToQuestion,
    submitResponse,
    clearResponseFeedback,
    setResultsVisibility,
    upvoteQna,
    moderateQna,
  };
}
