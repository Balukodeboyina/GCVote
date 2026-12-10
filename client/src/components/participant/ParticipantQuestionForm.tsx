import React, { useState, useEffect } from 'react';
import {
  LiveQuestionPayload,
  ParticipantQuestionStatus,
  ParticipantQuizFeedback,
  QuestionSettings,
  QuizTimerState,
  ResponseAckPayload,
  ResponseSubmitPayload,
} from '@pulsevote/shared';
import { Button } from '../ui/Button.js';
import { Check, CheckCircle2, AlertCircle, Circle, Star, Send, Clock, Trophy, XCircle, GripVertical, ArrowUp, ArrowDown } from 'lucide-react';

interface ParticipantQuestionFormProps {
  sessionId: string;
  participantToken: string;
  question: LiveQuestionPayload;
  connectionStatus: string;
  participantStatus: ParticipantQuestionStatus | null;
  responseAck: ResponseAckPayload | null;
  responseError: string | null;
  quizTimer?: QuizTimerState | null;
  quizFeedback?: ParticipantQuizFeedback | null;
  closedCorrectOptionIds?: string[] | null;
  onSubmitSocket: (payload: ResponseSubmitPayload) => boolean;
  onClearFeedback: () => void;
}

export function ParticipantQuestionForm({
  sessionId,
  participantToken,
  question,
  connectionStatus,
  participantStatus,
  responseAck,
  responseError,
  quizTimer,
  quizFeedback,
  closedCorrectOptionIds,
  onSubmitSocket,
  onClearFeedback,
}: ParticipantQuestionFormProps) {
  const settings = (question.settings || {}) as QuestionSettings;

  const [selectedOptions, setSelectedOptions] = useState<string[]>([]);
  const [rankedOrder, setRankedOrder] = useState<string[]>(() =>
    question.type === 'RANKING' ? question.options.map((o) => o.id) : []
  );
  const [draggedRankIndex, setDraggedRankIndex] = useState<number | null>(null);
  const [gridPoint, setGridPoint] = useState<{ x: number; y: number } | null>(null);
  const [allocations, setAllocations] = useState<Record<string, number>>(() => {
    if (question.type !== 'POINTS_100') return {};
    const init: Record<string, number> = {};
    question.options.forEach((o) => {
      init[o.id] = 0;
    });
    return init;
  });
  const [booleanChoice, setBooleanChoice] = useState<boolean | null>(null);
  const [ratingValue, setRatingValue] = useState<number | null>(null);
  const [textInput, setTextInput] = useState('');
  const [isAnonymous, setIsAnonymous] = useState<boolean>(settings.allowAnonymous ?? true);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localStatus, setLocalStatus] = useState<ParticipantQuestionStatus | null>(null);
  const [localAckMessage, setLocalAckMessage] = useState<string | null>(null);

  // Reset form state when question changes
  useEffect(() => {
    setSelectedOptions([]);
    setRankedOrder(question.type === 'RANKING' ? question.options.map((o) => o.id) : []);
    setDraggedRankIndex(null);
    setGridPoint(null);
    if (question.type === 'POINTS_100') {
      const init: Record<string, number> = {};
      question.options.forEach((o) => {
        init[o.id] = 0;
      });
      setAllocations(init);
    } else {
      setAllocations({});
    }
    setBooleanChoice(null);
    setRatingValue(null);
    setTextInput('');
    setIsAnonymous(settings.allowAnonymous ?? true);
    setSubmitting(false);
    setLocalError(null);
    setLocalAckMessage(null);
    setLocalStatus(null);
    onClearFeedback();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question.id]);

  // Fetch initial participant status for this question on mount/question change
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/sessions/${sessionId}/questions/${question.id}/my-status`, {
      headers: { 'x-participant-token': participantToken },
    })
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.status) {
          setLocalStatus(data.status);
        }
      })
      .catch(() => {
        // ignore network error on status prefetch
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId, question.id, participantToken]);

  // Sync socket ack / error
  useEffect(() => {
    if (responseAck && responseAck.questionId === question.id) {
      setSubmitting(false);
      setLocalAckMessage(responseAck.message);
      setLocalError(null);
      if (responseAck.participantStatus) {
        setLocalStatus(responseAck.participantStatus);
      }
      if (question.type === 'WORD_CLOUD' || question.type === 'Q_AND_A') {
        setTextInput('');
      }
    }
  }, [responseAck, question.id, question.type]);

  useEffect(() => {
    if (responseError) {
      setSubmitting(false);
      setLocalError(responseError);
    }
  }, [responseError]);

  const effectiveStatus =
    participantStatus && participantStatus.questionId === question.id
      ? participantStatus
      : localStatus;

  const isTimerExpired = Boolean(
    quizTimer &&
      quizTimer.questionId === question.id &&
      (quizTimer.isClosed || (quizTimer.remainingSeconds !== null && quizTimer.remainingSeconds <= 0))
  );
  const canSubmitMore = (effectiveStatus ? effectiveStatus.canSubmitMore : true) && !isTimerExpired;
  const effectiveQuizFeedback =
    quizFeedback && quizFeedback.questionId === question.id
      ? quizFeedback
      : effectiveStatus?.quizFeedback ?? null;
  const revealedCorrectIds =
    effectiveQuizFeedback?.correctOptionIds || closedCorrectOptionIds || [];
  const submittedCount = effectiveStatus?.submittedCount ?? 0;
  const maxAllowed = effectiveStatus?.maxAllowed ?? 1;

  const allowMultiple = Boolean(settings.allowMultiple);
  const minRating = typeof settings.minValue === 'number' ? settings.minValue : 1;
  const maxRating =
    typeof settings.maxValue === 'number'
      ? settings.maxValue
      : typeof settings.scaleMax === 'number'
        ? settings.scaleMax
        : 5;

  const maxChars =
    question.type === 'WORD_CLOUD'
      ? settings.maxChars ?? 50
      : question.type === 'Q_AND_A'
        ? settings.maxChars ?? 500
        : settings.maxChars ?? 250;

  const toggleOption = (optionId: string) => {
    if (!canSubmitMore || submitting) return;
    setLocalError(null);
    if (allowMultiple) {
      setSelectedOptions((prev) =>
        prev.includes(optionId) ? prev.filter((id) => id !== optionId) : [...prev, optionId]
      );
    } else {
      setSelectedOptions([optionId]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !canSubmitMore) return;

    setLocalError(null);
    setLocalAckMessage(null);

    const payload: ResponseSubmitPayload = {
      sessionId,
      questionId: question.id,
    };

    if (question.type === 'MULTIPLE_CHOICE' || question.type === 'POLL') {
      if (selectedOptions.length === 0) {
        setLocalError('Please select an option before submitting.');
        return;
      }
      payload.optionIds = selectedOptions;
    } else if (question.type === 'TRUE_FALSE') {
      if (question.options.length > 0) {
        if (selectedOptions.length !== 1) {
          setLocalError('Please select True or False.');
          return;
        }
        payload.optionIds = selectedOptions;
      } else {
        if (booleanChoice === null) {
          setLocalError('Please select True or False.');
          return;
        }
        payload.booleanValue = booleanChoice;
      }
    } else if (question.type === 'RANKING') {
      if (rankedOrder.length < 2) {
        setLocalError('At least 2 options are required to submit a ranking.');
        return;
      }
      payload.rankedOptionIds = rankedOrder;
    } else if (question.type === 'GRID_2X2') {
      if (!gridPoint) {
        setLocalError('Please tap a position or quadrant on the 2x2 grid.');
        return;
      }
      payload.gridPoint = gridPoint;
    } else if (question.type === 'POINTS_100') {
      const total = question.options.reduce((sum, o) => sum + (allocations[o.id] ?? 0), 0);
      if (total !== 100) {
        setLocalError(`Please allocate exactly 100 points (currently ${total}).`);
        return;
      }
      payload.allocations = allocations;
    } else if (question.type === 'RATING') {
      if (ratingValue === null) {
        setLocalError('Please choose a rating.');
        return;
      }
      payload.ratingValue = ratingValue;
    } else if (
      question.type === 'OPEN_TEXT' ||
      question.type === 'WORD_CLOUD' ||
      question.type === 'Q_AND_A'
    ) {
      const trimmed = textInput.trim();
      if (!trimmed) {
        setLocalError('Please enter a response before submitting.');
        return;
      }
      if (trimmed.length > maxChars) {
        setLocalError(`Response must not exceed ${maxChars} characters.`);
        return;
      }
      payload.textResponse = trimmed;
      if (question.type === 'Q_AND_A') {
        payload.isAnonymous = settings.allowAnonymous === false ? false : isAnonymous;
      }
    }

    setSubmitting(true);

    // Prefer WebSocket when connected; fallback to HTTP POST for connection resilience
    if (connectionStatus === 'connected' && onSubmitSocket(payload)) {
      return;
    }

    try {
      const res = await fetch(`/api/sessions/${sessionId}/responses`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-participant-token': participantToken,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setLocalError(data.error || 'Failed to submit response.');
        return;
      }
      setLocalAckMessage(data.message || 'Response submitted successfully.');
      if (data.participantStatus) {
        setLocalStatus(data.participantStatus);
      }
      if (question.type === 'WORD_CLOUD' || question.type === 'Q_AND_A') {
        setTextInput('');
      }
    } catch {
      setLocalError('Network error while submitting response. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Quiz Countdown Timer Banner */}
      {quizTimer && quizTimer.questionId === question.id && (quizTimer.timeLimitSeconds || quizTimer.isClosed) && (
        <div
          data-testid="participant-quiz-timer"
          className={`px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center justify-between ${
            isTimerExpired
              ? 'bg-[#FFF1E5] border-[#F7D7BE] text-[#B93829]'
              : (quizTimer.remainingSeconds ?? 99) <= 5
                ? 'bg-[#FFF7DC] border-[#F2E2A9] text-[#7F5A12]'
                : 'bg-[#EAF3FF] border-[#CFE1FA] text-[#28568C]'
          }`}
        >
          <span className="flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            {isTimerExpired ? 'Time is up — submissions closed' : 'Time remaining'}
          </span>
          {!isTimerExpired && quizTimer.remainingSeconds !== null && (
            <span className="font-mono text-sm">{quizTimer.remainingSeconds}s</span>
          )}
        </div>
      )}

      {/* Quiz Answer Feedback */}
      {effectiveQuizFeedback && (
        <div
          data-testid="participant-quiz-feedback"
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            effectiveQuizFeedback.isCorrect
              ? 'bg-[#E8F6F0] border-[#CBEAD9] text-[#1D6B4F]'
              : 'bg-[#FFF1E5] border-[#F7D7BE] text-[#B93829]'
          }`}
        >
          <div className="flex items-center gap-2 font-semibold">
            {effectiveQuizFeedback.isCorrect ? (
              <CheckCircle2 className="w-4 h-4 text-[#1F9D76] shrink-0" />
            ) : (
              <XCircle className="w-4 h-4 text-[#D94E67] shrink-0" />
            )}
            <span>
              {effectiveQuizFeedback.isCorrect
                ? `Correct! +${effectiveQuizFeedback.pointsAwarded} pts`
                : 'Incorrect answer (+0 pts)'}
            </span>
          </div>
          <span className="inline-flex items-center gap-1 font-mono font-bold shrink-0">
            <Trophy className="w-3.5 h-3.5" />
            {effectiveQuizFeedback.totalScore} pts
          </span>
        </div>
      )}

      {/* Validation Error */}
      {localError && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-[#FFF1E5] border border-[#F7D7BE] text-[#B93829] text-xs flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 text-[#D94E67] shrink-0" />
          <span>{localError}</span>
        </div>
      )}

      {/* Submission Confirmation */}
      {(localAckMessage || (effectiveStatus?.hasSubmitted && !canSubmitMore)) && (
        <div
          role="status"
          className="p-3 rounded-xl bg-[#E8F6F0] border border-[#CBEAD9] text-[#1D6B4F] text-xs flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#1F9D76] shrink-0" />
            <span>
              {localAckMessage || 'Your response has been recorded.'}
            </span>
          </div>
          {maxAllowed > 1 && (
            <span className="font-mono text-[11px] text-[#1D6B4F] shrink-0">
              {submittedCount}/{maxAllowed}
            </span>
          )}
        </div>
      )}

      {/* MULTIPLE_CHOICE & POLL */}
      {(question.type === 'MULTIPLE_CHOICE' || question.type === 'POLL') && (
        <div className="space-y-2">
          {allowMultiple && (
            <p className="text-[11px] text-[#6E6D85]">Select one or more options:</p>
          )}
          {question.options.map((opt) => {
            const isSelected = selectedOptions.includes(opt.id);
            const isRevealedCorrect = revealedCorrectIds.includes(opt.id);
            return (
              <button
                key={opt.id}
                type="button"
                disabled={!canSubmitMore || submitting}
                onClick={() => toggleOption(opt.id)}
                className={`w-full p-3.5 rounded-xl border text-left text-sm flex items-center justify-between transition-all ${
                  isRevealedCorrect
                    ? 'border-[#1F9D76] bg-[#E8F6F0] text-[#1D6B4F] font-semibold'
                    : isSelected
                      ? 'border-[#5746F5] bg-[#EAF3FF]/70 text-[#34334B] font-medium shadow-xs'
                      : 'border-[#E6E6F0] bg-white text-[#34334B] hover:border-[#CFCFE0]'
                } ${!canSubmitMore ? 'opacity-80 cursor-not-allowed' : ''}`}
              >
                <span>{opt.text}</span>
                {isRevealedCorrect ? (
                  <CheckCircle2 className="w-4 h-4 text-[#1F9D76] shrink-0" />
                ) : isSelected ? (
                  <Check className="w-4 h-4 text-[#5746F5] shrink-0" />
                ) : (
                  <Circle className="w-4 h-4 text-[#9B9AB0] shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* RANKING */}
      {question.type === 'RANKING' && (
        <div className="space-y-2" data-testid="participant-ranking-list">
          <p className="text-[11px] text-[#6E6D85]">
            Drag items or use the arrows to arrange from 1st (top) to last:
          </p>
          {rankedOrder.map((optId, idx) => {
            const opt = question.options.find((o) => o.id === optId);
            if (!opt) return null;
            return (
              <div
                key={opt.id}
                draggable={canSubmitMore && !submitting}
                onDragStart={() => setDraggedRankIndex(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (draggedRankIndex === null || draggedRankIndex === idx || !canSubmitMore) return;
                  setRankedOrder((prev) => {
                    const next = [...prev];
                    const [moved] = next.splice(draggedRankIndex, 1);
                    next.splice(idx, 0, moved);
                    return next;
                  });
                  setDraggedRankIndex(null);
                }}
                onDragEnd={() => setDraggedRankIndex(null)}
                className={`p-3 rounded-xl border bg-white flex items-center justify-between gap-2 transition-all touch-manipulation ${
                  draggedRankIndex === idx
                    ? 'border-[#5746F5] bg-[#EAF3FF]/60 shadow-sm'
                    : 'border-[#E6E6F0] hover:border-[#CFCFE0]'
                } ${!canSubmitMore ? 'opacity-75' : 'cursor-grab active:cursor-grabbing'}`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <GripVertical className="w-4 h-4 text-[#9B9AB0] shrink-0" />
                  <span className="w-6 h-6 rounded-lg bg-[#F1EDFF] text-[#5746F5] font-mono font-bold text-xs flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <span className="text-sm font-medium text-[#34334B] truncate">{opt.text}</span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label={`Move ${opt.text} up`}
                    disabled={!canSubmitMore || submitting || idx === 0}
                    onClick={() =>
                      setRankedOrder((prev) => {
                        if (idx === 0) return prev;
                        const next = [...prev];
                        [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                        return next;
                      })
                    }
                    className="p-1.5 rounded-lg border border-[#E6E6F0] bg-[#FAFAFD] text-[#34334B] hover:border-[#5746F5] disabled:opacity-35"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${opt.text} down`}
                    disabled={!canSubmitMore || submitting || idx === rankedOrder.length - 1}
                    onClick={() =>
                      setRankedOrder((prev) => {
                        if (idx >= prev.length - 1) return prev;
                        const next = [...prev];
                        [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
                        return next;
                      })
                    }
                    className="p-1.5 rounded-lg border border-[#E6E6F0] bg-[#FAFAFD] text-[#34334B] hover:border-[#5746F5] disabled:opacity-35"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* GRID_2X2 */}
      {question.type === 'GRID_2X2' && (
        <div className="space-y-3" data-testid="participant-grid-2x2">
          <div className="text-center text-[11px] font-semibold text-[#5746F5]">
            {settings.yHighLabel || 'High'} ({settings.yAxisLabel || 'Vertical Axis'})
          </div>
          <div
            role="button"
            tabIndex={0}
            aria-label="2x2 Grid Placement Area"
            onClick={(e) => {
              if (!canSubmitMore || submitting) return;
              const rect = e.currentTarget.getBoundingClientRect();
              if (rect.width <= 0 || rect.height <= 0) return;
              const x = Math.round(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)));
              const y = Math.round(Math.max(0, Math.min(100, (1 - (e.clientY - rect.top) / rect.height) * 100)));
              setLocalError(null);
              setGridPoint({ x, y });
            }}
            className="relative w-full max-w-xs mx-auto aspect-square rounded-xl border-2 border-[#E6E6F0] bg-[#FAFAFD] overflow-hidden cursor-crosshair touch-manipulation"
          >
            <div className="absolute inset-0 grid grid-cols-2 grid-rows-2 pointer-events-none">
              <div className="border-r border-b border-[#E6E6F0] bg-[#EAF3FF]/35 flex items-center justify-center text-[10px] font-medium text-[#28568C]">
                Top-Left
              </div>
              <div className="border-b border-[#E6E6F0] bg-[#E8F6F0]/35 flex items-center justify-center text-[10px] font-medium text-[#1D6B4F]">
                Top-Right
              </div>
              <div className="border-r border-[#E6E6F0] bg-[#FFF1E5]/35 flex items-center justify-center text-[10px] font-medium text-[#9A4B16]">
                Bottom-Left
              </div>
              <div className="bg-[#FFF7DC]/35 flex items-center justify-center text-[10px] font-medium text-[#7F5A12]">
                Bottom-Right
              </div>
            </div>
            {gridPoint && (
              <div
                data-testid="grid-2x2-marker"
                className="absolute w-4 h-4 -ml-2 -mb-2 rounded-full bg-[#5746F5] border-2 border-white shadow-md pointer-events-none"
                style={{ left: `${gridPoint.x}%`, bottom: `${gridPoint.y}%` }}
              />
            )}
          </div>
          <div className="flex justify-between text-[11px] text-[#6E6D85] max-w-xs mx-auto">
            <span>{settings.xLowLabel || 'Low'}</span>
            <span className="font-semibold text-[#34334B]">{settings.xAxisLabel || 'Horizontal Axis'}</span>
            <span>{settings.xHighLabel || 'High'}</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 max-w-xs mx-auto">
            {[
              { label: 'Top-Left', x: 25, y: 75 },
              { label: 'Top-Right', x: 75, y: 75 },
              { label: 'Bottom-Left', x: 25, y: 25 },
              { label: 'Bottom-Right', x: 75, y: 25 },
            ].map((q) => (
              <button
                key={q.label}
                type="button"
                disabled={!canSubmitMore || submitting}
                onClick={() => {
                  setLocalError(null);
                  setGridPoint({ x: q.x, y: q.y });
                }}
                className="px-2.5 py-1.5 rounded-lg border border-[#E6E6F0] bg-white hover:border-[#5746F5] text-[11px] font-medium text-[#34334B]"
              >
                {q.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* POINTS_100 */}
      {question.type === 'POINTS_100' && (() => {
        const allocatedTotal = question.options.reduce((s, o) => s + (allocations[o.id] ?? 0), 0);
        const remaining = 100 - allocatedTotal;
        const setOptPoints = (optId: string, rawVal: number) => {
          if (!canSubmitMore || submitting) return;
          const clamped = Math.max(0, Math.min(100, Math.round(Number.isNaN(rawVal) ? 0 : rawVal)));
          setLocalError(null);
          setAllocations((prev) => ({ ...prev, [optId]: clamped }));
        };
        return (
          <div className="space-y-3" data-testid="participant-points-100">
            <div
              className={`px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center justify-between ${
                allocatedTotal === 100
                  ? 'bg-[#E8F6F0] border-[#CBEAD9] text-[#1D6B4F]'
                  : allocatedTotal > 100
                    ? 'bg-[#FFF1E5] border-[#F7D7BE] text-[#B93829]'
                    : 'bg-[#EAF3FF] border-[#CFE1FA] text-[#28568C]'
              }`}
            >
              <span>Total Allocated: {allocatedTotal} / 100 pts</span>
              <span className="font-mono">
                {remaining >= 0 ? `${remaining} remaining` : `${Math.abs(remaining)} over`}
              </span>
            </div>

            <div className="space-y-2.5">
              {question.options.map((opt) => {
                const val = allocations[opt.id] ?? 0;
                return (
                  <div
                    key={opt.id}
                    className="p-3 rounded-xl border border-[#E6E6F0] bg-white space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-[#34334B] truncate">{opt.text}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          aria-label={`Decrease ${opt.text}`}
                          disabled={!canSubmitMore || submitting || val <= 0}
                          onClick={() => setOptPoints(opt.id, val - 10)}
                          className="w-7 h-7 rounded-lg border border-[#E6E6F0] bg-[#FAFAFD] text-xs font-bold text-[#34334B] disabled:opacity-40"
                        >
                          -
                        </button>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          aria-label={`${opt.text} points`}
                          disabled={!canSubmitMore || submitting}
                          value={val}
                          onChange={(e) => setOptPoints(opt.id, parseInt(e.target.value, 10))}
                          className="w-14 px-2 py-1 rounded-lg border border-[#E6E6F0] text-center font-mono text-xs text-[#34334B]"
                        />
                        <button
                          type="button"
                          aria-label={`Increase ${opt.text}`}
                          disabled={!canSubmitMore || submitting || val >= 100}
                          onClick={() => setOptPoints(opt.id, val + 10)}
                          className="w-7 h-7 rounded-lg border border-[#E6E6F0] bg-[#FAFAFD] text-xs font-bold text-[#34334B] disabled:opacity-40"
                        >
                          +
                        </button>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      disabled={!canSubmitMore || submitting}
                      value={val}
                      onChange={(e) => setOptPoints(opt.id, parseInt(e.target.value, 10))}
                      className="w-full accent-[#5746F5]"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* TRUE_FALSE */}
      {question.type === 'TRUE_FALSE' && (
        <div className="grid grid-cols-2 gap-3">
          {question.options.length > 0 ? (
            question.options.map((opt) => {
              const isSelected = selectedOptions.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={!canSubmitMore || submitting}
                  onClick={() => toggleOption(opt.id)}
                  className={`p-4 rounded-xl border text-sm font-semibold flex items-center justify-center gap-2 transition-all ${
                    isSelected
                      ? 'border-[#5746F5] bg-[#EAF3FF] text-[#5746F5]'
                      : 'border-[#E6E6F0] bg-white text-[#34334B] hover:border-[#CFCFE0]'
                  } ${!canSubmitMore ? 'opacity-70 cursor-not-allowed' : ''}`}
                >
                  {opt.text}
                </button>
              );
            })
          ) : (
            [true, false].map((val) => {
              const isSelected = booleanChoice === val;
              return (
                <button
                  key={String(val)}
                  type="button"
                  disabled={!canSubmitMore || submitting}
                  onClick={() => {
                    setLocalError(null);
                    setBooleanChoice(val);
                  }}
                  className={`p-4 rounded-xl border text-sm font-semibold flex items-center justify-center gap-2 transition-all ${
                    isSelected
                      ? 'border-[#5746F5] bg-[#EAF3FF] text-[#5746F5]'
                      : 'border-[#E6E6F0] bg-white text-[#34334B] hover:border-[#CFCFE0]'
                  } ${!canSubmitMore ? 'opacity-70 cursor-not-allowed' : ''}`}
                >
                  {val ? 'True' : 'False'}
                </button>
              );
            })
          )}
        </div>
      )}

      {/* RATING */}
      {question.type === 'RATING' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-center gap-2">
            {Array.from({ length: maxRating - minRating + 1 }, (_, i) => minRating + i).map(
              (val) => {
                const isSelected = ratingValue === val;
                const isHighlighted = ratingValue !== null && val <= ratingValue;
                return (
                  <button
                    key={val}
                    type="button"
                    disabled={!canSubmitMore || submitting}
                    onClick={() => {
                      setLocalError(null);
                      setRatingValue(val);
                    }}
                    aria-label={`Rate ${val}`}
                    className={`w-11 h-11 rounded-xl border font-bold text-sm flex flex-col items-center justify-center transition-all ${
                      isSelected
                        ? 'border-[#C98A1C] bg-[#FFF7DC] text-[#7F5A12] scale-105'
                        : isHighlighted
                          ? 'border-[#F2E2A9] bg-[#FFF7DC]/60 text-[#C98A1C]'
                          : 'border-[#E6E6F0] bg-white text-[#34334B] hover:border-[#CFCFE0]'
                    } ${!canSubmitMore ? 'opacity-70 cursor-not-allowed' : ''}`}
                  >
                    {maxRating <= 5 ? (
                      <Star
                        className={`w-4 h-4 ${
                          isHighlighted ? 'text-[#C98A1C] fill-[#C98A1C]' : 'text-[#9B9AB0]'
                        }`}
                      />
                    ) : null}
                    <span className={maxRating <= 5 ? 'text-[10px]' : 'text-sm'}>{val}</span>
                  </button>
                );
              }
            )}
          </div>
          {(settings.lowLabel || settings.highLabel) && (
            <div className="flex items-center justify-between text-[11px] text-[#6E6D85] px-1">
              <span>{settings.lowLabel || 'Low'}</span>
              <span>{settings.highLabel || 'High'}</span>
            </div>
          )}
        </div>
      )}

      {/* OPEN_TEXT, WORD_CLOUD, Q_AND_A */}
      {(question.type === 'OPEN_TEXT' ||
        question.type === 'WORD_CLOUD' ||
        question.type === 'Q_AND_A') && (
        <div className="space-y-2">
          {question.type === 'WORD_CLOUD' ? (
            <input
              type="text"
              value={textInput}
              onChange={(e) => {
                setLocalError(null);
                setTextInput(e.target.value);
              }}
              maxLength={maxChars}
              disabled={!canSubmitMore || submitting}
              placeholder="Enter a word or short phrase..."
              className="w-full px-4 py-3 rounded-xl bg-white border border-[#E6E6F0] text-sm text-[#34334B] placeholder-[#9B9AB0] focus:outline-none focus:border-[#5746F5] focus:ring-2 focus:ring-[#5746F5]/15"
            />
          ) : (
            <textarea
              rows={3}
              value={textInput}
              onChange={(e) => {
                setLocalError(null);
                setTextInput(e.target.value);
              }}
              maxLength={maxChars}
              disabled={!canSubmitMore || submitting}
              placeholder={
                question.type === 'Q_AND_A'
                  ? 'Ask a question for the presenter...'
                  : settings.placeholder || 'Share your thoughts...'
              }
              className="w-full px-4 py-3 rounded-xl bg-white border border-[#E6E6F0] text-sm text-[#34334B] placeholder-[#9B9AB0] focus:outline-none focus:border-[#5746F5] focus:ring-2 focus:ring-[#5746F5]/15 resize-none"
            />
          )}

          <div className="flex items-center justify-between text-[11px] text-[#6E6D85]">
            <span>
              {question.type === 'WORD_CLOUD' && maxAllowed > 1
                ? `${Math.max(0, maxAllowed - submittedCount)} entries remaining`
                : question.type === 'Q_AND_A' && maxAllowed > 1
                  ? `${submittedCount}/${maxAllowed} questions submitted`
                  : ''}
            </span>
            <span>
              {textInput.length}/{maxChars}
            </span>
          </div>

          {question.type === 'Q_AND_A' && settings.allowAnonymous !== false && (
            <label className="flex items-center gap-2 text-xs text-[#34334B] cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={isAnonymous}
                onChange={(e) => setIsAnonymous(e.target.checked)}
                disabled={!canSubmitMore || submitting}
                className="w-4 h-4 rounded border-[#CFCFE0] text-[#5746F5]"
              />
              <span>Submit anonymously</span>
            </label>
          )}
        </div>
      )}

      {/* Submit Button & Allowance Info */}
      <div className="pt-1 space-y-2">
        <Button
          type="submit"
          variant="primary"
          size="lg"
          disabled={!canSubmitMore || submitting}
          className="w-full gap-2 text-sm font-semibold"
        >
          <Send className="w-4 h-4" />
          {submitting
            ? 'Submitting...'
            : isTimerExpired && !effectiveStatus?.hasSubmitted
              ? 'Time Expired'
              : !canSubmitMore
                ? 'Response Submitted'
                : 'Submit Response'}
        </Button>

        {!canSubmitMore && (
          <p className="text-[11px] text-[#6E6D85] text-center">
            No further submissions allowed for this question.
          </p>
        )}
      </div>
    </form>
  );
}
