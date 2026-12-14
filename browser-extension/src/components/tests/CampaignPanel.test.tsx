// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CampaignPanel, type CampaignPanelProps } from '../CampaignPanel';

const okProps: CampaignPanelProps = {
  campaignName: 'default',
  appliedDir: '/applications',
  profilePath: '/profile.md',
  onSave: async () => {},
};

function renderPanel(overrides: Partial<CampaignPanelProps> = {}) {
  const onSave = vi.fn(okProps.onSave);
  const utils = render(<CampaignPanel {...okProps} onSave={onSave} {...overrides} />);
  return { ...utils, onSave };
}

const nameInput = () => screen.getByLabelText(/Campaign name/i) as HTMLInputElement;
const appliedInput = () => screen.getByLabelText(/Applied folder/i) as HTMLInputElement;
const profileInput = () => screen.getByLabelText(/Profile path/i) as HTMLInputElement;
const saveButton = () => screen.getByRole('button', { name: /^save$/i }) as HTMLButtonElement;
const confirmButton = () =>
  screen.getByRole('button', { name: /confirm and save/i }) as HTMLButtonElement;
const actionButton = () =>
  screen.getByRole('button', { name: /confirm and save|saving…/i }) as HTMLButtonElement;
const form = () => document.querySelector('form') as HTMLFormElement;

afterEach(cleanup);

describe('CampaignPanel', () => {
  it('shows the name read-only and disabled and the current paths with their state', () => {
    renderPanel();

    expect(nameInput().value).toBe('default');
    expect(nameInput().readOnly).toBe(true);
    expect(nameInput().disabled).toBe(true);
    expect(appliedInput().value).toBe('/applications');
    expect(appliedInput().readOnly).toBe(true);
    expect(profileInput().value).toBe('/profile.md');
    expect(screen.getAllByText('Set')).toHaveLength(2);
  });

  it('shows the applied folder read-only with the default when it is not configured', () => {
    renderPanel({ appliedDir: '', profilePath: '/profile.md' });

    expect(appliedInput().value).toBe('default/applied');
    expect(appliedInput().readOnly).toBe(true);
    expect(screen.getByText('Not set')).toBeTruthy();
  });

  it('marks unset paths as not set', () => {
    renderPanel({ appliedDir: '', profilePath: '' });

    expect(appliedInput().value).toBe('default/applied');
    expect(profileInput().value).toBe('');
    expect(screen.getAllByText('Not set')).toHaveLength(2);
  });

  it('disables Save when nothing changed', () => {
    renderPanel();

    expect(saveButton().disabled).toBe(true);
  });

  it('does not open a confirmation or save when nothing changed', () => {
    const { onSave } = renderPanel();

    fireEvent.submit(form());

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.queryByText(/Confirm profile path change/)).toBeNull();
  });

  it('asks for confirmation before saving and states that nothing is moved', () => {
    const { onSave } = renderPanel();

    fireEvent.change(profileInput(), { target: { value: ' /new/profile.md ' } });
    fireEvent.click(saveButton());

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText(/Confirm profile path change/)).toBeTruthy();
    expect(screen.getByText(/profile path from \/profile\.md to \/new\/profile\.md/)).toBeTruthy();
    expect(screen.getByText(/nothing is moved/)).toBeTruthy();
    expect(screen.getByText(/profile\.md at \/profile\.md/)).toBeTruthy();
  });

  it('shows the enabled confirm action while the confirmation is open', () => {
    renderPanel();

    fireEvent.change(profileInput(), { target: { value: '/new/profile.md' } });
    fireEvent.click(saveButton());

    const action = actionButton();
    expect(action.textContent).toBe('Confirm and save');
    expect(action.disabled).toBe(false);
  });

  it('cancels the confirmation and saves nothing', () => {
    const { onSave } = renderPanel();

    fireEvent.change(profileInput(), { target: { value: '/new/profile.md' } });
    fireEvent.click(saveButton());
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.queryByText(/Confirm profile path change/)).toBeNull();
    expect(profileInput().value).toBe('/new/profile.md');
  });

  it('saves the trimmed profile patch after confirming', async () => {
    const { onSave } = renderPanel();

    fireEvent.change(profileInput(), { target: { value: ' /new/profile.md ' } });
    fireEvent.click(saveButton());
    fireEvent.click(confirmButton());

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({ profile: { path: '/new/profile.md' } }),
    );
  });

  it('saves an empty profile path to clear it after confirming', async () => {
    const { onSave } = renderPanel();

    fireEvent.change(profileInput(), { target: { value: '' } });
    fireEvent.click(saveButton());
    fireEvent.click(confirmButton());

    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ profile: { path: '' } }));
  });

  it('blocks a NUL character in the profile path with a field error and saves nothing', () => {
    const { onSave } = renderPanel();

    fireEvent.change(profileInput(), { target: { value: '/bad\0path' } });
    fireEvent.click(saveButton());

    expect(screen.getByText('Profile path must not contain a null character.')).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.queryByText(/Confirm profile path change/)).toBeNull();
  });

  it('does not save while disabled, even when the form is submitted', () => {
    const { onSave } = renderPanel({ disabled: true });

    fireEvent.change(profileInput(), { target: { value: '/new/profile.md' } });
    fireEvent.submit(form());

    expect(onSave).not.toHaveBeenCalled();
  });

  it('does not save while the config is still loading', () => {
    const { onSave } = renderPanel({ loading: true });

    fireEvent.change(profileInput(), { target: { value: '/new/profile.md' } });
    fireEvent.submit(form());

    expect(onSave).not.toHaveBeenCalled();
  });

  it('shows the config read error and disables Save', () => {
    const { onSave } = renderPanel({ error: 'Could not read campaign config.' });

    expect(screen.getByText('Could not read campaign config.')).toBeTruthy();
    expect(saveButton().disabled).toBe(true);

    fireEvent.change(profileInput(), { target: { value: '/new/profile.md' } });
    fireEvent.submit(form());

    expect(onSave).not.toHaveBeenCalled();
  });

  it('shows Saving… and disables the button while the save is in flight', async () => {
    let release!: () => void;
    const onSave = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    renderPanel({ onSave });

    fireEvent.change(profileInput(), { target: { value: '/new/profile.md' } });
    fireEvent.click(saveButton());
    fireEvent.click(confirmButton());

    const action = actionButton();
    expect(action.disabled).toBe(true);
    expect(action.textContent).toBe('Saving…');

    fireEvent.submit(form());
    expect(onSave).toHaveBeenCalledTimes(1);

    release();
    await waitFor(() => expect(saveButton().textContent).toBe('Save'));
  });

  it('shows a save error and re-enables Save', async () => {
    renderPanel({
      onSave: async () => {
        throw new Error('config locked');
      },
    });

    fireEvent.change(profileInput(), { target: { value: '/new/profile.md' } });
    fireEvent.click(saveButton());
    fireEvent.click(confirmButton());

    expect(await screen.findByText('config locked')).toBeTruthy();
    expect(saveButton().disabled).toBe(false);
  });

  it('falls back to a generic message when the save fails without an Error', async () => {
    renderPanel({
      onSave: async () => {
        throw 'nope';
      },
    });

    fireEvent.change(profileInput(), { target: { value: '/new/profile.md' } });
    fireEvent.click(saveButton());
    fireEvent.click(confirmButton());

    expect(await screen.findByText('Could not save the advanced settings.')).toBeTruthy();
  });

  it('follows new saved values when the user is not editing', () => {
    const { rerender } = render(<CampaignPanel {...okProps} />);
    expect(profileInput().value).toBe('/profile.md');

    rerender(<CampaignPanel {...okProps} profilePath="/other-profile.md" />);

    expect(profileInput().value).toBe('/other-profile.md');
  });

  it('keeps the drafts when the user is editing', () => {
    const { rerender } = render(<CampaignPanel {...okProps} />);

    fireEvent.change(profileInput(), { target: { value: '/draft-profile.md' } });
    rerender(<CampaignPanel {...okProps} profilePath="/other-profile.md" />);

    expect(profileInput().value).toBe('/draft-profile.md');
  });
});
