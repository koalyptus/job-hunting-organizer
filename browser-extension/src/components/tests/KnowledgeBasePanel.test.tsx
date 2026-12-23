// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KnowledgeBasePanel, type KnowledgeBasePanelProps } from '../KnowledgeBasePanel';

const okProps: KnowledgeBasePanelProps = {
  values: {
    dir: '/kb/notes',
    maxChars: '200000',
    sources: ['/kb/notes/research.md'],
  },
  onSave: async () => {},
};

function renderPanel(overrides: Partial<KnowledgeBasePanelProps> = {}) {
  const onSave = vi.fn(okProps.onSave);
  const utils = render(<KnowledgeBasePanel {...okProps} onSave={onSave} {...overrides} />);
  return { ...utils, onSave };
}

const form = () => saveButton().closest('form') as HTMLFormElement;
const maxCharsInput = () =>
  screen.getByLabelText(/Knowledge base max characters/i) as HTMLInputElement;
const sourceInputs = () => screen.queryAllByLabelText(/^Source \d+$/) as HTMLInputElement[];
const sourceInput = (index = 1) => screen.getByLabelText(`Source ${index}`) as HTMLInputElement;
const addSourceInput = () => screen.getByLabelText('Add knowledge base source') as HTMLInputElement;
const saveButton = () => screen.getByRole('button', { name: /sav/i }) as HTMLButtonElement;

afterEach(cleanup);

describe('KnowledgeBasePanel', () => {
  it('shows the description and the current values', () => {
    renderPanel();

    expect(screen.getByText(/config only/i)).toBeTruthy();
    expect(screen.queryByLabelText(/Knowledge base folder/i)).toBeNull();
    expect(screen.getByText(/total knowledge base text/i)).toBeTruthy();
    expect(maxCharsInput().value).toBe('200000');
    expect(sourceInputs()).toHaveLength(1);
    expect(sourceInput().value).toBe('/kb/notes/research.md');
  });

  it('shows an empty limit and no sources', () => {
    renderPanel({ values: { dir: '', maxChars: '', sources: [] } });

    expect(maxCharsInput().value).toBe('');
    expect(sourceInputs()).toHaveLength(0);
  });

  it('saves the edited section as a trimmed patch with a numeric limit', async () => {
    const { onSave } = renderPanel();

    fireEvent.change(maxCharsInput(), { target: { value: '50000' } });
    fireEvent.change(addSourceInput(), { target: { value: ' /kb/new/extra.md ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add source' }));
    fireEvent.click(saveButton());

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({
        knowledgeBase: {
          dir: '/kb/notes',
          maxChars: 50000,
          sources: ['/kb/notes/research.md', '/kb/new/extra.md'],
        },
      }),
    );
  });

  it('omits the limit when the field is emptied and sends it as zero-free', async () => {
    const { onSave } = renderPanel();

    fireEvent.change(maxCharsInput(), { target: { value: '' } });
    fireEvent.click(saveButton());

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({
        knowledgeBase: { dir: '/kb/notes', sources: ['/kb/notes/research.md'] },
      }),
    );
  });

  it('clears the sources when the list is emptied', async () => {
    const { onSave } = renderPanel();

    fireEvent.click(screen.getByRole('button', { name: 'Remove /kb/notes/research.md' }));
    fireEvent.click(saveButton());

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({
        knowledgeBase: { dir: '/kb/notes', maxChars: 200000, sources: [] },
      }),
    );
  });

  it('adds a trimmed source and ignores a duplicate', async () => {
    const { onSave } = renderPanel();

    fireEvent.change(addSourceInput(), { target: { value: '  /kb/notes/extra.md  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add source' }));
    expect(sourceInputs()).toHaveLength(2);

    fireEvent.change(addSourceInput(), { target: { value: '/kb/notes/extra.md' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add source' }));

    expect(screen.getByText('That source is already in the list.')).toBeTruthy();
    expect(sourceInputs()).toHaveLength(2);

    fireEvent.change(addSourceInput(), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add source' }));
    expect(screen.getByText('Enter a path first.')).toBeTruthy();

    fireEvent.click(saveButton());
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({
        knowledgeBase: {
          dir: '/kb/notes',
          maxChars: 200000,
          sources: ['/kb/notes/research.md', '/kb/notes/extra.md'],
        },
      }),
    );
  });

  it('adds a source with Enter and does not submit the form from the add row', async () => {
    const { onSave } = renderPanel();

    fireEvent.change(addSourceInput(), { target: { value: '/kb/notes/third.md' } });
    fireEvent.keyDown(addSourceInput(), { key: 'Enter' });

    expect(sourceInputs()).toHaveLength(2);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('ignores Enter and other keys in a source row instead of submitting', async () => {
    const { onSave } = renderPanel();

    fireEvent.keyDown(sourceInput(), { key: 'Enter' });
    fireEvent.keyDown(sourceInput(), { key: 'a' });

    expect(sourceInputs()).toHaveLength(1);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('ignores a non-Enter key in the add row', async () => {
    const { onSave } = renderPanel();

    fireEvent.keyDown(addSourceInput(), { key: 'a' });

    expect(sourceInputs()).toHaveLength(1);
    expect(addSourceInput().value).toBe('');
    expect(onSave).not.toHaveBeenCalled();
  });

  it('edits one source and leaves the others unchanged', async () => {
    const { onSave } = renderPanel({
      values: {
        dir: '/kb/notes',
        maxChars: '200000',
        sources: ['/kb/notes/a.md', '/kb/notes/b.md'],
      },
    });

    fireEvent.change(sourceInput(2), { target: { value: '/kb/notes/edited.md' } });
    fireEvent.click(saveButton());

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({
        knowledgeBase: {
          dir: '/kb/notes',
          maxChars: 200000,
          sources: ['/kb/notes/a.md', '/kb/notes/edited.md'],
        },
      }),
    );
  });

  it('keeps the input mounted while editing a row', () => {
    renderPanel();

    const first = sourceInput();
    fireEvent.change(first, { target: { value: '/kb/notes/edited.md' } });

    expect(sourceInput()).toBe(first);
    expect(first.value).toBe('/kb/notes/edited.md');
  });

  it('trims an edited row before saving', async () => {
    const { onSave } = renderPanel({
      values: {
        dir: '/kb/notes',
        maxChars: '200000',
        sources: ['/kb/notes/a.md'],
      },
    });

    fireEvent.change(sourceInput(), { target: { value: '  /kb/notes/new  ' } });
    fireEvent.click(saveButton());

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({
        knowledgeBase: {
          dir: '/kb/notes',
          maxChars: 200000,
          sources: ['/kb/notes/new'],
        },
      }),
    );
  });

  it('blocks editing a row to a duplicate and saves nothing', async () => {
    const { onSave } = renderPanel({
      values: {
        dir: '/kb/notes',
        maxChars: '200000',
        sources: ['/kb/notes/a.md', '/kb/notes/b.md'],
      },
    });

    fireEvent.change(sourceInput(2), { target: { value: '/kb/notes/a.md' } });
    fireEvent.click(saveButton());

    expect(await screen.findByText('That source is already in the list.')).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('clears the source error after removing the row that caused it', () => {
    renderPanel();

    fireEvent.change(addSourceInput(), { target: { value: '/kb/notes/research.md' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add source' }));
    expect(screen.getByText('That source is already in the list.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Remove /kb/notes/research.md' }));

    expect(screen.queryByText('That source is already in the list.')).toBeNull();
  });

  it('clears the source error after editing the row to a valid path', () => {
    renderPanel();

    fireEvent.change(addSourceInput(), { target: { value: '/kb/notes/research.md' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add source' }));
    expect(screen.getByText('That source is already in the list.')).toBeTruthy();

    fireEvent.change(sourceInput(1), { target: { value: '/kb/notes/other.md' } });

    expect(screen.queryByText('That source is already in the list.')).toBeNull();
  });

  it('rejects a relative source when adding it', () => {
    renderPanel();

    fireEvent.change(addSourceInput(), { target: { value: 'notes/me.md' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add source' }));

    expect(screen.getByText(/must be absolute paths/i)).toBeTruthy();
    expect(sourceInputs()).toHaveLength(1);
  });

  it('blocks saving a relative source row', async () => {
    const { onSave } = renderPanel();

    fireEvent.change(sourceInput(1), { target: { value: 'notes/me.md' } });
    fireEvent.click(saveButton());

    expect(await screen.findByText(/must be absolute paths/i)).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('blocks a non-positive or fractional limit with a field error and saves nothing', async () => {
    const { onSave } = renderPanel();

    fireEvent.change(maxCharsInput(), { target: { value: '0' } });
    fireEvent.click(saveButton());
    expect(screen.getByText('Knowledge base max characters must be at least 1.')).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.change(maxCharsInput(), { target: { value: '1.5' } });
    fireEvent.click(saveButton());
    expect(screen.getByText('Knowledge base max characters must be a whole number.')).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('blocks a blank source row and saves nothing', async () => {
    const { onSave } = renderPanel();

    fireEvent.change(sourceInput(), { target: { value: '   ' } });
    fireEvent.click(saveButton());

    expect(screen.getByText('Knowledge base sources must not contain blank entries.')).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('blocks a NUL character in a source and saves nothing', async () => {
    const { onSave } = renderPanel();

    fireEvent.change(sourceInput(), { target: { value: '/kb/a\0b' } });
    fireEvent.click(saveButton());

    expect(
      screen.getByText('Knowledge base sources must not contain a null character.'),
    ).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('does not save while disabled, even when the form is submitted', () => {
    const { onSave } = renderPanel({ disabled: true });

    fireEvent.submit(form());

    expect(onSave).not.toHaveBeenCalled();
  });

  it('does not save while the config is still loading', () => {
    const { onSave } = renderPanel({ loading: true });

    expect(saveButton().disabled).toBe(true);

    fireEvent.submit(form());

    expect(onSave).not.toHaveBeenCalled();
  });

  it('shows the config read error', () => {
    renderPanel({ error: 'Could not read campaign config.' });

    expect(screen.getByText('Could not read campaign config.')).toBeTruthy();
  });

  it('disables Save and refuses submits while the campaign config read failed', () => {
    const { onSave } = renderPanel({ error: 'Could not read campaign config.' });

    expect(saveButton().disabled).toBe(true);

    fireEvent.submit(form());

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

    expect(await screen.findByText('Could not save the knowledge base settings.')).toBeTruthy();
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

    fireEvent.submit(form());
    expect(onSave).toHaveBeenCalledTimes(1);

    release();
    await waitFor(() => expect(saveButton().textContent).toBe('Save'));
  });

  it('follows new saved values when the user is not editing', () => {
    const { rerender } = render(<KnowledgeBasePanel {...okProps} />);
    expect(maxCharsInput().value).toBe('200000');

    rerender(
      <KnowledgeBasePanel
        {...okProps}
        values={{ dir: '/kb/other', maxChars: '1000', sources: [] }}
      />,
    );
    expect(maxCharsInput().value).toBe('1000');
    expect(sourceInputs()).toHaveLength(0);
  });

  it('keeps the drafts when the user is editing', () => {
    const { rerender } = render(<KnowledgeBasePanel {...okProps} />);

    fireEvent.change(maxCharsInput(), { target: { value: '5000' } });
    rerender(
      <KnowledgeBasePanel
        {...okProps}
        values={{ dir: '/kb/other', maxChars: '1000', sources: [] }}
      />,
    );

    expect(maxCharsInput().value).toBe('5000');
  });
});
