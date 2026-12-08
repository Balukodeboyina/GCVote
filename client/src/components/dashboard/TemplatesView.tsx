import { useState } from 'react';
import { Card } from '../ui/Card.js';
import { Button } from '../ui/Button.js';
import { LayoutGrid, Sparkles, ArrowRight } from 'lucide-react';
import { QuestionType } from '@pulsevote/shared';

interface TemplateItem {
  id: string;
  title: string;
  description: string;
  accentBg: string;
  accentText: string;
  questions: Array<{
    type: QuestionType;
    questionText: string;
    options?: Array<{ text: string; isCorrect?: boolean }>;
    settings?: Record<string, unknown>;
  }>;
}

const TEMPLATES: TemplateItem[] = [
  {
    id: 'team-pulse',
    title: 'Team Pulse Check',
    description: 'Quick alignment poll, confidence rating, and open feedback for team syncs.',
    accentBg: 'bg-[#F1EDFF]',
    accentText: 'text-[#5746F5]',
    questions: [
      {
        type: 'POLL',
        questionText: 'How are you feeling about this sprint?',
        options: [{ text: 'On track' }, { text: 'Need support' }, { text: 'Ahead of schedule' }],
      },
      {
        type: 'RATING',
        questionText: 'Rate our team collaboration this week',
        settings: { scaleMax: 5, lowLabel: 'Low', highLabel: 'High' },
      },
      {
        type: 'OPEN_TEXT',
        questionText: 'What is one thing we should improve next week?',
        settings: { maxChars: 250 },
      },
    ],
  },
  {
    id: 'product-feedback',
    title: 'Product Launch Feedback',
    description: 'Gather instant audience sentiment, word cloud reactions, and feature Q&A.',
    accentBg: 'bg-[#EAF3FF]',
    accentText: 'text-[#28568C]',
    questions: [
      {
        type: 'WORD_CLOUD',
        questionText: 'One word to describe the new release',
        settings: { maxWordsPerParticipant: 2 },
      },
      {
        type: 'TRUE_FALSE',
        questionText: 'Would you recommend this update to a colleague?',
        options: [{ text: 'True' }, { text: 'False' }],
      },
      {
        type: 'Q_AND_A',
        questionText: 'Questions for the product team',
        settings: { allowAnonymous: true },
      },
    ],
  },
  {
    id: 'workshop-quiz',
    title: 'Interactive Workshop Quiz',
    description: 'Engage attendees with knowledge checks and live multiple-choice questions.',
    accentBg: 'bg-[#E8F6F0]',
    accentText: 'text-[#1D6B4F]',
    questions: [
      {
        type: 'MULTIPLE_CHOICE',
        questionText: 'Which approach provides real-time bi-directional updates?',
        options: [
          { text: 'WebSockets', isCorrect: true },
          { text: 'Static HTML', isCorrect: false },
          { text: 'Batch Cron', isCorrect: false },
        ],
        settings: { hasCorrectAnswer: true },
      },
      {
        type: 'RATING',
        questionText: 'How clear was today’s workshop?',
        settings: { scaleMax: 5 },
      },
    ],
  },
];

interface TemplatesViewProps {
  token: string | null;
  onTemplateCreated: (presentationId: string) => void;
}

export function TemplatesView({ token, onTemplateCreated }: TemplatesViewProps) {
  const [creatingId, setCreatingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleUseTemplate = async (tpl: TemplateItem) => {
    if (!token) return;
    setCreatingId(tpl.id);
    setError(null);

    try {
      const headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };

      const pRes = await fetch('/api/presentations', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          title: tpl.title,
          description: tpl.description,
        }),
        credentials: 'include',
      });
      const pData = await pRes.json();
      if (!pRes.ok) throw new Error(pData.error || 'Failed to create presentation from template.');

      const presentationId = pData.presentation.id as string;

      for (const q of tpl.questions) {
        await fetch(`/api/presentations/${presentationId}/questions`, {
          method: 'POST',
          headers,
          body: JSON.stringify(q),
          credentials: 'include',
        });
      }

      onTemplateCreated(presentationId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to apply template.');
    } finally {
      setCreatingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#34334B]">Presentation Templates</h1>
        <p className="text-xs text-[#6E6D85] mt-1">
          Start quickly with ready-made interactive decks that create real editable presentations.
        </p>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-[#FFF1E5] border border-[#F7D7BE] text-[#B93829] text-xs">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {TEMPLATES.map((tpl) => (
          <Card key={tpl.id} className="p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-3">
              <div className={`w-11 h-11 rounded-2xl ${tpl.accentBg} ${tpl.accentText} flex items-center justify-center`}>
                <LayoutGrid className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#34334B]">{tpl.title}</h3>
                <p className="text-xs text-[#6E6D85] mt-1 leading-relaxed">{tpl.description}</p>
              </div>
              <div className="text-[11px] font-medium text-[#5746F5] flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5" />
                {tpl.questions.length} starter slides included
              </div>
            </div>

            <Button
              variant="primary"
              size="sm"
              disabled={creatingId !== null}
              onClick={() => handleUseTemplate(tpl)}
              className="w-full gap-1.5"
            >
              {creatingId === tpl.id ? 'Creating...' : 'Use Template'}
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          </Card>
        ))}
      </div>
    </div>
  );
}
