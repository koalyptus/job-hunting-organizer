// @vitest-environment jsdom
import { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  useBridgeSettings,
  type BridgeSettingsState,
  type RemoveCampaignResult,
} from '@/src/hooks/useBridgeSettings';
import { SettingsPage } from '../SettingsPage';

vi.mock('@/src/hooks/useBridgeSettings', () => ({ useBridgeSettings: vi.fn() }));

const bridgeSettings: BridgeSettingsState = {
  url: 'http://127.0.0.1:7331/mcp',
  reachable: true,
  campaigns: ['default', 'freelance'],
  campaign: 'default',
  campaignsError: undefined,
  campaignConfig: {
    cvPath: '/cv/resume.pdf',
    linkedinUrl: 'https://www.linkedin.com/in/octocat',
    knowledgeBase: {
      dir: '/kb/interview-notes',
      maxChars: '200000',
      sources: ['/kb/interview-notes/research.md'],
    },
  },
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
  generalValues: {
    level: 'info',
    file: '',
    disableFileLogging: false,
    redactPaths: ['*.token'],
    timeoutMs: 30_000,
  },
  generalLoading: false,
  generalError: undefined,
  saveGeneral: async () => true,
  testLlm: async () => ({ ok: true }),
  loading: false,
  renaming: false,
  creating: false,
  deleting: false,
  switching: false,
  createCampaign: async () => {},
  removeCampaign: async (): Promise<RemoveCampaignResult> => ({ removed: true, refreshed: true }),
  saveUrl: async () => {},
  switchCampaign: async () => {},
  renameCampaign: async () => {},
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

function openGeneral(): void {
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'General' }));
  fireEvent.click(screen.getByRole('tab', { name: 'General' }));
}

function openKnowledgeBase(): void {
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'Knowledge base' }));
  fireEvent.click(screen.getByRole('tab', { name: 'Knowledge base' }));
}

function kbDirInput(): HTMLInputElement {
  return screen.getByLabelText(/Knowledge base folder/i) as HTMLInputElement;
}

function kbMaxCharsInput(): HTMLInputElement {
  return screen.getByLabelText(/Knowledge base max characters/i) as HTMLInputElement;
}

function kbSourceInputs(): HTMLInputElement[] {
  return screen.getAllByLabelText(/^Source \d+$/) as HTMLInputElement[];
}

function kbSourceInput(index = 1): HTMLInputElement {
  return screen.getByLabelText(`Source ${index}`) as HTMLInputElement;
}

function kbAddSourceInput(): HTMLInputElement {
  return screen.getByLabelText('Add knowledge base source') as HTMLInputElement;
}

function kbSaveButton(): HTMLButtonElement {
  return screen.getByRole('button', { name: /save/i }) as HTMLButtonElement;
}

function campaignSelect(): HTMLSelectElement {
  openSources();
  return screen.getByRole('combobox', { name: 'Campaign' }) as HTMLSelectElement;
}

function campaignTabSelect(): HTMLSelectElement {
  return screen.getByRole('combobox', { name: 'Campaign' }) as HTMLSelectElement;
}

function cvInput(): HTMLInputElement {
  return screen.getByLabelText(/CV path/i) as HTMLInputElement;
}

function linkedinInput(): HTMLInputElement {
  return screen.getByLabelText(/LinkedIn URL/i) as HTMLInputElement;
}

function campaignNameInput(): HTMLInputElement {
  return screen.getByLabelText('Campaign name') as HTMLInputElement;
}

function createCampaignNameInput(): HTMLInputElement {
  return screen.getByLabelText(/New campaign name/i) as HTMLInputElement;
}

function createCampaignButton(): HTMLButtonElement {
  return screen.getByRole('button', { name: /^(Create campaign|Creating…)$/ }) as HTMLButtonElement;
}

function deleteTargetSelect(): HTMLSelectElement {
  return screen.getByRole('combobox', { name: 'Campaign to delete' }) as HTMLSelectElement;
}

function deleteButton(): HTMLButtonElement {
  return (deleteTargetSelect().form as HTMLFormElement).querySelector(
    'button[type="submit"]',
  ) as HTMLButtonElement;
}

function saveButton(): HTMLButtonElement {
  return screen.getByRole('button', { name: /save/i }) as HTMLButtonElement;
}

function renameButton(): HTMLButtonElement {
  return screen.getByRole('button', { name: 'Rename' }) as HTMLButtonElement;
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
    renderPage({
      campaignConfig: {
        cvPath: '',
        linkedinUrl: '',
        knowledgeBase: { dir: '', maxChars: '', sources: [] },
      },
    });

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

  it('disables the source save while creating', () => {
    renderPage({ creating: true });

    openSources();

    expect(saveButton().disabled).toBe(true);
  });

  it('disables the source save while switching', () => {
    renderPage({ switching: true });

    openSources();

    expect(saveButton().disabled).toBe(true);
  });

  it('disables the source save while renaming', () => {
    renderPage({ renaming: true });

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
      campaignConfig: {
        cvPath: '/cv/other.pdf',
        linkedinUrl: '',
        knowledgeBase: { dir: '', maxChars: '', sources: [] },
      },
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

  describe('General tab', () => {
    it('saves general edits through the hook', async () => {
      const saveGeneral = vi.fn(async () => true);
      renderPage({ saveGeneral });
      openGeneral();

      fireEvent.change(screen.getByLabelText(/Log level/i), { target: { value: 'warn' } });
      fireEvent.change(screen.getByLabelText(/Fetch timeout/i), { target: { value: '60000' } });
      fireEvent.click(saveButton());

      await waitFor(() =>
        expect(saveGeneral).toHaveBeenCalledWith({
          logging: {
            level: 'warn',
            file: '',
            disableFileLogging: false,
            redactPaths: ['*.token'],
          },
          fetch: { timeoutMs: 60_000 },
        }),
      );
    });

    it('shows the read error and disables Save', () => {
      renderPage({ generalError: 'Could not read general settings.' });
      openGeneral();

      expect(screen.getByText('Could not read general settings.')).toBeTruthy();
      expect(saveButton().disabled).toBe(true);
    });

    it('shows a loading state and disables controls', () => {
      renderPage({ generalLoading: true });
      openGeneral();

      expect(screen.getByText('Loading general settings…')).toBeTruthy();
      expect(saveButton().disabled).toBe(true);
    });
  });

  describe('Knowledge base tab', () => {
    it('shows the folder, limit and sources of the active campaign', () => {
      renderPage();
      openKnowledgeBase();

      expect(kbDirInput().value).toBe('/kb/interview-notes');
      expect(kbMaxCharsInput().value).toBe('200000');
      expect(kbSourceInputs()).toHaveLength(1);
      expect(kbSourceInput().value).toBe('/kb/interview-notes/research.md');
      expect(screen.getByText(/config only/i)).toBeTruthy();
    });

    it('saves only the knowledge base section through the hook', async () => {
      const saveCampaignConfig = vi.fn(async () => {});
      renderPage({ saveCampaignConfig });
      openKnowledgeBase();

      fireEvent.change(kbDirInput(), { target: { value: '  /kb/new  ' } });
      fireEvent.change(kbMaxCharsInput(), { target: { value: '50000' } });
      fireEvent.change(kbAddSourceInput(), { target: { value: ' /kb/new/extra.md ' } });
      fireEvent.click(screen.getByRole('button', { name: 'Add source' }));
      fireEvent.click(kbSaveButton());

      await waitFor(() =>
        expect(saveCampaignConfig).toHaveBeenCalledWith({
          knowledgeBase: {
            dir: '/kb/new',
            maxChars: 50000,
            sources: ['/kb/interview-notes/research.md', '/kb/new/extra.md'],
          },
        }),
      );
    });

    it('leaves the stored max characters alone when the field is emptied', async () => {
      const saveCampaignConfig = vi.fn(async () => {});
      renderPage({ saveCampaignConfig });
      openKnowledgeBase();

      fireEvent.change(kbDirInput(), { target: { value: '/kb/other' } });
      fireEvent.change(kbMaxCharsInput(), { target: { value: '' } });
      fireEvent.click(kbSaveButton());

      await waitFor(() =>
        expect(saveCampaignConfig).toHaveBeenCalledWith({
          knowledgeBase: {
            dir: '/kb/other',
            sources: ['/kb/interview-notes/research.md'],
          },
        }),
      );
    });

    it('clears the sources when the list is emptied', async () => {
      const saveCampaignConfig = vi.fn(async () => {});
      renderPage({ saveCampaignConfig });
      openKnowledgeBase();

      fireEvent.click(
        screen.getByRole('button', { name: 'Remove /kb/interview-notes/research.md' }),
      );
      fireEvent.click(kbSaveButton());

      await waitFor(() =>
        expect(saveCampaignConfig).toHaveBeenCalledWith({
          knowledgeBase: {
            dir: '/kb/interview-notes',
            maxChars: 200000,
            sources: [],
          },
        }),
      );
    });

    it('blocks an invalid max characters and saves nothing', () => {
      const saveCampaignConfig = vi.fn(async () => {});
      renderPage({ saveCampaignConfig });
      openKnowledgeBase();

      fireEvent.change(kbMaxCharsInput(), { target: { value: '0' } });
      fireEvent.click(kbSaveButton());

      expect(screen.getByText('Knowledge base max characters must be at least 1.')).toBeTruthy();
      expect(saveCampaignConfig).not.toHaveBeenCalled();
    });

    it('blocks a blank source entry and saves nothing', () => {
      const saveCampaignConfig = vi.fn(async () => {});
      renderPage({ saveCampaignConfig });
      openKnowledgeBase();

      fireEvent.change(kbSourceInput(), { target: { value: '   ' } });
      fireEvent.click(kbSaveButton());

      expect(
        screen.getByText('Knowledge base sources must not contain blank entries.'),
      ).toBeTruthy();
      expect(saveCampaignConfig).not.toHaveBeenCalled();
    });

    it('shows the read error and disables Save', () => {
      renderPage({ campaignConfigError: 'Could not read campaign config.' });
      openKnowledgeBase();

      expect(screen.getByText('Could not read campaign config.')).toBeTruthy();
      expect(kbSaveButton().disabled).toBe(true);
    });

    it('disables the panel while a campaign action runs', () => {
      renderPage({ creating: true });
      openKnowledgeBase();

      expect(kbSaveButton().disabled).toBe(true);
    });

    it('disables the panel while renaming', () => {
      renderPage({ renaming: true });
      openKnowledgeBase();

      expect(kbSaveButton().disabled).toBe(true);
    });
  });

  describe('Campaign tab', () => {
    it('renders the campaign name editable', () => {
      renderPage();
      openCampaign();

      expect(campaignNameInput().value).toBe('default');
      expect(campaignNameInput().readOnly).toBe(false);
      expect(campaignNameInput().disabled).toBe(false);
      // An unchanged name is not renameable.
      expect(renameButton().disabled).toBe(true);
    });

    it('renames the campaign through the hook after confirmation', async () => {
      const renameCampaign = vi.fn(async () => {});
      renderPage({ renameCampaign });
      openCampaign();

      fireEvent.change(campaignNameInput(), { target: { value: 'renamed' } });
      fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
      fireEvent.click(screen.getByRole('button', { name: 'Yes' }));

      await waitFor(() => expect(renameCampaign).toHaveBeenCalledWith('default', 'renamed'));
    });

    it('focuses the campaign name input after a successful rename remounts the panel', async () => {
      function Harness() {
        const [campaign, setCampaign] = useState('default');
        const value: BridgeSettingsState = {
          ...bridgeSettings,
          campaign,
          campaigns: ['default', 'renamed'],
          renameCampaign: async (_from: string, to: string) => {
            setCampaign(to);
          },
        };
        vi.mocked(useBridgeSettings).mockReturnValue(value);
        return <SettingsPage />;
      }

      render(<Harness />);
      openCampaign();

      fireEvent.change(campaignNameInput(), { target: { value: 'renamed' } });
      fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
      fireEvent.click(screen.getByRole('button', { name: 'Yes' }));

      await waitFor(() => expect(document.activeElement).toBe(campaignNameInput()));
      expect(campaignNameInput().value).toBe('renamed');
    });

    it('disables Rename when the bridge is offline', () => {
      renderPage({ reachable: false });
      openCampaign();

      expect(campaignNameInput().disabled).toBe(true);
      expect(renameButton().disabled).toBe(true);
    });

    it('disables Rename when the campaign config read failed', () => {
      renderPage({ campaignConfigError: 'Could not read campaign config.' });
      openCampaign();

      expect(renameButton().disabled).toBe(true);
    });

    it('disables both campaign pickers while a rename is in flight', () => {
      renderPage({ renaming: true });

      openSources();
      expect(campaignSelect().disabled).toBe(true);

      openCampaign();
      expect(
        (screen.getByRole('combobox', { name: 'Campaign' }) as HTMLSelectElement).disabled,
      ).toBe(true);
    });

    it('renders the campaign picker in the Campaign tab', () => {
      renderPage();
      openCampaign();

      expect(screen.getByRole('combobox', { name: 'Campaign' })).toBeTruthy();
    });

    it('renders the create campaign form in the Campaign tab', () => {
      renderPage();
      openCampaign();

      expect(createCampaignNameInput().value).toBe('');
      expect(createCampaignButton().disabled).toBe(true);
    });

    it('creates the campaign and clears the form on success', async () => {
      const createCampaign = vi.fn(async () => {});
      renderPage({ createCampaign });
      openCampaign();

      fireEvent.change(createCampaignNameInput(), { target: { value: 'freelance' } });
      fireEvent.click(createCampaignButton());

      await waitFor(() => expect(createCampaign).toHaveBeenCalledWith('freelance'));
      expect(createCampaignNameInput().value).toBe('');
    });

    it('shows the backend error and keeps the entered name', async () => {
      const createCampaign = vi.fn(async () => {
        throw new Error('campaign "freelance" already exists');
      });
      renderPage({ createCampaign });
      openCampaign();

      fireEvent.change(createCampaignNameInput(), { target: { value: 'freelance' } });
      fireEvent.click(createCampaignButton());

      expect(await screen.findByText('campaign "freelance" already exists')).toBeTruthy();
      expect(createCampaignNameInput().value).toBe('freelance');
    });

    it('clears a previous switch error after a successful create', async () => {
      const switchCampaign = vi.fn(async () => {
        throw new Error('switch failed');
      });
      const createCampaign = vi.fn(async () => {});
      renderPage({ switchCampaign, createCampaign });
      openCampaign();

      fireEvent.change(screen.getByRole('combobox', { name: 'Campaign' }), {
        target: { value: 'freelance' },
      });
      expect(await screen.findByText('switch failed')).toBeTruthy();

      fireEvent.change(createCampaignNameInput(), { target: { value: 'new-campaign' } });
      fireEvent.click(createCampaignButton());

      await waitFor(() => expect(createCampaign).toHaveBeenCalledWith('new-campaign'));
      expect(screen.queryByText('switch failed')).toBeNull();
    });

    it('does not create without a valid name', async () => {
      const createCampaign = vi.fn(async () => {});
      renderPage({ createCampaign });
      openCampaign();

      fireEvent.change(createCampaignNameInput(), { target: { value: 'bad name' } });
      expect(createCampaignButton().disabled).toBe(true);

      fireEvent.keyDown(createCampaignNameInput(), { key: 'Enter' });

      expect(await screen.findByText('Campaign name must not contain whitespace.')).toBeTruthy();
      expect(createCampaign).not.toHaveBeenCalled();
    });

    it('disables the create form while the bridge is offline', () => {
      renderPage({ reachable: false });
      openCampaign();

      expect(createCampaignNameInput().disabled).toBe(true);
      expect(createCampaignButton().disabled).toBe(true);
    });

    it('disables the create form while a read is in flight', () => {
      renderPage({ loading: true });
      openCampaign();

      expect(createCampaignNameInput().disabled).toBe(true);
      expect(createCampaignButton().disabled).toBe(true);
    });

    it('disables the create form and shows the busy label while a create is in flight', () => {
      renderPage({ creating: true });
      openCampaign();

      expect(createCampaignNameInput().disabled).toBe(true);
      expect(createCampaignButton().disabled).toBe(true);
      expect(screen.getByRole('button', { name: 'Creating…' })).toBeTruthy();
      expect(
        (screen.getByRole('combobox', { name: 'Campaign' }) as HTMLSelectElement).disabled,
      ).toBe(true);
      expect(campaignNameInput().disabled).toBe(true);
      expect(renameButton().disabled).toBe(true);
    });

    it('disables the campaign pickers and create form while switching', () => {
      renderPage({ switching: true });
      openCampaign();

      expect(
        (screen.getByRole('combobox', { name: 'Campaign' }) as HTMLSelectElement).disabled,
      ).toBe(true);
      expect(createCampaignNameInput().disabled).toBe(true);
      expect(createCampaignButton().disabled).toBe(true);
      expect(campaignNameInput().disabled).toBe(true);
      expect(renameButton().disabled).toBe(true);
    });

    it('disables the create form while a rename is in flight', () => {
      renderPage({ renaming: true });
      openCampaign();

      expect(createCampaignNameInput().disabled).toBe(true);
      expect(createCampaignButton().disabled).toBe(true);
    });

    it('asks the hook to switch when the Campaign tab picker changes', async () => {
      const switchCampaign = vi.fn(async () => {});
      renderPage({ switchCampaign });
      openCampaign();

      fireEvent.change(screen.getByRole('combobox', { name: 'Campaign' }), {
        target: { value: 'freelance' },
      });

      expect(switchCampaign).toHaveBeenCalledWith('freelance');
    });

    it('renders no Save action and no confirmation before a rename', () => {
      renderPage();
      openCampaign();

      expect(screen.queryByRole('button', { name: /^save$/i })).toBeNull();
      expect(screen.queryByText(/Rename campaign/)).toBeNull();
    });

    it('shows the config read error', () => {
      renderPage({ campaignConfigError: 'Could not read campaign config.' });
      openCampaign();

      expect(screen.getByText('Could not read campaign config.')).toBeTruthy();
    });

    it('shows the loading message while the campaign config loads', () => {
      renderPage({ campaignConfigLoading: true });
      openCampaign();

      expect(screen.getByText('Loading campaign settings…')).toBeTruthy();
    });

    it('renders the delete form with the active campaign disabled', () => {
      renderPage();
      openCampaign();

      const options = Array.from(deleteTargetSelect().options);
      expect(options.map((option) => option.value)).toEqual(['', 'default', 'freelance']);
      expect((options[1] as HTMLOptionElement).disabled).toBe(true);
      expect((options[1] as HTMLOptionElement).textContent).toBe(
        'default - Switch to another campaign to delete it',
      );
      expect(deleteButton().disabled).toBe(true);
    });

    it('does not delete without a selected target', () => {
      const removeCampaign = vi.fn(async (): Promise<RemoveCampaignResult> => ({
        removed: true,
        refreshed: true,
      }));
      renderPage({ removeCampaign });
      openCampaign();

      fireEvent.submit(deleteTargetSelect().form as HTMLFormElement);

      expect(removeCampaign).not.toHaveBeenCalled();
      expect(screen.queryByText(/^Delete campaign "/)).toBeNull();
    });

    it('deletes a non-active campaign through the hook after confirmation', async () => {
      const removeCampaign = vi.fn(async (): Promise<RemoveCampaignResult> => ({
        removed: true,
        refreshed: true,
      }));
      renderPage({ removeCampaign });
      openCampaign();

      fireEvent.change(deleteTargetSelect(), { target: { value: 'freelance' } });
      expect(deleteButton().disabled).toBe(false);

      fireEvent.click(deleteButton());
      expect(screen.getByText('Delete campaign "freelance"?')).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }));

      await waitFor(() => expect(removeCampaign).toHaveBeenCalledWith('freelance'));
      expect(await screen.findByText('Campaign "freelance" was removed.')).toBeTruthy();
      expect(deleteTargetSelect().value).toBe('');
      expect(deleteButton().disabled).toBe(true);
    });

    it('shows the backend error and keeps the selection and confirmation for retry', async () => {
      const removeCampaign = vi.fn(async () => {
        throw new Error('campaign "freelance" not found');
      });
      renderPage({ removeCampaign });
      openCampaign();

      fireEvent.change(deleteTargetSelect(), { target: { value: 'freelance' } });
      fireEvent.click(deleteButton());
      fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }));

      expect(await screen.findByText('campaign "freelance" not found')).toBeTruthy();
      expect(screen.getByText('Delete campaign "freelance"?')).toBeTruthy();
      expect(deleteTargetSelect().value).toBe('freelance');
      expect(
        (screen.getByRole('button', { name: 'Yes, delete' }) as HTMLButtonElement).disabled,
      ).toBe(false);
    });

    it('disables the delete form and the sibling campaign controls while deleting', () => {
      renderPage({ deleting: true });
      openCampaign();

      expect(deleteTargetSelect().disabled).toBe(true);
      expect(deleteButton().disabled).toBe(true);
      expect(campaignTabSelect().disabled).toBe(true);
      expect(campaignNameInput().disabled).toBe(true);
      expect(renameButton().disabled).toBe(true);
      expect(createCampaignButton().disabled).toBe(true);
    });

    it('disables the delete form while the bridge is offline', () => {
      renderPage({ reachable: false });
      openCampaign();

      expect(deleteTargetSelect().disabled).toBe(true);
      expect(deleteButton().disabled).toBe(true);
    });

    it('disables the delete form while a read is in flight', () => {
      renderPage({ loading: true });
      openCampaign();

      expect(deleteTargetSelect().disabled).toBe(true);
      expect(deleteButton().disabled).toBe(true);
    });

    it('disables the delete form while the campaign list failed to load', () => {
      renderPage({ campaignsError: 'Could not read campaigns.' });
      openCampaign();

      expect(deleteTargetSelect().disabled).toBe(true);
      expect(deleteButton().disabled).toBe(true);
    });

    it('clears a pending delete and notices when the active campaign becomes the target', async () => {
      function Harness() {
        const [campaign, setCampaign] = useState('default');
        const value: BridgeSettingsState = {
          ...bridgeSettings,
          campaign,
          campaigns: ['default', 'freelance'],
          switchCampaign: async (next: string) => setCampaign(next),
          removeCampaign: async (): Promise<RemoveCampaignResult> => ({
            removed: true,
            refreshed: true,
          }),
        };
        vi.mocked(useBridgeSettings).mockReturnValue(value);
        return <SettingsPage />;
      }

      render(<Harness />);
      openCampaign();

      fireEvent.change(deleteTargetSelect(), { target: { value: 'freelance' } });
      fireEvent.click(deleteButton());
      expect(screen.getByText('Delete campaign "freelance"?')).toBeTruthy();

      fireEvent.change(screen.getByRole('combobox', { name: 'Campaign' }), {
        target: { value: 'freelance' },
      });

      await waitFor(() =>
        expect(
          screen.getByText('Confirmation cancelled: "freelance" is no longer a deletable target.'),
        ).toBeTruthy(),
      );
      expect(deleteTargetSelect().value).toBe('');
      expect(deleteButton().disabled).toBe(true);
    });

    it('shows the refresh caveat when the deletion succeeded but the list did not refresh', async () => {
      const removeCampaign = vi.fn(async (): Promise<RemoveCampaignResult> => ({
        removed: true,
        refreshed: false,
      }));
      renderPage({ removeCampaign });
      openCampaign();

      fireEvent.change(deleteTargetSelect(), { target: { value: 'freelance' } });
      fireEvent.click(deleteButton());
      fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }));

      expect(
        await screen.findByText(
          'Campaign "freelance" was removed, but the campaign list could not be refreshed.',
        ),
      ).toBeTruthy();
      expect(deleteTargetSelect().value).toBe('');
      expect(deleteButton().disabled).toBe(true);
    });
  });
});
