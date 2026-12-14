// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBridgeSettings, type BridgeSettingsState } from '@/src/hooks/useBridgeSettings';
import { SettingsPage } from '../SettingsPage';

vi.mock('@/src/hooks/useBridgeSettings', () => ({ useBridgeSettings: vi.fn() }));

const bridgeSettings: BridgeSettingsState = {
  url: 'http://127.0.0.1:7331/mcp',
  reachable: true,
  campaigns: ['default', 'freelance'],
  campaign: 'default',
  campaignsError: undefined,
  campaignConfig: { cvPath: '/cv/resume.pdf', linkedinUrl: 'https://www.linkedin.com/in/octocat' },
  campaignPaths: { appliedDir: '/applications', profilePath: '/profile.md' },
  campaignConfigLoading: false,
  campaignConfigError: undefined,
  llmEntries: [
    {
      baseUrl: 'http://localhost:11434/v1',
      model: 'llama3.1',
      timeoutMs: 1_200_000,
      tags: ['user=jho'],
      hasApiKey: true,
    },
  ],
  llmConfigLoading: false,
  llmConfigError: undefined,
  saveGlobalLlm: async () => {},
  githubValues: { user: 'octocat', repos: ['octocat/repo'], hasToken: true },
  githubLoading: false,
  githubError: undefined,
  saveGlobalGithub: async () => {},
  testLlm: async () => ({ ok: true }),
  loading: false,
  saveUrl: async () => {},
  switchCampaign: async () => {},
  saveCampaignConfig: async () => {},
  refresh: async () => {},
};

function renderPage(overrides: Partial<typeof bridgeSettings> = {}) {
  vi.mocked(useBridgeSettings).mockReturnValue({ ...bridgeSettings, ...overrides });
  return render(<SettingsPage />);
}

function openSources(): void {
  // Radix Tabs activates a trigger on mouse-down (and focus), not on click.
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'Sources' }));
  fireEvent.click(screen.getByRole('tab', { name: 'Sources' }));
}

function openCampaign(): void {
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'Campaign' }));
  fireEvent.click(screen.getByRole('tab', { name: 'Campaign' }));
}

function openLlm(): void {
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'LLM' }));
  fireEvent.click(screen.getByRole('tab', { name: 'LLM' }));
}

function openGithub(): void {
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'GitHub' }));
  fireEvent.click(screen.getByRole('tab', { name: 'GitHub' }));
}

function campaignSelect(): HTMLSelectElement {
  openSources();
  return screen.getByRole('combobox', { name: /campaign/i }) as HTMLSelectElement;
}

function cvInput(): HTMLInputElement {
  return screen.getByLabelText(/CV path/i) as HTMLInputElement;
}

function linkedinInput(): HTMLInputElement {
  return screen.getByLabelText(/LinkedIn URL/i) as HTMLInputElement;
}

function campaignNameInput(): HTMLInputElement {
  return screen.getByLabelText(/Campaign name/i) as HTMLInputElement;
}

function appliedInput(): HTMLInputElement {
  return screen.getByLabelText(/Applied folder/i) as HTMLInputElement;
}

function profileInput(): HTMLInputElement {
  return screen.getByLabelText(/Profile path/i) as HTMLInputElement;
}

function saveButton(): HTMLButtonElement {
  return screen.getByRole('button', { name: /save/i }) as HTMLButtonElement;
}

describe('SettingsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('wires the settings hook into the Bridge tab and the campaign picker', () => {
    renderPage();

    expect(screen.getByRole('tab', { name: 'Bridge' })).toBeTruthy();
    expect(screen.getByText('Settings')).toBeTruthy();
    expect(screen.getByText('The local bridge is running.')).toBeTruthy();
    expect(saveButton().disabled).toBe(false);
    expect((screen.getByLabelText(/bridge address/i) as HTMLInputElement).value).toBe(
      'http://127.0.0.1:7331/mcp',
    );

    openSources();

    expect(campaignSelect().value).toBe('default');
    expect(Array.from(campaignSelect().options).map((option) => option.value)).toEqual([
      'default',
      'freelance',
    ]);
  });

  it('asks the hook to switch when the user picks another campaign', async () => {
    const switchCampaign = vi.fn(async () => {});
    renderPage({ switchCampaign });

    fireEvent.change(campaignSelect(), { target: { value: 'freelance' } });

    expect(switchCampaign).toHaveBeenCalledWith('freelance');
  });

  it('shows the bridge error and disables the picker when the bridge is down', () => {
    renderPage({ reachable: false, campaigns: ['default'] });

    expect(screen.getByText('The local bridge is offline.')).toBeTruthy();
    expect(saveButton().disabled).toBe(true);

    openSources();

    expect(
      screen.getByText("The local bridge isn't running, so campaigns can't be loaded."),
    ).toBeTruthy();
    expect(campaignSelect().disabled).toBe(true);
  });

  it('retries the bridge from the offline banner', async () => {
    const refresh = vi.fn(async () => {});
    renderPage({ reachable: false, refresh });

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(refresh).toHaveBeenCalledOnce();
  });

  it('shows the campaign list error when the bridge is up but the list failed', () => {
    renderPage({ campaigns: [], campaignsError: 'Could not read campaigns.' });

    openSources();

    expect(screen.getByText('Could not read campaigns.')).toBeTruthy();
    expect(screen.queryByText('No campaigns returned by the bridge.')).toBeNull();
  });

  it('shows the empty state when the bridge is up and returned no campaigns', () => {
    renderPage({ campaigns: [] });

    openSources();

    expect(screen.getByText('No campaigns returned by the bridge.')).toBeTruthy();
    expect(campaignSelect().disabled).toBe(true);
  });

  it('keeps the picker disabled while the bridge is still loading', () => {
    renderPage({ reachable: null, campaigns: [], loading: true });

    openSources();

    expect(campaignSelect().disabled).toBe(true);
    expect(
      screen.queryByText("The local bridge isn't running, so campaigns can't be loaded."),
    ).toBeNull();
    expect(screen.queryByText('No campaigns returned by the bridge.')).toBeNull();
  });

  it('disables the picker while a reload is in flight even though the bridge is up', () => {
    renderPage({ reachable: true, loading: true });

    openSources();

    expect(campaignSelect().disabled).toBe(true);
  });

  it('shows the error when the bridge refuses the switch', async () => {
    const switchCampaign = vi.fn(async () => {
      throw new Error('Unknown campaign');
    });
    renderPage({ switchCampaign });

    fireEvent.change(campaignSelect(), { target: { value: 'freelance' } });

    expect(await screen.findByText('Unknown campaign')).toBeTruthy();
  });

  it('falls back to a generic message when the switch fails without an Error', async () => {
    const switchCampaign = vi.fn(async () => {
      throw 'Unknown campaign';
    });
    renderPage({ switchCampaign });

    fireEvent.change(campaignSelect(), { target: { value: 'freelance' } });

    expect(await screen.findByText('Could not switch campaign.')).toBeTruthy();
  });

  it('renders the campaign sources in the Sources tab', () => {
    renderPage();

    openSources();

    expect(cvInput().value).toBe('/cv/resume.pdf');
    expect(linkedinInput().value).toBe('https://www.linkedin.com/in/octocat');
    expect(screen.getAllByText('Set')).toHaveLength(2);
  });

  it('marks unset sources as not set', () => {
    renderPage({ campaignConfig: { cvPath: '', linkedinUrl: '' } });

    openSources();

    expect(cvInput().value).toBe('');
    expect(linkedinInput().value).toBe('');
    expect(screen.getAllByText('Not set')).toHaveLength(2);
  });

  it('shows the campaign config read error', () => {
    renderPage({ campaignConfigError: 'Could not read campaign config.' });

    openSources();

    expect(screen.getByText('Could not read campaign config.')).toBeTruthy();
  });

  it('disables Save when the campaign config read failed', () => {
    renderPage({ campaignConfigError: 'Could not read campaign config.' });

    openSources();

    expect(saveButton().disabled).toBe(true);
  });

  it('resets drafts when the campaign changes', () => {
    const view = renderPage();

    openSources();
    fireEvent.change(cvInput(), { target: { value: '/cv/draft.pdf' } });
    expect(cvInput().value).toBe('/cv/draft.pdf');

    vi.mocked(useBridgeSettings).mockReturnValue({
      ...bridgeSettings,
      campaign: 'freelance',
      campaignConfig: { cvPath: '/cv/other.pdf', linkedinUrl: '' },
      campaignPaths: { appliedDir: '/other-applications', profilePath: '/other-profile.md' },
    });
    view.rerender(<SettingsPage />);

    expect(cvInput().value).toBe('/cv/other.pdf');
  });

  it('disables Save while the campaign config is still loading', () => {
    renderPage({ campaignConfigLoading: true });

    openSources();

    expect(saveButton().disabled).toBe(true);
  });

  it('saves the edited sources through the hook', async () => {
    const saveCampaignConfig = vi.fn(async () => {});
    renderPage({ saveCampaignConfig });

    openSources();
    fireEvent.change(cvInput(), { target: { value: '/cv/new.pdf' } });
    fireEvent.change(linkedinInput(), { target: { value: 'https://lnkd.in/new' } });
    fireEvent.click(saveButton());

    await waitFor(() =>
      expect(saveCampaignConfig).toHaveBeenCalledWith({
        cv: { path: '/cv/new.pdf' },
        linkedin: { url: 'https://lnkd.in/new' },
      }),
    );
  });

  it('saves empty source values instead of blocking them', async () => {
    const saveCampaignConfig = vi.fn(async () => {});
    renderPage({ saveCampaignConfig });

    openSources();
    fireEvent.change(cvInput(), { target: { value: '' } });
    fireEvent.change(linkedinInput(), { target: { value: '' } });
    fireEvent.click(saveButton());

    await waitFor(() =>
      expect(saveCampaignConfig).toHaveBeenCalledWith({ cv: { path: '' }, linkedin: { url: '' } }),
    );
  });

  it('blocks a malformed LinkedIn URL with a field error', async () => {
    const saveCampaignConfig = vi.fn(async () => {});
    renderPage({ saveCampaignConfig });

    openSources();
    fireEvent.change(linkedinInput(), { target: { value: 'not a url' } });
    fireEvent.click(saveButton());

    expect(await screen.findByText('LinkedIn URL must be a valid URL.')).toBeTruthy();
    expect(saveCampaignConfig).not.toHaveBeenCalled();
  });

  it('renders the LLM providers in the LLM tab', () => {
    renderPage();

    openLlm();

    expect((screen.getByLabelText(/Base URL/i) as HTMLInputElement).value).toBe(
      'http://localhost:11434/v1',
    );
    expect((screen.getByLabelText(/Model/i) as HTMLInputElement).value).toBe('llama3.1');
    expect(screen.getByText('Active')).toBeTruthy();
    expect(screen.queryByText('Fallback')).toBeNull();
  });

  it('marks the first LLM entry active and later entries fallbacks', () => {
    renderPage({
      llmEntries: [
        {
          baseUrl: 'http://one:11434/v1',
          model: 'one-model',
          timeoutMs: 60_000,
          tags: [],
          hasApiKey: false,
        },
        {
          baseUrl: 'http://two:11434/v1',
          model: 'two-model',
          timeoutMs: 60_000,
          tags: [],
          hasApiKey: true,
        },
      ],
    });

    openLlm();

    expect(screen.getAllByText('Active')).toHaveLength(1);
    expect(screen.getAllByText('Fallback')).toHaveLength(1);
  });

  it('shows the empty LLM state when no providers are configured', () => {
    renderPage({ llmEntries: [] });

    openLlm();

    expect(screen.getByText('No LLM providers configured.')).toBeTruthy();
  });

  it('disables Save and shows the read error when the LLM list failed', () => {
    renderPage({ llmConfigError: 'Could not read LLM settings.' });

    openLlm();

    expect(screen.getByText('Could not read LLM settings.')).toBeTruthy();
    expect(saveButton().disabled).toBe(true);
  });

  it('saves LLM edits through the hook', async () => {
    const saveGlobalLlm = vi.fn(async () => {});
    renderPage({ saveGlobalLlm });

    openLlm();
    fireEvent.change(screen.getByLabelText(/Model/i), { target: { value: 'gpt-4o' } });
    fireEvent.click(saveButton());

    await waitFor(() =>
      expect(saveGlobalLlm).toHaveBeenCalledWith({
        llm: [
          {
            previousIndex: 0,
            baseUrl: 'http://localhost:11434/v1',
            model: 'gpt-4o',
            timeoutMs: 1_200_000,
          },
        ],
      }),
    );
  });

  it('renders the GitHub user, repos and kept token in the GitHub tab', () => {
    renderPage();
    openGithub();

    expect((screen.getByLabelText(/GitHub user/i) as HTMLInputElement).value).toBe('octocat');
    expect(screen.getByText('Kept')).toBeTruthy();
    expect(screen.getByText('octocat/repo')).toBeTruthy();
  });

  it('shows the not-set state when GitHub values are empty', () => {
    renderPage({ githubValues: { user: '', repos: [], hasToken: false } });
    openGithub();

    expect(screen.getAllByText('Not set')).toHaveLength(2);
  });

  it('disables Save and shows the read error when the GitHub read failed', () => {
    renderPage({ githubError: 'Could not read GitHub settings.' });
    openGithub();

    expect(screen.getByText('Could not read GitHub settings.')).toBeTruthy();
    expect(saveButton().disabled).toBe(true);
  });

  it('saves GitHub edits through the hook', async () => {
    const saveGlobalGithub = vi.fn(async () => {});
    renderPage({ saveGlobalGithub });
    openGithub();

    fireEvent.change(screen.getByLabelText(/GitHub user/i), { target: { value: 'new-user' } });
    fireEvent.click(screen.getByRole('button', { name: 'Remove octocat/repo' }));
    fireEvent.click(saveButton());

    await waitFor(() =>
      expect(saveGlobalGithub).toHaveBeenCalledWith({
        github: { user: 'new-user', repos: [] },
      }),
    );
  });

  describe('Campaign tab', () => {
    it('renders the campaign name read-only and the advanced paths', () => {
      renderPage();
      openCampaign();

      expect(campaignNameInput().value).toBe('default');
      expect(campaignNameInput().readOnly).toBe(true);
      expect(appliedInput().value).toBe('/applications');
      expect(profileInput().value).toBe('/profile.md');
      expect(screen.getAllByText('Set')).toHaveLength(2);
    });

    it('marks unset campaign paths as not set', () => {
      renderPage({ campaignPaths: { appliedDir: '', profilePath: '' } });
      openCampaign();

      expect(appliedInput().value).toBe('');
      expect(profileInput().value).toBe('');
      expect(screen.getAllByText('Not set')).toHaveLength(2);
    });

    it('renders the campaign picker in the Campaign tab', () => {
      renderPage();
      openCampaign();

      expect(screen.getByRole('combobox', { name: /campaign/i })).toBeTruthy();
    });

    it('asks the hook to switch when the Campaign tab picker changes', async () => {
      const switchCampaign = vi.fn(async () => {});
      renderPage({ switchCampaign });
      openCampaign();

      fireEvent.change(screen.getByRole('combobox', { name: /campaign/i }), {
        target: { value: 'freelance' },
      });

      expect(switchCampaign).toHaveBeenCalledWith('freelance');
    });

    it('saves an advanced paths patch after confirmation', async () => {
      const saveCampaignConfig = vi.fn(async () => {});
      renderPage({ saveCampaignConfig });
      openCampaign();

      fireEvent.change(appliedInput(), { target: { value: '/new/applications' } });
      fireEvent.change(profileInput(), { target: { value: '/new/profile.md' } });
      fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
      fireEvent.click(screen.getByRole('button', { name: /confirm and save/i }));

      await waitFor(() =>
        expect(saveCampaignConfig).toHaveBeenCalledWith({
          applied: { dir: '/new/applications' },
          profile: { path: '/new/profile.md' },
        }),
      );
    });

    it('does not save an advanced patch without confirmation', () => {
      const saveCampaignConfig = vi.fn(async () => {});
      renderPage({ saveCampaignConfig });
      openCampaign();

      fireEvent.change(appliedInput(), { target: { value: '/new/applications' } });
      fireEvent.click(screen.getByRole('button', { name: /^save$/i }));

      expect(saveCampaignConfig).not.toHaveBeenCalled();
      expect(screen.getByText(/Confirm advanced settings change/)).toBeTruthy();
    });

    it('resets the advanced drafts when the campaign changes', () => {
      const view = renderPage();
      openCampaign();
      fireEvent.change(appliedInput(), { target: { value: '/draft/applications' } });
      expect(appliedInput().value).toBe('/draft/applications');

      vi.mocked(useBridgeSettings).mockReturnValue({
        ...bridgeSettings,
        campaign: 'freelance',
        campaignPaths: {
          appliedDir: '/freelance/applications',
          profilePath: '/freelance/profile.md',
        },
      });
      view.rerender(<SettingsPage />);

      expect(appliedInput().value).toBe('/freelance/applications');
    });

    it('disables Save and shows the read error when the campaign config read failed', () => {
      renderPage({ campaignConfigError: 'Could not read campaign config.' });
      openCampaign();

      expect(screen.getByText('Could not read campaign config.')).toBeTruthy();
      expect((screen.getByRole('button', { name: /^save$/i }) as HTMLButtonElement).disabled).toBe(
        true,
      );
    });

    it('disables Save while the campaign config is still loading', () => {
      renderPage({ campaignConfigLoading: true });
      openCampaign();

      expect((screen.getByRole('button', { name: /^save$/i }) as HTMLButtonElement).disabled).toBe(
        true,
      );
    });
  });
});
