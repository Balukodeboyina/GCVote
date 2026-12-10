import { EditorQuestion, EditorOption } from './types.js';
import { Button } from '../ui/Button.js';
import {
  Plus,
  Trash2,
  CheckCircle,
  Circle,
  Eye,
  Edit3,
  Star,
  Send,
  ThumbsUp,
  Cloud,
  FileText,
  Image as ImageIcon,
} from 'lucide-react';
import { formatQuestionTypeLabel, getQuestionTypeIcon } from './SlideList.js';

interface SlideCanvasProps {
  question: EditorQuestion | null;
  mode: 'editor' | 'preview';
  onModeChange: (mode: 'editor' | 'preview') => void;
  onUpdateQuestionText: (text: string) => void;
  onUpdateOption: (index: number, text: string) => void;
  onToggleCorrect: (index: number) => void;
  onAddOption: () => void;
  onRemoveOption: (index: number) => void;
}

export function SlideCanvas({
  question,
  mode,
  onModeChange,
  onUpdateQuestionText,
  onUpdateOption,
  onToggleCorrect,
  onAddOption,
  onRemoveOption,
}: SlideCanvasProps) {
  if (!question) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-[#6E6D85]">
        <p className="text-sm">Select a slide from the left or create a new one to begin editing.</p>
      </div>
    );
  }

  const isSelectableType =
    question.type === 'MULTIPLE_CHOICE' ||
    question.type === 'POLL' ||
    question.type === 'TRUE_FALSE' ||
    question.type === 'RANKING' ||
    question.type === 'POINTS_100';

  return (
    <div className="flex-1 flex flex-col h-full bg-[#FAFAFD] overflow-y-auto">
      {/* Canvas Header Controls */}
      <div className="px-6 py-3 border-b border-[#E6E6F0] flex items-center justify-between bg-white">
        <div className="flex items-center gap-2">
          <span className="text-[#5746F5]">{getQuestionTypeIcon(question.type, 'w-4 h-4')}</span>
          <span className="text-xs font-semibold text-[#34334B]">
            Slide {question.position + 1}: {formatQuestionTypeLabel(question.type)}
          </span>
        </div>

        {/* Editor vs Preview Mode Switcher */}
        <div className="flex rounded-xl bg-[#FAFAFD] p-1 border border-[#E6E6F0]">
          <button
            type="button"
            onClick={() => onModeChange('editor')}
            className={`px-3 py-1 text-xs font-medium rounded-lg transition-all flex items-center gap-1.5 ${
              mode === 'editor'
                ? 'bg-[#5746F5] text-white shadow-sm'
                : 'text-[#6E6D85] hover:text-[#34334B]'
            }`}
          >
            <Edit3 className="w-3.5 h-3.5" />
            Editor
          </button>
          <button
            type="button"
            onClick={() => onModeChange('preview')}
            className={`px-3 py-1 text-xs font-medium rounded-lg transition-all flex items-center gap-1.5 ${
              mode === 'preview'
                ? 'bg-[#5746F5] text-white shadow-sm'
                : 'text-[#6E6D85] hover:text-[#34334B]'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            Participant Preview
          </button>
        </div>
      </div>

      {/* Canvas Main Body */}
      <div className="flex-1 p-6 flex flex-col items-center justify-start max-w-4xl mx-auto w-full">
        {mode === 'editor' ? (
          /* ==================== EDITOR MODE ==================== */
          <div className="w-full space-y-6 animate-fadeIn">
            {/* Question Textarea */}
            <div className="rounded-2xl border border-[#E6E6F0] bg-white p-6 shadow-soft focus-within:border-[#5746F5] transition-all">
              <label className="block text-xs font-semibold text-[#6E6D85] uppercase tracking-wider mb-2">
                Question Prompt
              </label>
              <textarea
                rows={2}
                value={question.questionText}
                onChange={(e) => onUpdateQuestionText(e.target.value)}
                placeholder="Type your question or prompt here..."
                className="w-full bg-transparent text-xl sm:text-2xl font-bold text-[#34334B] placeholder-[#9B9AB0] focus:outline-none resize-none leading-snug"
              />
            </div>

            {/* Options Editor for Selectable Types */}
            {isSelectableType && (
              <div className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#6E6D85]">
                    Options ({question.options.length})
                  </h4>
                  {question.type !== 'TRUE_FALSE' && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={onAddOption}
                      className="text-xs gap-1 py-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Option
                    </Button>
                  )}
                </div>

                <div className="space-y-2.5">
                  {question.options.map((option: EditorOption, index: number) => {
                    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
                    const letter = letters[index] || `${index + 1}`;
                    return (
                      <div
                        key={index}
                        className={`flex items-center gap-3 p-3 rounded-xl border transition-all ${
                          option.isCorrect
                            ? 'border-[#CBEAD9] bg-[#E8F6F0]/60'
                            : 'border-[#E6E6F0] bg-white focus-within:border-[#5746F5]'
                        }`}
                      >
                        <span className="w-7 h-7 rounded-lg bg-[#EAF3FF] text-[#28568C] font-bold text-xs flex items-center justify-center shrink-0">
                          {letter}
                        </span>

                        <input
                          type="text"
                          value={option.text}
                          onChange={(e) => onUpdateOption(index, e.target.value)}
                          placeholder={`Option ${letter}`}
                          className="flex-1 bg-transparent text-sm text-[#34334B] placeholder-[#9B9AB0] focus:outline-none"
                        />

                        {/* Correct Answer Toggle (Quiz-capable types only) */}
                        {(question.type === 'MULTIPLE_CHOICE' || question.type === 'TRUE_FALSE') && (
                          <button
                            type="button"
                            onClick={() => onToggleCorrect(index)}
                            className={`p-1.5 rounded-lg transition-colors flex items-center gap-1 text-xs ${
                              option.isCorrect
                                ? 'text-[#1D6B4F] bg-[#E8F6F0] font-semibold'
                                : 'text-[#6E6D85] hover:text-[#34334B]'
                            }`}
                            title="Mark as correct answer"
                          >
                            {option.isCorrect ? (
                              <>
                                <CheckCircle className="w-4 h-4 text-[#1F9D76]" />
                                <span className="hidden sm:inline">Correct</span>
                              </>
                            ) : (
                              <Circle className="w-4 h-4" />
                            )}
                          </button>
                        )}

                        {/* Delete option (not allowed for True/False) */}
                        {question.type !== 'TRUE_FALSE' && question.options.length > 2 && (
                          <button
                            type="button"
                            onClick={() => onRemoveOption(index)}
                            className="p-1.5 text-[#6E6D85] hover:text-[#B93829] transition-colors"
                            title="Remove Option"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Type-Specific Interactive Previews in Editor */}
            {question.type === 'RATING' && (
              <div className="p-8 rounded-2xl border border-[#E6E6F0] bg-white shadow-soft text-center space-y-4">
                <div className="flex justify-center gap-3">
                  {Array.from({ length: question.settings.scaleMax || 5 }, (_, i) => (
                    <div
                      key={i}
                      className="w-12 h-12 rounded-xl border border-[#F2E2A9] bg-[#FFF7DC]/70 flex flex-col items-center justify-center text-[#C98A1C] font-bold"
                    >
                      <Star className="w-5 h-5 mb-0.5 fill-[#C98A1C]/20" />
                      <span className="text-xs text-[#34334B]">{i + 1}</span>
                    </div>
                  ))}
                </div>
                <div className="flex justify-between text-xs text-[#6E6D85] max-w-sm mx-auto px-2">
                  <span>{question.settings.lowLabel || 'Poor'}</span>
                  <span>{question.settings.highLabel || 'Excellent'}</span>
                </div>
              </div>
            )}

            {question.type === 'OPEN_TEXT' && (
              <div className="p-6 rounded-2xl border border-[#E6E6F0] bg-white shadow-soft space-y-3">
                <div className="p-4 rounded-xl bg-[#FAFAFD] border border-[#E6E6F0] text-[#6E6D85] text-sm">
                  {question.settings.placeholder || 'Participants will type their open responses here...'}
                </div>
                <div className="flex justify-between text-xs text-[#6E6D85]">
                  <span>Free-form text</span>
                  <span>Max {question.settings.maxChars || 250} characters</span>
                </div>
              </div>
            )}

            {question.type === 'WORD_CLOUD' && (
              <div className="p-10 rounded-2xl border border-[#E6E6F0] bg-white shadow-soft text-center space-y-4">
                <Cloud className="w-10 h-10 text-[#5746F5] mx-auto opacity-80" />
                <div className="flex flex-wrap items-center justify-center gap-2 max-w-md mx-auto">
                  <span className="px-3 py-1 rounded-full bg-[#F1EDFF] text-[#5746F5] font-bold text-lg border border-[#E0D7FF]">
                    Innovative
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#E8F6F0] text-[#1D6B4F] font-semibold text-sm border border-[#CBEAD9]">
                    Dynamic
                  </span>
                  <span className="px-4 py-1.5 rounded-full bg-[#EAF3FF] text-[#28568C] font-extrabold text-xl border border-[#CFE1FA]">
                    Engaging
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#FFF7DC] text-[#7F5A12] text-xs border border-[#F2E2A9]">
                    Fast
                  </span>
                </div>
                <p className="text-xs text-[#6E6D85]">
                  Live word cloud will aggregate common participant words in real time.
                </p>
              </div>
            )}

            {question.type === 'Q_AND_A' && (
              <div className="p-6 rounded-2xl border border-[#E6E6F0] bg-white shadow-soft space-y-4">
                <div className="p-4 rounded-xl bg-[#FAFAFD] border border-[#E6E6F0] flex items-center justify-between">
                  <div>
                    <span className="text-xs text-[#6E6D85] font-medium">Audience question inbox</span>
                    <p className="text-sm font-semibold text-[#34334B]">Can you explain slide 4 in more detail?</p>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-[#5746F5] bg-[#EAF3FF] px-2.5 py-1 rounded-lg border border-[#CFE1FA]">
                    <ThumbsUp className="w-3.5 h-3.5" />
                    <span>14 upvotes</span>
                  </div>
                </div>
                <p className="text-xs text-[#6E6D85] text-center">
                  Audience members can post questions and vote for the most relevant ones.
                </p>
              </div>
            )}

            {question.type === 'CONTENT_SLIDE' && (
              <div className="p-6 rounded-2xl border border-[#E6E6F0] bg-white shadow-soft space-y-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#5746F5]">
                  <FileText className="w-4 h-4" />
                  <span>Information Slide (Presentation Only)</span>
                </div>
                {question.settings.imageUrl &&
                /^(https?:\/\/|data:image\/)/i.test(question.settings.imageUrl.trim()) ? (
                  <div className="rounded-xl overflow-hidden border border-[#E6E6F0] bg-[#FAFAFD]">
                    <img
                      src={question.settings.imageUrl.trim()}
                      alt={question.questionText || 'Slide visual'}
                      className="w-full max-h-64 object-contain mx-auto"
                    />
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-[#FAFAFD] border border-dashed border-[#E6E6F0] text-xs text-[#6E6D85] flex items-center gap-2">
                    <ImageIcon className="w-4 h-4 text-[#9B9AB0]" />
                    <span>Optional image URL can be added in Slide Settings.</span>
                  </div>
                )}
                <div className="p-4 rounded-xl bg-[#FAFAFD] border border-[#E6E6F0] text-sm text-[#34334B] whitespace-pre-line">
                  {question.settings.bodyText ||
                    'Add slide description or bullet points in Slide Settings.'}
                </div>
              </div>
            )}

            {question.type === 'GRID_2X2' && (
              <div className="p-6 rounded-2xl border border-[#E6E6F0] bg-white shadow-soft space-y-3">
                <div className="text-center text-xs font-semibold text-[#5746F5]">
                  {question.settings.yHighLabel || 'High'} ({question.settings.yAxisLabel || 'Vertical Axis'})
                </div>
                <div className="grid grid-cols-2 gap-1.5 max-w-sm mx-auto aspect-square p-2 rounded-xl bg-[#FAFAFD] border border-[#E6E6F0]">
                  <div className="rounded-lg bg-[#EAF3FF]/60 border border-[#CFE1FA] flex items-center justify-center text-[11px] font-semibold text-[#28568C]">
                    Top-Left
                  </div>
                  <div className="rounded-lg bg-[#E8F6F0]/60 border border-[#CBEAD9] flex items-center justify-center text-[11px] font-semibold text-[#1D6B4F]">
                    Top-Right
                  </div>
                  <div className="rounded-lg bg-[#FFF1E5]/60 border border-[#F7D7BE] flex items-center justify-center text-[11px] font-semibold text-[#9A4B16]">
                    Bottom-Left
                  </div>
                  <div className="rounded-lg bg-[#FFF7DC]/60 border border-[#F2E2A9] flex items-center justify-center text-[11px] font-semibold text-[#7F5A12]">
                    Bottom-Right
                  </div>
                </div>
                <div className="flex justify-between text-xs text-[#6E6D85] max-w-sm mx-auto">
                  <span>{question.settings.xLowLabel || 'Low'}</span>
                  <span className="font-semibold text-[#34334B]">
                    {question.settings.xAxisLabel || 'Horizontal Axis'}
                  </span>
                  <span>{question.settings.xHighLabel || 'High'}</span>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* ==================== PARTICIPANT PREVIEW MODE ==================== */
          <div className="w-full max-w-sm mx-auto animate-fadeIn">
            <div className="rounded-[36px] border-4 border-[#E6E6F0] bg-white p-4 shadow-xl relative overflow-hidden">
              {/* Phone Speaker Notch */}
              <div className="w-24 h-4 bg-[#FAFAFD] border border-[#E6E6F0] rounded-full mx-auto mb-5" />

              <div className="space-y-4 pb-4">
                {/* Header in mobile */}
                <div className="text-center border-b border-[#E6E6F0] pb-3">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-[#5746F5]">
                    PulseVote Live
                  </span>
                  <h3 className="text-sm font-bold text-[#34334B] mt-1 leading-snug">
                    {question.questionText || 'Question prompt'}
                  </h3>
                </div>

                {/* Question Input in mobile */}
                {isSelectableType && (
                  <div className="space-y-2">
                    {question.options.map((option, idx) => (
                      <button
                        key={idx}
                        type="button"
                        className="w-full text-left p-3 rounded-xl border border-[#E6E6F0] bg-[#FAFAFD] hover:border-[#5746F5] hover:bg-[#EAF3FF]/40 text-xs font-medium text-[#34334B] transition-all flex items-center justify-between active:scale-[0.99]"
                      >
                        <span>{option.text || `Option ${idx + 1}`}</span>
                        <Circle className="w-3.5 h-3.5 text-[#9B9AB0]" />
                      </button>
                    ))}
                    <Button variant="primary" size="sm" className="w-full mt-3 text-xs">
                      Submit Response
                    </Button>
                  </div>
                )}

                {question.type === 'RATING' && (
                  <div className="space-y-4 py-3">
                    <div className="flex justify-center gap-2">
                      {Array.from({ length: question.settings.scaleMax || 5 }, (_, i) => (
                        <button
                          key={i}
                          className="w-9 h-9 rounded-lg border border-[#F2E2A9] bg-[#FFF7DC]/70 flex items-center justify-center text-xs font-bold text-[#C98A1C] hover:bg-[#FFF7DC]"
                        >
                          {i + 1}
                        </button>
                      ))}
                    </div>
                    <div className="flex justify-between text-[11px] text-[#6E6D85] px-1">
                      <span>{question.settings.lowLabel || 'Poor'}</span>
                      <span>{question.settings.highLabel || 'Excellent'}</span>
                    </div>
                    <Button variant="primary" size="sm" className="w-full text-xs">
                      Submit Rating
                    </Button>
                  </div>
                )}

                {question.type === 'OPEN_TEXT' && (
                  <div className="space-y-3">
                    <textarea
                      rows={3}
                      placeholder={question.settings.placeholder || 'Type your reply here...'}
                      className="w-full p-3 rounded-xl bg-[#FAFAFD] border border-[#E6E6F0] text-xs text-[#34334B] focus:outline-none resize-none"
                    />
                    <Button variant="primary" size="sm" className="w-full text-xs gap-1.5">
                      <Send className="w-3.5 h-3.5" />
                      Send Reply
                    </Button>
                  </div>
                )}

                {question.type === 'WORD_CLOUD' && (
                  <div className="space-y-3">
                    <input
                      type="text"
                      placeholder="Enter a word..."
                      className="w-full p-3 rounded-xl bg-[#FAFAFD] border border-[#E6E6F0] text-xs text-[#34334B] focus:outline-none"
                    />
                    <Button variant="primary" size="sm" className="w-full text-xs">
                      Submit Word
                    </Button>
                  </div>
                )}

                {question.type === 'Q_AND_A' && (
                  <div className="space-y-3">
                    <textarea
                      rows={2}
                      placeholder="Ask a question for the presenter..."
                      className="w-full p-3 rounded-xl bg-[#FAFAFD] border border-[#E6E6F0] text-xs text-[#34334B] focus:outline-none resize-none"
                    />
                    <Button variant="primary" size="sm" className="w-full text-xs">
                      Post Question
                    </Button>
                  </div>
                )}

                {question.type === 'CONTENT_SLIDE' && (
                  <div className="space-y-3 text-left">
                    {question.settings.imageUrl &&
                      /^(https?:\/\/|data:image\/)/i.test(question.settings.imageUrl.trim()) && (
                        <img
                          src={question.settings.imageUrl.trim()}
                          alt={question.questionText || 'Slide visual'}
                          className="w-full max-h-40 object-contain rounded-xl border border-[#E6E6F0]"
                        />
                      )}
                    <div className="p-3 rounded-xl bg-[#FAFAFD] border border-[#E6E6F0] text-xs text-[#34334B] whitespace-pre-line leading-relaxed">
                      {question.settings.bodyText || 'Informational slide content.'}
                    </div>
                  </div>
                )}

                {question.type === 'GRID_2X2' && (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-1 aspect-square max-w-[200px] mx-auto p-1.5 rounded-xl bg-[#FAFAFD] border border-[#E6E6F0]">
                      <div className="rounded bg-[#EAF3FF]/60 border border-[#CFE1FA] flex items-center justify-center text-[10px] text-[#28568C]">TL</div>
                      <div className="rounded bg-[#E8F6F0]/60 border border-[#CBEAD9] flex items-center justify-center text-[10px] text-[#1D6B4F]">TR</div>
                      <div className="rounded bg-[#FFF1E5]/60 border border-[#F7D7BE] flex items-center justify-center text-[10px] text-[#9A4B16]">BL</div>
                      <div className="rounded bg-[#FFF7DC]/60 border border-[#F2E2A9] flex items-center justify-center text-[10px] text-[#7F5A12]">BR</div>
                    </div>
                    <Button variant="primary" size="sm" className="w-full text-xs">
                      Submit Position
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
