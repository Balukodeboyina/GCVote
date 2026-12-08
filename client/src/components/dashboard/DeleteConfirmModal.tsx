import { Button } from '../ui/Button.js';
import { AlertTriangle, X } from 'lucide-react';

interface DeleteConfirmModalProps {
  isOpen: boolean;
  presentationTitle: string;
  onClose: () => void;
  onConfirm: () => Promise<void>;
  isDeleting: boolean;
}

export function DeleteConfirmModal({
  isOpen,
  presentationTitle,
  onClose,
  onConfirm,
  isDeleting,
}: DeleteConfirmModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#34334B]/30 backdrop-blur-sm animate-fadeIn">
      <div className="w-full max-w-md rounded-2xl border border-[#F7D7BE] bg-white p-6 shadow-xl relative">
        <button
          onClick={onClose}
          disabled={isDeleting}
          className="absolute top-5 right-5 p-1.5 rounded-lg text-[#6E6D85] hover:text-[#34334B] hover:bg-[#FFF1E5] transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-start gap-4 mb-5">
          <div className="p-3 rounded-xl bg-[#FFF1E5] border border-[#F7D7BE] text-[#B93829] shrink-0">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-[#34334B] mb-1">Delete Presentation</h3>
            <p className="text-xs text-[#6E6D85] leading-relaxed">
              Are you sure you want to delete <span className="text-[#34334B] font-semibold">"{presentationTitle}"</span>? This action cannot be undone.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#E6E6F0]">
          <Button
            type="button"
            variant="outline"
            size="md"
            onClick={onClose}
            disabled={isDeleting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="danger"
            size="md"
            onClick={onConfirm}
            disabled={isDeleting}
          >
            {isDeleting ? 'Deleting...' : 'Yes, Delete Presentation'}
          </Button>
        </div>
      </div>
    </div>
  );
}
