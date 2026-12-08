import React from 'react';
import { cn } from '../../lib/utils.js';

export function Card({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-2xl border border-[#E6E6F0] bg-white p-6 text-[#34334B] shadow-soft',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}
