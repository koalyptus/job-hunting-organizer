// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GeneralPanel, type GeneralPanelProps } from '../GeneralPanel';
import type { GeneralConfigValues } from '../../lib/settings/general';

const values: GeneralConfigValues = {
  level: 'warn',
  file: '/tmp/jho.log',
  disableFileLogging: true,
  redactPaths: ['*.token', 'config.github.token'],
  timeoutMs: 60_000,
};

const okProps: GeneralPanelProps = {
  values,
  loading: false,
  onRefresh: async () => {},
  onSave: async () => true,
};

function setup(overrides: Partial<GeneralPanelProps> = {}) {
  const onSave = vi.fn(overrides.onSave ?? okProps.onSave);
  const onRefresh = vi.fn(overrides.onRefresh ?? okProps.onRefresh);
  const props: GeneralPanelProps = { ...okProps, ...overrides, onSave, onRefresh };
  const utils = render(<GeneralPanel {...props} />);
  return { ...utils, onSave, onRefresh, props };
}

const levelSelect = () => screen.getByLabelText(/Log level/i) as HTMLSelectElement;
const fileInput = () => screen.getByLabelText(/Log file/i) as HTMLInputElement;
const disableCheckbox = () => screen.getByLabelText(/Disable file logging/i) as HTMLInputElement;
const timeoutInput = () => screen.getByLabelText(/Fetch timeout/i) as HTMLInputElement;
const redactInput = () => screen.getByLabelText(/Add redaction path/i) as HTMLInputElement;
const saveButton = () =>
  screen.getByRole('button', { name: /^(save|saving)/i }) as HTMLButtonElement;
const submitForm = () => fireEvent.submit(fileInput().closest('form') as HTMLFormElement);

afterEach(cleanup);

describe('GeneralPanel', () => {
  it('renders the current values and redaction paths', () => {
    setup();

    expect(levelSelect().value).toBe('warn');
    expect(fileInput().value).toBe('/tmp/jho.log');
    expect(disableCheckbox().checked).toBe(true);
    expect(timeoutInput().value).toBe('60000');
    expect(screen.getByText('*.token')).toBeTruthy();
    expect(screen.getByText('config.github.token')).toBeTruthy();
  });

  it('shows a loading state and disables controls', () => {
    setup({ loading: true });

    expect(screen.getByText('Loading general settings…')).toBeTruthy();
    expect(saveButton().disabled).toBe(true);
    expect(levelSelect().disabled).toBe(true);
  });

  it('shows the read error, disables saving, and retries', async () => {
    const { onRefresh } = setup({ error: 'Could not read general settings.' });

    expect(screen.getByText('Could not read general settings.')).toBeTruthy();
    expect(saveButton().disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('follows new values while not editing', () => {
    const { rerender, props } = setup();

    rerender(
      <GeneralPanel {...props} values={{ ...values, level: 'debug', file: '/tmp/other.log' }} />,
    );

    expect(levelSelect().value).toBe('debug');
    expect(fileInput().value).toBe('/tmp/other.log');
  });

  it('keeps drafts when the user is editing', () => {
    const { rerender, props } = setup();

    fireEvent.change(levelSelect(), { target: { value: 'error' } });
    rerender(<GeneralPanel {...props} values={{ ...values, level: 'debug' }} />);

    expect(levelSelect().value).toBe('error');
  });

  it('saves a full patch and trims the log file', async () => {
    const { onSave } = setup();

    fireEvent.change(fileInput(), { target: { value: '  /tmp/other.log  ' } });
    fireEvent.click(disableCheckbox());
    fireEvent.change(timeoutInput(), { target: { value: '120000' } });
    submitForm();

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({
        logging: {
          level: 'warn',
          file: '/tmp/other.log',
          disableFileLogging: false,
          redactPaths: ['*.token', 'config.github.token'],
        },
        fetch: { timeoutMs: 120_000 },
      }),
    );
  });

  it('keeps the submitted values when the post-save refresh fails', async () => {
    const { onSave, rerender, props } = setup({ onSave: async () => false });

    fireEvent.change(levelSelect(), { target: { value: 'error' } });
    fireEvent.change(fileInput(), { target: { value: '/tmp/new.log' } });
    submitForm();

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    rerender(<GeneralPanel {...props} values={values} />);

    expect(levelSelect().value).toBe('error');
    expect(fileInput().value).toBe('/tmp/new.log');
  });

  it('does not offer to remove or add LLM API-key redaction paths', () => {
    setup({ values: { ...values, redactPaths: ['llm.apiKey', '*.token'] } });

    expect(screen.getByText('Always included')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remove llm.apiKey' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Remove *.token' })).toBeTruthy();

    fireEvent.change(redactInput(), { target: { value: 'llm[*].apiKey' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add path' }));
    expect(screen.getByText('That path is always included.')).toBeTruthy();
    expect(screen.getAllByText('llm.apiKey')).toHaveLength(1);
  });

  it('rejects an out-of-range timeout without saving', async () => {
    const { onSave } = setup();

    fireEvent.change(timeoutInput(), { target: { value: '4000' } });
    submitForm();

    expect(
      await screen.findByText('Enter a timeout between 5000 and 120000 milliseconds.'),
    ).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('surfaces a save failure', async () => {
    setup({ onSave: async () => Promise.reject(new Error('config locked')) });

    submitForm();

    expect(await screen.findByText('config locked')).toBeTruthy();
  });

  it('falls back to a generic message when the save rejects with a non-Error', async () => {
    setup({ onSave: async () => Promise.reject('config locked') });

    submitForm();

    expect(await screen.findByText('Could not save general settings.')).toBeTruthy();
  });

  it('adds, rejects duplicates and blanks, and removes redaction paths', () => {
    setup();

    fireEvent.change(redactInput(), { target: { value: '  new.path  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add path' }));
    expect(screen.getByText('new.path')).toBeTruthy();
    expect(redactInput().value).toBe('');

    fireEvent.change(redactInput(), { target: { value: 'new.path' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add path' }));
    expect(screen.getByText('That path is already in the list.')).toBeTruthy();

    fireEvent.change(redactInput(), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add path' }));
    expect(screen.getByText('Enter a path first.')).toBeTruthy();

    fireEvent.change(redactInput(), { target: { value: 'third.path' } });
    fireEvent.keyDown(redactInput(), { key: 'Enter' });
    expect(screen.getByText('third.path')).toBeTruthy();

    fireEvent.change(redactInput(), { target: { value: 'typed' } });
    fireEvent.keyDown(redactInput(), { key: 'a' });
    expect(redactInput().value).toBe('typed');
    expect(screen.queryByText('typed')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Remove *.token' }));
    expect(screen.queryByText('*.token')).toBeNull();
  });

  it('keeps a list edit when values refresh while dirty', () => {
    const { rerender, props } = setup();

    fireEvent.change(redactInput(), { target: { value: 'new.path' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add path' }));
    rerender(<GeneralPanel {...props} values={{ ...values, redactPaths: [] }} />);

    expect(screen.getByText('new.path')).toBeTruthy();
  });

  it('ignores a second submit while saving', async () => {
    let resolveSave!: () => void;
    const { onSave } = setup({
      onSave: () =>
        new Promise<boolean>((resolve) => {
          resolveSave = () => resolve(true);
        }),
    });

    submitForm();
    expect(saveButton().textContent).toBe('Saving…');

    fireEvent.submit(fileInput().closest('form') as HTMLFormElement);
    expect(onSave).toHaveBeenCalledTimes(1);

    resolveSave();
    await waitFor(() => expect(saveButton().textContent).toBe('Save'));
  });
});
