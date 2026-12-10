import { useEffect, useState } from 'react';
import type { BridgeStatus } from '@/src/hooks/useBridge';
import type { CampaignSummary } from '@/src/mcp/types';
import { Button } from '@/src/components/ui/button';
import { Badge } from '@/src/components/ui/badge';
import { List, ListItem } from '@/src/components/ui/list';

const WAIT_MS = 10 * 60_000;

/** Props for {@link CampaignsPanel}. */
export interface CampaignsPanelProps {
  /** Current bridge reachability, URL and error. */
  status: BridgeStatus;
  /** Campaign names returned by `list_campaigns`. */
  campaigns: CampaignSummary[];
  /** Error from the campaigns request, if one occurred. */
  campaignsError?: string;
  /** Whether the initial bridge reads are still in flight. */
  loading: boolean;
  /** Ask the popup hook to re-read bridge state. */
  onRefresh: () => Promise<void>;
  /** Open the extension's settings page, where the bridge is configured and started. */
  onOpenSettings: () => void;
}

/**
 * Popup view: bridge status, error and campaign names.
 *
 * All state arrives through props from `useBridge()`; the panel never calls
 * the bridge or the filesystem itself. Styled with the shadcn/ui primitives
 * (`Button`, `Badge`) from `src/components/ui`.
 *
 * @returns The campaign panel JSX.
 */
export function CampaignsPanel({
  status,
  campaigns,
  campaignsError,
  loading,
  onRefresh,
  onOpenSettings,
}: CampaignsPanelProps) {
  const [waiting, setWaiting] = useState(false);

  const openSettings = () => {
    setWaiting(true);
    onOpenSettings();
    window.setTimeout(() => setWaiting(false), WAIT_MS);
  };

  useEffect(() => {
    if (!waiting || status.ok) return;

    const id = window.setInterval(() => {
      void onRefresh();
    }, 2000);

    return () => {
      window.clearInterval(id);
    };
  }, [waiting, status.ok, onRefresh]);

  return (
    <div className="bg-background text-foreground">
      <h1 className="text-lg font-semibold">Campaigns</h1>
      {status.ok ? null : status.error !== undefined ? (
        <div className="mt-2 flex flex-col gap-2">
          <p>The local bridge isn&apos;t running.</p>
          <p className="text-xs text-muted-foreground">
            The extension doesn&apos;t start it. Its settings explain how.
          </p>
          {waiting ? (
            <p className="text-xs text-muted-foreground">
              Still waiting for the bridge to come up…
            </p>
          ) : null}
        </div>
      ) : (
        <p>Connecting…</p>
      )}
      {loading ? (
        <p>Loading…</p>
      ) : campaignsError ? (
        <Badge variant="outline">{campaignsError}</Badge>
      ) : null}
      {status.ok && campaigns.length > 0 ? (
        <List className="mt-3">
          {campaigns.map((campaign) => (
            <ListItem key={campaign.name}>{campaign.name}</ListItem>
          ))}
        </List>
      ) : null}
      {status.ok && !loading && campaigns.length === 0 && !campaignsError ? (
        <p>No campaigns returned by the bridge.</p>
      ) : null}
      <div className="mt-3 flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => void onRefresh()} disabled={loading}>
          Refresh
        </Button>
        <Button variant="outline" size="sm" onClick={openSettings}>
          Bridge settings
        </Button>
      </div>
    </div>
  );
}
