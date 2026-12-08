import { Card } from '../ui/Card.js';
import { Button } from '../ui/Button.js';
import { Badge } from '../ui/Badge.js';
import { PresenterUser } from '../../context/AuthContext.js';
import { User, Mail, ShieldCheck, LogOut, Sliders } from 'lucide-react';

interface SettingsProfileViewProps {
  mode: 'settings' | 'profile';
  user: PresenterUser | null;
  onLogout: () => void;
}

export function SettingsProfileView({ mode, user, onLogout }: SettingsProfileViewProps) {
  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-extrabold text-[#34334B]">
          {mode === 'profile' ? 'Presenter Profile' : 'Workspace Settings'}
        </h1>
        <p className="text-xs text-[#6E6D85] mt-1">
          {mode === 'profile'
            ? 'Your authenticated presenter account details and session status.'
            : 'Crystal Aurora workspace configuration and session defaults.'}
        </p>
      </div>

      {mode === 'profile' ? (
        <Card className="p-6 space-y-6">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-[#F1EDFF] border border-[#E0D7FF] text-[#5746F5] text-2xl font-extrabold flex items-center justify-center">
              {user?.name ? user.name[0].toUpperCase() : <User className="w-7 h-7" />}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-[#34334B]">{user?.name}</h2>
                <Badge variant="success">Verified Presenter</Badge>
              </div>
              <p className="text-xs text-[#6E6D85] flex items-center gap-1.5 mt-1">
                <Mail className="w-3.5 h-3.5" />
                {user?.email}
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-[#E6E6F0] grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-[#FAFAFD] border border-[#E6E6F0]">
              <div className="text-[#6E6D85] mb-1">Account ID</div>
              <div className="font-mono text-[#34334B] truncate">{user?.id || '—'}</div>
            </div>
            <div className="p-4 rounded-xl bg-[#E8F6F0]/60 border border-[#CBEAD9]">
              <div className="text-[#1D6B4F] mb-1 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" />
                Authentication
              </div>
              <div className="font-semibold text-[#1D6B4F]">JWT + HTTP-Only Session</div>
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <Button variant="danger" size="sm" onClick={onLogout} className="gap-1.5">
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </Button>
          </div>
        </Card>
      ) : (
        <Card className="p-6 space-y-4">
          <div className="flex items-center gap-2.5 pb-3 border-b border-[#E6E6F0]">
            <Sliders className="w-4 h-4 text-[#5746F5]" />
            <h2 className="text-sm font-bold text-[#34334B]">Interface &amp; Session Defaults</h2>
          </div>

          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between p-3.5 rounded-xl bg-[#FAFAFD] border border-[#E6E6F0]">
              <div>
                <div className="font-semibold text-[#34334B]">Theme</div>
                <div className="text-[#6E6D85]">Crystal Aurora — Soft Luxury Light</div>
              </div>
              <Badge variant="default">Active</Badge>
            </div>
            <div className="flex items-center justify-between p-3.5 rounded-xl bg-[#FAFAFD] border border-[#E6E6F0]">
              <div>
                <div className="font-semibold text-[#34334B]">Real-Time Transport</div>
                <div className="text-[#6E6D85]">Socket.IO WebSocket + HTTP Fallback</div>
              </div>
              <Badge variant="success">Enabled</Badge>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
