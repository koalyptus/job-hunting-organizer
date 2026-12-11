// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SourcesPanel, type SourcesPanelProps } from '../SourcesPanel';

const okProps: SourcesPanelProps = {
  cvPath: '/cv/resume.pdf',
  linkedinUrl: 'https://www.linkedin.com/in/octocat',
  onSave: async () => {},
};

function renderPanel(overrides: Partial<SourcesPanelProps> = {}) {
  const onSave = vi.fn(okProps.onSave);
  const utils = render(<SourcesPanel {...okProps} onSave={onSave} {...overrides} />);
  return { ...utils, onSave };
}

const cvInput = () => screen.getByLabelText(/CV path/i) as HTMLInputElement;
const linkedinInput = () => screen.getByLabelText(/LinkedIn URL/i) as HTMLInputElement;
const saveButton = () => screen.getByRole('button', { name: /sav/i }) as HTMLButtonElement;

afterEach(cleanup);

describe('SourcesPanel', () => {
  it('shows the description, the current values and their state', () => {
    renderPanel();

    expect(screen.getByText(/the extension does not read or check the files/i)).toBeTruthy();
    expect(cvInput().value).toBe('/cv/resume.pdf');
    expect(linkedinInput().value).toBe('https://www.linkedin.com/in/octocat');
    expect(screen.getAllByText('Set')).toHaveLength(2);
  });

  it('marks empty values as not set', () => {
    renderPanel({ cvPath: '', linkedinUrl: '' });

    expect(cvInput().value).toBe('');
    expect(linkedinInput().value).toBe('');
    expect(screen.getAllByText('Not set')).toHaveLength(2);
  });

  it('saves the edited values as a section patch, trimmed', async () => {
    const { onSave } = renderPanel();

    fireEvent.change(cvInput(), { target: { value: '  /cv/new.pdf  ' } });
    fireEvent.change(linkedinInput(), { target: { value: '  https://lnkd.in/new  ' } });
    fireEvent.click(saveButton());

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({
        cv: { path: '/cv/new.pdf' },
        linkedin: { url: 'https://lnkd.in/new' },
      }),
    );
  });

  it('saves empty values instead of blocking them', async () => {
    const { onSave } = renderPanel();

    fireEvent.change(cvInput(), { target: { value: '' } });
    fireEvent.change(linkedinInput(), { target: { value: '' } });
    fireEvent.click(saveButton());

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({ cv: { path: '' }, linkedin: { url: '' } }),
    );
  });

  it('blocks a malformed LinkedIn URL with a field error and saves nothing', async () => {
    const { onSave } = renderPanel();

    fireEvent.change(linkedinInput(), { target: { value: 'not a url' } });
    fireEvent.click(saveButton());

    expect(await screen.findByText('LinkedIn URL must be a valid URL.')).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('does not save while disabled, even when the form is submitted', () => {
    const { onSave } = renderPanel({ disabled: true });

    fireEvent.change(cvInput(), { target: { value: '/cv/new.pdf' } });
    fireEvent.submit(cvInput().closest('form') as HTMLFormElement);

    expect(onSave).not.toHaveBeenCalled();
  });

  it('does not save while the config is still loading', () => {
    const { onSave } = renderPanel({ loading: true });

    expect(saveButton().disabled).toBe(true);

    fireEvent.submit(cvInput().closest('form') as HTMLFormElement);

    expect(onSave).not.toHaveBeenCalled();
  });

  it('shows the config read error', () => {
    renderPanel({ error: 'Could not read campaign config.' });

    expect(screen.getByText('Could not read campaign config.')).toBeTruthy();
  });

  it('disables Save and refuses submits while the campaign config read failed', () => {
    const { onSave } = renderPanel({ error: 'Could not read campaign config.' });

    expect(saveButton().disabled).toBe(true);

    fireEvent.submit(cvInput().closest('form') as HTMLFormElement);

    expect(onSave).not.toHaveBeenCalled();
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

  it('falls back to a generic message when the save fails without an Error', async () => {
    renderPanel({
      onSave: async () => {
        throw 'nope';
      },
    });

    fireEvent.click(saveButton());

    expect(await screen.findByText('Could not save the sources.')).toBeTruthy();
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

    fireEvent.click(saveButton());

    expect(saveButton().disabled).toBe(true);
    expect(saveButton().textContent).toBe('Saving…');

    fireEvent.submit(cvInput().closest('form') as HTMLFormElement);
    expect(onSave).toHaveBeenCalledTimes(1);

    release();
    await waitFor(() => expect(saveButton().textContent).toBe('Save'));
  });

  it('follows new saved values when the user is not editing', () => {
    const { rerender } = render(<SourcesPanel {...okProps} />);
    expect(cvInput().value).toBe('/cv/resume.pdf');

    rerender(<SourcesPanel {...okProps} cvPath="/cv/other.pdf" />);
    expect(cvInput().value).toBe('/cv/other.pdf');
  });

  it('keeps the draft when the user is editing', () => {
    const { rerender } = render(<SourcesPanel {...okProps} />);

    fireEvent.change(cvInput(), { target: { value: '/cv/draft.pdf' } });
    rerender(<SourcesPanel {...okProps} cvPath="/cv/other.pdf" />);

    expect(cvInput().value).toBe('/cv/draft.pdf');
  });
});
