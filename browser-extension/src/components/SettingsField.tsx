import type { ReactNode } from 'react';
import { Badge } from '@/src/components/ui/badge';
import { cn } from '@/src/lib/utils';

/** How present a field's value is. */
export type FieldStatus = 'set' | 'kept' | 'not-set';

const STATUS_LABEL: Record<FieldStatus, string> = {
  set: 'Set',
  kept: 'Kept',
  'not-set': 'Not set',
};

const STATUS_VARIANT: Record<FieldStatus, 'secondary' | 'outline'> = {
  set: 'secondary',
  kept: 'secondary',
  'not-set': 'outline',
};

export interface SettingsFieldProps {
  /** id of the control the label points at. */
  id: string;
  /** Visible label. */
  label: string;
  /** Helper text shown under the control. */
  description?: string;
  /** Inline validation error. */
  error?: string;
  /** id of the error element, for `aria-describedby` when the control has one. */
  errorId?: string;
  /** Present-value badge shown next to the label. */
  status?: FieldStatus;
  /** The control itself. */
  children: ReactNode;
  className?: string;
}

/**
 * Shared layout for one Settings field: label, optional present-value badge,
 * helper text, validation error, and the caller's control.
 *
 * @param props - Component props.
 * @returns The field block.
 */
export function SettingsField({
  id,
  label,
  description,
  error,
  errorId,
  status,
  children,
  className,
}: SettingsFieldProps) {
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-xs font-medium">
          {label}
        </label>
        {status !== undefined ? (
          <Badge variant={STATUS_VARIANT[status]}>{STATUS_LABEL[status]}</Badge>
        ) : null}
      </div>
      {children}
      {description !== undefined ? (
        <p id={`${id}-description`} className="text-xs text-muted-foreground">
          {description}
        </p>
      ) : null}
      {error !== undefined ? (
        <p id={errorId} role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
