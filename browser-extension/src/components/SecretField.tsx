import { useEffect, useState, type ChangeEvent } from 'react';
import { Button } from '@/src/components/ui/button';
import { SettingsField, type FieldStatus } from '@/src/components/SettingsField';
import { cn } from '@/src/lib/utils';

type RevealState = 'hidden' | 'confirming' | 'revealed';

export interface SecretFieldProps {
  /** id of the input the label points at. */
  id: string;
  /** Visible label. */
  label: string;
  /**
   * The unsaved draft. Never pass the stored secret here: an empty draft
   * keeps the saved value, and the stored secret stays out of the DOM.
   */
  draft: string;
  /** Receives every draft change. */
  onChange: (value: string) => void;
  /** Whether a secret is already stored; an empty draft then means "keep it". */
  hasSavedSecret?: boolean;
  /** Helper text shown above the state-specific hint. */
  description?: string;
  /** Inline validation error. */
  error?: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

const INPUT_CLASS = 'border-input h-9 min-w-0 flex-1 rounded-md border bg-transparent px-2 text-sm';

/**
 * The state-specific hint for a secret draft.
 *
 * @param draft - Current draft.
 * @param hasSavedSecret - Whether a secret is already stored.
 * @returns The helper text.
 */
function hintFor(draft: string, hasSavedSecret: boolean): string {
  if (draft === '') {
    return hasSavedSecret
      ? 'Leave empty to keep the saved value.'
      : 'Not set. Enter a value to save it.';
  }

  return hasSavedSecret
    ? 'This replaces the saved value. Leave empty to keep it.'
    : 'This value is saved when you save the form.';
}

/**
 * Masked secret input with a confirmation-gated reveal.
 *
 * The component never receives or renders the stored secret: `draft` is the
 * draft, which is empty until the user types. Every new draft returns to the
 * masked state, so each entered value needs its own confirmation. An empty
 * draft with {@link SecretFieldProps.hasSavedSecret} keeps the stored value on
 * save; the parent is responsible for omitting the field from the patch (the
 * validator's `keep` policy does that).
 *
 * @param props - Component props.
 * @returns The secret field.
 */
export function SecretField({
  id,
  label,
  draft,
  onChange,
  hasSavedSecret = false,
  description,
  error,
  placeholder,
  disabled = false,
  className,
}: SecretFieldProps) {
  const [reveal, setReveal] = useState<RevealState>('hidden');

  // Any new draft starts masked, whether it came from the user or the parent,
  // and cancels an open confirmation.
  useEffect(() => {
    setReveal('hidden');
  }, [draft]);

  const status: FieldStatus = draft !== '' ? 'set' : hasSavedSecret ? 'kept' : 'not-set';

  function handleChange(event: ChangeEvent<HTMLInputElement>): void {
    setReveal('hidden');
    onChange(event.target.value);
  }

  return (
    <SettingsField
      id={id}
      label={label}
      description={description}
      error={error}
      status={status}
      className={cn('gap-2', className)}
    >
      <div className="flex items-center gap-2">
        <input
          id={id}
          type={reveal === 'revealed' ? 'text' : 'password'}
          value={draft}
          onChange={handleChange}
          placeholder={placeholder}
          disabled={disabled}
          autoComplete="new-password"
          className={INPUT_CLASS}
        />
        {draft !== '' ? (
          <>
            {reveal === 'confirming' ? (
              <>
                <span className="text-xs text-muted-foreground">Reveal this value?</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setReveal('hidden')}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setReveal('revealed')}
                  disabled={disabled}
                >
                  Show
                </Button>
              </>
            ) : reveal === 'revealed' ? (
              <Button type="button" variant="outline" size="sm" onClick={() => setReveal('hidden')}>
                Hide
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setReveal('confirming')}
                disabled={disabled}
              >
                Reveal
              </Button>
            )}
          </>
        ) : null}
      </div>
      <p className="text-xs text-muted-foreground">{hintFor(draft, hasSavedSecret)}</p>
    </SettingsField>
  );
}
