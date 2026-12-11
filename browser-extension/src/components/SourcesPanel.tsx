import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/src/components/ui/button';
import { SettingsField } from '@/src/components/SettingsField';
import type { CampaignSourcesPatch } from '@/src/lib/settings/sources';
import { SOURCES_FIELDS, toCampaignConfigPatch } from '@/src/lib/settings/sources';
import { validateSettingsValues } from '@/src/lib/settings/validation';

/** Props for {@link SourcesPanel}. */
export interface SourcesPanelProps {
  /** Current CV path of the active campaign. */
  cvPath: string;
  /** Current LinkedIn URL of the active campaign. */
  linkedinUrl: string;
  /** True while the campaign config read is in flight. */
  loading?: boolean;
  /** Why the campaign config read failed, when it did. */
  error?: string;
  /** Disable saving while the bridge is offline. */
  disabled?: boolean;
  /** Merge the edited values into the active campaign. */
  onSave: (patch: CampaignSourcesPatch) => Promise<void>;
}

/**
 * Settings panel for the campaign sources: the CV path and LinkedIn URL.
 *
 * Both fields are saved as typed. Paths are never existence- or
 * permission-checked and URLs are validated only when non-empty, so an
 * empty value clears the stored setting instead of being rejected.
 *
 * @param props - Component props.
 * @returns The sources panel JSX.
 */
export function SourcesPanel({
  cvPath,
  linkedinUrl,
  loading = false,
  error,
  disabled = false,
  onSave,
}: SourcesPanelProps) {
  const [cvDraft, setCvDraft] = useState(cvPath);
  const [linkedinDraft, setLinkedinDraft] = useState(linkedinUrl);
  const [dirtyCv, setDirtyCv] = useState(false);
  const [dirtyLinkedin, setDirtyLinkedin] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [saveError, setSaveError] = useState<string | undefined>();

  // Follow the saved values, but only while the user is not editing: the
  // bridge reply is async and a save must not yank the text out from under
  // them.
  useEffect(() => {
    if (!dirtyCv) setCvDraft(cvPath);
  }, [cvPath, dirtyCv]);

  useEffect(() => {
    if (!dirtyLinkedin) setLinkedinDraft(linkedinUrl);
  }, [linkedinUrl, dirtyLinkedin]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();

    if (disabled || loading || error !== undefined || submitting) {
      return;
    }

    const result = validateSettingsValues(
      { 'cv.path': cvDraft, 'linkedin.url': linkedinDraft },
      SOURCES_FIELDS,
    );

    if (!result.ok) {
      setFieldErrors(result.errors);
      return;
    }

    setFieldErrors({});
    setSaveError(undefined);
    setSubmitting(true);

    try {
      await onSave(toCampaignConfigPatch(result.values));
      setDirtyCv(false);
      setDirtyLinkedin(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save the sources.');
    } finally {
      setSubmitting(false);
    }
  }

  const message = saveError ?? error;

  return (
    <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold">Campaign sources</h2>
        <p className="text-xs text-muted-foreground">
          The CV and LinkedIn URL this campaign is built from. Changes are saved to the campaign
          config; the extension does not read or check the files.
        </p>
      </section>

      <SettingsField
        id="cv-path"
        label="CV path"
        description="Path to the CV file for this campaign (PDF, DOCX, or Markdown). Saved as typed."
        status={cvPath === '' ? 'not-set' : 'set'}
        error={fieldErrors['cv.path']}
      >
        <input
          id="cv-path"
          className="border-input h-9 rounded-md border bg-transparent px-2 text-sm"
          value={cvDraft}
          onChange={(event) => {
            setDirtyCv(true);
            setCvDraft(event.target.value);
          }}
          placeholder="/path/to/cv.pdf"
          disabled={submitting}
          spellCheck={false}
        />
      </SettingsField>

      <SettingsField
        id="linkedin-url"
        label="LinkedIn URL"
        description="Your LinkedIn profile URL for this campaign."
        status={linkedinUrl === '' ? 'not-set' : 'set'}
        error={fieldErrors['linkedin.url']}
      >
        <input
          id="linkedin-url"
          className="border-input h-9 rounded-md border bg-transparent px-2 text-sm"
          value={linkedinDraft}
          onChange={(event) => {
            setDirtyLinkedin(true);
            setLinkedinDraft(event.target.value);
          }}
          placeholder="https://www.linkedin.com/in/..."
          disabled={submitting}
          spellCheck={false}
        />
      </SettingsField>

      {message !== undefined ? <p className="text-xs text-destructive">{message}</p> : null}

      <div>
        <Button
          type="submit"
          size="sm"
          disabled={submitting || disabled || loading || error !== undefined}
        >
          {submitting ? 'Saving…' : 'Save'}
        </Button>
      </div>
    </form>
  );
}
