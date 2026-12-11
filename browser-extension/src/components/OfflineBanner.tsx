import { WifiOff } from 'lucide-react';
import { Button } from '@/src/components/ui/button';
import { cn } from '@/src/lib/utils';

export interface OfflineBannerProps {
  /** Explains what is unavailable and what the user should do. */
  message: string;
  /** When provided, renders a Retry button that calls it. */
  onRetry?: () => void;
  /** Label for the Retry button; defaults to "Retry". */
  retryLabel?: string;
  className?: string;
}

/**
 * Banner shown when the local bridge is unreachable, with an optional retry.
 *
 * @param props - Component props.
 * @returns The offline banner.
 */
export function OfflineBanner({
  message,
  onRetry,
  retryLabel = 'Retry',
  className,
}: OfflineBannerProps) {
  return (
    <div
      role="alert"
      className={cn(
        'bg-destructive/10 text-destructive flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/30 px-3 py-2 text-xs',
        className,
      )}
    >
      <span className="flex items-center gap-2">
        <WifiOff className="size-4 shrink-0" aria-hidden="true" />
        <span>{message}</span>
      </span>
      {onRetry !== undefined ? (
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          {retryLabel}
        </Button>
      ) : null}
    </div>
  );
}
