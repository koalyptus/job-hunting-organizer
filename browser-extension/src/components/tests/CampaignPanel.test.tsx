// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CampaignPanel, type CampaignPanelProps } from '../CampaignPanel';

interface Deferred {
  promise: Promise<void>;
  resolve: () => void;
}

function deferred(): Deferred {
  let resolve!: () => void;
  const promise = new Promise<void>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function renderPanel(overrides: Partial<CampaignPanelProps> = {}) {
  const { campaignName = 'default', onRename, ...rest } = overrides;
  const rename = vi.fn(onRename ?? (async () => {}));
  const view = render(<CampaignPanel campaignName={campaignName} onRename={rename} {...rest} />);
  return { ...view, rename };
}

const nameInput = () => screen.getByLabelText(/Campaign name/i) as HTMLInputElement;
const renameButton = () => screen.getByRole('button', { name: 'Rename' }) as HTMLButtonElement;
const form = () => document.querySelector('form') as HTMLFormElement;

function editTo(name: string): void {
  fireEvent.change(nameInput(), { target: { value: name } });
}

function confirmRename(): void {
  fireEvent.click(screen.getByRole('button', { name: 'Rename' })); // open confirmation
  fireEvent.click(screen.getByRole('button', { name: 'Rename' })); // confirm
}

afterEach(cleanup);

describe('CampaignPanel', () => {
  it('renders the campaign name editable and enabled', () => {
    renderPanel();

    expect(nameInput().value).toBe('default');
    expect(nameInput().readOnly).toBe(false);
    expect(nameInput().disabled).toBe(false);
    // Unchanged names are not renameable.
    expect(renameButton().disabled).toBe(true);
  });

  it('enables Rename when the draft is a valid new name', () => {
    renderPanel();

    editTo('renamed');

    expect(nameInput().value).toBe('renamed');
    expect(renameButton().disabled).toBe(false);
  });

  it('opens a confirmation naming the old and new name', () => {
    renderPanel();

    editTo('renamed');
    fireEvent.click(renameButton());

    expect(screen.getByText('Rename campaign "default" to "renamed"?')).toBeTruthy();
    // The input locks while the confirmation is open.
    expect(nameInput().disabled).toBe(true);
    expect(screen.getByRole('group', { name: 'Confirm campaign rename' })).toBeTruthy();
  });

  it('blocks an invalid name with a field error and no confirmation', () => {
    renderPanel();

    editTo('bad name');

    expect(nameInput().getAttribute('aria-invalid')).toBe('true');
    expect(nameInput().getAttribute('aria-describedby')).toBe('campaign-name-error');
    expect(screen.getByText('Campaign name must not contain whitespace.')).toBeTruthy();
    expect(renameButton().disabled).toBe(true);
    expect(screen.queryByText(/Rename campaign/)).toBeNull();

    // A disabled submit button does not block implicit submission; the
    // handler guard must refuse it.
    fireEvent.submit(form());

    expect(screen.queryByText(/Rename campaign/)).toBeNull();
  });

  it('clears the field error once the name is valid again', () => {
    renderPanel();

    editTo('bad name');
    expect(screen.getByText('Campaign name must not contain whitespace.')).toBeTruthy();

    editTo('renamed');

    expect(screen.queryByText(/Campaign name must not/)).toBeNull();
    expect(nameInput().getAttribute('aria-invalid')).toBe('false');
  });

  it('does nothing when Enter submits an unchanged name', () => {
    renderPanel();

    fireEvent.submit(form());

    expect(screen.queryByText(/Rename campaign/)).toBeNull();
  });

  it('renames through the hook after confirmation', async () => {
    const { rename } = renderPanel();

    editTo('renamed');
    confirmRename();

    await waitFor(() => expect(rename).toHaveBeenCalledWith('default', 'renamed'));
    expect(screen.queryByText(/Rename campaign/)).toBeNull();
  });

  it('disables the controls while the rename is pending and shows the busy label', async () => {
    const pending = deferred();
    const { rename } = renderPanel();
    rename.mockReturnValue(pending.promise);

    editTo('renamed');
    confirmRename();

    const busy = screen.getByRole('button', { name: 'Renaming…' }) as HTMLButtonElement;
    expect(busy.disabled).toBe(true);
    expect(nameInput().disabled).toBe(true);

    await act(async () => {
      pending.resolve();
    });

    await waitFor(() => expect(screen.queryByText(/Rename campaign/)).toBeNull());
  });

  it('shows a backend error, keeps the draft and allows a retry', async () => {
    const { rename } = renderPanel();
    rename.mockRejectedValue(new Error('campaign "renamed" already exists'));

    editTo('renamed');
    confirmRename();

    expect(await screen.findByText('campaign "renamed" already exists')).toBeTruthy();
    expect(screen.queryByText(/Rename campaign/)).toBeNull();
    expect(nameInput().value).toBe('renamed');
    expect(renameButton().disabled).toBe(false);
  });

  it('falls back to a generic message when the rename fails without an Error', async () => {
    const { rename } = renderPanel();
    rename.mockRejectedValue('nope');

    editTo('renamed');
    confirmRename();

    expect(await screen.findByText('Could not rename the campaign.')).toBeTruthy();
  });

  it('Cancel restores the old name and closes the confirmation', () => {
    const { rename } = renderPanel();

    editTo('renamed');
    fireEvent.click(renameButton());
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByText(/Rename campaign/)).toBeNull();
    expect(nameInput().value).toBe('default');
    expect(rename).not.toHaveBeenCalled();
  });

  it('Escape cancels the confirmation and restores the old name', () => {
    const { rename } = renderPanel();

    editTo('renamed');
    fireEvent.click(renameButton());
    fireEvent.keyDown(form(), { key: 'Escape' });

    expect(screen.queryByText(/Rename campaign/)).toBeNull();
    expect(nameInput().value).toBe('default');
    expect(rename).not.toHaveBeenCalled();
  });

  it('ignores other keys and Escape when the confirmation is closed', () => {
    const { rename } = renderPanel();

    fireEvent.keyDown(form(), { key: 'a' });
    fireEvent.keyDown(form(), { key: 'Escape' });

    expect(nameInput().value).toBe('default');
    expect(screen.queryByText(/Rename campaign/)).toBeNull();
    expect(rename).not.toHaveBeenCalled();
  });

  it('disables the input and Rename while the bridge is offline', () => {
    renderPanel({ disabled: true });

    expect(nameInput().disabled).toBe(true);
    expect(renameButton().disabled).toBe(true);
  });

  it('disables the input and Rename while the campaign config loads', () => {
    renderPanel({ loading: true });

    expect(nameInput().disabled).toBe(true);
    expect(renameButton().disabled).toBe(true);
    expect(screen.getByText('Loading campaign settings…')).toBeTruthy();
  });

  it('disables the input and Rename when the campaign config read failed', () => {
    renderPanel({ error: 'Could not read campaign config.' });

    expect(nameInput().disabled).toBe(true);
    expect(renameButton().disabled).toBe(true);
    expect(screen.getByText('Could not read campaign config.')).toBeTruthy();
  });

  it('renders no applied folder or Advanced section', () => {
    renderPanel();

    expect(screen.queryByLabelText(/Applied folder/i)).toBeNull();
    expect(screen.queryByText(/Advanced/i)).toBeNull();
  });

  it('renders no Save action and no confirmation before a rename', () => {
    renderPanel();

    expect(screen.queryByRole('button', { name: /^save$/i })).toBeNull();
    expect(screen.queryByText(/Rename campaign/)).toBeNull();
  });
});
