import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/src/components/ui/button';
import { OfflineBanner } from '@/src/components/OfflineBanner';
import { SettingsField } from '@/src/components/SettingsField';
import {
  GENERAL_LOG_LEVELS,
  MAX_TIMEOUT_MS,
  MIN_TIMEOUT_MS,
  toGeneralConfigPatch,
  type GeneralConfigPatch,
  type GeneralConfigValues,
} from '@/src/lib/settings/general';

// Field inputs sit in a column flex container; `flex-1` would shrink
// them below h-9, so keep the same height as every other tab.
const FIELD_INPUT_CLASS = 'border-input h-9 rounded-md border bg-transparent px-2 text-sm';

// The add-path input sits in a row and grows horizontally.
const LIST_INPUT_CLASS =
  'border-input h-9 min-w-0 flex-1 rounded-md border bg-transparent px-2 text-sm';

// The server re-adds these paths on every write (the same list as
// LLM_API_KEY_REDACT_PATHS in the server config), so they cannot be
// removed from the stored list.
const PROTECTED_REDACT_PATHS = new Set([
  'llm[*].apiKey',
  '*.llm[*].apiKey',
  'llm.apiKey',
  '*.llm.apiKey',
]);

/** Props for {@link GeneralPanel}. */
export interface GeneralPanelProps {
  /** Current general settings. The panel shows a placeholder until the read finishes. */
  values: GeneralConfigValues;
  /** True while the settings read is in flight. */
  loading: boolean;
  /** Why the read failed, when it did; the panel then stays read-only. */
  error?: string;
  /** Disable saving while the bridge is offline. */
  disabled?: boolean;
  /** Re-read the settings (retry after a read error). */
  onRefresh: () => Promise<void>;
  /** Save the merged general patch through `update_config`. */
  onSave: (patch: GeneralConfigPatch) => Promise<boolean>;
}

/**
 * Settings panel for global logging and the HTTP fetch timeout.
 *
 * The basic controls are log level, log file path, the file-logging switch
 * and the fetch timeout. Redaction paths live in an Advanced list: paths are
 * trimmed, duplicates and blank entries are rejected, and the list is sent
 * complete so the stored section keeps every existing path. `file: ''` means
 * the default log file.
 *
 * @param props - Component props.
 * @returns The General panel JSX.
 */
export function GeneralPanel({
  values,
  loading,
  error,
  disabled = false,
  onRefresh,
  onSave,
}: GeneralPanelProps) {
  const [levelDraft, setLevelDraft] = useState(values.level);
  const [fileDraft, setFileDraft] = useState(values.file);
  const [disableDraft, setDisableDraft] = useState(values.disableFileLogging);
  const [timeoutDraft, setTimeoutDraft] = useState(String(values.timeoutMs));
  const [redactDraft, setRedactDraft] = useState<string[]>([...values.redactPaths]);
  const [redactInput, setRedactInput] = useState('');
  const [redactError, setRedactError] = useState<string | undefined>();
  const [dirty, setDirty] = useState(false);
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [saveError, setSaveError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);

  const readonly = loading || error !== undefined || disabled;

  // Follow saved values while the user is not editing; a successful save
  // clears `dirty` and the refreshed values replace the drafts.
  useEffect(() => {
    if (!dirty) {
      setLevelDraft(values.level);
      setFileDraft(values.file);
      setDisableDraft(values.disableFileLogging);
      setTimeoutDraft(String(values.timeoutMs));
      setRedactDraft([...values.redactPaths]);
    }
  }, [values, dirty]);

  function addRedactPath(): void {
    const path = redactInput.trim();

    if (path === '') {
      setRedactError('Enter a path first.');
      return;
    }

    if (redactDraft.includes(path)) {
      setRedactError('That path is already in the list.');
      return;
    }

    if (PROTECTED_REDACT_PATHS.has(path)) {
      setRedactError('That path is always included.');
      return;
    }

    setRedactDraft((current) => [...current, path]);
    setRedactInput('');
    setRedactError(undefined);
    setDirty(true);
  }

  function removeRedactPath(index: number): void {
    setRedactDraft((current) => current.filter((_, position) => position !== index));
    setDirty(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();

    if (readonly || submitting) return;

    const timeout = Number(timeoutDraft);

    if (!Number.isInteger(timeout) || timeout < MIN_TIMEOUT_MS || timeout > MAX_TIMEOUT_MS) {
      setFieldError(
        `Enter a timeout between ${MIN_TIMEOUT_MS} and ${MAX_TIMEOUT_MS} milliseconds.`,
      );
      return;
    }

    setFieldError(undefined);
    setSaveError(undefined);
    setSubmitting(true);

    const patch = toGeneralConfigPatch({
      level: levelDraft,
      file: fileDraft,
      disableFileLogging: disableDraft,
      redactPaths: redactDraft,
      timeoutMs: timeout,
    });

    try {
      const refreshed = await onSave(patch);

      if (refreshed) {
        setDirty(false);
      } else {
        // The save succeeded but the follow-up read failed. Hold the
        // submitted values and keep the form dirty so the effect cannot
        // reset the drafts to the stale values the read did not return.
        setLevelDraft(patch.logging.level);
        setFileDraft(patch.logging.file);
        setDisableDraft(patch.logging.disableFileLogging);
        setTimeoutDraft(String(patch.fetch.timeoutMs));
        setRedactDraft([...patch.logging.redactPaths]);
        setDirty(true);
      }
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save general settings.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
      {error !== undefined ? (
        <OfflineBanner message={error} onRetry={() => void onRefresh()} />
      ) : null}

      {loading ? <p className="text-xs text-muted-foreground">Loading general settings…</p> : null}

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold">Logging</h2>

        <SettingsField
          id="general-level"
          label="Log level"
          description="Minimum level written to the log."
        >
          <select
            id="general-level"
            className={FIELD_INPUT_CLASS}
            value={levelDraft}
            onChange={(event) => {
              setLevelDraft(event.target.value as typeof levelDraft);
              setDirty(true);
            }}
            disabled={readonly || submitting}
          >
            {GENERAL_LOG_LEVELS.map((level) => (
              <option key={level} value={level}>
                {level}
              </option>
            ))}
          </select>
        </SettingsField>

        <SettingsField
          id="general-file"
          label="Log file"
          description="Leave empty to use the default log file."
        >
          <input
            id="general-file"
            className={FIELD_INPUT_CLASS}
            value={fileDraft}
            onChange={(event) => {
              setFileDraft(event.target.value);
              setDirty(true);
            }}
            placeholder="Leave empty for the default"
            disabled={readonly || submitting}
            spellCheck={false}
          />
        </SettingsField>

        <label className="flex items-center gap-2 text-xs">
          <input
            id="general-disable-file"
            type="checkbox"
            checked={disableDraft}
            onChange={(event) => {
              setDisableDraft(event.target.checked);
              setDirty(true);
            }}
            disabled={readonly || submitting}
          />
          Disable file logging
        </label>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold">Fetch</h2>

        <SettingsField
          id="general-timeout"
          label="Fetch timeout (ms)"
          description={`Between ${MIN_TIMEOUT_MS} and ${MAX_TIMEOUT_MS} milliseconds.`}
          error={fieldError}
          errorId="general-timeout-error"
        >
          <input
            id="general-timeout"
            type="number"
            className={FIELD_INPUT_CLASS}
            value={timeoutDraft}
            onChange={(event) => {
              setTimeoutDraft(event.target.value);
              setDirty(true);
            }}
            disabled={readonly || submitting}
          />
        </SettingsField>
      </section>

      <section
        className="flex flex-col gap-2 border-border border-t pt-3"
        aria-label="Advanced: redaction paths"
      >
        <h3 className="text-sm font-semibold">Advanced: redaction paths</h3>
        <p className="text-xs text-muted-foreground">
          Log paths whose values are replaced with a redaction placeholder. Paths for LLM API keys
          are always included and cannot be removed.
        </p>

        <ul className="flex flex-col gap-1">
          {redactDraft.map((path, index) => {
            const protectedPath = PROTECTED_REDACT_PATHS.has(path);

            return (
              <li
                key={`${path}-${index}`}
                className="flex items-center justify-between gap-2 rounded-md border border-border px-2 py-1 text-sm"
              >
                <span className="truncate">{path}</span>
                {protectedPath ? (
                  <span className="text-xs text-muted-foreground">Always included</span>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => removeRedactPath(index)}
                    disabled={readonly || submitting}
                    aria-label={`Remove ${path}`}
                  >
                    Remove
                  </Button>
                )}
              </li>
            );
          })}
        </ul>

        <div className="flex items-center gap-2">
          <input
            aria-label="Add redaction path"
            className={LIST_INPUT_CLASS}
            value={redactInput}
            onChange={(event) => {
              setRedactInput(event.target.value);
              setRedactError(undefined);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                addRedactPath();
              }
            }}
            placeholder="config.github.token"
            disabled={readonly || submitting}
            spellCheck={false}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={addRedactPath}
            disabled={readonly || submitting}
          >
            Add path
          </Button>
        </div>

        {redactError !== undefined ? (
          <p role="alert" className="text-xs text-destructive">
            {redactError}
          </p>
        ) : null}
      </section>

      {saveError !== undefined ? (
        <p role="alert" className="text-xs text-destructive">
          {saveError}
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
