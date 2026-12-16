// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CreateCampaignPanel, type CreateCampaignPanelProps } from '../CreateCampaignPanel';

interface Deferred {
  promise: Promise<void>;
  resolve: () => void;
  reject: (reason: unknown) => void;
}

function deferred(): Deferred {
  let resolve!: () => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function renderPanel(overrides: Partial<CreateCampaignPanelProps> = {}) {
  const { onCreate, ...rest } = overrides;
  const create = vi.fn(onCreate ?? (async () => {}));
  const view = render(<CreateCampaignPanel onCreate={create} {...rest} />);
  return { ...view, create };
}

const nameInput = () => screen.getByLabelText(/New campaign name/i) as HTMLInputElement;
const submitButton = () =>
  screen.getByRole('button', { name: /^(Create campaign|Creating…)$/ }) as HTMLButtonElement;
const form = () => document.querySelector('form') as HTMLFormElement;

function editTo(name: string): void {
  fireEvent.change(nameInput(), { target: { value: name } });
}

afterEach(cleanup);

describe('CreateCampaignPanel', () => {
  it('renders an empty form with a disabled create button', () => {
    renderPanel();

    expect(nameInput().value).toBe('');
    expect(nameInput().disabled).toBe(false);
    expect(nameInput().getAttribute('aria-invalid')).toBe('false');
    expect(nameInput().getAttribute('aria-describedby')).toBe('create-campaign-name-description');
    expect(submitButton().disabled).toBe(true);
    expect(submitButton().textContent).toBe('Create campaign');
  });

  it('enables the create button only when the name is valid', () => {
    renderPanel();

    expect(submitButton().disabled).toBe(true);

    editTo('bad name');
    expect(submitButton().disabled).toBe(true);

    editTo('freelance');
    expect(submitButton().disabled).toBe(false);
  });

  it('blocks an empty submit with a field error and no create call', () => {
    const { create } = renderPanel();

    fireEvent.keyDown(nameInput(), { key: 'Enter' });

    expect(nameInput().getAttribute('aria-invalid')).toBe('true');
    expect(nameInput().getAttribute('aria-describedby')).toBe(
      'create-campaign-name-description create-campaign-error',
    );
    expect(screen.getByText('Campaign name must not be empty or whitespace-only.')).toBeTruthy();
    expect(submitButton().disabled).toBe(true);
    expect(create).not.toHaveBeenCalled();
  });

  it('blocks an invalid submit and clears the error once the name is valid', () => {
    const { create } = renderPanel();

    editTo('bad name');
    fireEvent.keyDown(nameInput(), { key: 'Enter' });

    expect(nameInput().getAttribute('aria-invalid')).toBe('true');
    expect(nameInput().getAttribute('aria-describedby')).toBe(
      'create-campaign-name-description create-campaign-error',
    );
    expect(screen.getByText('Campaign name must not contain whitespace.')).toBeTruthy();
    expect(submitButton().disabled).toBe(true);
    expect(create).not.toHaveBeenCalled();

    editTo('renamed');

    expect(screen.queryByText(/Campaign name must not/)).toBeNull();
    expect(nameInput().getAttribute('aria-invalid')).toBe('false');
    expect(submitButton().disabled).toBe(false);
  });

  it('creates with the entered name and clears the form on success', async () => {
    const { create } = renderPanel();

    editTo('freelance');
    fireEvent.submit(form());

    await waitFor(() => expect(create).toHaveBeenCalledWith('freelance'));
    expect(nameInput().value).toBe('');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('submits with Enter and blocks an invalid Enter without creating', async () => {
    const { create } = renderPanel();

    editTo('freelance');
    fireEvent.keyDown(nameInput(), { key: 'Enter' });
    await waitFor(() => expect(create).toHaveBeenCalledWith('freelance'));

    editTo('bad name');
    fireEvent.keyDown(nameInput(), { key: 'Enter' });

    expect(await screen.findByText('Campaign name must not contain whitespace.')).toBeTruthy();
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('ignores non-Enter keys', () => {
    const { create } = renderPanel();

    fireEvent.keyDown(nameInput(), { key: 'a' });

    expect(create).not.toHaveBeenCalled();
  });

  it('associates the helper description and errors with the input', () => {
    renderPanel();

    const input = nameInput();
    expect(input.getAttribute('aria-describedby')).toBe('create-campaign-name-description');
    expect(document.getElementById('create-campaign-name-description')?.textContent).toBe(
      'Name for the new campaign. It must not already exist.',
    );

    fireEvent.keyDown(nameInput(), { key: 'Enter' });

    expect(input.getAttribute('aria-describedby')).toBe(
      'create-campaign-name-description create-campaign-error',
    );
    expect(
      screen.getByText('Campaign name must not be empty or whitespace-only.').getAttribute('role'),
    ).toBe('alert');
    expect(submitButton().disabled).toBe(true);
  });

  it('shows the backend error and keeps the entered name on failure', async () => {
    const { create } = renderPanel();
    create.mockRejectedValueOnce(new Error('campaign "freelance" already exists'));

    editTo('freelance');
    fireEvent.click(submitButton());

    expect(await screen.findByText('campaign "freelance" already exists')).toBeTruthy();
    expect(nameInput().value).toBe('freelance');
    expect(nameInput().getAttribute('aria-describedby')).toBe(
      'create-campaign-name-description create-campaign-submit-error',
    );
    expect(submitButton().disabled).toBe(false);
  });

  it('falls back to a generic message for a non-Error rejection', async () => {
    const { create } = renderPanel();
    create.mockRejectedValueOnce('nope');

    editTo('freelance');
    fireEvent.click(submitButton());

    expect(await screen.findByText('Could not create the campaign.')).toBeTruthy();
    expect(nameInput().value).toBe('freelance');
  });

  it('clears the submit error when the name is edited and allows a retry', async () => {
    const { create } = renderPanel();
    create
      .mockRejectedValueOnce(new Error('campaign "freelance" already exists'))
      .mockResolvedValueOnce(undefined);

    editTo('freelance');
    fireEvent.click(submitButton());
    expect(await screen.findByText('campaign "freelance" already exists')).toBeTruthy();

    editTo('freelance2');
    expect(screen.queryByText('campaign "freelance" already exists')).toBeNull();

    fireEvent.click(submitButton());
    await waitFor(() => expect(create).toHaveBeenCalledTimes(2));
    expect(nameInput().value).toBe('');
  });

  it('disables the input and button while a create is pending and shows the busy label', async () => {
    const pending = deferred();
    const { create } = renderPanel();
    create.mockReturnValue(pending.promise);

    editTo('freelance');
    fireEvent.click(submitButton());

    expect(submitButton().textContent).toBe('Creating…');
    expect(submitButton().disabled).toBe(true);
    expect(nameInput().disabled).toBe(true);

    await act(async () => {
      pending.resolve();
    });

    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(nameInput().value).toBe('');
    expect(submitButton().textContent).toBe('Create campaign');
  });

  it('exposes creating from the hook as a pending state', () => {
    renderPanel({ creating: true });

    expect(nameInput().disabled).toBe(true);
    expect(submitButton().disabled).toBe(true);
    expect(submitButton().textContent).toBe('Creating…');
  });

  it('disables the form and refuses an implicit submit when disabled', () => {
    const { create } = renderPanel({ disabled: true });

    expect(nameInput().disabled).toBe(true);
    expect(submitButton().disabled).toBe(true);

    fireEvent.submit(form());

    expect(create).not.toHaveBeenCalled();
  });
});
