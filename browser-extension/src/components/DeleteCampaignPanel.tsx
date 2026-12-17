import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import type { RemoveCampaignResult } from '@/src/hooks/useBridgeSettings';
import { Button } from '@/src/components/ui/button';

const INPUT_CLASS = 'border-input h-9 rounded-md border bg-transparent px-2 text-sm';
const DELETE_ERROR_ID = 'delete-campaign-error';

/** Props for {@link DeleteCampaignPanel}. */
export interface DeleteCampaignPanelProps {
  /** Campaign names returned by `list_campaigns`. */
  campaigns: string[];
  /** Active campaign; it is listed disabled and cannot be deleted. */
  campaign: string;
  /** Disable the form while the bridge is offline, a read is in flight, or another campaign action is running. */
  disabled?: boolean;
  /** True while the hook is deleting and reloading the campaign list. */
  deleting?: boolean;
  /**
   * Campaign list error from the last read. While set, the list is unknown,
   * so a pending confirmation is kept instead of being cancelled as if the
   * target were gone; the page shows the list error.
   */
  campaignsError?: string;
  /** Delete the campaign; resolves with whether the list was refreshed, rejects with the backend/bridge error. */
  onDelete: (campaign: string) => Promise<RemoveCampaignResult>;
}

/**
 * Settings panel that deletes a non-active campaign through the bridge.
 *
 * The select offers every campaign with the active one disabled and labelled
 * "<name> - Switch to another campaign to delete it", so the active campaign
 * is never deletable. Selecting a target enables Delete; clicking it opens a
 * confirmation beneath the button asking whether to delete the named campaign
 * and stating that the folder and everything in it are permanently removed
 * with no undo. No cancels and keeps the selection; Yes calls `onDelete` and,
 * on success, clears the selection and shows a brief confirmation (noting
 * when the list could not be refreshed). If the active campaign changes or
 * the target disappears while a confirmation is open, the panel clears it
 * explicitly and shows a cancellation notice instead of dropping it silently;
 * a failed list read keeps the confirmation because the target's existence
 * is unknown then, and the page shows the list error.
 * A failure keeps the confirmation open with the error so the user can retry
 * or choose No; the target stays selected. The confirmation locks the select and the
 * trigger while it is open and moves focus to the question (and back to the
 * trigger when cancelled, or to the select after a successful removal).
 *
 * @param props - Component props.
 * @returns The delete campaign panel JSX.
 */
export function DeleteCampaignPanel({
  campaigns,
  campaign,
  disabled = false,
  deleting = false,
  campaignsError,
  onDelete,
}: DeleteCampaignPanelProps) {
  const [selected, setSelected] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [success, setSuccess] = useState<string | undefined>();
  const [notice, setNotice] = useState<string | undefined>();
  const selectRef = useRef<HTMLSelectElement>(null);
  const deleteButtonRef = useRef<HTMLButtonElement>(null);
  const questionRef = useRef<HTMLParagraphElement>(null);
  const wasConfirming = useRef(false);

  // A switch or rename can make the selected target no longer a valid
  // non-active campaign. Clear the pending confirmation explicitly and say
  // so; a campaign-keyed remount would have dropped it silently.
  useEffect(() => {
    if (selected === '') return;
    // The active campaign is known even when the list read failed, so that
    // case still cancels; a missing entry from a failed read is not evidence
    // the target is gone, so keep the confirmation and let the page show the
    // list error.
    if (selected !== campaign && campaignsError !== undefined) return;
    if (selected === campaign || !campaigns.includes(selected)) {
      const cancelled = selected;
      setSelected('');
      setConfirming(false);
      setError(undefined);
      setNotice(`Confirmation cancelled: "${cancelled}" is no longer a deletable target.`);
    }
  }, [campaign, campaigns, campaignsError, selected]);

  const pending = submitting || deleting;
  const blocked = disabled || pending || campaigns.length === 0;
  const validTarget = selected !== '' && selected !== campaign && campaigns.includes(selected);
  const actionDisabled = blocked || !validTarget || submitting;

  // Focus the question when the confirmation opens; return focus to the
  // trigger when it closes, or to the select when the trigger is disabled
  // (a successful removal leaves no target selected). The initial mount must
  // not steal focus.
  useEffect(() => {
    if (confirming === wasConfirming.current) {
      return;
    }
    wasConfirming.current = confirming;
    if (confirming) {
      questionRef.current?.focus();
    } else if (deleteButtonRef.current?.disabled) {
      selectRef.current?.focus();
    } else {
      deleteButtonRef.current?.focus();
    }
  }, [confirming]);

  function handleChange(event: ChangeEvent<HTMLSelectElement>): void {
    setSelected(event.target.value);
    setError(undefined);
    setSuccess(undefined);
    setNotice(undefined);
  }

  function handleCancel(): void {
    setConfirming(false);
    setError(undefined);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();

    if (actionDisabled) {
      return;
    }

    setError(undefined);
    setConfirming(true);
  }

  async function handleConfirm(): Promise<void> {
    const target = selected;
    setSubmitting(true);
    setError(undefined);

    try {
      const result = await onDelete(target);
      setSuccess(
        result.refreshed
          ? `Campaign "${target}" was removed.`
          : `Campaign "${target}" was removed, but the campaign list could not be refreshed.`,
      );
      setSelected('');
      setConfirming(false);
      setNotice(undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the campaign.');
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
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold">Delete campaign</h2>
      <form className="flex flex-col gap-2" onSubmit={handleSubmit} onKeyDown={handleKeyDown}>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Campaign to delete
          <select
            ref={selectRef}
            className={INPUT_CLASS}
            value={selected}
            disabled={blocked || confirming}
            onChange={handleChange}
            aria-describedby={error !== undefined ? DELETE_ERROR_ID : undefined}
          >
            <option value="">Select a campaign…</option>
            {campaigns.map((name) => (
              <option key={name} value={name} disabled={name === campaign}>
                {name === campaign ? `${name} - Switch to another campaign to delete it` : name}
              </option>
            ))}
          </select>
        </label>

        {campaigns.length === 0 ? (
          <p className="text-xs text-muted-foreground">No campaigns available to delete.</p>
        ) : null}

        <div className="flex items-center">
          <Button
            ref={deleteButtonRef}
            type="submit"
            size="sm"
            variant="destructive"
            disabled={actionDisabled || confirming}
          >
            {submitting ? 'Deleting…' : 'Delete campaign'}
          </Button>
        </div>

        {confirming ? (
          <div
            role="group"
            aria-labelledby="delete-confirm-question"
            className="flex flex-col gap-2 rounded-md border border-border p-3"
          >
            <p
              id="delete-confirm-question"
              ref={questionRef}
              tabIndex={-1}
              className="text-sm font-medium"
            >
              Delete campaign "{selected}"?
            </p>
            <p className="text-xs text-muted-foreground">
              This permanently deletes the campaign folder and everything in it, including its
              applications. There is no undo.
            </p>
            {error !== undefined ? (
              <p role="alert" id={DELETE_ERROR_ID} className="text-xs text-destructive">
                {error}
              </p>
            ) : null}
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleCancel}
                disabled={actionDisabled}
              >
                No, cancel
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => void handleConfirm()}
                disabled={actionDisabled}
              >
                {submitting ? 'Deleting…' : 'Yes, delete'}
              </Button>
            </div>
          </div>
        ) : null}

        {success !== undefined ? (
          <p role="status" className="text-xs text-muted-foreground">
            {success}
          </p>
        ) : null}

        {notice !== undefined ? (
          <p role="status" className="text-xs text-muted-foreground">
            {notice}
          </p>
        ) : null}
      </form>
    </section>
  );
}
