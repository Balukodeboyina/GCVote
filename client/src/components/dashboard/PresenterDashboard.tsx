import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext.js';
import { AppShell, AppScreen, AppNotification } from '../layout/AppShell.js';
import {
  DashboardOverview,
  DashboardPresentation,
  DashboardSessionItem,
  QuestionTypeBreakdown,
} from './DashboardOverview.js';
import { PresentationsView } from './PresentationsView.js';
import { LiveSessionPanel } from './LiveSessionPanel.js';
import { SessionHistoryPanel } from './SessionHistoryPanel.js';
import { QnaView } from './QnaView.js';
import { TemplatesView } from './TemplatesView.js';
import { SettingsProfileView } from './SettingsProfileView.js';
import { PresentationModal, PresentationData } from './PresentationModal.js';
import { DeleteConfirmModal } from './DeleteConfirmModal.js';
import { PresentationEditor } from '../editor/PresentationEditor.js';

export type Presentation = DashboardPresentation;

interface PresenterDashboardProps {
  onOpenJoinView?: () => void;
}

export function PresenterDashboard({ onOpenJoinView }: PresenterDashboardProps) {
  const { user, token, logout } = useAuth();
  const [activeScreen, setActiveScreen] = useState<AppScreen>('dashboard');
  const [searchQuery, setSearchQuery] = useState('');

  const [presentations, setPresentations] = useState<Presentation[]>([]);
  const [historySessions, setHistorySessions] = useState<DashboardSessionItem[]>([]);
  const [activePresentationIds, setActivePresentationIds] = useState<Set<string>>(new Set());
  const [questionBreakdown, setQuestionBreakdown] = useState<QuestionTypeBreakdown>({
    multipleChoice: 0,
    poll: 0,
    rating: 0,
    others: 0,
    total: 0,
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Active Presentation being edited in Question Builder
  const [activeEditingPresentation, setActiveEditingPresentation] =
    useState<Presentation | null>(null);

  // Selected Presentation for Live Session Screen
  const [liveSessionPresentationId, setLiveSessionPresentationId] = useState<string | null>(null);

  // Modals state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
  const [activePresentation, setActivePresentation] = useState<PresentationData | null>(null);

  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [presentationToDelete, setPresentationToDelete] = useState<Presentation | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const fetchDashboardData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers: Record<string, string> = {};
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const [presRes, histRes] = await Promise.all([
        fetch('/api/presentations', { headers, credentials: 'include' }),
        fetch('/api/sessions/history', { headers, credentials: 'include' }),
      ]);

      if (!presRes.ok) {
        throw new Error('Failed to load presentations.');
      }

      const presData = await presRes.json();
      const loadedPres: Presentation[] = presData.presentations || [];
      setPresentations(loadedPres);

      if (histRes.ok) {
        const histData = await histRes.json();
        setHistorySessions(histData.sessions || []);
      } else {
        setHistorySessions([]);
      }

      // Compute real active sessions & question type breakdown across presentations
      if (loadedPres.length > 0 && token) {
        const activeIds = new Set<string>();
        let mc = 0;
        let poll = 0;
        let rating = 0;
        let others = 0;

        await Promise.all(
          loadedPres.slice(0, 10).map(async (p) => {
            try {
              const [qRes, aRes] = await Promise.all([
                fetch(`/api/presentations/${p.id}/questions`, {
                  headers,
                  credentials: 'include',
                }),
                fetch(`/api/presentations/${p.id}/sessions/active`, {
                  headers,
                  credentials: 'include',
                }),
              ]);
              if (qRes.ok) {
                const qData = await qRes.json();
                const list: Array<{ type: string }> = qData.questions || [];
                for (const item of list) {
                  if (item.type === 'MULTIPLE_CHOICE') mc++;
                  else if (item.type === 'POLL') poll++;
                  else if (item.type === 'RATING') rating++;
                  else others++;
                }
              }
              if (aRes.ok) {
                const aData = await aRes.json();
                if (aData.session && aData.session.status !== 'ENDED') {
                  activeIds.add(p.id);
                }
              }
            } catch {
              // ignore per-presentation background check failures
            }
          })
        );

        setActivePresentationIds(activeIds);
        setQuestionBreakdown({
          multipleChoice: mc,
          poll,
          rating,
          others,
          total: mc + poll + rating + others,
        });
      } else {
        setActivePresentationIds(new Set());
        setQuestionBreakdown({ multipleChoice: 0, poll: 0, rating: 0, others: 0, total: 0 });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error fetching presentations.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  const handleCreateOpen = () => {
    setModalMode('create');
    setActivePresentation(null);
    setIsModalOpen(true);
  };

  const handleEditOpen = (pres: Presentation) => {
    setModalMode('edit');
    setActivePresentation({
      id: pres.id,
      title: pres.title,
      description: pres.description,
    });
    setIsModalOpen(true);
  };

  const handleDeleteOpen = (pres: Presentation) => {
    setPresentationToDelete(pres);
    setIsDeleteOpen(true);
  };

  const handleSave = async (title: string, description: string) => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    if (modalMode === 'create') {
      const res = await fetch('/api/presentations', {
        method: 'POST',
        headers,
        body: JSON.stringify({ title, description }),
        credentials: 'include',
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to create presentation.');
      }
      setPresentations((prev) => [data.presentation, ...prev]);
    } else if (activePresentation?.id) {
      const res = await fetch(`/api/presentations/${activePresentation.id}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ title, description }),
        credentials: 'include',
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update presentation.');
      }
      setPresentations((prev) =>
        prev.map((p) => (p.id === activePresentation.id ? data.presentation : p))
      );
    }
  };

  const handleConfirmDelete = async () => {
    if (!presentationToDelete) return;
    setIsDeleting(true);
    try {
      const headers: Record<string, string> = {};
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const res = await fetch(`/api/presentations/${presentationToDelete.id}`, {
        method: 'DELETE',
        headers,
        credentials: 'include',
      });

      if (!res.ok) {
        throw new Error('Failed to delete presentation.');
      }

      setPresentations((prev) => prev.filter((p) => p.id !== presentationToDelete.id));
      setIsDeleteOpen(false);
      setPresentationToDelete(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleStartLive = (presentationId?: string) => {
    if (presentationId) {
      setLiveSessionPresentationId(presentationId);
    }
    setActiveScreen('sessions');
  };

  const notifications: AppNotification[] = historySessions.slice(0, 5).map((s) => ({
    id: s.id,
    title: `Session ${s.sessionCode} (${s.presentationTitle}) • ${s.totalResponses} responses`,
    time: s.endedAt ? new Date(s.endedAt).toLocaleDateString() : 'Completed',
  }));

  // Dedicated 3-Panel Presentation Editor Workspace
  if (activeEditingPresentation) {
    return (
      <div className="min-h-screen bg-[#FAFAFD]">
        <PresentationEditor
          presentation={activeEditingPresentation}
          onBack={() => {
            setActiveEditingPresentation(null);
            fetchDashboardData();
          }}
          onStartPresentation={() => {
            setLiveSessionPresentationId(activeEditingPresentation.id);
            setActiveEditingPresentation(null);
            setActiveScreen('sessions');
          }}
        />
      </div>
    );
  }

  return (
    <AppShell
      activeScreen={activeScreen}
      onNavigate={setActiveScreen}
      user={user}
      onLogout={logout}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      notifications={notifications}
    >
      {error && (
        <div className="mb-4 p-4 rounded-xl bg-[#FFF1E5] border border-[#F7D7BE] text-[#B93829] text-xs flex items-center justify-between">
          <span>{error}</span>
          <button
            type="button"
            onClick={fetchDashboardData}
            className="px-3 py-1 rounded-lg bg-white border border-[#F7D7BE] font-semibold"
          >
            Retry
          </button>
        </div>
      )}

      {activeScreen === 'dashboard' && (
        <DashboardOverview
          userName={user?.name || 'Presenter'}
          presentations={presentations}
          historySessions={historySessions}
          activePresentationIds={activePresentationIds}
          questionBreakdown={questionBreakdown}
          loading={loading}
          searchQuery={searchQuery}
          onNavigate={setActiveScreen}
          onCreatePresentation={handleCreateOpen}
          onEditQuestions={(pres) => setActiveEditingPresentation(pres)}
          onStartLiveSession={handleStartLive}
          onRenamePresentation={handleEditOpen}
          onDeletePresentation={handleDeleteOpen}
          onOpenJoinView={() => {
            if (onOpenJoinView) onOpenJoinView();
          }}
        />
      )}

      {activeScreen === 'presentations' && (
        <PresentationsView
          presentations={presentations}
          activePresentationIds={activePresentationIds}
          loading={loading}
          searchQuery={searchQuery}
          onCreate={handleCreateOpen}
          onEditQuestions={(pres) => setActiveEditingPresentation(pres)}
          onStartLive={(id) => handleStartLive(id)}
          onEditDetails={handleEditOpen}
          onDelete={handleDeleteOpen}
        />
      )}

      {activeScreen === 'sessions' && (
        <div className="space-y-6">
          <div>
            <h1 className="text-2xl font-extrabold text-[#34334B]">Live Presenter Screen</h1>
            <p className="text-xs text-[#6E6D85] mt-1">
              Manage your active session, share the join code or QR, control slides, and monitor live responses.
            </p>
          </div>
          <LiveSessionPanel
            presentations={presentations.map((p) => ({ id: p.id, title: p.title }))}
            selectedPresentationId={liveSessionPresentationId}
            onSelectPresentation={(id) => setLiveSessionPresentationId(id)}
            token={token}
          />
        </div>
      )}

      {activeScreen === 'results' && (
        <div className="space-y-6">
          <div>
            <h1 className="text-2xl font-extrabold text-[#34334B]">Results &amp; Analytics</h1>
            <p className="text-xs text-[#6E6D85] mt-1">
              Inspect completed session results, question-wise visualizations, and export CSV or JSON reports.
            </p>
          </div>
          <SessionHistoryPanel token={token} />
        </div>
      )}

      {activeScreen === 'qna' && (
        <QnaView token={token} sessions={historySessions} />
      )}

      {activeScreen === 'templates' && (
        <TemplatesView
          token={token}
          onTemplateCreated={async (newId) => {
            await fetchDashboardData();
            const res = await fetch(`/api/presentations/${newId}`, {
              headers: token ? { Authorization: `Bearer ${token}` } : {},
              credentials: 'include',
            });
            if (res.ok) {
              const data = await res.json();
              if (data.presentation) {
                setActiveEditingPresentation(data.presentation);
                return;
              }
            }
            setActiveScreen('presentations');
          }}
        />
      )}

      {(activeScreen === 'settings' || activeScreen === 'profile') && (
        <SettingsProfileView mode={activeScreen} user={user} onLogout={logout} />
      )}

      {/* Presentation Create/Edit Modal */}
      <PresentationModal
        isOpen={isModalOpen}
        mode={modalMode}
        initialData={activePresentation}
        onClose={() => setIsModalOpen(false)}
        onSave={handleSave}
      />

      {/* Delete Confirmation Modal */}
      <DeleteConfirmModal
        isOpen={isDeleteOpen}
        presentationTitle={presentationToDelete?.title || ''}
        isDeleting={isDeleting}
        onClose={() => {
          setIsDeleteOpen(false);
          setPresentationToDelete(null);
        }}
        onConfirm={handleConfirmDelete}
      />
    </AppShell>
  );
}
