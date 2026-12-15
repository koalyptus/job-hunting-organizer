import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { Button } from '@/src/components/ui/button';
import { SettingsField } from '@/src/components/SettingsField';
import { validateCampaignName } from '@/src/lib/settings/campaign-name';

const INPUT_CLASS = 'border-input h-9 rounded-md border bg-transparent px-2 text-sm';

/** Props for {@link CampaignPanel}. */
export interface CampaignPanelProps {
  /** Name of the active campaign. */
  campaignName: string;
  /** True while the campaign config read is in flight. */
  loading?: boolean;
  /** Why the campaign config read failed, when it did. */
  error?: string;
  /** Disable renaming while the bridge is offline. */
  disabled?: boolean;
  /** Rename the active campaign; resolves once the bridge applied it. */
  onRename: (from: string, to: string) => Promise<void>;
}

/**
 * Settings panel for the campaign: its editable name behind an explicit
 * confirmation.
 *
 * The input is blocked while the campaign config is loading or has failed, or
 * while the bridge is offline, and the Rename action is disabled while the
 * name is unchanged or invalid. Submitting opens an inline confirmation that
 * names the old and new name; confirming calls `onRename` and keeps the
 * controls disabled until it settles, showing any backend error without
 * switching campaigns. Cancel (or Escape) restores the old name.
 *
 * @param props - Component props.
 * @returns The campaign panel JSX.
 */
export function CampaignPanel({
  campaignName,
  loading = false,
  error,
  disabled = false,
  onRename,
}: CampaignPanelProps) {
  const [draft, setDraft] = useState(campaignName);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [renameError, setRenameError] = useState<string | undefined>();

  const blocked = disabled || loading || error !== undefined;
  const unchanged = draft === campaignName;
  const validationReason = validateCampaignName(draft);
  const validationError =
    validationReason === undefined ? undefined : `Campaign name ${validationReason}.`;
  const renameDisabled = blocked || submitting || unchanged || validationError !== undefined;

  function handleCancel(): void {
    setConfirming(false);
    setDraft(campaignName);
    setRenameError(undefined);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();

    if (renameDisabled) {
      return;
    }

    setRenameError(undefined);
    setConfirming(true);
  }

  async function handleConfirm(): Promise<void> {
    setSubmitting(true);
    setRenameError(undefined);

    try {
      await onRename(campaignName, draft);
      setConfirming(false);
    } catch (err) {
      setConfirming(false);
      setRenameError(err instanceof Error ? err.message : 'Could not rename the campaign.');
    } finally {
      setSubmitting(false);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLFormElement>): void {
    if (event.key === 'Escape' && confirming) {
      event.preventDefault();
      handleCancel();
    }
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={handleSubmit} onKeyDown={handleKeyDown}>
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold">Campaign</h2>
        <p className="text-xs text-muted-foreground">The active campaign.</p>

        <SettingsField
          id="campaign-name"
          label="Campaign name"
          description="The active campaign folder. Renaming asks for confirmation and renames the folder."
          error={validationError}
          errorId="campaign-name-error"
        >
          <input
            id="campaign-name"
            className={INPUT_CLASS}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            disabled={blocked || submitting || confirming}
            aria-invalid={validationError !== undefined}
            aria-describedby={validationError !== undefined ? 'campaign-name-error' : undefined}
            spellCheck={false}
          />
        </SettingsField>
      </section>

      {loading ? <p className="text-xs text-muted-foreground">Loading campaign settings…</p> : null}
      {error !== undefined ? <p className="text-xs text-destructive">{error}</p> : null}

      {renameError !== undefined ? (
        <p role="alert" className="text-xs text-destructive">
          {renameError}
        </p>
      ) : null}

      {confirming ? (
        <div
          role="group"
          aria-label="Confirm campaign rename"
          className="flex flex-col gap-2 rounded-md border border-border p-3"
        >
          <p className="text-sm font-medium">
            Rename campaign "{campaignName}" to "{draft}"?
          </p>
          <p className="text-xs text-muted-foreground">
            The campaign folder and its settings move under the new name; applications inside the
            campaign keep their paths.
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleCancel}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => void handleConfirm()}
              disabled={submitting}
            >
              {submitting ? 'Renaming…' : 'Rename'}
            </Button>
          </div>
        </div>
      ) : (
        <div>
          <Button type="submit" size="sm" disabled={renameDisabled}>
            Rename
          </Button>
        </div>
      )}
    </form>
  );
}
