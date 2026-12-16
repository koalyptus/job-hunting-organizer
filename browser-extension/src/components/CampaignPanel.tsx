import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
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
  /**
   * Increments after a successful rename so the freshly mounted panel focuses
   * the campaign name input instead of leaving focus on <body>.
   */
  focusInputNonce?: number;
}

/**
 * Settings panel for the campaign: its editable name behind an inline
 * confirmation.
 *
 * The input is blocked while the campaign config is loading or has failed, or
 * while the bridge is offline, and Rename is disabled while the name is
 * unchanged or invalid. Clicking Rename opens a confirmation directly below
 * the button asking whether to rename the campaign from the old name to the
 * new one; No restores the old name and Yes calls `onRename`. The
 * confirmation keeps the input locked so the names in the question cannot go
 * stale, disables Rename while it is open, and moves focus to the question
 * (and back to the name field when it is cancelled, or to Rename after a
 * successful rename). A failed rename keeps the confirmation
 * open with the error so the user can retry or choose No; a successful one
 * closes it. Cancel (or Escape) restores the old name.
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
  focusInputNonce = 0,
}: CampaignPanelProps) {
  const [draft, setDraft] = useState(campaignName);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [renameError, setRenameError] = useState<string | undefined>();
  const renameButtonRef = useRef<HTMLButtonElement>(null);
  const questionRef = useRef<HTMLParagraphElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const wasConfirming = useRef(false);

  const blocked = disabled || loading || error !== undefined;
  const unchanged = draft === campaignName;
  const validationReason = validateCampaignName(draft);
  const validationError =
    validationReason === undefined ? undefined : `Campaign name ${validationReason}.`;
  const renameDisabled = blocked || submitting || unchanged || validationError !== undefined;

  // Focus the question when the confirmation opens and return focus to Rename
  // when it closes; the initial mount must not steal focus.
  useEffect(() => {
    if (confirming === wasConfirming.current) {
      return;
    }
    wasConfirming.current = confirming;
    if (confirming) {
      questionRef.current?.focus();
    } else if (draft === campaignName) {
      // Cancelling restores the old name, which Rename is disabled for, so
      // focus the field the user can edit.
      nameInputRef.current?.focus();
    } else {
      renameButtonRef.current?.focus();
    }
  }, [confirming]);

  // The page remounts this panel with the new campaign name after a successful
  // rename; focus the name field so focus does not fall to <body>.
  useEffect(() => {
    if (focusInputNonce > 0) {
      nameInputRef.current?.focus();
    }
  }, [focusInputNonce]);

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
            ref={nameInputRef}
            disabled={blocked || submitting || confirming}
            aria-invalid={validationError !== undefined}
            aria-describedby={validationError !== undefined ? 'campaign-name-error' : undefined}
            spellCheck={false}
          />
        </SettingsField>
      </section>

      {loading ? <p className="text-xs text-muted-foreground">Loading campaign settings…</p> : null}
      {error !== undefined ? <p className="text-xs text-destructive">{error}</p> : null}

      <div className="flex items-center gap-2">
        <Button
          ref={renameButtonRef}
          type="submit"
          size="sm"
          disabled={renameDisabled || confirming}
        >
          Rename
        </Button>
      </div>

      {confirming ? (
        <div
          role="group"
          aria-labelledby="rename-confirm-question"
          className="flex flex-col gap-2 rounded-md border border-border p-3"
        >
          <p
            id="rename-confirm-question"
            ref={questionRef}
            tabIndex={-1}
            className="text-sm font-medium"
          >
            Rename campaign "{campaignName}" to "{draft}"?
          </p>
          <p className="text-xs text-muted-foreground">
            The campaign folder and its settings move under the new name; applications inside the
            campaign keep their paths.
          </p>
          {renameError !== undefined ? (
            <p role="alert" className="text-xs text-destructive">
              {renameError}
            </p>
          ) : null}
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleCancel}
              disabled={submitting}
            >
              No
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => void handleConfirm()}
              disabled={submitting}
            >
              {submitting ? 'Renaming…' : 'Yes'}
            </Button>
          </div>
        </div>
      ) : null}
    </form>
  );
}
