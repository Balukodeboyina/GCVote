import React from 'react';
import { cn } from '../../lib/utils.js';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', children, ...props }, ref) => {
    const baseStyles =
      'inline-flex items-center justify-center font-medium transition-all rounded-xl focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-white disabled:opacity-50 disabled:pointer-events-none active:scale-[0.98]';

    const variants = {
      primary:
        'bg-[#5746F5] text-white hover:bg-[#4838DB] focus:ring-[#5746F5]/40 shadow-sm shadow-[#5746F5]/20',
      secondary:
        'bg-[#EAF3FF] text-[#34334B] hover:bg-[#DCEBFF] focus:ring-[#5746F5]/30 border border-[#D4E4FC]',
      outline:
        'bg-white border border-[#E2E2EC] text-[#34334B] hover:bg-[#FAFAFD] hover:border-[#CFCFE0] focus:ring-[#5746F5]/30 shadow-xs',
      ghost:
        'text-[#5A5973] hover:bg-[#F1EDFF]/60 hover:text-[#34334B] focus:ring-[#5746F5]/30',
      danger:
        'bg-[#FFF1E5] text-[#B93829] border border-[#F7D7BE] hover:bg-[#FFE4CE] focus:ring-[#D94E67]/30',
    };

    const sizes = {
      sm: 'text-xs px-3 py-1.5 gap-1.5',
      md: 'text-sm px-4 py-2 gap-2',
      lg: 'text-base px-6 py-3 gap-2.5',
    };

    return (
      <button
        ref={ref}
        className={cn(baseStyles, variants[variant], sizes[size], className)}
        {...props}
      >
        {children}
      </button>
    );
  }
);

Button.displayName = 'Button';
