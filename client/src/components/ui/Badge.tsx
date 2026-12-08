import React from 'react';
import { cn } from '../../lib/utils.js';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'default' | 'success' | 'warning' | 'info';
}

export function Badge({
  className,
  variant = 'default',
  children,
  ...props
}: BadgeProps) {
  const variants = {
    default: 'bg-[#F1EDFF] text-[#34334B] border-[#E0D7FF]',
    success: 'bg-[#E8F6F0] text-[#1D6B4F] border-[#CBEAD9]',
    warning: 'bg-[#FFF7DC] text-[#7F5A12] border-[#F2E2A9]',
    info: 'bg-[#EAF3FF] text-[#28568C] border-[#CFE1FA]',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border',
        variants[variant],
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
}
