import { Plus, Sliders, Radio, Edit2, Trash2, Calendar, FolderOpen } from 'lucide-react';
import { Card } from '../ui/Card.js';
import { Button } from '../ui/Button.js';
import { Badge } from '../ui/Badge.js';
import { DashboardPresentation } from './DashboardOverview.js';

interface PresentationsViewProps {
  presentations: DashboardPresentation[];
  activePresentationIds: Set<string>;
  loading: boolean;
  searchQuery: string;
  onCreate: () => void;
  onEditQuestions: (pres: DashboardPresentation) => void;
  onStartLive: (presId: string) => void;
  onEditDetails: (pres: DashboardPresentation) => void;
  onDelete: (pres: DashboardPresentation) => void;
}

export function PresentationsView({
  presentations,
  activePresentationIds,
  loading,
  searchQuery,
  onCreate,
  onEditQuestions,
  onStartLive,
  onEditDetails,
  onDelete,
}: PresentationsViewProps) {
  const q = searchQuery.trim().toLowerCase();
  const filtered = q
    ? presentations.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          (p.description && p.description.toLowerCase().includes(q))
      )
    : presentations;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#34334B]">My Presentations</h1>
          <p className="text-xs text-[#6E6D85] mt-1">
            Create, organize, and launch your interactive presentation decks.
          </p>
        </div>

        <Button variant="primary" size="md" onClick={onCreate} className="gap-2 self-start sm:self-auto">
          <Plus className="w-4 h-4" />
          Create Presentation
        </Button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((i) => (
            <Card key={i} className="p-6 animate-pulse">
              <div className="h-5 bg-[#EAF3FF] rounded w-2/3 mb-3" />
              <div className="h-3 bg-[#F1EDFF] rounded w-full mb-2" />
              <div className="h-3 bg-[#F1EDFF] rounded w-1/2 mb-6" />
              <div className="h-8 bg-[#EAF3FF] rounded w-full" />
            </Card>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center border-dashed flex flex-col items-center justify-center">
          <div className="w-14 h-14 rounded-2xl bg-[#FFF7DC] border border-[#F2E2A9] text-[#7F5A12] flex items-center justify-center mb-4">
            <FolderOpen className="w-7 h-7" />
          </div>
          <h3 className="text-base font-bold text-[#34334B] mb-1">
            {searchQuery ? 'No matching presentations' : 'No presentations yet'}
          </h3>
          <p className="text-xs text-[#6E6D85] max-w-sm mb-5 leading-relaxed">
            {searchQuery
              ? 'No presentations matched your search query.'
              : 'Click below to build your first interactive presentation.'}
          </p>
          {!searchQuery && (
            <Button variant="primary" size="md" onClick={onCreate} className="gap-2">
              <Plus className="w-4 h-4" />
              Create Presentation
            </Button>
          )}
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((pres) => {
            const isLive = activePresentationIds.has(pres.id);
            return (
              <Card
                key={pres.id}
                className="flex flex-col justify-between p-6 hover:border-[#CFCFE0] transition-all group"
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <h3 className="font-bold text-base text-[#34334B] group-hover:text-[#5746F5] transition-colors line-clamp-1">
                      {pres.title}
                    </h3>
                    <Badge variant={isLive ? 'success' : 'default'}>
                      {isLive ? 'Active' : 'Draft'}
                    </Badge>
                  </div>
                  <p className="text-xs text-[#6E6D85] line-clamp-2 min-h-[32px] mb-4">
                    {pres.description || 'No description provided.'}
                  </p>
                </div>

                <div>
                  <div className="flex items-center gap-1.5 text-[11px] text-[#6E6D85] mb-4 pt-3 border-t border-[#E6E6F0]">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>
                      Updated{' '}
                      {new Date(pres.updatedAt).toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => onEditQuestions(pres)}
                      className="flex-1 text-xs gap-1.5"
                    >
                      <Sliders className="w-3.5 h-3.5" />
                      Edit Questions
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => onStartLive(pres.id)}
                      className="text-xs px-2.5 text-[#5746F5]"
                      title="Manage Live Session"
                    >
                      <Radio className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onEditDetails(pres)}
                      className="text-xs px-2.5"
                      title="Edit Details"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onDelete(pres)}
                      className="text-xs text-[#6E6D85] hover:text-[#B93829] hover:bg-[#FFF1E5] px-2.5"
                      title="Delete Presentation"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
