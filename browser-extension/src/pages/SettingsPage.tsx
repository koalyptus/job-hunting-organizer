import { useState } from 'react';
import { CampaignPanel } from '@/src/components/CampaignPanel';
import { CampaignSelector } from '@/src/components/CampaignSelector';
import { CreateCampaignPanel } from '@/src/components/CreateCampaignPanel';
import { DeleteCampaignPanel } from '@/src/components/DeleteCampaignPanel';
import { GeneralPanel } from '@/src/components/GeneralPanel';
import { GithubPanel } from '@/src/components/GithubPanel';
import { KnowledgeBasePanel } from '@/src/components/KnowledgeBasePanel';
import { LLMProviderPanel } from '@/src/components/LLMProviderPanel';
import { OfflineBanner } from '@/src/components/OfflineBanner';
import { SettingsPanel } from '@/src/components/SettingsPanel';
import { SourcesPanel } from '@/src/components/SourcesPanel';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/src/components/ui/tabs';
import { useBridgeSettings } from '@/src/hooks/useBridgeSettings';

/** Shown under the campaign picker when the bridge is not answering. */
const OFFLINE_CAMPAIGNS_ERROR = "The local bridge isn't running, so campaigns can't be loaded.";

/** Shown in the page banner when the bridge is down and saves are blocked. */
const OFFLINE_SAVE_ERROR = 'The local bridge is offline.';

/**
 * Options page content: settings grouped into tabs, currently the bridge and
 * the campaign sources. The tab bar uses the Radix Tabs primitive
 * (components/ui/tabs), not a hand-rolled implementation.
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
    renameCampaign,
    renaming,
    creating,
    deleting,
    switching,
    createCampaign,
    removeCampaign,
    refresh,
    campaignConfig,
    campaignConfigLoading,
    campaignConfigError,
    saveCampaignConfig,
    llmEntries,
    llmConfigLoading,
    llmConfigError,
    saveGlobalLlm,
    githubValues,
    githubLoading,
    githubError,
    saveGlobalGithub,
    generalValues,
    generalLoading,
    generalError,
    saveGeneral,
    testLlm,
  } = useBridgeSettings();
  const [actionError, setActionError] = useState<string | undefined>();

  const offline = reachable === false;
  const campaignError = actionError ?? (offline ? OFFLINE_CAMPAIGNS_ERROR : campaignsError);

  function handleCampaignChange(next: string): void {
    setActionError(undefined);
    void switchCampaign(next).catch((err: unknown) => {
      setActionError(err instanceof Error ? err.message : 'Could not switch campaign.');
    });
  }

  async function handleCreateCampaign(name: string): Promise<void> {
    // A previous switch failure lives in the page-level banner; a successful
    // create (or the create's own error, shown by the form) supersedes it.
    setActionError(undefined);
    await createCampaign(name);
  }

  const [renameFocusNonce, setRenameFocusNonce] = useState(0);

  async function handleRename(from: string, to: string): Promise<void> {
    await renameCampaign(from, to);
    // The panel remounts with the new campaign name; focus the name field so
    // focus does not fall to <body>.
    setRenameFocusNonce((nonce) => nonce + 1);
  }

  return (
    <Tabs defaultValue="bridge" className="flex flex-col gap-4 p-4 text-sm">
      <h1 className="text-lg font-semibold">Settings</h1>

      {offline ? (
        <OfflineBanner message={OFFLINE_SAVE_ERROR} onRetry={() => void refresh()} />
      ) : null}

      <TabsList>
        <TabsTrigger value="general">General</TabsTrigger>
        <TabsTrigger value="bridge">Bridge</TabsTrigger>
        <TabsTrigger value="sources">Sources</TabsTrigger>
        <TabsTrigger value="knowledge-base">Knowledge base</TabsTrigger>
        <TabsTrigger value="campaign">Campaign</TabsTrigger>
        <TabsTrigger value="llm">LLM</TabsTrigger>
        <TabsTrigger value="github">GitHub</TabsTrigger>
      </TabsList>

      <TabsContent value="general">
        <GeneralPanel
          values={generalValues}
          loading={generalLoading}
          error={generalError}
          disabled={offline}
          onRefresh={refresh}
          onSave={saveGeneral}
        />
      </TabsContent>

      <TabsContent value="bridge">
        <SettingsPanel
          url={url}
          reachable={reachable}
          onSave={saveUrl}
          onRefresh={refresh}
          disabled={offline}
        />
      </TabsContent>

      <TabsContent value="sources">
        <div className="flex flex-col gap-6">
          <CampaignSelector
            campaigns={campaigns}
            campaign={campaign}
            disabled={
              offline ||
              loading ||
              campaigns.length === 0 ||
              renaming ||
              creating ||
              deleting ||
              switching
            }
            loading={loading}
            error={campaignError}
            onChange={handleCampaignChange}
          />

          <SourcesPanel
            key={campaign}
            cvPath={campaignConfig.cvPath}
            linkedinUrl={campaignConfig.linkedinUrl}
            loading={campaignConfigLoading}
            error={campaignConfigError}
            disabled={
              offline ||
              campaignConfigError !== undefined ||
              renaming ||
              creating ||
              deleting ||
              switching
            }
            onSave={saveCampaignConfig}
          />
        </div>
      </TabsContent>

      <TabsContent value="knowledge-base">
        <div className="flex flex-col gap-6">
          <CampaignSelector
            campaigns={campaigns}
            campaign={campaign}
            disabled={
              offline ||
              loading ||
              campaigns.length === 0 ||
              renaming ||
              creating ||
              deleting ||
              switching
            }
            loading={loading}
            error={campaignError}
            onChange={handleCampaignChange}
          />

          <KnowledgeBasePanel
            key={campaign}
            values={campaignConfig.knowledgeBase}
            loading={campaignConfigLoading}
            error={campaignConfigError}
            disabled={offline || renaming || creating || deleting || switching}
            onSave={saveCampaignConfig}
          />
        </div>
      </TabsContent>

      <TabsContent value="campaign">
        <div className="flex flex-col gap-6">
          <CampaignSelector
            campaigns={campaigns}
            campaign={campaign}
            disabled={
              offline ||
              loading ||
              campaigns.length === 0 ||
              renaming ||
              creating ||
              deleting ||
              switching
            }
            loading={loading}
            error={campaignError}
            onChange={handleCampaignChange}
          />

          <CampaignPanel
            key={campaign}
            campaignName={campaign}
            loading={campaignConfigLoading}
            error={campaignConfigError}
            disabled={offline || creating || deleting || switching}
            onRename={handleRename}
            focusInputNonce={renameFocusNonce}
          />

          <CreateCampaignPanel
            disabled={offline || loading || renaming || deleting || switching}
            creating={creating}
            onCreate={handleCreateCampaign}
          />

          <DeleteCampaignPanel
            campaigns={campaigns}
            campaign={campaign}
            campaignsError={campaignsError}
            disabled={
              offline ||
              loading ||
              campaignsError !== undefined ||
              renaming ||
              creating ||
              deleting ||
              switching
            }
            deleting={deleting}
            onDelete={removeCampaign}
          />
        </div>
      </TabsContent>

      <TabsContent value="llm">
        <LLMProviderPanel
          entries={llmEntries}
          loading={llmConfigLoading}
          error={llmConfigError}
          disabled={offline}
          onRefresh={refresh}
          onSave={saveGlobalLlm}
          onTest={testLlm}
        />
      </TabsContent>

      <TabsContent value="github">
        <GithubPanel
          user={githubValues.user}
          repos={githubValues.repos}
          hasToken={githubValues.hasToken}
          loading={githubLoading}
          error={githubError}
          disabled={offline}
          onRefresh={refresh}
          onSave={saveGlobalGithub}
        />
      </TabsContent>
    </Tabs>
  );
}
