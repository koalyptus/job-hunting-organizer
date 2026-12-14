import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/src/components/ui/button';
import { SettingsField } from '@/src/components/SettingsField';
import type { CampaignConfigPatch } from '@/src/lib/settings/sources';
import { CAMPAIGN_PROFILE_FIELD, validateSettingsValues } from '@/src/lib/settings/validation';

const INPUT_CLASS = 'border-input h-9 rounded-md border bg-transparent px-2 text-sm';

/** Props for {@link CampaignPanel}. */
export interface CampaignPanelProps {
  /** Name of the active campaign, shown read-only and disabled. */
  campaignName: string;
  /** Current `applied.dir`, empty when unset; shown read-only with the default when empty. */
  appliedDir: string;
  /** Current `profile.path`, empty when unset. */
  profilePath: string;
  /** True while the campaign config read is in flight. */
  loading?: boolean;
  /** Why the campaign config read failed, when it did. */
  error?: string;
  /** Disable saving while the bridge is offline. */
  disabled?: boolean;
  /** Merge the edited profile path into the active campaign. */
  onSave: (patch: CampaignConfigPatch) => Promise<void>;
}

/**
 * Settings panel for the campaign: its read-only/disabled name, the read-only
 * applied folder, and the editable profile path.
 *
 * The name is displayed, never edited — renaming is exposed through a bridge
 * endpoint (see #189); until then the CLI's `jho rename-campaign` is the
 * supported path. The applied folder is shown read-only so the user can see
 * where applications are read from; the profile path is saved as typed and may
 * be empty to fall back to the campaign default. Saving a profile path change
 * always asks for explicit confirmation first and states that nothing is
 * moved: profile.md at the old path stays where it is and won't be found at
 * the new path unless it is moved.
 *
 * @param props - Component props.
 * @returns The campaign panel JSX.
 */
export function CampaignPanel({
  campaignName,
  appliedDir,
  profilePath,
  loading = false,
  error,
  disabled = false,
  onSave,
}: CampaignPanelProps) {
  const [profileDraft, setProfileDraft] = useState(profilePath);
  const [dirtyProfile, setDirtyProfile] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [saveError, setSaveError] = useState<string | undefined>();
  const [confirming, setConfirming] = useState(false);

  // Follow the saved value, but only while the user is not editing: the
  // bridge reply is async and a save must not yank the text out from under
  // them.
  useEffect(() => {
    if (!dirtyProfile) setProfileDraft(profilePath);
  }, [profilePath, dirtyProfile]);

  const hasChanges = profileDraft.trim() !== profilePath.trim();

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();

    if (disabled || loading || error !== undefined || submitting || !hasChanges) {
      return;
    }

    const result = validateSettingsValues({ 'profile.path': profileDraft }, [
      CAMPAIGN_PROFILE_FIELD,
    ]);

    if (!result.ok) {
      setFieldErrors(result.errors);
      return;
    }

    setFieldErrors({});
    setSaveError(undefined);

    // A path change is never written without an explicit confirmation. The
    // confirmation stays open until the save settles so the user sees the
    // in-flight state on the confirmed action.
    if (!confirming) {
      setConfirming(true);
      return;
    }

    setSubmitting(true);

    try {
      await onSave({ profile: { path: result.values['profile.path']! } });
      setDirtyProfile(false);
      setConfirming(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save the advanced settings.');
      setConfirming(false);
    } finally {
      setSubmitting(false);
    }
  }

  const message = saveError ?? error;
  const label = submitting ? 'Saving…' : confirming ? 'Confirm and save' : 'Save';
  const oldProfile = profilePath === '' ? 'the current default profile path' : profilePath;
  const newProfile =
    profileDraft.trim() === '' ? 'the current default profile path' : profileDraft.trim();
  const appliedDisplay = appliedDir === '' ? `${campaignName}/applied` : appliedDir;

  return (
    <form className="flex flex-col gap-6" onSubmit={handleSubmit}>
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold">Campaign</h2>
        <p className="text-xs text-muted-foreground">
          The active campaign. Renaming is not available in the extension yet; it will be exposed
          through a bridge endpoint. Until then use{' '}
          <code className="rounded bg-muted px-1">jho rename-campaign</code>.
        </p>

        <SettingsField id="campaign-name" label="Campaign name">
          <input
            id="campaign-name"
            className={INPUT_CLASS}
            value={campaignName}
            readOnly
            disabled
            spellCheck={false}
          />
        </SettingsField>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold">Advanced</h2>
        <p className="text-xs text-muted-foreground">
          Configured paths this campaign uses. The applied folder is read-only; the profile path can
          be edited. Saving rewrites the campaign config; existing files are not moved.
        </p>

        <SettingsField
          id="applied-dir"
          label="Applied folder"
          description={`Configured applied folder (read-only). When empty, the default is ${campaignName}/applied.`}
          status={appliedDir === '' ? 'not-set' : 'set'}
        >
          <input
            id="applied-dir"
            className={INPUT_CLASS}
            value={appliedDisplay}
            readOnly
            spellCheck={false}
          />
        </SettingsField>

        <SettingsField
          id="profile-path"
          label="Profile path"
          description="Path to this campaign's profile.md. Saved as typed."
          status={profilePath === '' ? 'not-set' : 'set'}
          error={fieldErrors['profile.path']}
        >
          <input
            id="profile-path"
            className={INPUT_CLASS}
            value={profileDraft}
            onChange={(event) => {
              setDirtyProfile(true);
              setProfileDraft(event.target.value);
            }}
            placeholder="/path/to/profile.md"
            disabled={submitting || confirming}
            spellCheck={false}
          />
        </SettingsField>
      </section>

      {message !== undefined ? <p className="text-xs text-destructive">{message}</p> : null}

      {confirming ? (
        <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/40 p-3">
          <p className="text-sm font-medium">Confirm profile path change</p>
          <p className="text-xs text-muted-foreground">
            This changes the campaign&apos;s profile path from {oldProfile} to {newProfile}. It only
            rewrites config — nothing is moved. profile.md at {oldProfile} stays where it is and
            won&apos;t be found at the new path unless you move it.
          </p>
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={submitting}>
              {label}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <Button
            type="submit"
            size="sm"
            disabled={submitting || disabled || loading || error !== undefined || !hasChanges}
          >
            {label}
          </Button>
        </div>
      )}
    </form>
  );
}
