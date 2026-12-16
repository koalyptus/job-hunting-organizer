import {
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { Button } from '@/src/components/ui/button';
import { SettingsField } from '@/src/components/SettingsField';
import { validateCampaignName } from '@/src/lib/settings/campaign-name';

const INPUT_CLASS = 'border-input h-9 rounded-md border bg-transparent px-2 text-sm';
const VALIDATION_ERROR_ID = 'create-campaign-error';
const SUBMIT_ERROR_ID = 'create-campaign-submit-error';
const DESCRIPTION_ID = 'create-campaign-name-description';

/** Props for {@link CreateCampaignPanel}. */
export interface CreateCampaignPanelProps {
  /** Disable the form while the bridge is offline or a read is in flight. */
  disabled?: boolean;
  /** True while the hook is creating the campaign and reloading its state. */
  creating?: boolean;
  /** Create the campaign; rejects with the backend/bridge error. */
  onCreate: (name: string) => Promise<void>;
}

/**
 * Settings panel that creates a new, empty campaign.
 *
 * The name is validated with the same rules the backend enforces before the
 * call; the backend keeps final authority and its rejection is shown below
 * the button. The form stays disabled while a create is pending and clears
 * its draft only after the hook has switched to the new campaign and reloaded
 * its state. A failure keeps the entered name and shows the error so the user
 * can retry or correct it.
 *
 * @param props - Component props.
 * @returns The create campaign panel JSX.
 */
export function CreateCampaignPanel({
  disabled = false,
  creating = false,
  onCreate,
}: CreateCampaignPanelProps) {
  const [draft, setDraft] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | undefined>();
  const [showValidationError, setShowValidationError] = useState(false);

  const pending = submitting || creating;
  const blocked = disabled || pending;
  const validationReason = validateCampaignName(draft);
  const validationError =
    validationReason === undefined ? undefined : `Campaign name ${validationReason}.`;
  const visibleValidationError = showValidationError ? validationError : undefined;
  const submitDisabled = blocked || validationError !== undefined;

  function handleChange(event: ChangeEvent<HTMLInputElement>): void {
    setDraft(event.target.value);
    setSubmitError(undefined);
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLInputElement>): void {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();

    if (blocked) {
      return;
    }

    setShowValidationError(true);

    if (validationError !== undefined) {
      return;
    }

    setSubmitError(undefined);
    setSubmitting(true);

    try {
      await onCreate(draft);
      setDraft('');
      setShowValidationError(false);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not create the campaign.');
    } finally {
      setSubmitting(false);
    }
  }

  const describedBy = [
    DESCRIPTION_ID,
    ...(visibleValidationError !== undefined ? [VALIDATION_ERROR_ID] : []),
    ...(submitError !== undefined ? [SUBMIT_ERROR_ID] : []),
  ].join(' ');

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold">Create campaign</h2>
      <form className="flex flex-col gap-2" onSubmit={handleSubmit}>
        <SettingsField
          id="create-campaign-name"
          label="New campaign name"
          description="Name for the new campaign. It must not already exist."
          error={visibleValidationError}
          errorId={VALIDATION_ERROR_ID}
        >
          <input
            id="create-campaign-name"
            className={INPUT_CLASS}
            value={draft}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            disabled={blocked}
            aria-invalid={visibleValidationError !== undefined}
            aria-describedby={describedBy}
            spellCheck={false}
          />
        </SettingsField>

        <div className="flex items-center">
          <Button type="submit" size="sm" disabled={submitDisabled}>
            {pending ? 'Creating…' : 'Create campaign'}
          </Button>
        </div>

        {submitError !== undefined ? (
          <p role="alert" id={SUBMIT_ERROR_ID} className="text-xs text-destructive">
            {submitError}
          </p>
        ) : null}
      </form>
    </section>
  );
}
