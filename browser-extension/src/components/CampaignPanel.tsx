import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/src/components/ui/button';
import { SettingsField } from '@/src/components/SettingsField';
import { toCampaignAdvancedPatch, type CampaignAdvancedPatch } from '@/src/lib/settings/sources';
import { CAMPAIGN_ADVANCED_FIELDS } from '@/src/lib/settings/validation';
import { validateSettingsValues } from '@/src/lib/settings/validation';

const INPUT_CLASS = 'border-input h-9 rounded-md border bg-transparent px-2 text-sm';

/** Props for {@link CampaignPanel}. */
export interface CampaignPanelProps {
  /** Name of the active campaign, shown read-only. */
  campaignName: string;
  /** Current `applied.dir` of the active campaign, empty when unset. */
  appliedDir: string;
  /** Current `profile.path` of the active campaign, empty when unset. */
  profilePath: string;
  /** True while the campaign config read is in flight. */
  loading?: boolean;
  /** Why the campaign config read failed, when it did. */
  error?: string;
  /** Disable saving while the bridge is offline. */
  disabled?: boolean;
  /** Merge the edited advanced paths into the active campaign. */
  onSave: (patch: CampaignAdvancedPatch) => Promise<void>;
}

/**
 * Settings panel for the campaign: its read-only name and the advanced
 * `applied.dir` / `profile.path` paths.
 *
 * The name is displayed, never edited — renaming is `jho rename-campaign`.
 * The paths are saved as typed and may be empty to fall back to the campaign
 * defaults. Saving a path change always asks for explicit confirmation first
 * and states that nothing is moved: applications under the old folder and
 * profile.md at the old path stay where they are and won't be found at the
 * new paths unless they are moved.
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
  const [appliedDraft, setAppliedDraft] = useState(appliedDir);
  const [profileDraft, setProfileDraft] = useState(profilePath);
  const [dirtyApplied, setDirtyApplied] = useState(false);
  const [dirtyProfile, setDirtyProfile] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [saveError, setSaveError] = useState<string | undefined>();
  const [confirming, setConfirming] = useState(false);

  // Follow the saved values, but only while the user is not editing: the
  // bridge reply is async and a save must not yank the text out from under
  // them.
  useEffect(() => {
    if (!dirtyApplied) setAppliedDraft(appliedDir);
  }, [appliedDir, dirtyApplied]);

  useEffect(() => {
    if (!dirtyProfile) setProfileDraft(profilePath);
  }, [profilePath, dirtyProfile]);

  const hasChanges =
    appliedDraft.trim() !== appliedDir.trim() || profileDraft.trim() !== profilePath.trim();

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();

    if (disabled || loading || error !== undefined || submitting || !hasChanges) {
      return;
    }

    const result = validateSettingsValues(
      { 'applied.dir': appliedDraft, 'profile.path': profileDraft },
      CAMPAIGN_ADVANCED_FIELDS,
    );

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
      await onSave(toCampaignAdvancedPatch(result.values));
      setDirtyApplied(false);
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

  const oldApplied = appliedDir === '' ? 'the current default applied folder' : appliedDir;
  const oldProfile = profilePath === '' ? 'the current default profile path' : profilePath;
  const newApplied =
    appliedDraft.trim() === '' ? 'the current default applied folder' : appliedDraft.trim();
  const newProfile =
    profileDraft.trim() === '' ? 'the current default profile path' : profileDraft.trim();

  return (
    <form className="flex flex-col gap-6" onSubmit={handleSubmit}>
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold">Campaign</h2>
        <p className="text-xs text-muted-foreground">
          The active campaign. Rename it with{' '}
          <code className="rounded bg-muted px-1">jho rename-campaign</code>.
        </p>

        <SettingsField id="campaign-name" label="Campaign name">
          <input
            id="campaign-name"
            className={INPUT_CLASS}
            value={campaignName}
            readOnly
            spellCheck={false}
          />
        </SettingsField>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold">Advanced</h2>
        <p className="text-xs text-muted-foreground">
          Where the campaign reads applications from and where profile.md lives. Saving these
          rewrites the campaign config; existing files are not moved.
        </p>

        <SettingsField
          id="applied-dir"
          label="Applied folder"
          description="Folder the campaign reads applications from. Saved as typed."
          status={appliedDir === '' ? 'not-set' : 'set'}
          error={fieldErrors['applied.dir']}
        >
          <input
            id="applied-dir"
            className={INPUT_CLASS}
            value={appliedDraft}
            onChange={(event) => {
              setDirtyApplied(true);
              setAppliedDraft(event.target.value);
            }}
            placeholder="/path/to/applied"
            disabled={submitting || confirming}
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
          <p className="text-sm font-medium">Confirm advanced settings change</p>
          <p className="text-xs text-muted-foreground">
            This changes the campaign&apos;s applied folder from {oldApplied} to {newApplied} and
            its profile path from {oldProfile} to {newProfile}. It only rewrites config — nothing is
            moved. Applications under {oldApplied} and profile.md at {oldProfile} stay where they
            are and won&apos;t be found at the new paths unless you move them.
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
