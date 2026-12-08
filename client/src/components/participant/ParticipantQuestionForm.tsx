import React, { useState, useEffect } from 'react';
import {
  LiveQuestionPayload,
  ParticipantQuestionStatus,
  QuestionSettings,
  ResponseAckPayload,
  ResponseSubmitPayload,
} from '@pulsevote/shared';
import { Button } from '../ui/Button.js';
import { Check, CheckCircle2, AlertCircle, Circle, Star, Send } from 'lucide-react';

interface ParticipantQuestionFormProps {
  sessionId: string;
  participantToken: string;
  question: LiveQuestionPayload;
  connectionStatus: string;
  participantStatus: ParticipantQuestionStatus | null;
  responseAck: ResponseAckPayload | null;
  responseError: string | null;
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
  onSubmitSocket,
  onClearFeedback,
}: ParticipantQuestionFormProps) {
  const settings = (question.settings || {}) as QuestionSettings;

  const [selectedOptions, setSelectedOptions] = useState<string[]>([]);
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

  const canSubmitMore = effectiveStatus ? effectiveStatus.canSubmitMore : true;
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
      {/* Validation Error */}
      {localError && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-rose-950/80 border border-rose-800/80 text-rose-300 text-xs flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{localError}</span>
        </div>
      )}

      {/* Submission Confirmation */}
      {(localAckMessage || (effectiveStatus?.hasSubmitted && !canSubmitMore)) && (
        <div
          role="status"
          className="p-3 rounded-xl bg-emerald-950/70 border border-emerald-800/70 text-emerald-300 text-xs flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              {localAckMessage || 'Your response has been recorded.'}
            </span>
          </div>
          {maxAllowed > 1 && (
            <span className="font-mono text-[11px] text-emerald-400 shrink-0">
              {submittedCount}/{maxAllowed}
            </span>
          )}
        </div>
      )}

      {/* MULTIPLE_CHOICE & POLL */}
      {(question.type === 'MULTIPLE_CHOICE' || question.type === 'POLL') && (
        <div className="space-y-2">
          {allowMultiple && (
            <p className="text-[11px] text-slate-400">Select one or more options:</p>
          )}
          {question.options.map((opt) => {
            const isSelected = selectedOptions.includes(opt.id);
            return (
              <button
                key={opt.id}
                type="button"
                disabled={!canSubmitMore || submitting}
                onClick={() => toggleOption(opt.id)}
                className={`w-full p-3.5 rounded-xl border text-left text-sm flex items-center justify-between transition-all ${
                  isSelected
                    ? 'border-brand-500 bg-brand-950/60 text-white shadow-sm shadow-brand-500/10'
                    : 'border-slate-800 bg-slate-950/80 text-slate-200 hover:border-slate-700'
                } ${!canSubmitMore ? 'opacity-70 cursor-not-allowed' : ''}`}
              >
                <span>{opt.text}</span>
                {isSelected ? (
                  <Check className="w-4 h-4 text-brand-400 shrink-0" />
                ) : (
                  <Circle className="w-4 h-4 text-slate-600 shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      )}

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
                      ? 'border-brand-500 bg-brand-950/60 text-white'
                      : 'border-slate-800 bg-slate-950/80 text-slate-300 hover:border-slate-700'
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
                      ? 'border-brand-500 bg-brand-950/60 text-white'
                      : 'border-slate-800 bg-slate-950/80 text-slate-300 hover:border-slate-700'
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
                        ? 'border-amber-400 bg-amber-950/70 text-amber-300 scale-105'
                        : isHighlighted
                          ? 'border-amber-500/40 bg-amber-950/30 text-amber-300'
                          : 'border-slate-800 bg-slate-950/80 text-slate-300 hover:border-slate-700'
                    } ${!canSubmitMore ? 'opacity-70 cursor-not-allowed' : ''}`}
                  >
                    {maxRating <= 5 ? (
                      <Star
                        className={`w-4 h-4 ${
                          isHighlighted ? 'text-amber-400 fill-amber-400' : 'text-slate-500'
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
            <div className="flex items-center justify-between text-[11px] text-slate-500 px-1">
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
              className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-brand-500"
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
              className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-brand-500 resize-none"
            />
          )}

          <div className="flex items-center justify-between text-[11px] text-slate-500">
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
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={isAnonymous}
                onChange={(e) => setIsAnonymous(e.target.checked)}
                disabled={!canSubmitMore || submitting}
                className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-brand-500"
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
            : !canSubmitMore
              ? 'Response Submitted'
              : 'Submit Response'}
        </Button>

        {!canSubmitMore && (
          <p className="text-[11px] text-slate-500 text-center">
            No further submissions allowed for this question.
          </p>
        )}
      </div>
    </form>
  );
}
