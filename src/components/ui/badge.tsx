import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold leading-tight',
  {
    variants: {
      variant: {
        default: 'border-slate-300 bg-slate-100 text-slate-800',
        success: 'border-emerald-300 bg-emerald-50 text-emerald-800',
        warning: 'border-amber-300 bg-amber-50 text-amber-800',
        destructive: 'border-red-300 bg-red-50 text-red-800',
        info: 'border-blue-300 bg-blue-50 text-blue-800',
        navy: 'border-[#0b2a4a] bg-[#0b2a4a] text-white'
      }
    },
    defaultVariants: {
      variant: 'default'
    }
  }
);

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
