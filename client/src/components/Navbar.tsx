import { Activity, Radio, UserCheck, Users } from 'lucide-react';
import { Badge } from './ui/Badge.js';
import { Button } from './ui/Button.js';
import { useAuth } from '../context/AuthContext.js';

interface NavbarProps {
  isParticipantView?: boolean;
  onToggleParticipantView?: () => void;
}

export function Navbar({ isParticipantView, onToggleParticipantView }: NavbarProps) {
  const { user } = useAuth();

  return (
    <header className="sticky top-0 z-40 w-full border-b border-[#E6E6F0] bg-white/90 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#5746F5] flex items-center justify-center shadow-sm shadow-[#5746F5]/20">
            <Activity className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-xl tracking-tight text-[#34334B]">
                Pulse<span className="text-[#5746F5]">Vote</span>
              </span>
              <Badge variant="info">v0.1 Foundation</Badge>
            </div>
            <p className="text-xs text-[#6E6D85] font-medium hidden sm:block">
              Real-Time Interactive Presentation Platform
            </p>
          </div>
        </div>

        {/* Right Status */}
        <div className="flex items-center gap-3">
          {!user && onToggleParticipantView && (
            <Button
              size="sm"
              variant={isParticipantView ? 'outline' : 'secondary'}
              onClick={onToggleParticipantView}
              className="text-xs gap-1.5"
            >
              <Users className="w-3.5 h-3.5 text-[#5746F5]" />
              {isParticipantView ? 'Presenter Portal' : 'Join Session'}
            </Button>
          )}
          {user ? (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#E8F6F0] border border-[#CBEAD9] text-xs text-[#1D6B4F]">
              <UserCheck className="w-4 h-4 text-[#1F9D76]" />
              <span className="font-semibold">{user.name}</span>
            </div>
          ) : (
            <div className="hidden sm:flex items-center gap-2 text-xs text-[#6E6D85]">
              <Radio className="w-3.5 h-3.5 text-[#5746F5] animate-pulse" />
              <span>Presenter Portal</span>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
