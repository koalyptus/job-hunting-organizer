import type { BridgeStatus } from '@/src/hooks/useBridge';
import type { CampaignSummary } from '@/src/mcp/types';

/** Props for {@link CampaignsPanel}. */
export interface CampaignsPanelProps {
  /** Current bridge reachability, URL and error. */
  status: BridgeStatus;
  /** Campaign names returned by `list_campaigns`. */
  campaigns: CampaignSummary[];
  /** Whether the initial bridge reads are still in flight. */
  loading: boolean;
  /** Ask the popup hook to re-read bridge state. */
  onRefresh: () => Promise<void>;
}

/**
 * Popup view: bridge status, configured URL, error and campaign names.
 *
 * All state arrives through props from `useBridge()`; the panel never calls
 * the bridge or the filesystem itself.
 *
 * @returns The campaign panel JSX.
 */
export function CampaignsPanel({ status, campaigns, loading, onRefresh }: CampaignsPanelProps) {
  return (
    <div className="min-h-screen bg-jho-bg text-jho-text p-4">
      <h1 className="text-lg font-semibold">Campaigns</h1>
      <p>{status.ok ? 'Bridge connected' : 'Bridge unreachable'}</p>
      <p>Bridge URL: {status.url}</p>
      {status.error === undefined ? null : (
        <p role="alert" className="text-red-700">
          {status.error}
        </p>
      )}
      {loading ? <p>Loading…</p> : null}
      {status.ok && campaigns.length > 0 ? (
        <ul className="mt-3 list-disc pl-5">
          {campaigns.map((campaign) => (
            <li key={campaign.name}>{campaign.name}</li>
          ))}
        </ul>
      ) : null}
      {status.ok && !loading && campaigns.length === 0 ? (
        <p>No campaigns returned by the bridge.</p>
      ) : null}
      <button type="button" className="mt-3" onClick={() => void onRefresh()} disabled={loading}>
        Refresh
      </button>
    </div>
  );
}
