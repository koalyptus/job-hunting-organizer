import { useEffect, useRef, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/src/components/ui/alert';
import { Badge } from '@/src/components/ui/badge';
import { Button } from '@/src/components/ui/button';
import { OfflineBanner } from '@/src/components/OfflineBanner';
import { SecretField } from '@/src/components/SecretField';
import { SettingsField } from '@/src/components/SettingsField';
import {
  createLlmDraft,
  draftsFromEntries,
  parseTags,
  type LlmEntryConfig,
  type LlmEntryDraft,
  type LlmListPatch,
  type LlmListPatchEntry,
  type LlmTestRequest,
  type LlmTestResult,
} from '@/src/lib/settings/llm';
import { LLM_ENTRY_FIELDS, validateSettingsValues } from '@/src/lib/settings/validation';

/** Props for {@link LLMProviderPanel}. */
export interface LLMProviderPanelProps {
  /** Current providers, in order; never includes API keys. */
  entries: readonly LlmEntryConfig[];
  /** True while the LLM list read is in flight. */
  loading?: boolean;
  /** Why the LLM list read failed, when it did. */
  error?: string;
  /** Disable saving while the bridge is offline. */
  disabled?: boolean;
  /** Re-read the LLM list (retry after a read error). */
  onRefresh: () => Promise<void>;
  /** Save the full list patch through `update_config`. */
  onSave: (patch: LlmListPatch) => Promise<void>;
  /** Test one provider connection without exposing the stored key. */
  onTest: (request: LlmTestRequest) => Promise<LlmTestResult>;
}

/**
 * Settings panel for the ordered LLM provider list.
 *
 * The first entry is the active provider and later entries are fallbacks. The
 * panel edits a draft list and saves the whole list; a patch entry carries the
 * index of the current entry it edits (`previousIndex`) so the server can merge
 * it and keep the stored API key, and entries without that index are new.
 * Reordering keeps each row's `previousIndex`, so keys stay attached to the
 * same provider. Empty entries keep their stored values (the validator omits
 * them); the API key is omitted when the draft is empty and sent only when the
 * user typed a new one. Tags are omitted when the draft matches the row's
 * initial tags; clearing the Tags field sends [] and clears the stored tags.
 *
 * @param props - Component props.
 * @returns The LLM provider panel JSX.
 */
export function LLMProviderPanel({
  entries,
  loading = false,
  error,
  disabled = false,
  onRefresh,
  onSave,
  onTest,
}: LLMProviderPanelProps) {
  const [drafts, setDrafts] = useState<LlmEntryDraft[]>(() => draftsFromEntries(entries));
  const [dirty, setDirty] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, Record<string, string>>>({});
  const [saveError, setSaveError] = useState<string | undefined>();
  const [testingKey, setTestingKey] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, LlmTestResult>>({});
  const newKey = useRef(0);
  const readonly = loading || error !== undefined;

  // Follow saved values when the user is not editing. A save success clears
  // dirty and the refreshed entries replace the drafts; a read error keeps the
  // last known drafts but blocks edits and saves.
  useEffect(() => {
    if (!dirty) {
      setDrafts(draftsFromEntries(entries));
      setTestResults({});
    }
  }, [entries, dirty]);

  function updateDraft(key: string, changes: Partial<LlmEntryDraft>): void {
    setDrafts((current) =>
      current.map((draft) => (draft.key === key ? { ...draft, ...changes } : draft)),
    );
    setDirty(true);
    setFieldErrors((current) => {
      if (!(key in current)) return current;

      const next = { ...current };
      delete next[key];
      return next;
    });
    setTestResults((current) => {
      if (!(key in current)) return current;

      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  function dismissTest(key: string): void {
    setTestResults((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  function move(index: number, direction: -1 | 1): void {
    setDrafts((current) => {
      const target = index + direction;
      const next = [...current];
      const moved = next[index]!;
      next[index] = next[target]!;
      next[target] = moved;

      return next;
    });
    setDirty(true);
  }

  function add(): void {
    newKey.current += 1;
    setDrafts((current) => [...current, createLlmDraft(`new-${newKey.current}`)]);
    setDirty(true);
  }

  function remove(position: number): void {
    setDrafts((current) => current.filter((_, index) => index !== position));
    setDirty(true);
  }

  async function handleTest(draft: LlmEntryDraft): Promise<void> {
    setTestingKey(draft.key);
    setTestResults((current) => {
      if (!(draft.key in current)) return current;

      const next = { ...current };
      delete next[draft.key];
      return next;
    });

    try {
      const validation = validateSettingsValues(
        {
          baseUrl: draft.baseUrl,
          apiKey: draft.apiKey,
          model: draft.model,
          timeoutMs: draft.timeoutMs,
          tags: draft.tags,
        },
        LLM_ENTRY_FIELDS,
      );

      if (!validation.ok) {
        const first = Object.values(validation.errors)[0]!;
        setTestResults((current) => ({
          ...current,
          [draft.key]: { ok: false, error: first },
        }));
        return;
      }

      const request: LlmTestRequest = { index: draft.previousIndex };
      if (draft.baseUrl !== '') request.baseUrl = draft.baseUrl;
      if (draft.model !== '') request.model = draft.model;
      if (draft.timeoutMs !== '') request.timeoutMs = Number(draft.timeoutMs);
      if (draft.apiKey !== '') request.apiKey = draft.apiKey;

      const result = await onTest(request);
      setTestResults((current) => ({ ...current, [draft.key]: result }));
    } catch (err) {
      setTestResults((current) => ({
        ...current,
        [draft.key]: {
          ok: false,
          error: err instanceof Error ? err.message : 'Could not test the LLM connection.',
        },
      }));
    } finally {
      setTestingKey(null);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();

    if (readonly || disabled || submitting) return;

    const nextErrors: Record<string, Record<string, string>> = {};
    const patch: LlmListPatchEntry[] = [];

    for (const draft of drafts) {
      const result = validateSettingsValues(
        {
          baseUrl: draft.baseUrl,
          apiKey: draft.apiKey,
          model: draft.model,
          timeoutMs: draft.timeoutMs,
          tags: draft.tags,
        },
        LLM_ENTRY_FIELDS,
      );

      if (!result.ok) {
        nextErrors[draft.key] = result.errors;
        continue;
      }

      const entry: LlmListPatchEntry = {};
      if (draft.previousIndex !== undefined) entry.previousIndex = draft.previousIndex;

      const values = result.values;
      if (values['baseUrl'] !== undefined) entry.baseUrl = values['baseUrl'];
      if (values['apiKey'] !== undefined) entry.apiKey = values['apiKey'];
      if (values['model'] !== undefined) entry.model = values['model'];
      if (values['timeoutMs'] !== undefined) entry.timeoutMs = Number(values['timeoutMs']);
      if (draft.tags !== draft.initialTags) entry.tags = parseTags(draft.tags);

      patch.push(entry);
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setSaveError(undefined);
    setSubmitting(true);

    try {
      await onSave({ llm: patch });
      setDirty(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save the LLM providers.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
      {error !== undefined ? (
        <OfflineBanner message={error} onRetry={() => void onRefresh()} />
      ) : null}

      {loading ? <p className="text-xs text-muted-foreground">Loading LLM providers…</p> : null}

      {error === undefined && !loading && drafts.length === 0 && !disabled ? (
        <p className="text-xs text-muted-foreground">No LLM providers configured.</p>
      ) : null}

      {drafts.map((draft, index) => {
        const errors = fieldErrors[draft.key] ?? {};
        const testResult = testResults[draft.key];

        return (
          <fieldset
            key={draft.key}
            className="flex flex-col gap-3 rounded-md border border-border p-3"
          >
            <legend className="flex items-center gap-2 px-1 text-xs font-semibold">
              Provider {index + 1}
              <Badge variant={index === 0 ? 'secondary' : 'outline'}>
                {index === 0 ? 'Active' : 'Fallback'}
              </Badge>
            </legend>

            <div className="flex flex-wrap items-center gap-2" data-testid="provider-actions">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => move(index, -1)}
                disabled={index === 0 || readonly || submitting}
              >
                Move up
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => move(index, 1)}
                disabled={index === drafts.length - 1 || readonly || submitting}
              >
                Move down
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => remove(index)}
                disabled={readonly || submitting}
              >
                Remove
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleTest(draft)}
                disabled={readonly || submitting || testingKey !== null}
              >
                {testingKey === draft.key ? 'Testing…' : 'Test'}
              </Button>
            </div>

            {testResult ? (
              <Alert
                data-testid="test-result"
                variant={testResult.ok ? 'default' : 'destructive'}
                className="pr-11 py-2"
              >
                <AlertTitle>{testResult.ok ? 'Connection ok' : 'Test failed'}</AlertTitle>
                {testResult.ok ? null : <AlertDescription>{testResult.error}</AlertDescription>}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="absolute right-2 top-2 h-7 w-7"
                  onClick={() => dismissTest(draft.key)}
                  aria-label="Dismiss connection test result"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Alert>
            ) : null}

            <SettingsField
              id={`${draft.key}-base-url`}
              label="Base URL"
              description="OpenAI-compatible endpoint base URL."
              status={draft.baseUrl === '' ? 'not-set' : 'set'}
              error={errors['baseUrl']}
            >
              <input
                id={`${draft.key}-base-url`}
                className="border-input h-9 rounded-md border bg-transparent px-2 text-sm"
                value={draft.baseUrl}
                onChange={(event) => updateDraft(draft.key, { baseUrl: event.target.value })}
                placeholder="http://localhost:11434/v1"
                disabled={readonly || submitting}
                spellCheck={false}
              />
            </SettingsField>

            <SecretField
              id={`${draft.key}-api-key`}
              label="API key"
              draft={draft.apiKey}
              hasSavedSecret={draft.hasApiKey}
              onChange={(next) => updateDraft(draft.key, { apiKey: next })}
              error={errors['apiKey']}
              disabled={readonly || submitting}
            />

            <SettingsField
              id={`${draft.key}-model`}
              label="Model"
              status={draft.model === '' ? 'not-set' : 'set'}
              error={errors['model']}
            >
              <input
                id={`${draft.key}-model`}
                className="border-input h-9 rounded-md border bg-transparent px-2 text-sm"
                value={draft.model}
                onChange={(event) => updateDraft(draft.key, { model: event.target.value })}
                placeholder="llama3.1"
                disabled={readonly || submitting}
                spellCheck={false}
              />
            </SettingsField>

            <SettingsField
              id={`${draft.key}-timeout`}
              label="Timeout (ms)"
              description="Between 30000 and 3600000."
              status={draft.timeoutMs === '' ? 'not-set' : 'set'}
              error={errors['timeoutMs']}
            >
              <input
                id={`${draft.key}-timeout`}
                className="border-input h-9 rounded-md border bg-transparent px-2 text-sm"
                value={draft.timeoutMs}
                onChange={(event) => updateDraft(draft.key, { timeoutMs: event.target.value })}
                inputMode="numeric"
                disabled={readonly || submitting}
                spellCheck={false}
              />
            </SettingsField>

            <SettingsField
              id={`${draft.key}-tags`}
              label="Tags"
              description="Comma-separated tags, e.g. user=jho, project=jho."
              status={draft.tags === '' ? 'not-set' : 'set'}
              error={errors['tags']}
            >
              <input
                id={`${draft.key}-tags`}
                className="border-input h-9 rounded-md border bg-transparent px-2 text-sm"
                value={draft.tags}
                onChange={(event) => updateDraft(draft.key, { tags: event.target.value })}
                disabled={readonly || submitting}
                spellCheck={false}
              />
            </SettingsField>
          </fieldset>
        );
      })}

      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={add}
        disabled={readonly || submitting}
      >
        Add provider
      </Button>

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
