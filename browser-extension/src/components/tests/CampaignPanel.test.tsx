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
  it('shows the campaign name read-only and the current paths with their state', () => {
    renderPanel();

    expect(nameInput().value).toBe('default');
    expect(nameInput().readOnly).toBe(true);
    expect(appliedInput().value).toBe('/applications');
    expect(profileInput().value).toBe('/profile.md');
    expect(screen.getAllByText('Set')).toHaveLength(2);
  });

  it('marks unset paths as not set', () => {
    renderPanel({ appliedDir: '', profilePath: '' });

    expect(appliedInput().value).toBe('');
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
    expect(screen.queryByText(/Confirm advanced settings change/)).toBeNull();
  });

  it('asks for confirmation before saving and states that nothing is moved', () => {
    const { onSave } = renderPanel();

    fireEvent.change(appliedInput(), { target: { value: '  /new/applied  ' } });
    fireEvent.change(profileInput(), { target: { value: '/new/profile.md' } });
    fireEvent.click(saveButton());

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText(/Confirm advanced settings change/)).toBeTruthy();
    expect(screen.getByText(/applied folder from \/applications to \/new\/applied/)).toBeTruthy();
    expect(screen.getByText(/profile path from \/profile\.md to \/new\/profile\.md/)).toBeTruthy();
    expect(screen.getByText(/nothing is moved/)).toBeTruthy();
    expect(
      screen.getByText(/Applications under \/applications and profile\.md at \/profile\.md/),
    ).toBeTruthy();
  });

  it('shows the enabled confirm action while the confirmation is open', () => {
    renderPanel();

    fireEvent.change(appliedInput(), { target: { value: '/new/applied' } });
    fireEvent.click(saveButton());

    const action = actionButton();
    expect(action.textContent).toBe('Confirm and save');
    expect(action.disabled).toBe(false);
  });

  it('cancels the confirmation and saves nothing', () => {
    const { onSave } = renderPanel();

    fireEvent.change(appliedInput(), { target: { value: '/new/applied' } });
    fireEvent.click(saveButton());
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.queryByText(/Confirm advanced settings change/)).toBeNull();
    expect(appliedInput().value).toBe('/new/applied');
  });

  it('saves the trimmed advanced patch after confirming', async () => {
    const { onSave } = renderPanel();

    fireEvent.change(appliedInput(), { target: { value: '  /new/applied  ' } });
    fireEvent.change(profileInput(), { target: { value: ' /new/profile.md ' } });
    fireEvent.click(saveButton());
    fireEvent.click(confirmButton());

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({
        applied: { dir: '/new/applied' },
        profile: { path: '/new/profile.md' },
      }),
    );
  });

  it('saves empty paths to clear them after confirming', async () => {
    const { onSave } = renderPanel();

    fireEvent.change(appliedInput(), { target: { value: '' } });
    fireEvent.change(profileInput(), { target: { value: '' } });
    fireEvent.click(saveButton());
    fireEvent.click(confirmButton());

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({ applied: { dir: '' }, profile: { path: '' } }),
    );
  });

  it('blocks a NUL character in a path with a field error and saves nothing', () => {
    const { onSave } = renderPanel();

    fireEvent.change(appliedInput(), { target: { value: '/bad\0path' } });
    fireEvent.click(saveButton());

    expect(screen.getByText('Applied folder must not contain a null character.')).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.queryByText(/Confirm advanced settings change/)).toBeNull();
  });

  it('does not save while disabled, even when the form is submitted', () => {
    const { onSave } = renderPanel({ disabled: true });

    fireEvent.change(appliedInput(), { target: { value: '/new/applied' } });
    fireEvent.submit(form());

    expect(onSave).not.toHaveBeenCalled();
  });

  it('does not save while the config is still loading', () => {
    const { onSave } = renderPanel({ loading: true });

    fireEvent.change(appliedInput(), { target: { value: '/new/applied' } });
    fireEvent.submit(form());

    expect(onSave).not.toHaveBeenCalled();
  });

  it('shows the config read error and disables Save', () => {
    const { onSave } = renderPanel({ error: 'Could not read campaign config.' });

    expect(screen.getByText('Could not read campaign config.')).toBeTruthy();
    expect(saveButton().disabled).toBe(true);

    fireEvent.change(appliedInput(), { target: { value: '/new/applied' } });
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

    fireEvent.change(appliedInput(), { target: { value: '/new/applied' } });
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

    fireEvent.change(appliedInput(), { target: { value: '/new/applied' } });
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

    fireEvent.change(appliedInput(), { target: { value: '/new/applied' } });
    fireEvent.click(saveButton());
    fireEvent.click(confirmButton());

    expect(await screen.findByText('Could not save the advanced settings.')).toBeTruthy();
  });

  it('follows new saved values when the user is not editing', () => {
    const { rerender } = render(<CampaignPanel {...okProps} />);
    expect(appliedInput().value).toBe('/applications');
    expect(profileInput().value).toBe('/profile.md');

    rerender(
      <CampaignPanel
        {...okProps}
        appliedDir="/other-applications"
        profilePath="/other-profile.md"
      />,
    );

    expect(appliedInput().value).toBe('/other-applications');
    expect(profileInput().value).toBe('/other-profile.md');
  });

  it('keeps the drafts when the user is editing', () => {
    const { rerender } = render(<CampaignPanel {...okProps} />);

    fireEvent.change(appliedInput(), { target: { value: '/draft-applied' } });
    fireEvent.change(profileInput(), { target: { value: '/draft-profile.md' } });
    rerender(
      <CampaignPanel
        {...okProps}
        appliedDir="/other-applications"
        profilePath="/other-profile.md"
      />,
    );

    expect(appliedInput().value).toBe('/draft-applied');
    expect(profileInput().value).toBe('/draft-profile.md');
  });
});
