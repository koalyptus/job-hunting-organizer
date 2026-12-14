import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/src/components/ui/button';
import { OfflineBanner } from '@/src/components/OfflineBanner';
import { SecretField } from '@/src/components/SecretField';
import { SettingsField } from '@/src/components/SettingsField';
import { toGithubConfigPatch, type GithubConfigPatch } from '@/src/lib/settings/github';

const INPUT_CLASS = 'border-input h-9 min-w-0 flex-1 rounded-md border bg-transparent px-2 text-sm';

// A plain field input: no flex utilities, so the column layout gives it the
// standard full width and h-9 height instead of letting flex-basis resize it.
const FIELD_INPUT_CLASS = 'border-input h-9 rounded-md border bg-transparent px-2 text-sm';

/** Props for {@link GithubPanel}. */
export interface GithubPanelProps {
  /** Current GitHub username, empty when unset. */
  user: string;
  /** Current repos, in stored order. Empty means all public repos. */
  repos: readonly string[];
  /** Whether a token is stored; the token itself is never passed. */
  hasToken: boolean;
  /** True while the GitHub read is in flight. */
  loading?: boolean;
  /** Why the GitHub read failed, when it did. */
  error?: string;
  /** Disable saving while the bridge is offline. */
  disabled?: boolean;
  /** Re-read the GitHub settings (retry after a read error). */
  onRefresh: () => Promise<void>;
  /** Save the merged github patch through `update_config`. */
  onSave: (patch: GithubConfigPatch) => Promise<void>;
}

/**
 * Settings panel for the GitHub account: username, masked token and the
 * repositories to mine, with Save at the bottom.
 *
 * The token draft is always empty; an empty draft keeps the stored token, so
 * the patch omits `token` and the server merges it into the current github
 * section. The username and repos are sent on every save. Repos are edited
 * as a list: empty input and duplicates are rejected with an inline error.
 *
 * @param props - Component props.
 * @returns The GitHub panel JSX.
 */
export function GithubPanel({
  user,
  repos,
  hasToken,
  loading = false,
  error,
  disabled = false,
  onRefresh,
  onSave,
}: GithubPanelProps) {
  const [userDraft, setUserDraft] = useState(user);
  const [tokenDraft, setTokenDraft] = useState('');
  const [reposDraft, setReposDraft] = useState<string[]>([...repos]);
  const [dirtyUser, setDirtyUser] = useState(false);
  const [dirtyRepos, setDirtyRepos] = useState(false);
  const [repoInput, setRepoInput] = useState('');
  const [repoError, setRepoError] = useState<string | undefined>();
  const [saveError, setSaveError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);

  const readonly = loading || error !== undefined;

  // Follow saved values when the user is not editing; a save clears dirty
  // and the refreshed props replace the drafts.
  useEffect(() => {
    if (!dirtyUser) setUserDraft(user);
  }, [user, dirtyUser]);

  useEffect(() => {
    if (!dirtyRepos) setReposDraft([...repos]);
  }, [repos, dirtyRepos]);

  function addRepo(): void {
    const repo = repoInput.trim();

    if (repo === '') {
      setRepoError('Enter a repository first.');
      return;
    }

    if (reposDraft.includes(repo)) {
      setRepoError('That repository is already in the list.');
      return;
    }

    setReposDraft((current) => [...current, repo]);
    setRepoInput('');
    setRepoError(undefined);
    setDirtyRepos(true);
  }

  function removeRepo(index: number): void {
    setReposDraft((current) => current.filter((_, position) => position !== index));
    setDirtyRepos(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();

    if (readonly || disabled || submitting) return;

    setSaveError(undefined);
    setSubmitting(true);

    try {
      await onSave(toGithubConfigPatch({ user: userDraft, token: tokenDraft, repos: reposDraft }));
      setTokenDraft('');
      setDirtyUser(false);
      setDirtyRepos(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save GitHub settings.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
      {error !== undefined ? (
        <OfflineBanner message={error} onRetry={() => void onRefresh()} />
      ) : null}

      {loading ? <p className="text-xs text-muted-foreground">Loading GitHub settings…</p> : null}

      <SettingsField
        id="github-user"
        label="GitHub user"
        description="GitHub username used for profile mining."
        status={userDraft === '' ? 'not-set' : 'set'}
      >
        <input
          id="github-user"
          className={FIELD_INPUT_CLASS}
          value={userDraft}
          onChange={(event) => {
            setUserDraft(event.target.value);
            setDirtyUser(true);
          }}
          placeholder="octocat"
          disabled={readonly || submitting}
          spellCheck={false}
        />
      </SettingsField>

      <SecretField
        id="github-token"
        label="GitHub token"
        draft={tokenDraft}
        hasSavedSecret={hasToken}
        onChange={(value) => {
          setTokenDraft(value.trim());
        }}
        disabled={readonly || submitting}
      />

      <section className="flex flex-col gap-2" aria-label="Repositories">
        <h2 className="text-sm font-semibold">Repositories</h2>
        <p className="text-xs text-muted-foreground">
          Repos to mine for projects. Empty means all public repos.
        </p>

        <ul className="flex flex-col gap-1">
          {reposDraft.map((repo, index) => (
            <li
              key={`${repo}-${index}`}
              className="flex items-center justify-between gap-2 rounded-md border border-border px-2 py-1 text-sm"
            >
              <span className="truncate">{repo}</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => removeRepo(index)}
                disabled={readonly || submitting}
                aria-label={`Remove ${repo}`}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-2">
          <input
            aria-label="Add repository"
            className={INPUT_CLASS}
            value={repoInput}
            onChange={(event) => {
              setRepoInput(event.target.value);
              setRepoError(undefined);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                addRepo();
              }
            }}
            placeholder="owner/repo"
            disabled={readonly || submitting}
            spellCheck={false}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={addRepo}
            disabled={readonly || submitting}
          >
            Add repo
          </Button>
        </div>

        {repoError !== undefined ? (
          <p role="alert" className="text-xs text-destructive">
            {repoError}
          </p>
        ) : null}
      </section>

      {saveError !== undefined ? (
        <p role="alert" className="text-xs text-destructive">
          {saveError}
        </p>
      ) : null}

      <div>
        <Button type="submit" size="sm" disabled={readonly || disabled || submitting}>
          {submitting ? 'Saving…' : 'Save'}
        </Button>
      </div>
    </form>
  );
}
