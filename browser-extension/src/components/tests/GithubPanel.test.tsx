// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GithubPanel, type GithubPanelProps } from '../GithubPanel';

const okProps: GithubPanelProps = {
  user: 'octocat',
  repos: ['octocat/repo', 'octocat/other'],
  hasToken: true,
  onRefresh: async () => {},
  onSave: async () => {},
};

function renderPanel(overrides: Partial<GithubPanelProps> = {}) {
  const onSave = vi.fn(okProps.onSave);
  const utils = render(<GithubPanel {...okProps} onSave={onSave} {...overrides} />);
  return { ...utils, onSave };
}

const userInput = () => screen.getByLabelText(/GitHub user/i) as HTMLInputElement;
const tokenInput = () => screen.getByLabelText(/GitHub token/i) as HTMLInputElement;
const repoInput = () => screen.getByLabelText(/Add repository/i) as HTMLInputElement;
const saveButton = () =>
  screen.getByRole('button', { name: /^(save|saving)/i }) as HTMLButtonElement;
const addRepoButton = () => screen.getByRole('button', { name: /add repo/i }) as HTMLButtonElement;
const removeButton = (repo: string) =>
  screen.getByRole('button', { name: `Remove ${repo}` }) as HTMLButtonElement;

function submitForm(): void {
  fireEvent.submit(userInput().closest('form') as HTMLFormElement);
}

afterEach(cleanup);

describe('GithubPanel', () => {
  it('shows the current user, repos and the kept-token state', () => {
    renderPanel();

    expect(userInput().value).toBe('octocat');
    expect(tokenInput().value).toBe('');
    expect(screen.getByText('Kept')).toBeTruthy();
    expect(screen.getByText('octocat/repo')).toBeTruthy();
    expect(screen.getByText('octocat/other')).toBeTruthy();
  });

  it('marks empty values and an absent token as not set', () => {
    renderPanel({ user: '', repos: [], hasToken: false });

    expect(userInput().value).toBe('');
    expect(screen.getAllByText('Not set')).toHaveLength(2);
  });

  it('shows the keep hint for a stored token without a reveal control', () => {
    renderPanel({ hasToken: true });

    expect(screen.getByText('Leave empty to keep the saved key.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /reveal/i })).toBeNull();
  });

  it('shows the unset hint when no token is stored', () => {
    renderPanel({ hasToken: false });

    expect(screen.getByText('Not set. Enter a value to save it.')).toBeTruthy();
  });

  it('saves the edited user and repo list, omitting the token', async () => {
    const { onSave } = renderPanel();

    fireEvent.change(userInput(), { target: { value: '  new-user  ' } });
    fireEvent.change(repoInput(), { target: { value: '  new/repo  ' } });
    fireEvent.click(addRepoButton());
    fireEvent.click(removeButton('octocat/repo'));
    fireEvent.click(saveButton());

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({
        github: { user: 'new-user', repos: ['octocat/other', 'new/repo'] },
      }),
    );
  });

  it('includes a newly typed token, trimmed', async () => {
    const { onSave } = renderPanel();

    fireEvent.change(tokenInput(), { target: { value: '  gh-new  ' } });
    expect(tokenInput().value).toBe('gh-new');
    fireEvent.click(saveButton());

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({
        github: { user: 'octocat', repos: ['octocat/repo', 'octocat/other'], token: 'gh-new' },
      }),
    );
  });

  it('treats a whitespace-only token as empty and keeps the stored token', async () => {
    const { onSave } = renderPanel();

    fireEvent.change(tokenInput(), { target: { value: '   ' } });
    expect(tokenInput().value).toBe('');
    fireEvent.click(saveButton());

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({
        github: { user: 'octocat', repos: ['octocat/repo', 'octocat/other'] },
      }),
    );
  });

  it('clears a saved token so later saves keep the stored value', async () => {
    const { onSave } = renderPanel();

    fireEvent.change(tokenInput(), { target: { value: 'gh-new' } });
    fireEvent.click(saveButton());

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({
        github: {
          user: 'octocat',
          repos: ['octocat/repo', 'octocat/other'],
          token: 'gh-new',
        },
      }),
    );
    await waitFor(() => expect(tokenInput().value).toBe(''));

    fireEvent.change(userInput(), { target: { value: 'new-user' } });
    fireEvent.click(saveButton());

    await waitFor(() =>
      expect(onSave).toHaveBeenLastCalledWith({
        github: { user: 'new-user', repos: ['octocat/repo', 'octocat/other'] },
      }),
    );
  });

  it('saves empty user and repos instead of blocking them', async () => {
    const { onSave } = renderPanel();

    fireEvent.change(userInput(), { target: { value: '' } });
    fireEvent.click(removeButton('octocat/repo'));
    fireEvent.click(removeButton('octocat/other'));
    fireEvent.click(saveButton());

    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ github: { user: '', repos: [] } }));
  });

  it('rejects an empty repo input with an inline error', async () => {
    const { onSave } = renderPanel();

    fireEvent.change(repoInput(), { target: { value: '   ' } });
    fireEvent.click(addRepoButton());

    expect(await screen.findByText('Enter a repository first.')).toBeTruthy();
    expect(screen.queryByText('octocat/repo')).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('rejects a duplicate repo with an inline error', async () => {
    renderPanel();

    fireEvent.change(repoInput(), { target: { value: 'octocat/repo' } });
    fireEvent.click(addRepoButton());

    expect(await screen.findByText('That repository is already in the list.')).toBeTruthy();
    expect(screen.getAllByText('octocat/repo')).toHaveLength(1);
  });

  it('clears the repo error when the input changes and accepts the new repo', async () => {
    renderPanel();

    fireEvent.change(repoInput(), { target: { value: 'octocat/repo' } });
    fireEvent.click(addRepoButton());
    expect(await screen.findByText('That repository is already in the list.')).toBeTruthy();

    fireEvent.change(repoInput(), { target: { value: 'new/repo' } });
    expect(screen.queryByText('That repository is already in the list.')).toBeNull();

    fireEvent.click(addRepoButton());
    expect(screen.getByText('new/repo')).toBeTruthy();
  });

  it('removes a repo from the list', async () => {
    renderPanel();

    fireEvent.click(removeButton('octocat/repo'));

    await waitFor(() => expect(screen.queryByText('octocat/repo')).toBeNull());
    expect(screen.getByText('octocat/other')).toBeTruthy();
  });

  it('does not save while disabled, even when the form is submitted', () => {
    const { onSave } = renderPanel({ disabled: true });

    fireEvent.change(userInput(), { target: { value: 'new-user' } });
    submitForm();

    expect(onSave).not.toHaveBeenCalled();
  });

  it('does not save while the config is still loading and shows the loading text', () => {
    const { onSave } = renderPanel({ loading: true });

    expect(screen.getByText('Loading GitHub settings…')).toBeTruthy();
    expect(saveButton().disabled).toBe(true);

    fireEvent.change(userInput(), { target: { value: 'new-user' } });
    submitForm();

    expect(onSave).not.toHaveBeenCalled();
  });

  it('does not save while the config read failed and shows the retry banner', async () => {
    const onRefresh = vi.fn(async () => {});
    const { onSave } = renderPanel({ error: 'Could not read GitHub settings.', onRefresh });

    expect(screen.getByText('Could not read GitHub settings.')).toBeTruthy();
    expect(saveButton().disabled).toBe(true);

    fireEvent.change(userInput(), { target: { value: 'new-user' } });
    submitForm();

    expect(onSave).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRefresh).toHaveBeenCalledOnce();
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

    expect(await screen.findByText('Could not save GitHub settings.')).toBeTruthy();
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

    submitForm();
    expect(onSave).toHaveBeenCalledTimes(1);

    release();
    await waitFor(() => expect(saveButton().textContent).toBe('Save'));
  });

  it('follows new saved values when the user is not editing', () => {
    const { rerender } = render(<GithubPanel {...okProps} onSave={async () => {}} />);
    expect(userInput().value).toBe('octocat');

    rerender(
      <GithubPanel
        {...okProps}
        user="new-user"
        repos={['new/repo']}
        hasToken={false}
        onSave={async () => {}}
      />,
    );

    expect(userInput().value).toBe('new-user');
    expect(screen.getByText('new/repo')).toBeTruthy();
    expect(screen.getByText('Not set')).toBeTruthy();
  });

  it('keeps the drafts when the user is editing', () => {
    const { rerender } = render(<GithubPanel {...okProps} onSave={async () => {}} />);

    fireEvent.change(userInput(), { target: { value: 'draft-user' } });
    fireEvent.click(removeButton('octocat/repo'));
    rerender(
      <GithubPanel {...okProps} user="other-user" repos={['other/repo']} onSave={async () => {}} />,
    );

    expect(userInput().value).toBe('draft-user');
    expect(screen.queryByText('octocat/repo')).toBeNull();
    expect(screen.getByText('octocat/other')).toBeTruthy();
  });

  it('puts Save after the Repositories section', () => {
    renderPanel();

    const repositories = screen.getByRole('region', { name: 'Repositories' });
    // 4 === Node.DOCUMENT_POSITION_FOLLOWING
    expect((repositories.compareDocumentPosition(saveButton()) & 4) !== 0).toBe(true);
  });

  it('adds a repo when Enter is pressed in the repo input', async () => {
    renderPanel();

    fireEvent.keyDown(repoInput(), { key: 'a' });
    expect(screen.queryByText('new/repo')).toBeNull();

    fireEvent.change(repoInput(), { target: { value: 'new/repo' } });
    fireEvent.keyDown(repoInput(), { key: 'Enter' });

    expect(await screen.findByText('new/repo')).toBeTruthy();
  });

  it('gives the GitHub user input the standard field height class', () => {
    renderPanel();

    expect(userInput().className).toContain('h-9');
    expect(userInput().className).not.toContain('flex-1');
    expect(tokenInput().className).toContain('h-9');
  });
});
