import { useCallback, useEffect, useRef, useState } from 'react';
import type { BridgeRequest, BridgeResponse } from '@/src/bridge/messages';
import type { CampaignConfigPatch, CampaignConfigValues } from '@/src/lib/settings/sources';
import type { GithubConfigPatch, GithubConfigValues } from '@/src/lib/settings/github';
import type {
  LlmEntryConfig,
  LlmListPatch,
  LlmTestRequest,
  LlmTestResult,
} from '@/src/lib/settings/llm';
import type { GeneralConfigPatch, GeneralConfigValues } from '@/src/lib/settings/general';
import { BRIDGE_URL_ERROR, DEFAULT_CAMPAIGN, isValidBridgeUrl } from '@/src/bridge/settings';

/** Campaign list read result: the names, plus why the read failed when it did. */
interface CampaignsRead {
  names: string[];
  error?: string;
}

/**
 * Read the campaign list through the bridge.
 *
 * @param response - The `bridge/campaigns` reply, or undefined when the worker
 * did not answer.
 * @returns The campaign names, or an empty list with the failure reason.
 */
function readCampaigns(response: BridgeResponse | undefined): CampaignsRead {
  if (response?.type !== 'bridge/campaigns') {
    return { names: [], error: 'Failed to read campaigns.' };
  }

  if (!response.ok) {
    return { names: [], error: response.error };
  }

  const rows: unknown[] = Array.isArray(response.campaigns) ? response.campaigns : [];
  const names = rows
    .filter(
      (row): row is { name: string } =>
        typeof (row as { name?: unknown } | null)?.name === 'string',
    )
    .map((row) => row.name);

  return { names };
}

/** Result of a confirmed campaign removal. */
export interface RemoveCampaignResult {
  /** Always true when returned: the bridge confirmed the deletion. */
  removed: true;
  /** True when the campaign list was re-read successfully after the deletion. */
  refreshed: boolean;
}

/** State exposed by {@link useBridgeSettings}. */
export interface BridgeSettingsState {
  /** Configured bridge address, empty until the bridge replies. */
  url: string;
  /** Whether the bridge answered, or null while the first reply is in flight. */
  reachable: boolean | null;
  /** Campaign names returned by `list_campaigns`, empty while unknown. */
  campaigns: string[];
  /** Active campaign, as reported by the bridge. */
  campaign: string;
  /** Why the campaign list failed, when it did. */
  campaignsError?: string;
  /** Current CV path and LinkedIn URL of the active campaign. */
  campaignConfig: CampaignConfigValues;
  /** True while the campaign config read is in flight. */
  campaignConfigLoading: boolean;
  /** Why the campaign config read failed, when it did. */
  campaignConfigError?: string;
  /** Current LLM providers, without API keys. */
  llmEntries: LlmEntryConfig[];
  /** True while the LLM list read is in flight. */
  llmConfigLoading: boolean;
  /** Why the LLM list read failed, when it did. */
  llmConfigError?: string;
  /** Current GitHub user, repos, and whether a token is stored. */
  githubValues: GithubConfigValues;
  /** True while the GitHub read is in flight. */
  githubLoading: boolean;
  /** Why the GitHub read failed, when it did. */
  githubError?: string;
  /** Current general settings (logging and fetch timeout). */
  generalValues: GeneralConfigValues;
  /** True while the general settings read is in flight. */
  generalLoading: boolean;
  /** Why the general settings read failed, when it did. */
  generalError?: string;
  /** True while the initial bridge read is in flight. */
  loading: boolean;
  /**
   * True while a campaign rename is in flight, including its post-success
   * read, so campaign pickers stay disabled for the whole lifecycle.
   */
  renaming: boolean;
  /**
   * True while a campaign creation is in flight, including its switch and
   * post-success read, so the create form stays disabled for the whole
   * lifecycle.
   */
  creating: boolean;
  /**
   * True while a campaign deletion is in flight, including its post-success
   * read, so the delete action, the create form and the campaign pickers stay
   * disabled for the whole lifecycle.
   */
  deleting: boolean;
  /**
   * True while a campaign switch is in flight, including its post-success
   * read, so the create form and campaign pickers stay disabled for the
   * whole lifecycle.
   */
  switching: boolean;
  /**
   * Persist a bridge address and refresh the bridge state.
   *
   * @param url - Candidate address; trimmed before validation.
   * @throws {Error} When the address is not a local URL or the bridge rejects it.
   */
  saveUrl: (url: string) => Promise<void>;
  /**
   * Persist the active campaign and reload the bridge state.
   *
   * @param campaign - Campaign name to switch to.
   * @throws {Error} When the bridge refuses the change or sends an unexpected reply.
   */
  switchCampaign: (campaign: string) => Promise<void>;
  /**
   * Rename the active campaign through the bridge and reload the bridge state.
   *
   * @param from - Current campaign name; the bridge refuses a stale one.
   * @param to - New campaign name; the bridge validates and renames the folder.
   * @throws {Error} When the bridge refuses the rename or sends an unexpected reply.
   */
  renameCampaign: (from: string, to: string) => Promise<void>;
  /**
   * Delete a non-active campaign through the bridge and reload the bridge
   * state. The bridge refuses the active campaign and the last campaign; the
   * backend keeps final authority.
   *
   * A confirmed removal is returned even when the post-deletion read fails;
   * `refreshed` then reports that the campaign list was not reloaded.
   *
   * @param campaign - Campaign to delete; must not be the active campaign.
   * @returns `{ removed: true, refreshed }` when the bridge confirmed the
   * deletion.
   * @throws {Error} When the bridge refuses the deletion, sends an unexpected
   * reply, or the bridge transport fails.
   */
  removeCampaign: (campaign: string) => Promise<RemoveCampaignResult>;
  /**
   * Create a campaign, switch the extension to it and reload the bridge state.
   *
   * @param name - New campaign name; the backend validates it and refuses an
   * existing or invalid name.
   * @throws {Error} When the bridge refuses the creation or the switch, or
   * sends an unexpected reply.
   */
  createCampaign: (name: string) => Promise<void>;
  /**
   * Merge a campaign config patch (sources or advanced paths) and refresh
   * the bridge state.
   *
   * @param patch - Section patch in the form `update_campaign_config` expects.
   * @throws {Error} When the bridge rejects the patch or the save fails.
   */
  saveCampaignConfig: (patch: CampaignConfigPatch) => Promise<void>;
  /**
   * Merge a full LLM list patch and refresh the bridge state.
   *
   * @param patch - The list patch in the form `update_config` expects.
   * @throws {Error} When the bridge rejects the patch or the save fails.
   */
  saveGlobalLlm: (patch: LlmListPatch) => Promise<void>;
  /**
   * Merge a github patch and refresh the bridge state.
   *
   * @param patch - The github patch in the form `update_config` expects.
   * @throws {Error} When the bridge rejects the patch or the save fails.
   */
  saveGlobalGithub: (patch: GithubConfigPatch) => Promise<void>;
  /**
   * Merge a general settings patch (logging and fetch timeout) and refresh
   * the bridge state.
   *
   * @param patch - The patch in the form `update_config` expects.
   * @throws {Error} When the bridge rejects the patch or the save fails.
   */
  saveGeneral: (patch: GeneralConfigPatch) => Promise<boolean>;
  /**
   * Test one provider connection without exposing the stored key.
   *
   * @param request - Entry index and/or overrides; omit `apiKey` to use the stored key.
   * @returns The test result, or a sanitized error.
   */
  testLlm: (request: LlmTestRequest) => Promise<LlmTestResult>;
  /** Re-read the address, reachability and campaign list. */
  refresh: () => Promise<void>;
}

/**
 * Send a message to the background worker and narrow the reply.
 *
 * @param request - Message to send.
 * @returns The decoded response, or `undefined` if the worker did not reply.
 */
async function send(request: BridgeRequest): Promise<BridgeResponse | undefined> {
  const response: unknown = await browser.runtime.sendMessage(request);

  return typeof response === 'object' && response !== null
    ? (response as BridgeResponse)
    : undefined;
}

/**
 * Bridge settings state: the configured address, whether the bridge answers,
 * the available campaigns, and the actions that save a new address or switch
 * the active campaign.
 *
 * @returns The current settings state and the actions.
 */
interface ReadResult {
  /** True when every section read succeeded. */
  ok: boolean;
  /** True when the general settings read succeeded. */
  generalOk: boolean;
}

export function useBridgeSettings(): BridgeSettingsState {
  const [url, setUrl] = useState('');
  const [reachable, setReachable] = useState<boolean | null>(null);
  const [campaigns, setCampaigns] = useState<string[]>([]);
  const [campaign, setCampaign] = useState(DEFAULT_CAMPAIGN);
  const [campaignsError, setCampaignsError] = useState<string | undefined>();
  const [campaignConfig, setCampaignConfig] = useState<CampaignConfigValues>({
    cvPath: '',
    linkedinUrl: '',
    knowledgeBase: { dir: '', maxChars: '', sources: [] },
  });
  const [campaignConfigLoading, setCampaignConfigLoading] = useState(true);
  const [campaignConfigError, setCampaignConfigError] = useState<string | undefined>();
  const [llmEntries, setLlmEntries] = useState<LlmEntryConfig[]>([]);
  const [llmConfigLoading, setLlmConfigLoading] = useState(true);
  const [llmConfigError, setLlmConfigError] = useState<string | undefined>();
  const [githubValues, setGithubValues] = useState<GithubConfigValues>({
    user: '',
    repos: [],
    hasToken: false,
  });
  const [githubLoading, setGithubLoading] = useState(true);
  const [githubError, setGithubError] = useState<string | undefined>();
  const [generalValues, setGeneralValues] = useState<GeneralConfigValues>({
    level: 'info',
    file: '',
    disableFileLogging: false,
    redactPaths: [],
    timeoutMs: 30_000,
  });
  const [generalLoading, setGeneralLoading] = useState(true);
  const [generalError, setGeneralError] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);
  const [renaming, setRenaming] = useState(false);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [switching, setSwitching] = useState(false);

  const runRead = useCallback(async (): Promise<ReadResult> => {
    setLoading(true);
    setCampaignConfigLoading(true);
    setGithubLoading(true);
    setGeneralLoading(true);

    let ok: boolean;
    let generalOk = true;
    let statusResponse: BridgeResponse | undefined;

    try {
      statusResponse = await send({ type: 'bridge/status' });
    } catch {
      setReachable(false);
      setCampaign(DEFAULT_CAMPAIGN);
      setCampaigns([]);
      setCampaignsError('Could not read campaigns.');
      setCampaignConfigLoading(false);
      setLlmConfigLoading(false);
      setGithubLoading(false);
      setGeneralLoading(false);
      setLoading(false);
      return { ok: false, generalOk: false };
    }

    if (statusResponse?.type === 'bridge/status') {
      setUrl(statusResponse.url);
      setReachable(statusResponse.ok);
      ok = statusResponse.ok;
    } else {
      setReachable(false);
      ok = false;
    }

    let campaignsResponse: BridgeResponse | undefined;

    try {
      campaignsResponse = await send({ type: 'bridge/campaigns' });
    } catch {
      campaignsResponse = undefined;
    }

    const result = readCampaigns(campaignsResponse);
    setCampaigns(result.names);
    setCampaignsError(result.error);
    if (result.error !== undefined) ok = false;

    let configResponse: BridgeResponse | undefined;

    try {
      configResponse = await send({ type: 'bridge/campaignConfig' });
    } catch {
      configResponse = undefined;
    }

    if (configResponse?.type === 'bridge/campaignConfig') {
      if (configResponse.ok) {
        setCampaignConfig({
          cvPath: configResponse.cvPath,
          linkedinUrl: configResponse.linkedinUrl,
          knowledgeBase: configResponse.knowledgeBase,
        });
        setCampaignConfigError(undefined);
      } else {
        setCampaignConfigError(configResponse.error);
      }
    } else {
      setCampaignConfigError('Failed to read campaign settings.');
    }
    setCampaignConfigLoading(false);

    let llmResponse: BridgeResponse | undefined;

    try {
      llmResponse = await send({ type: 'bridge/globalLlmConfig' });
    } catch {
      llmResponse = undefined;
    }

    if (llmResponse?.type === 'bridge/globalLlmConfig') {
      if (llmResponse.ok) {
        setLlmEntries(llmResponse.llm);
        setLlmConfigError(undefined);
      } else {
        setLlmConfigError(llmResponse.error);
      }
    } else {
      setLlmConfigError('Failed to read LLM settings.');
    }
    setLlmConfigLoading(false);

    let githubResponse: BridgeResponse | undefined;

    try {
      githubResponse = await send({ type: 'bridge/globalGithubConfig' });
    } catch {
      githubResponse = undefined;
    }

    if (githubResponse?.type === 'bridge/globalGithubConfig') {
      if (githubResponse.ok) {
        setGithubValues({
          user: githubResponse.user,
          repos: githubResponse.repos,
          hasToken: githubResponse.hasToken,
        });
        setGithubError(undefined);
      } else {
        setGithubError(githubResponse.error);
      }
    } else {
      setGithubError('Failed to read GitHub settings.');
    }
    setGithubLoading(false);

    let generalResponse: BridgeResponse | undefined;

    try {
      generalResponse = await send({ type: 'bridge/globalGeneralConfig' });
    } catch {
      generalResponse = undefined;
    }

    if (generalResponse?.type === 'bridge/globalGeneralConfig') {
      if (generalResponse.ok) {
        setGeneralValues({
          level: generalResponse.level,
          file: generalResponse.file,
          disableFileLogging: generalResponse.disableFileLogging,
          redactPaths: generalResponse.redactPaths,
          timeoutMs: generalResponse.timeoutMs,
        });
        setGeneralError(undefined);
      } else {
        setGeneralError(generalResponse.error);
        generalOk = false;
      }
    } else {
      setGeneralError('Failed to read general settings.');
      generalOk = false;
    }
    setGeneralLoading(false);

    setCampaign(
      statusResponse?.type === 'bridge/status' ? statusResponse.campaign : DEFAULT_CAMPAIGN,
    );
    setLoading(false);
    return { ok, generalOk };
  }, []);

  // Serialise reads so a refresh issued during a rename cannot finish after
  // the rename's read and restore the previous active campaign.
  const readQueue = useRef<Promise<ReadResult>>(
    Promise.resolve<ReadResult>({ ok: true, generalOk: true }),
  );

  const readDetailed = useCallback((): Promise<ReadResult> => {
    const result = readQueue.current.then(runRead);
    readQueue.current = result;
    return result;
  }, [runRead]);

  const read = useCallback(
    (): Promise<boolean> => readDetailed().then((result) => result.ok),
    [readDetailed],
  );

  const refresh = useCallback(async () => {
    await read();
  }, [read]);

  useEffect(() => {
    void read();
  }, [read]);

  const inFlightSaves = useRef<Set<Promise<void>>>(new Set());

  const waitForConfigSave = useCallback(async () => {
    const pending = [...inFlightSaves.current];
    if (pending.length === 0) return;
    await Promise.allSettled(pending);
  }, []);

  const saveUrl = useCallback(
    async (next: string) => {
      const trimmed = next.trim();

      if (!isValidBridgeUrl(trimmed)) {
        throw new Error(BRIDGE_URL_ERROR);
      }

      const response = await send({ type: 'bridge/setBridgeUrl', url: trimmed });

      if (response?.type === 'bridge/error') {
        throw new Error(response.error);
      }

      if (response?.type !== 'bridge/setting') {
        throw new Error('Could not save the bridge address.');
      }

      await read();
    },
    [read],
  );

  const switchCampaign = useCallback(
    async (next: string) => {
      setSwitching(true);
      try {
        await waitForConfigSave();

        const response = await send({ type: 'bridge/setCampaign', campaign: next });

        if (response?.type === 'bridge/error') {
          throw new Error(response.error);
        }

        if (response?.type !== 'bridge/setting') {
          throw new Error('Could not switch campaign.');
        }

        setCampaign(next);
        const loaded = await read();
        if (!loaded) {
          throw new Error(
            'Could not switch campaign; the bridge did not confirm the new campaign.',
          );
        }
      } finally {
        setSwitching(false);
      }
    },
    [read, waitForConfigSave],
  );

  const saveCampaignConfig = useCallback(
    async (patch: CampaignConfigPatch) => {
      const run = async () => {
        const response = await send({ type: 'bridge/setCampaignConfig', patch });

        if (response?.type === 'bridge/error') {
          throw new Error(response.error);
        }

        if (response?.type !== 'bridge/setting') {
          throw new Error('Could not save the campaign settings.');
        }

        await read();
      };

      const promise = run();
      inFlightSaves.current.add(promise);

      try {
        await promise;
      } finally {
        inFlightSaves.current.delete(promise);
      }
    },
    [read],
  );

  const renameCampaign = useCallback(
    async (from: string, to: string) => {
      setRenaming(true);
      try {
        let response: BridgeResponse | undefined;

        try {
          response = await send({ type: 'bridge/renameCampaign', from, to });
        } catch {
          throw new Error('Could not reach the extension.');
        }

        if (response?.type === 'bridge/error') {
          throw new Error(response.error);
        }

        if (response?.type !== 'bridge/renameCampaign') {
          throw new Error('Could not rename the campaign.');
        }

        if (!response.ok) {
          throw new Error(response.error);
        }

        const loaded = await read();
        if (!loaded) {
          throw new Error(
            'Could not refresh after renaming; the bridge did not confirm the new campaign.',
          );
        }
      } finally {
        setRenaming(false);
      }
    },
    [read],
  );

  const removeCampaign = useCallback(
    async (campaign: string): Promise<RemoveCampaignResult> => {
      setDeleting(true);
      try {
        let response: BridgeResponse | undefined;

        try {
          response = await send({ type: 'bridge/removeCampaign', campaign });
        } catch {
          throw new Error('Could not reach the extension.');
        }

        if (response?.type === 'bridge/error') {
          throw new Error(response.error);
        }

        if (response?.type !== 'bridge/removeCampaign') {
          throw new Error('Could not delete the campaign.');
        }

        if (!response.ok) {
          throw new Error(response.error);
        }

        // The bridge confirmed the deletion, so the operation succeeded even
        // if the follow-up read fails; report the refresh instead of throwing
        // so the UI does not offer to retry a completed deletion.
        const refreshed = await read();
        return { removed: true, refreshed };
      } finally {
        setDeleting(false);
      }
    },
    [read],
  );

  const createCampaign = useCallback(
    async (name: string) => {
      setCreating(true);
      try {
        await waitForConfigSave();

        let response: BridgeResponse | undefined;

        try {
          response = await send({ type: 'bridge/createCampaign', campaign: name });
        } catch {
          throw new Error('Could not reach the extension.');
        }

        if (response?.type === 'bridge/error') {
          throw new Error(response.error);
        }

        if (response?.type !== 'bridge/createCampaign') {
          throw new Error('Could not create the campaign.');
        }

        if (!response.ok) {
          throw new Error(response.error);
        }

        const created = response.campaign;
        let switched: BridgeResponse | undefined;

        try {
          switched = await send({ type: 'bridge/setCampaign', campaign: created });
        } catch {
          await read();
          throw new Error(
            `Campaign "${created}" was created, but it could not be activated. Switch to it from the Campaign picker.`,
          );
        }

        if (switched?.type === 'bridge/error') {
          await read();
          throw new Error(
            `Campaign "${created}" was created, but it could not be activated. ${switched.error} Switch to it from the Campaign picker.`,
          );
        }

        if (switched?.type !== 'bridge/setting') {
          await read();
          throw new Error(
            `Campaign "${created}" was created, but it could not be activated. Switch to it from the Campaign picker.`,
          );
        }

        const loaded = await read();
        if (!loaded) {
          throw new Error(
            `Campaign "${created}" was created, but the extension could not confirm it is active. Switch to it from the Campaign picker.`,
          );
        }

        let status: BridgeResponse | undefined;
        try {
          status = await send({ type: 'bridge/status' });
        } catch {
          status = undefined;
        }

        if (status?.type !== 'bridge/status' || !status.ok || status.campaign !== created) {
          throw new Error(
            `Campaign "${created}" was created, but the extension could not confirm it is active. Switch to it from the Campaign picker.`,
          );
        }
      } finally {
        setCreating(false);
      }
    },
    [read, waitForConfigSave],
  );

  const saveGlobalLlm = useCallback(
    async (patch: LlmListPatch) => {
      const response = await send({ type: 'bridge/setGlobalLlm', llm: patch.llm });

      if (response?.type === 'bridge/error') {
        throw new Error(response.error);
      }

      if (response?.type !== 'bridge/setting') {
        throw new Error('Could not save the LLM settings.');
      }

      await read();
    },
    [read],
  );

  const saveGlobalGithub = useCallback(
    async (patch: GithubConfigPatch) => {
      const response = await send({ type: 'bridge/setGlobalGithub', patch });

      if (response?.type === 'bridge/error') {
        throw new Error(response.error);
      }

      if (response?.type !== 'bridge/setting') {
        throw new Error('Could not save the GitHub settings.');
      }

      await read();
    },
    [read],
  );

  const saveGeneral = useCallback(
    async (patch: GeneralConfigPatch): Promise<boolean> => {
      const response = await send({ type: 'bridge/setGlobalGeneral', patch });

      if (response?.type === 'bridge/error') {
        throw new Error(response.error);
      }

      if (response?.type !== 'bridge/setting') {
        throw new Error('Could not save the general settings.');
      }

      const result = await readDetailed();
      return result.generalOk;
    },
    [readDetailed],
  );

  const testLlm = useCallback(async (request: LlmTestRequest) => {
    try {
      const response = await send({ type: 'bridge/testLlm', ...request });

      if (response?.type === 'bridge/error') {
        return { ok: false, error: response.error };
      }
      if (response?.type !== 'bridge/testLlm') {
        return { ok: false, error: 'Could not test the LLM connection.' };
      }

      return response.ok ? response.result : { ok: false, error: response.error };
    } catch {
      return { ok: false, error: 'Could not test the LLM connection.' };
    }
  }, []);

  return {
    url,
    reachable,
    campaigns,
    campaign,
    campaignsError,
    campaignConfig,
    campaignConfigLoading,
    campaignConfigError,
    llmEntries,
    llmConfigLoading,
    llmConfigError,
    githubValues,
    githubLoading,
    githubError,
    generalValues,
    generalLoading,
    generalError,
    loading,
    renaming,
    creating,
    deleting,
    switching,
    createCampaign,
    removeCampaign,
    saveUrl,
    switchCampaign,
    renameCampaign,
    saveCampaignConfig,
    saveGlobalLlm,
    saveGlobalGithub,
    saveGeneral,
    testLlm,
    refresh,
  };
}
