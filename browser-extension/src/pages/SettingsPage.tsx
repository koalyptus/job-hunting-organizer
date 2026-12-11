import { useState } from 'react';
import { CampaignSelector } from '@/src/components/CampaignSelector';
import { OfflineBanner } from '@/src/components/OfflineBanner';
import { SettingsPanel } from '@/src/components/SettingsPanel';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/src/components/ui/tabs';
import { useBridgeSettings } from '@/src/hooks/useBridgeSettings';

/** Shown under the campaign picker when the bridge is not answering. */
const OFFLINE_CAMPAIGNS_ERROR = "The local bridge isn't running, so campaigns can't be loaded.";

/** Shown in the page banner when the bridge is down and saves are blocked. */
const OFFLINE_SAVE_ERROR = 'The local bridge is offline, so saves are disabled.';

/**
 * Options page content: settings grouped into tabs, currently the bridge.
 * The tab bar uses the Radix Tabs primitive (components/ui/tabs), not a
 * hand-rolled implementation.
 *
 * @returns The settings page.
 */
export function SettingsPage() {
  const {
    url,
    reachable,
    campaigns,
    campaign,
    campaignsError,
    loading,
    saveUrl,
    switchCampaign,
    refresh,
  } = useBridgeSettings();
  const [actionError, setActionError] = useState<string | undefined>();

  const offline = reachable === false;
  const error = actionError ?? (offline ? OFFLINE_CAMPAIGNS_ERROR : campaignsError);

  function handleCampaignChange(next: string): void {
    setActionError(undefined);
    void switchCampaign(next).catch((err: unknown) => {
      setActionError(err instanceof Error ? err.message : 'Could not switch campaign.');
    });
  }

  return (
    <Tabs defaultValue="bridge" className="flex flex-col gap-4 p-4 text-sm">
      <h1 className="text-lg font-semibold">Settings</h1>

      {offline ? (
        <OfflineBanner message={OFFLINE_SAVE_ERROR} onRetry={() => void refresh()} />
      ) : null}

      <CampaignSelector
        campaigns={campaigns}
        campaign={campaign}
        disabled={offline || loading || campaigns.length === 0}
        loading={loading}
        error={error}
        onChange={handleCampaignChange}
      />

      <TabsList>
        <TabsTrigger value="bridge">Bridge</TabsTrigger>
      </TabsList>

      <TabsContent value="bridge">
        <SettingsPanel
          url={url}
          reachable={reachable}
          onSave={saveUrl}
          onRefresh={refresh}
          disabled={offline}
        />
      </TabsContent>
    </Tabs>
  );
}
