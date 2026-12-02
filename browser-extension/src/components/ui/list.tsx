import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/src/lib/utils';

const listVariants = cva(
  'list-inside text-foreground/90 leading-relaxed [&>li]:transition-colors',
  {
    variants: {
      variant: {
        default: 'list-disc list-inside text-foreground/90',
        none: 'list-none',
        square: 'list-square list-inside text-foreground/90',
        decimal: 'list-decimal list-inside text-foreground/90',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

const itemVariants = cva(
  'relative cursor-default select-none text-foreground/90 first:pt-0 last:pb-0',
  {
    variants: {
      variant: {
        default: 'text-foreground/90',
        muted: 'text-muted-foreground/80',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);

export interface ListProps extends React.ComponentProps<'ul'>, VariantProps<typeof listVariants> {}

export function List({ className, variant = 'default', ...props }: ListProps) {
  return (
    <ul
      data-slot="list"
      data-variant={variant}
      className={cn(listVariants({ variant }), className)}
      {...props}
    />
  );
}

export interface ListItemProps
  extends React.ComponentProps<'li'>, VariantProps<typeof itemVariants> {}

export function ListItem({ className, variant = 'default', ...props }: ListItemProps) {
  return (
    <li
      data-slot="list-item"
      data-variant={variant}
      className={cn(itemVariants({ variant }), className)}
      {...props}
    />
  );
}

export { listVariants, itemVariants };
