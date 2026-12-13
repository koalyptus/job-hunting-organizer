// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LLMProviderPanel, type LLMProviderPanelProps } from '../LLMProviderPanel';
import type { LlmEntryConfig, LlmTestResult } from '@/src/lib/settings/llm';

function entry(overrides: Partial<LlmEntryConfig> = {}): LlmEntryConfig {
  return {
    baseUrl: 'http://one:11434/v1',
    model: 'one-model',
    timeoutMs: 60_000,
    tags: ['user=jho'],
    hasApiKey: true,
    ...overrides,
  };
}

const twoEntries = () => [
  entry(),
  entry({
    baseUrl: 'http://two:11434/v1',
    model: 'two-model',
    tags: [],
    hasApiKey: false,
  }),
];

const okProps: LLMProviderPanelProps = {
  entries: [entry()],
  onRefresh: async () => {},
  onSave: async () => {},
  onTest: async () => ({ ok: true }),
};

function renderPanel(overrides: Partial<LLMProviderPanelProps> = {}) {
  const onSave = vi.fn(okProps.onSave);
  const onRefresh = vi.fn(okProps.onRefresh);
  const onTest = vi.fn(okProps.onTest);
  const utils = render(
    <LLMProviderPanel
      {...okProps}
      onSave={onSave}
      onRefresh={onRefresh}
      onTest={onTest}
      {...overrides}
    />,
  );

  return { ...utils, onSave, onRefresh, onTest };
}

const baseUrls = () => screen.getAllByLabelText(/Base URL/i) as HTMLInputElement[];
const models = () => screen.getAllByLabelText(/^Model$/i) as HTMLInputElement[];
const timeouts = () => screen.getAllByLabelText(/Timeout \(ms\)/i) as HTMLInputElement[];
const tags = () => screen.getAllByLabelText(/^Tags$/i) as HTMLInputElement[];
const apiKeys = () => screen.getAllByLabelText(/API key/i) as HTMLInputElement[];
const saveButton = () =>
  screen.getByRole('button', { name: /^(Save|Saving…)$/ }) as HTMLButtonElement;
const form = () => baseUrls()[0]!.closest('form') as HTMLFormElement;
const buttons = (name: string) => screen.getAllByRole('button', { name }) as HTMLButtonElement[];

afterEach(cleanup);

describe('LLMProviderPanel', () => {
  it('renders one provider with its values and the active badge', () => {
    renderPanel();

    expect(baseUrls()[0]?.value).toBe('http://one:11434/v1');
    expect(models()[0]?.value).toBe('one-model');
    expect(timeouts()[0]?.value).toBe('60000');
    expect(tags()[0]?.value).toBe('user=jho');
    expect(screen.getByText('Active')).toBeTruthy();
    expect(screen.queryByText('Fallback')).toBeNull();
    expect(buttons('Move up')[0]!.disabled).toBe(true);
    expect(buttons('Move down')[0]!.disabled).toBe(true);
    expect(buttons('Remove')[0]!.disabled).toBe(false);
  });

  it('shows one keep-empty hint for the API key', () => {
    renderPanel();

    expect(screen.getByText('Leave empty to keep the saved key.')).toBeTruthy();
    expect(screen.queryByText('Leave empty to keep the saved value.')).toBeNull();
  });

  it('renders multiple providers with the first active and the rest fallbacks', () => {
    renderPanel({ entries: twoEntries() });

    expect(baseUrls()).toHaveLength(2);
    expect(screen.getAllByText('Active')).toHaveLength(1);
    expect(screen.getAllByText('Fallback')).toHaveLength(1);
    expect(buttons('Move up')[0]!.disabled).toBe(true);
    expect(buttons('Move up')[1]!.disabled).toBe(false);
    expect(buttons('Move down')[0]!.disabled).toBe(false);
    expect(buttons('Move down')[1]!.disabled).toBe(true);
  });

  it('shows the empty state and adds a provider with the schema defaults', () => {
    renderPanel({ entries: [] });

    expect(screen.getByText('No LLM providers configured.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Add provider' }));

    expect(baseUrls()).toHaveLength(1);
    expect(baseUrls()[0]?.value).toBe('http://localhost:11434/v1');
    expect(models()[0]?.value).toBe('llama3.1');
    expect(timeouts()[0]?.value).toBe('1200000');
    expect(screen.getByText('Active')).toBeTruthy();
    expect(screen.queryByText('No LLM providers configured.')).toBeNull();
  });

  it('saves the whole list, a new key and parsed tags, and appends a new entry', async () => {
    const { onSave } = renderPanel({ entries: twoEntries() });

    fireEvent.change(models()[0]!, { target: { value: 'new-model' } });
    fireEvent.change(apiKeys()[0]!, { target: { value: 'typed-key' } });
    expect(apiKeys()[0]?.value).toBe('typed-key');
    fireEvent.click(screen.getByRole('button', { name: 'Add provider' }));
    expect(apiKeys()[0]?.value).toBe('typed-key');
    fireEvent.change(tags()[2]!, { target: { value: 'new-tag, second-tag' } });
    fireEvent.click(saveButton());

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({
        llm: [
          {
            previousIndex: 0,
            baseUrl: 'http://one:11434/v1',
            model: 'new-model',
            timeoutMs: 60_000,
            tags: ['user=jho'],
            apiKey: 'typed-key',
          },
          {
            previousIndex: 1,
            baseUrl: 'http://two:11434/v1',
            model: 'two-model',
            timeoutMs: 60_000,
            tags: [],
          },
          {
            baseUrl: 'http://localhost:11434/v1',
            model: 'llama3.1',
            timeoutMs: 1_200_000,
            tags: ['new-tag', 'second-tag'],
          },
        ],
      }),
    );
  });

  it('omits cleared scalar fields but sends an empty tags array', async () => {
    const { onSave } = renderPanel();

    fireEvent.change(baseUrls()[0]!, { target: { value: '' } });
    fireEvent.change(models()[0]!, { target: { value: '' } });
    fireEvent.change(timeouts()[0]!, { target: { value: '' } });
    fireEvent.change(tags()[0]!, { target: { value: '' } });
    fireEvent.change(apiKeys()[0]!, { target: { value: '' } });
    fireEvent.click(saveButton());

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({ llm: [{ previousIndex: 0, tags: [] }] }),
    );
  });

  it('shows field errors, saves nothing, then saves after the fixes', async () => {
    const { onSave } = renderPanel();

    fireEvent.change(baseUrls()[0]!, { target: { value: 'not a url' } });
    fireEvent.change(timeouts()[0]!, { target: { value: '20000' } });
    fireEvent.click(saveButton());

    expect(await screen.findByText('Base URL must be a valid URL.')).toBeTruthy();
    expect(screen.getByText('Timeout (ms) must be at least 30000.')).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.change(baseUrls()[0]!, { target: { value: 'https://new:11434/v1' } });
    fireEvent.change(timeouts()[0]!, { target: { value: '120000' } });
    fireEvent.click(saveButton());

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({
        llm: [
          {
            previousIndex: 0,
            baseUrl: 'https://new:11434/v1',
            model: 'one-model',
            timeoutMs: 120_000,
            tags: ['user=jho'],
          },
        ],
      }),
    );
  });

  it('does not save while disabled, loading or errored, even when the form is submitted', () => {
    const disabled = renderPanel({ disabled: true });
    fireEvent.change(models()[0]!, { target: { value: 'draft' } });
    fireEvent.submit(form());
    expect(disabled.onSave).not.toHaveBeenCalled();
    cleanup();

    const loading = renderPanel({ loading: true });
    fireEvent.submit(form());
    expect(loading.onSave).not.toHaveBeenCalled();
    expect(buttons('Save')[0]!.disabled).toBe(true);
    cleanup();

    const failed = renderPanel({ error: 'Could not read LLM settings.' });
    fireEvent.submit(form());
    expect(failed.onSave).not.toHaveBeenCalled();
    expect(screen.getByText('Could not read LLM settings.')).toBeTruthy();
  });

  it('shows Saving…, blocks a second submit, then re-enables Save', async () => {
    let release!: () => void;
    const onSave = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    renderPanel({ onSave });

    fireEvent.click(saveButton());
    expect(saveButton().textContent).toBe('Saving…');
    expect(saveButton().disabled).toBe(true);

    fireEvent.submit(form());
    expect(onSave).toHaveBeenCalledTimes(1);

    release();
    await waitFor(() => expect(saveButton().textContent).toBe('Save'));
    expect(saveButton().disabled).toBe(false);
  });

  it('shows a save error and re-enables Save', async () => {
    renderPanel({
      onSave: async () => {
        throw new Error('config locked');
      },
    });

    fireEvent.click(saveButton());

    expect(await screen.findByText('config locked')).toBeTruthy();
    expect(saveButton().disabled).toBe(false);
  });

  it('falls back to a generic save error for a non-Error rejection', async () => {
    renderPanel({
      onSave: async () => {
        throw 'nope';
      },
    });

    fireEvent.click(saveButton());

    expect(await screen.findByText('Could not save the LLM providers.')).toBeTruthy();
  });

  it('retries the LLM list after a read error and resets the drafts', async () => {
    const { onRefresh, rerender } = renderPanel({
      entries: [],
      error: 'Could not read LLM settings.',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRefresh).toHaveBeenCalledOnce();

    rerender(
      <LLMProviderPanel
        entries={[entry({ model: 'server-model' })]}
        onRefresh={onRefresh}
        onSave={async () => {}}
        onTest={async () => ({ ok: true })}
      />,
    );

    expect(models()[0]?.value).toBe('server-model');
  });

  it('keeps drafts when the user is editing and the entries change', () => {
    const { rerender } = renderPanel();

    fireEvent.change(models()[0]!, { target: { value: 'draft-model' } });
    expect(models()[0]?.value).toBe('draft-model');

    rerender(
      <LLMProviderPanel
        entries={[entry({ model: 'server-model' })]}
        onRefresh={async () => {}}
        onSave={async () => {}}
        onTest={async () => ({ ok: true })}
      />,
    );

    expect(models()[0]?.value).toBe('draft-model');
  });

  it('resets drafts when the entries change and the user is not editing', () => {
    const { rerender } = renderPanel();

    rerender(
      <LLMProviderPanel
        entries={[entry({ model: 'server-model' })]}
        onRefresh={async () => {}}
        onSave={async () => {}}
        onTest={async () => ({ ok: true })}
      />,
    );

    expect(models()[0]?.value).toBe('server-model');
  });

  it('removes a provider and saves the reduced list', async () => {
    const { onSave } = renderPanel({ entries: twoEntries() });

    fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[0]!);

    expect(baseUrls()).toHaveLength(1);
    expect(baseUrls()[0]?.value).toBe('http://two:11434/v1');

    fireEvent.click(saveButton());

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({
        llm: [
          {
            previousIndex: 1,
            baseUrl: 'http://two:11434/v1',
            model: 'two-model',
            timeoutMs: 60_000,
            tags: [],
          },
        ],
      }),
    );
  });

  it('moves a provider down and saves the reordered list with stable previous indices', async () => {
    const { onSave } = renderPanel({ entries: twoEntries() });

    fireEvent.click(screen.getAllByRole('button', { name: 'Move down' })[0]!);

    expect(baseUrls().map((input) => input.value)).toEqual([
      'http://two:11434/v1',
      'http://one:11434/v1',
    ]);

    fireEvent.click(saveButton());

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({
        llm: [
          {
            previousIndex: 1,
            baseUrl: 'http://two:11434/v1',
            model: 'two-model',
            timeoutMs: 60_000,
            tags: [],
          },
          {
            previousIndex: 0,
            baseUrl: 'http://one:11434/v1',
            model: 'one-model',
            timeoutMs: 60_000,
            tags: ['user=jho'],
          },
        ],
      }),
    );
  });

  it('moves a provider up', () => {
    renderPanel({ entries: twoEntries() });

    fireEvent.click(screen.getAllByRole('button', { name: 'Move up' })[1]!);

    expect(baseUrls().map((input) => input.value)).toEqual([
      'http://two:11434/v1',
      'http://one:11434/v1',
    ]);
  });

  it('saves an empty list without adding anything', async () => {
    const { onSave } = renderPanel({ entries: [] });

    fireEvent.click(saveButton());

    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ llm: [] }));
  });

  it('hides the empty state and disables Save while offline', () => {
    renderPanel({ entries: [], disabled: true });

    expect(screen.queryByText('No LLM providers configured.')).toBeNull();
    expect(saveButton().disabled).toBe(true);
  });

  it('tests a provider without exposing the stored key', async () => {
    const { onTest } = renderPanel();

    fireEvent.click(screen.getByRole('button', { name: 'Test' }));

    await waitFor(() => expect(screen.getByText('Connection ok')).toBeTruthy());
    expect(onTest).toHaveBeenCalledWith({
      index: 0,
      baseUrl: 'http://one:11434/v1',
      model: 'one-model',
      timeoutMs: 60_000,
    });
    expect(onTest.mock.calls[0]?.[0]).not.toHaveProperty('apiKey');
  });

  it('tests a row with a newly typed key and overrides', async () => {
    const { onTest } = renderPanel();

    fireEvent.change(apiKeys()[0]!, { target: { value: 'sk-new-key' } });
    fireEvent.change(baseUrls()[0]!, { target: { value: 'http://new:11434/v1' } });
    fireEvent.change(models()[0]!, { target: { value: 'new-model' } });
    fireEvent.change(timeouts()[0]!, { target: { value: '45000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Test' }));

    await waitFor(() => expect(screen.getByText('Connection ok')).toBeTruthy());
    expect(onTest).toHaveBeenCalledWith({
      index: 0,
      baseUrl: 'http://new:11434/v1',
      model: 'new-model',
      timeoutMs: 45_000,
      apiKey: 'sk-new-key',
    });
  });

  it('shows the test result under the provider actions and can dismiss it', async () => {
    renderPanel();

    fireEvent.click(screen.getByRole('button', { name: 'Test' }));
    await waitFor(() => expect(screen.getByText('Connection ok')).toBeTruthy());

    const actions = screen.getByTestId('provider-actions');
    const result = screen.getByTestId('test-result');
    expect(actions.nextElementSibling).toBe(result);
    expect(result.textContent).toContain('Connection ok');

    fireEvent.click(within(result).getByRole('button', { name: 'Dismiss connection test result' }));
    expect(screen.queryByTestId('test-result')).toBeNull();
    expect(screen.queryByText('Connection ok')).toBeNull();
  });

  it('omits cleared scalar fields from a test request', async () => {
    const { onTest } = renderPanel();

    fireEvent.change(baseUrls()[0]!, { target: { value: '' } });
    fireEvent.change(models()[0]!, { target: { value: '' } });
    fireEvent.change(timeouts()[0]!, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Test' }));

    await waitFor(() => expect(screen.getByText('Connection ok')).toBeTruthy());
    expect(onTest).toHaveBeenCalledWith({ index: 0 });
  });

  it('shows a validation error and does not test when the timeout is invalid', async () => {
    const { onTest } = renderPanel();

    fireEvent.change(timeouts()[0]!, { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Test' }));

    expect(await screen.findByText('Test failed')).toBeTruthy();
    expect(screen.getByText('Timeout (ms) must be at least 30000.')).toBeTruthy();
    expect(onTest).not.toHaveBeenCalled();
  });

  it('shows the failure message when the test rejects', async () => {
    renderPanel({
      onTest: async () => {
        throw new Error('boom');
      },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Test' }));

    expect(await screen.findByText('Test failed')).toBeTruthy();
    expect(screen.getByText('boom')).toBeTruthy();
  });

  it('falls back to a generic error when the test rejects with a non-Error', async () => {
    renderPanel({
      onTest: async () => {
        throw 'nope';
      },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Test' }));

    expect(await screen.findByText('Test failed')).toBeTruthy();
    expect(screen.getByText('Could not test the LLM connection.')).toBeTruthy();
  });

  it('retests a row and replaces its result', async () => {
    const { onTest } = renderPanel();
    const button = screen.getByRole('button', { name: 'Test' });

    fireEvent.click(button);
    await waitFor(() => expect(screen.getByText('Connection ok')).toBeTruthy());

    fireEvent.click(button);
    await waitFor(() => expect(onTest).toHaveBeenCalledTimes(2));
    expect(screen.getByText('Connection ok')).toBeTruthy();
  });

  it('clears a result when the row is edited', async () => {
    renderPanel();

    fireEvent.click(screen.getByRole('button', { name: 'Test' }));
    await waitFor(() => expect(screen.getByText('Connection ok')).toBeTruthy());

    fireEvent.change(models()[0]!, { target: { value: 'changed-model' } });
    expect(screen.queryByText('Connection ok')).toBeNull();
  });

  it('shows the testing state while the request is in flight', async () => {
    let resolveTest: (value: LlmTestResult) => void = () => {};
    const pending = new Promise<LlmTestResult>((resolve) => {
      resolveTest = resolve;
    });

    renderPanel({ onTest: () => pending });
    fireEvent.click(screen.getByRole('button', { name: 'Test' }));

    expect(screen.getByRole('button', { name: 'Testing…' })).toBeTruthy();

    resolveTest({ ok: true });
    expect(await screen.findByText('Connection ok')).toBeTruthy();
  });

  it('shows the loading state and disables Save while loading', () => {
    renderPanel({ entries: [], loading: true });

    expect(screen.getByText('Loading LLM providers…')).toBeTruthy();
    expect(screen.queryByText('No LLM providers configured.')).toBeNull();
    expect(saveButton().disabled).toBe(true);
  });
});
