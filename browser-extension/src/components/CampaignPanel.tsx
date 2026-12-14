import { SettingsField } from '@/src/components/SettingsField';

const INPUT_CLASS = 'border-input h-9 rounded-md border bg-transparent px-2 text-sm';

/** Props for {@link CampaignPanel}. */
export interface CampaignPanelProps {
  /** Name of the active campaign, shown read-only and disabled. */
  campaignName: string;
  /** Current `applied.dir`, empty when unset; shown read-only with the default when empty. */
  appliedDir: string;
  /** Current `profile.path`, empty when unset; shown read-only with the default when empty. */
  profilePath: string;
  /** True while the campaign config read is in flight. */
  loading?: boolean;
  /** Why the campaign config read failed, when it did. */
  error?: string;
}

/**
 * Settings panel for the campaign: its disabled name and the configured
 * applied/profile paths, shown read-only.
 *
 * Renaming is exposed through a bridge endpoint (see #189); until then the
 * CLI's `jho rename-campaign` is the supported path. The paths are shown for
 * information: the CLI/MCP still resolve the campaign defaults, and editing is
 * tracked in #190 until the backend consumes the configured values. Empty
 * values display the `<campaign>/applied` and `<campaign>/profile.md` defaults.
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
}: CampaignPanelProps) {
  const appliedDisplay = appliedDir === '' ? `${campaignName}/applied` : appliedDir;
  const profileDisplay = profilePath === '' ? `${campaignName}/profile.md` : profilePath;

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold">Campaign</h2>
        <p className="text-xs text-muted-foreground">
          The active campaign. Renaming is not available in the extension yet; it will be exposed
          through a bridge endpoint (see #189). Until then use{' '}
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
          Configured paths this campaign uses, shown read-only for information. The CLI/MCP still
          resolve the campaign defaults; editing lands with backend wiring (see #190). Saving would
          only rewrite config and does not move files.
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
          description={`Configured profile path (read-only). When empty, the default is ${campaignName}/profile.md.`}
          status={profilePath === '' ? 'not-set' : 'set'}
        >
          <input
            id="profile-path"
            className={INPUT_CLASS}
            value={profileDisplay}
            readOnly
            spellCheck={false}
          />
        </SettingsField>
      </section>

      {loading ? <p className="text-xs text-muted-foreground">Loading campaign settings…</p> : null}
      {error !== undefined ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
