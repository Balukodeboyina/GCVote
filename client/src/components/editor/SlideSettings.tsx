import { EditorQuestion } from './types.js';
import { QuestionType, QuestionSettings } from '@pulsevote/shared';
import { Button } from '../ui/Button.js';
import {
  Settings,
  Trash2,
  Sliders,
  Sparkles,
} from 'lucide-react';
import { getQuestionTypeIcon, formatQuestionTypeLabel } from './SlideList.js';

interface SlideSettingsProps {
  question: EditorQuestion | null;
  onChangeType: (newType: QuestionType) => void;
  onUpdateSettings: (settings: Partial<QuestionSettings>) => void;
  onDelete: () => void;
}

const AVAILABLE_TYPES: QuestionType[] = [
  'MULTIPLE_CHOICE',
  'POLL',
  'TRUE_FALSE',
  'RATING',
  'OPEN_TEXT',
  'WORD_CLOUD',
  'Q_AND_A',
  'CONTENT_SLIDE',
  'RANKING',
  'GRID_2X2',
  'POINTS_100',
];

export function SlideSettings({
  question,
  onChangeType,
  onUpdateSettings,
  onDelete,
}: SlideSettingsProps) {
  if (!question) {
    return (
      <div className="w-full lg:w-72 xl:w-80 border-l border-[#E6E6F0] bg-white p-6 text-center text-[#6E6D85] text-xs">
        No slide selected.
      </div>
    );
  }

  const s = question.settings || {};

  return (
    <div className="w-full lg:w-72 xl:w-80 border-l border-[#E6E6F0] bg-white flex flex-col h-full overflow-y-auto">
      {/* Header */}
      <div className="p-4 border-b border-[#E6E6F0] flex items-center gap-2">
        <Settings className="w-4 h-4 text-[#5746F5]" />
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#34334B]">
          Slide Settings
        </h3>
      </div>

      <div className="p-4 space-y-6 flex-1">
        {/* Question Type Selector */}
        <div>
          <label className="block text-xs font-semibold text-[#6E6D85] mb-2 flex items-center gap-1.5">
            <Sliders className="w-3.5 h-3.5 text-[#5746F5]" />
            Question Type
          </label>
          <div className="space-y-1.5">
            {AVAILABLE_TYPES.map((type) => {
              const isSelected = question.type === type;
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => onChangeType(type)}
                  className={`w-full text-left px-3 py-2 rounded-xl text-xs flex items-center justify-between transition-all ${
                    isSelected
                      ? 'bg-[#5746F5] text-white font-semibold shadow-sm'
                      : 'bg-[#FAFAFD] border border-[#E6E6F0] text-[#34334B] hover:border-[#CFCFE0]'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    {getQuestionTypeIcon(type, 'w-3.5 h-3.5')}
                    {formatQuestionTypeLabel(type)}
                  </span>
                  {isSelected && <Sparkles className="w-3.5 h-3.5 text-white/80" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Type-Specific Options & Settings */}
        <div className="pt-4 border-t border-[#E6E6F0] space-y-4">
          <h4 className="text-[11px] font-bold uppercase tracking-wider text-[#6E6D85]">
            Configuration
          </h4>

          {/* Multiple Choice & Poll Settings */}
          {(question.type === 'MULTIPLE_CHOICE' || question.type === 'POLL') && (
            <div className="space-y-3">
              <label className="flex items-center justify-between text-xs text-[#34334B] cursor-pointer">
                <span>Allow multiple selections</span>
                <input
                  type="checkbox"
                  checked={s.allowMultiple || false}
                  onChange={(e) => onUpdateSettings({ allowMultiple: e.target.checked })}
                  className="w-4 h-4 rounded border-[#CFCFE0] text-[#5746F5] focus:ring-[#5746F5]"
                />
              </label>
            </div>
          )}

          {/* Quiz Settings (Multiple Choice & True/False) */}
          {(question.type === 'MULTIPLE_CHOICE' || question.type === 'TRUE_FALSE') && (
            <div className="pt-3 border-t border-[#E6E6F0] space-y-3">
              <label className="flex items-center justify-between text-xs text-[#34334B] cursor-pointer">
                <span>Quiz mode (scored)</span>
                <input
                  type="checkbox"
                  checked={s.hasCorrectAnswer || s.isQuiz || false}
                  onChange={(e) =>
                    onUpdateSettings({
                      hasCorrectAnswer: e.target.checked,
                      isQuiz: e.target.checked,
                    })
                  }
                  className="w-4 h-4 rounded border-[#CFCFE0] text-[#5746F5] focus:ring-[#5746F5]"
                />
              </label>

              <div>
                <label className="block text-[#6E6D85] mb-1">Question Time Limit</label>
                <select
                  value={s.timeLimitSeconds || 0}
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10);
                    onUpdateSettings({ timeLimitSeconds: val > 0 ? val : undefined });
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#E6E6F0] text-xs text-[#34334B]"
                >
                  <option value={0}>No time limit</option>
                  <option value={10}>10 seconds</option>
                  <option value={15}>15 seconds</option>
                  <option value={20}>20 seconds</option>
                  <option value={30}>30 seconds</option>
                  <option value={45}>45 seconds</option>
                  <option value={60}>60 seconds</option>
                  <option value={90}>90 seconds</option>
                  <option value={120}>120 seconds</option>
                </select>
              </div>

              {(s.hasCorrectAnswer || s.isQuiz) && (
                <>
                  <div>
                    <label className="block text-[#6E6D85] mb-1">Base Points</label>
                    <select
                      value={s.points || 1000}
                      onChange={(e) =>
                        onUpdateSettings({ points: parseInt(e.target.value, 10) })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#E6E6F0] text-xs text-[#34334B]"
                    >
                      <option value={500}>500 pts</option>
                      <option value={1000}>1,000 pts</option>
                      <option value={2000}>2,000 pts</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[#6E6D85] mb-1">Scoring Rule</label>
                    <select
                      value={s.scoringRule || 'SPEED_BONUS'}
                      onChange={(e) =>
                        onUpdateSettings({
                          scoringRule: e.target.value as 'SPEED_BONUS' | 'FIXED',
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#E6E6F0] text-xs text-[#34334B]"
                    >
                      <option value="SPEED_BONUS">Speed Bonus (50%–100%)</option>
                      <option value="FIXED">Fixed Points</option>
                    </select>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Rating Settings */}
          {question.type === 'RATING' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-[#6E6D85] mb-1">Scale Maximum</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ scaleMax: 5 })}
                    className={`py-1.5 rounded-lg border font-semibold ${
                      s.scaleMax !== 10
                        ? 'bg-[#5746F5] text-white border-[#5746F5]'
                        : 'bg-[#FAFAFD] text-[#34334B] border-[#E6E6F0]'
                    }`}
                  >
                    1 to 5
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ scaleMax: 10 })}
                    className={`py-1.5 rounded-lg border font-semibold ${
                      s.scaleMax === 10
                        ? 'bg-[#5746F5] text-white border-[#5746F5]'
                        : 'bg-[#FAFAFD] text-[#34334B] border-[#E6E6F0]'
                    }`}
                  >
                    1 to 10
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[#6E6D85] mb-1">Low End Label</label>
                <input
                  type="text"
                  value={s.lowLabel || 'Poor'}
                  onChange={(e) => onUpdateSettings({ lowLabel: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#E6E6F0] text-xs text-[#34334B]"
                />
              </div>

              <div>
                <label className="block text-[#6E6D85] mb-1">High End Label</label>
                <input
                  type="text"
                  value={s.highLabel || 'Excellent'}
                  onChange={(e) => onUpdateSettings({ highLabel: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#E6E6F0] text-xs text-[#34334B]"
                />
              </div>
            </div>
          )}

          {/* Open Text Settings */}
          {question.type === 'OPEN_TEXT' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-[#6E6D85] mb-1">Max Character Limit</label>
                <select
                  value={s.maxChars || 250}
                  onChange={(e) => onUpdateSettings({ maxChars: parseInt(e.target.value, 10) })}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#E6E6F0] text-xs text-[#34334B]"
                >
                  <option value={100}>100 characters</option>
                  <option value={250}>250 characters</option>
                  <option value={500}>500 characters</option>
                </select>
              </div>

              <div>
                <label className="block text-[#6E6D85] mb-1">Placeholder Text</label>
                <input
                  type="text"
                  value={s.placeholder || ''}
                  onChange={(e) => onUpdateSettings({ placeholder: e.target.value })}
                  placeholder="Share your thoughts..."
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#E6E6F0] text-xs text-[#34334B]"
                />
              </div>
            </div>
          )}

          {/* Word Cloud Settings */}
          {question.type === 'WORD_CLOUD' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-[#6E6D85] mb-1">Max Entries per Participant</label>
                <select
                  value={s.maxWordsPerParticipant || 1}
                  onChange={(e) =>
                    onUpdateSettings({ maxWordsPerParticipant: parseInt(e.target.value, 10) })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#E6E6F0] text-xs text-[#34334B]"
                >
                  <option value={1}>1 entry</option>
                  <option value={2}>2 entries</option>
                  <option value={3}>3 entries</option>
                </select>
              </div>
            </div>
          )}

          {/* Q&A Settings */}
          {question.type === 'Q_AND_A' && (
            <div className="space-y-3 text-xs">
              <label className="flex items-center justify-between text-[#34334B] cursor-pointer">
                <span>Allow anonymous questions</span>
                <input
                  type="checkbox"
                  checked={s.allowAnonymous ?? true}
                  onChange={(e) => onUpdateSettings({ allowAnonymous: e.target.checked })}
                  className="w-4 h-4 rounded border-[#CFCFE0] text-[#5746F5] focus:ring-[#5746F5]"
                />
              </label>
            </div>
          )}

          {/* Content Slide Settings */}
          {question.type === 'CONTENT_SLIDE' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-[#6E6D85] mb-1">Slide Body / Rich Text</label>
                <textarea
                  rows={4}
                  value={s.bodyText || ''}
                  onChange={(e) => onUpdateSettings({ bodyText: e.target.value })}
                  placeholder="Add key points, bullets (- item), or **bold** emphasis..."
                  className="w-full px-2.5 py-2 rounded-lg bg-white border border-[#E6E6F0] text-xs text-[#34334B] focus:outline-none focus:border-[#5746F5] resize-y"
                />
              </div>

              <div>
                <label className="block text-[#6E6D85] mb-1">Optional Image URL</label>
                <input
                  type="url"
                  value={s.imageUrl || ''}
                  onChange={(e) => onUpdateSettings({ imageUrl: e.target.value })}
                  placeholder="https://example.com/slide-image.png"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#E6E6F0] text-xs text-[#34334B] focus:outline-none focus:border-[#5746F5]"
                />
              </div>

              <div>
                <label className="block text-[#6E6D85] mb-1">Layout</label>
                <select
                  value={s.layout || 'CENTERED'}
                  onChange={(e) =>
                    onUpdateSettings({
                      layout: e.target.value as 'CENTERED' | 'IMAGE_TOP' | 'SPLIT',
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#E6E6F0] text-xs text-[#34334B]"
                >
                  <option value="CENTERED">Centered Card</option>
                  <option value="IMAGE_TOP">Image on Top</option>
                  <option value="SPLIT">Split View</option>
                </select>
              </div>
            </div>
          )}

          {/* 2x2 Grid Axis Settings */}
          {question.type === 'GRID_2X2' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-[#6E6D85] mb-1">Horizontal (X) Axis Label</label>
                <input
                  type="text"
                  value={s.xAxisLabel || ''}
                  onChange={(e) => onUpdateSettings({ xAxisLabel: e.target.value })}
                  placeholder="e.g. Effort / Feasibility"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#E6E6F0] text-xs text-[#34334B]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[#6E6D85] mb-1">X Left Label</label>
                  <input
                    type="text"
                    value={s.xLowLabel || ''}
                    onChange={(e) => onUpdateSettings({ xLowLabel: e.target.value })}
                    placeholder="Low"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#E6E6F0] text-xs text-[#34334B]"
                  />
                </div>
                <div>
                  <label className="block text-[#6E6D85] mb-1">X Right Label</label>
                  <input
                    type="text"
                    value={s.xHighLabel || ''}
                    onChange={(e) => onUpdateSettings({ xHighLabel: e.target.value })}
                    placeholder="High"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#E6E6F0] text-xs text-[#34334B]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[#6E6D85] mb-1">Vertical (Y) Axis Label</label>
                <input
                  type="text"
                  value={s.yAxisLabel || ''}
                  onChange={(e) => onUpdateSettings({ yAxisLabel: e.target.value })}
                  placeholder="e.g. Impact / Value"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#E6E6F0] text-xs text-[#34334B]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[#6E6D85] mb-1">Y Bottom Label</label>
                  <input
                    type="text"
                    value={s.yLowLabel || ''}
                    onChange={(e) => onUpdateSettings({ yLowLabel: e.target.value })}
                    placeholder="Low"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#E6E6F0] text-xs text-[#34334B]"
                  />
                </div>
                <div>
                  <label className="block text-[#6E6D85] mb-1">Y Top Label</label>
                  <input
                    type="text"
                    value={s.yHighLabel || ''}
                    onChange={(e) => onUpdateSettings({ yHighLabel: e.target.value })}
                    placeholder="High"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#E6E6F0] text-xs text-[#34334B]"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Danger Zone: Delete Slide */}
      <div className="p-4 border-t border-[#E6E6F0]">
        <Button
          variant="danger"
          size="sm"
          onClick={onDelete}
          className="w-full text-xs gap-1.5"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Delete This Slide
        </Button>
      </div>
    </div>
  );
}
