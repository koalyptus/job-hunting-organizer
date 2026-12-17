// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DeleteCampaignPanel, type DeleteCampaignPanelProps } from '../DeleteCampaignPanel';
import type { RemoveCampaignResult } from '@/src/hooks/useBridgeSettings';

const removed = (refreshed: boolean): RemoveCampaignResult => ({ removed: true, refreshed });

function renderPanel(overrides: Partial<DeleteCampaignPanelProps> = {}) {
  const onDelete = vi.fn(
    overrides.onDelete ?? (async (): Promise<RemoveCampaignResult> => removed(true)),
  );
  const view = render(
    <DeleteCampaignPanel
      campaigns={['default', 'freelance']}
      campaign="default"
      onDelete={onDelete}
      {...overrides}
    />,
  );
  return { ...view, onDelete };
}

const targetSelect = () =>
  screen.getByRole('combobox', { name: 'Campaign to delete' }) as HTMLSelectElement;
const deleteButton = () => form().querySelector('button[type="submit"]') as HTMLButtonElement;
const form = () => targetSelect().form as HTMLFormElement;
const question = () => screen.getByText(/^Delete campaign "/) as HTMLElement;
const confirmGroup = () => screen.getByRole('group', { name: 'Delete campaign "freelance"?' });

function selectTarget(name: string): void {
  fireEvent.change(targetSelect(), { target: { value: name } });
}

function openConfirmation(): void {
  fireEvent.click(deleteButton());
}

afterEach(cleanup);

describe('DeleteCampaignPanel', () => {
  it('lists every campaign with the active one disabled and explains why', () => {
    renderPanel();

    expect(Array.from(targetSelect().options).map((option) => option.value)).toEqual([
      '',
      'default',
      'freelance',
    ]);
    const active = targetSelect().options[1] as HTMLOptionElement;
    expect(active.disabled).toBe(true);
    expect(active.textContent).toBe('default - Switch to another campaign to delete it');
    expect((targetSelect().options[2] as HTMLOptionElement).disabled).toBe(false);
    // No target selected means the destructive action is not offered.
    expect(deleteButton().disabled).toBe(true);
  });

  it('does not delete when the form is submitted without a target', () => {
    const { onDelete } = renderPanel();

    fireEvent.submit(form());

    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.queryByText(/^Delete campaign "/)).toBeNull();
  });

  it('cancels and notices when the active campaign is selected', () => {
    const { onDelete } = renderPanel();

    fireEvent.change(targetSelect(), { target: { value: 'default' } });

    expect(
      screen.getByText('Confirmation cancelled: "default" is no longer a deletable target.'),
    ).toBeTruthy();
    expect(targetSelect().value).toBe('');
    expect(deleteButton().disabled).toBe(true);

    fireEvent.submit(form());

    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.queryByText(/^Delete campaign "/)).toBeNull();
  });

  it('cancels and notices when the active campaign becomes the selected target', () => {
    const { onDelete, rerender } = renderPanel();

    selectTarget('freelance');
    openConfirmation();
    expect(screen.getByText('Delete campaign "freelance"?')).toBeTruthy();

    rerender(
      <DeleteCampaignPanel
        campaigns={['default', 'freelance']}
        campaign="freelance"
        onDelete={onDelete}
      />,
    );

    expect(
      screen.getByText('Confirmation cancelled: "freelance" is no longer a deletable target.'),
    ).toBeTruthy();
    expect(screen.queryByText(/^Delete campaign "/)).toBeNull();
    expect(targetSelect().value).toBe('');
    expect(deleteButton().disabled).toBe(true);

    fireEvent.submit(form());

    expect(onDelete).not.toHaveBeenCalled();
  });

  it('cancels and notices when the selected campaign is no longer listed', () => {
    const { onDelete, rerender } = renderPanel();

    selectTarget('freelance');
    openConfirmation();

    rerender(
      <DeleteCampaignPanel campaigns={['default']} campaign="default" onDelete={onDelete} />,
    );

    expect(
      screen.getByText('Confirmation cancelled: "freelance" is no longer a deletable target.'),
    ).toBeTruthy();
    expect(targetSelect().value).toBe('');
    expect(deleteButton().disabled).toBe(true);

    fireEvent.submit(form());

    expect(onDelete).not.toHaveBeenCalled();
  });

  it('keeps a pending confirmation when the campaign list read is failing', () => {
    const { onDelete, rerender } = renderPanel();

    selectTarget('freelance');
    openConfirmation();
    expect(screen.getByText('Delete campaign "freelance"?')).toBeTruthy();

    rerender(
      <DeleteCampaignPanel
        campaigns={[]}
        campaign="default"
        campaignsError="Could not read campaigns."
        onDelete={onDelete}
      />,
    );

    // The list is unknown, not gone: keep the confirmation and the target.
    expect(screen.getByText('Delete campaign "freelance"?')).toBeTruthy();
    expect(screen.queryByText(/Confirmation cancelled/)).toBeNull();

    rerender(
      <DeleteCampaignPanel campaigns={['default']} campaign="default" onDelete={onDelete} />,
    );

    expect(
      screen.getByText('Confirmation cancelled: "freelance" is no longer a deletable target.'),
    ).toBeTruthy();
    expect(onDelete).not.toHaveBeenCalled();
  });

  it('pauses the confirmation and blocks the action when the panel becomes disabled', () => {
    const { onDelete, rerender } = renderPanel();

    selectTarget('freelance');
    openConfirmation();
    expect(
      (screen.getByRole('button', { name: 'Yes, delete' }) as HTMLButtonElement).disabled,
    ).toBe(false);

    rerender(
      <DeleteCampaignPanel
        campaigns={['default', 'freelance']}
        campaign="default"
        disabled
        onDelete={onDelete}
      />,
    );

    expect(
      (screen.getByRole('button', { name: 'Yes, delete' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect((screen.getByRole('button', { name: 'No, cancel' }) as HTMLButtonElement).disabled).toBe(
      true,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }));

    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.getByText('Delete campaign "freelance"?')).toBeTruthy();

    // Escape still cancels while the panel is blocked.
    fireEvent.keyDown(form(), { key: 'Escape' });
    expect(screen.queryByText(/^Delete campaign "/)).toBeNull();
    expect(targetSelect().value).toBe('freelance');
  });

  it('renders a message and disables the form when there are no campaigns', () => {
    renderPanel({ campaigns: [] });

    expect(screen.getByText('No campaigns available to delete.')).toBeTruthy();
    expect(targetSelect().disabled).toBe(true);
    expect(deleteButton().disabled).toBe(true);
  });

  it('disables the form while the bridge is offline or a read is in flight', () => {
    const { rerender } = renderPanel({ disabled: true });

    expect(targetSelect().disabled).toBe(true);
    expect(deleteButton().disabled).toBe(true);

    rerender(
      <DeleteCampaignPanel
        campaigns={['default', 'freelance']}
        campaign="default"
        disabled={false}
        deleting
        onDelete={async (): Promise<RemoveCampaignResult> => removed(true)}
      />,
    );

    expect(targetSelect().disabled).toBe(true);
    expect(deleteButton().disabled).toBe(true);
  });

  it('opens the confirmation beneath the button and focuses the question', () => {
    renderPanel();

    selectTarget('freelance');
    openConfirmation();

    expect(screen.getByText('Delete campaign "freelance"?')).toBeTruthy();
    expect(
      screen.getByText(/permanently deletes the campaign folder and everything in it/),
    ).toBeTruthy();
    expect(confirmGroup()).toBeTruthy();
    // The button stays in place and is disabled while the block is open.
    expect(deleteButton().disabled).toBe(true);
    expect(targetSelect().disabled).toBe(true);
    expect(document.activeElement).toBe(question());
    expect(
      deleteButton().compareDocumentPosition(question()) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('does nothing when Enter submits an unchanged or invalid form', () => {
    const { onDelete } = renderPanel();

    fireEvent.submit(form());

    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.queryByText(/^Delete campaign "/)).toBeNull();
  });

  it('No cancels, keeps the selection and returns focus to the trigger', () => {
    renderPanel();

    selectTarget('freelance');
    openConfirmation();
    fireEvent.click(screen.getByRole('button', { name: 'No, cancel' }));

    expect(screen.queryByText(/^Delete campaign "/)).toBeNull();
    expect(targetSelect().value).toBe('freelance');
    expect(document.activeElement).toBe(deleteButton());
  });

  it('Escape cancels the confirmation and keeps the selection', () => {
    renderPanel();

    selectTarget('freelance');
    openConfirmation();
    fireEvent.keyDown(form(), { key: 'Escape' });

    expect(screen.queryByText(/^Delete campaign "/)).toBeNull();
    expect(targetSelect().value).toBe('freelance');
    expect(document.activeElement).toBe(deleteButton());
  });

  it('ignores Escape when the confirmation is closed', () => {
    renderPanel();

    fireEvent.keyDown(form(), { key: 'Escape' });

    expect(screen.queryByText(/^Delete campaign "/)).toBeNull();
    expect(deleteButton().disabled).toBe(true);
  });

  it('deletes through the hook after confirmation and shows a brief success', async () => {
    const { onDelete } = renderPanel();

    selectTarget('freelance');
    openConfirmation();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }));

    await waitFor(() => expect(onDelete).toHaveBeenCalledWith('freelance'));
    expect(await screen.findByText('Campaign "freelance" was removed.')).toBeTruthy();
    expect(targetSelect().value).toBe('');
    expect(deleteButton().disabled).toBe(true);
    expect(document.activeElement).toBe(targetSelect());
  });

  it('disables the answers while the deletion is pending and shows the busy label', async () => {
    let resolveDelete!: (value: RemoveCampaignResult) => void;
    const onDelete = vi.fn(
      () =>
        new Promise<RemoveCampaignResult>((resolve) => {
          resolveDelete = resolve;
        }),
    );
    renderPanel({ onDelete });

    selectTarget('freelance');
    openConfirmation();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }));

    expect(within(confirmGroup()).getByRole('button', { name: 'Deleting…' })).toBeTruthy();
    expect((screen.getByRole('button', { name: 'No, cancel' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(deleteButton().disabled).toBe(true);
    expect(targetSelect().disabled).toBe(true);

    resolveDelete(removed(true));
    await waitFor(() => expect(screen.getByText('Campaign "freelance" was removed.')).toBeTruthy());
  });

  it('shows a caveat when the removal succeeded but the list was not refreshed', async () => {
    const onDelete = vi.fn(async (): Promise<RemoveCampaignResult> => removed(false));
    renderPanel({ onDelete });

    selectTarget('freelance');
    openConfirmation();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }));

    expect(
      await screen.findByText(
        'Campaign "freelance" was removed, but the campaign list could not be refreshed.',
      ),
    ).toBeTruthy();
    expect(targetSelect().value).toBe('');
    expect(deleteButton().disabled).toBe(true);
  });

  it('keeps the confirmation and selection on failure so the user can retry', async () => {
    const onDelete = vi.fn(async () => {
      throw new Error('campaign "freelance" not found');
    });
    renderPanel({ onDelete });

    selectTarget('freelance');
    openConfirmation();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }));

    expect(await screen.findByText('campaign "freelance" not found')).toBeTruthy();
    expect(screen.getByText('Delete campaign "freelance"?')).toBeTruthy();
    expect(targetSelect().value).toBe('freelance');
    // Retry is still available; the trigger remains disabled until Yes is used.
    expect(
      (screen.getByRole('button', { name: 'Yes, delete' }) as HTMLButtonElement).disabled,
    ).toBe(false);
    expect(deleteButton().disabled).toBe(true);
  });

  it('falls back to a generic message when the deletion rejects with a non-Error', async () => {
    const onDelete = vi.fn(async () => {
      throw 'bridge gone';
    });
    renderPanel({ onDelete });

    selectTarget('freelance');
    openConfirmation();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }));

    expect(await screen.findByText('Could not delete the campaign.')).toBeTruthy();
    expect(targetSelect().value).toBe('freelance');
  });

  it('No after a failure clears the error and keeps the target', async () => {
    const onDelete = vi.fn(async () => {
      throw new Error('campaign "freelance" not found');
    });
    renderPanel({ onDelete });

    selectTarget('freelance');
    openConfirmation();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }));
    expect(await screen.findByText('campaign "freelance" not found')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'No, cancel' }));

    expect(screen.queryByText('campaign "freelance" not found')).toBeNull();
    expect(targetSelect().value).toBe('freelance');
    expect(document.activeElement).toBe(deleteButton());
  });

  it('clears a stale success message when the selection changes', async () => {
    const { onDelete } = renderPanel();

    selectTarget('freelance');
    openConfirmation();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }));
    await waitFor(() => expect(screen.getByText('Campaign "freelance" was removed.')).toBeTruthy());

    selectTarget('freelance');
    expect(screen.queryByText('Campaign "freelance" was removed.')).toBeNull();
    expect(onDelete).toHaveBeenCalledTimes(1);
  });
});
