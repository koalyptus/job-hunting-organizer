import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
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
  /** Delete the campaign; rejects with the backend/bridge error. */
  onDelete: (campaign: string) => Promise<void>;
}

/**
 * Settings panel that deletes a non-active campaign through the bridge.
 *
 * The select offers every campaign with the active one disabled and labelled
 * "Switch to another campaign to delete it", so the active campaign is never
 * deletable. Selecting a target enables Delete; clicking it opens a
 * confirmation beneath the button asking whether to delete the named campaign
 * and stating that the folder and everything in it are permanently removed
 * with no undo. No cancels and keeps the selection; Yes calls `onDelete` and,
 * on success, clears the selection and shows a brief confirmation. A failure
 * keeps the confirmation open with the error so the user can retry or choose
 * No; the target stays selected. The confirmation locks the select and the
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
  onDelete,
}: DeleteCampaignPanelProps) {
  const [selected, setSelected] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [success, setSuccess] = useState<string | undefined>();
  const selectRef = useRef<HTMLSelectElement>(null);
  const deleteButtonRef = useRef<HTMLButtonElement>(null);
  const questionRef = useRef<HTMLParagraphElement>(null);
  const wasConfirming = useRef(false);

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
      await onDelete(target);
      setSuccess(`Campaign "${target}" was removed.`);
      setSelected('');
      setConfirming(false);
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
                {name === campaign ? 'Switch to another campaign to delete it' : name}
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
                disabled={submitting}
              >
                No, cancel
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => void handleConfirm()}
                disabled={submitting}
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
      </form>
    </section>
  );
}
