import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/src/components/ui/button';
import { SettingsField } from '@/src/components/SettingsField';
import {
  toKnowledgeBasePatch,
  validateKnowledgeBaseSources,
  type KnowledgeBasePatch,
  type KnowledgeBaseValues,
} from '@/src/lib/settings/knowledge-base';
import { KNOWLEDGE_BASE_FIELDS, validateSettingsValues } from '@/src/lib/settings/validation';

// Field inputs sit in a column flex container; `flex-1` would shrink them
// below h-9, so keep the same height as every other tab.
const FIELD_INPUT_CLASS = 'border-input h-9 rounded-md border bg-transparent px-2 text-sm';

// The add-source input sits in a row and grows horizontally.
const LIST_INPUT_CLASS =
  'border-input h-9 min-w-0 flex-1 rounded-md border bg-transparent px-2 text-sm';

/** Props for {@link KnowledgeBasePanel}. */
export interface KnowledgeBasePanelProps {
  /** Current knowledge base folder, limit and sources of the active campaign. */
  values: KnowledgeBaseValues;
  /** True while the campaign config read is in flight. */
  loading?: boolean;
  /** Why the campaign config read failed, when it did. */
  error?: string;
  /** Disable saving while the bridge is offline or a campaign action runs. */
  disabled?: boolean;
  /** Merge the edited knowledge base section into the campaign config. */
  onSave: (patch: KnowledgeBasePatch) => Promise<void>;
}

/**
 * Settings panel for the campaign knowledge base: the folder, the per-document
 * character limit and the source list.
 *
 * All three are config values. Nothing here ingests, copies or re-syncs files:
 * adding or ingesting files and re-syncing are M2 work (issue #173). An empty
 * folder clears the setting, an empty limit leaves the stored limit alone and
 * an empty source list clears the list.
 *
 * @param props - Component props.
 * @returns The knowledge base panel JSX.
 */
export function KnowledgeBasePanel({
  values,
  loading = false,
  error,
  disabled = false,
  onSave,
}: KnowledgeBasePanelProps) {
  const [dirDraft, setDirDraft] = useState(values.dir);
  const [maxCharsDraft, setMaxCharsDraft] = useState(values.maxChars);
  const [sourcesDraft, setSourcesDraft] = useState<string[]>([...values.sources]);
  const [sourceInput, setSourceInput] = useState('');
  const [sourceError, setSourceError] = useState<string | undefined>();
  const [dirty, setDirty] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);

  const readonly = loading || error !== undefined || disabled;

  // Follow the saved values while the user is not editing; a successful save
  // clears `dirty` and the refreshed values replace the drafts.
  useEffect(() => {
    if (!dirty) {
      setDirDraft(values.dir);
      setMaxCharsDraft(values.maxChars);
      setSourcesDraft([...values.sources]);
    }
  }, [values, dirty]);

  function addSource(): void {
    const source = sourceInput.trim();

    if (source === '') {
      setSourceError('Enter a path first.');
      return;
    }

    if (sourcesDraft.includes(source)) {
      setSourceError('That source is already in the list.');
      return;
    }

    setSourcesDraft((current) => [...current, source]);
    setSourceInput('');
    setSourceError(undefined);
    setDirty(true);
  }

  function removeSource(index: number): void {
    setSourcesDraft((current) => current.filter((_, position) => position !== index));
    setDirty(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();

    if (readonly || submitting) {
      return;
    }

    const result = validateSettingsValues(
      { 'knowledgeBase.dir': dirDraft, 'knowledgeBase.maxChars': maxCharsDraft },
      KNOWLEDGE_BASE_FIELDS,
    );
    const sourceValidationError = validateKnowledgeBaseSources(sourcesDraft);

    if (!result.ok || sourceValidationError !== undefined) {
      setFieldErrors(result.ok ? {} : result.errors);
      setSourceError(sourceValidationError);
      return;
    }

    const trimmedSources = sourcesDraft.map((source) => source.trim());
    if (new Set(trimmedSources).size !== trimmedSources.length) {
      setSourceError('That source is already in the list.');
      return;
    }

    setFieldErrors({});
    setSourceError(undefined);
    setSaveError(undefined);
    setSubmitting(true);

    try {
      await onSave(toKnowledgeBasePatch(result.values, trimmedSources));
      setDirty(false);
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'Could not save the knowledge base settings.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  const message = saveError ?? error;

  return (
    <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold">Knowledge base</h2>
        <p className="text-xs text-muted-foreground">
          The folder this campaign reads as its knowledge base and the files and folders it ingests.
          This tab edits config only: adding or ingesting files and re-syncing the knowledge base
          are M2 work (issue #173).
        </p>
      </section>

      <SettingsField
        id="kb-dir"
        label="Knowledge base folder"
        description="Folder the campaign reads as its knowledge base. Saved as typed."
        status={values.dir === '' ? 'not-set' : 'set'}
        error={fieldErrors['knowledgeBase.dir']}
      >
        <input
          id="kb-dir"
          className={FIELD_INPUT_CLASS}
          value={dirDraft}
          onChange={(event) => {
            setDirDraft(event.target.value);
            setDirty(true);
          }}
          placeholder="/path/to/knowledge-base"
          disabled={readonly || submitting}
          spellCheck={false}
        />
      </SettingsField>

      <SettingsField
        id="kb-max-chars"
        label="Knowledge base max characters"
        description="Maximum characters read per document. Leave empty to keep the current limit."
        error={fieldErrors['knowledgeBase.maxChars']}
      >
        <input
          id="kb-max-chars"
          type="number"
          className={FIELD_INPUT_CLASS}
          value={maxCharsDraft}
          onChange={(event) => {
            setMaxCharsDraft(event.target.value);
            setDirty(true);
          }}
          placeholder="Leave empty to keep the current limit"
          disabled={readonly || submitting}
        />
      </SettingsField>

      <section className="flex flex-col gap-2" aria-label="Knowledge base sources">
        <h3 className="text-sm font-semibold">Sources</h3>
        <p className="text-xs text-muted-foreground">
          Files and folders this campaign ingests. An empty list means no sources.
        </p>

        <ul className="flex flex-col gap-1">
          {sourcesDraft.map((source, index) => (
            <li key={index} className="flex items-center gap-2">
              <input
                aria-label={`Source ${index + 1}`}
                className={FIELD_INPUT_CLASS}
                value={source}
                onChange={(event) => {
                  setSourcesDraft((current) =>
                    current.map((entry, position) =>
                      position === index ? event.target.value : entry,
                    ),
                  );
                  setDirty(true);
                }}
                // Enter must not implicitly submit the form: the rows are
                // edits, not a save action.
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                  }
                }}
                disabled={readonly || submitting}
                spellCheck={false}
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => removeSource(index)}
                disabled={readonly || submitting}
                aria-label={`Remove ${source}`}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-2">
          <input
            aria-label="Add knowledge base source"
            className={LIST_INPUT_CLASS}
            value={sourceInput}
            onChange={(event) => {
              setSourceInput(event.target.value);
              setSourceError(undefined);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                addSource();
              }
            }}
            placeholder="/path/to/file-or-folder"
            disabled={readonly || submitting}
            spellCheck={false}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={addSource}
            disabled={readonly || submitting}
          >
            Add source
          </Button>
        </div>

        {sourceError !== undefined ? (
          <p role="alert" className="text-xs text-destructive">
            {sourceError}
          </p>
        ) : null}
      </section>

      {message !== undefined ? (
        <p role="alert" className="text-xs text-destructive">
          {message}
        </p>
      ) : null}

      <div>
        <Button type="submit" size="sm" disabled={readonly || submitting}>
          {submitting ? 'Saving…' : 'Save'}
        </Button>
      </div>
    </form>
  );
}
