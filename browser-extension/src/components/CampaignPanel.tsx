import { SettingsField } from '@/src/components/SettingsField';

const INPUT_CLASS = 'border-input h-9 rounded-md border bg-transparent px-2 text-sm';

/** Props for {@link CampaignPanel}. */
export interface CampaignPanelProps {
  /** Name of the active campaign, shown read-only and disabled. */
  campaignName: string;
  /** Current `applied.dir`, empty when unset; shown read-only with the default when empty. */
  appliedDir: string;
  /** True while the campaign config read is in flight. */
  loading?: boolean;
  /** Why the campaign config read failed, when it did. */
  error?: string;
}

/**
 * Settings panel for the campaign: its disabled name and the configured
 * applied folder, shown read-only.
 *
 * The applied folder is internal config that the CLI/MCP do not consume yet;
 * editing lands with backend wiring (see #190). An empty value displays the
 * `<campaign>/applied` default.
 *
 * @param props - Component props.
 * @returns The campaign panel JSX.
 */
export function CampaignPanel({
  campaignName,
  appliedDir,
  loading = false,
  error,
}: CampaignPanelProps) {
  const appliedDisplay = appliedDir === '' ? `${campaignName}/applied` : appliedDir;

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold">Campaign</h2>
        <p className="text-xs text-muted-foreground">The active campaign.</p>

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
      </section>

      {loading ? <p className="text-xs text-muted-foreground">Loading campaign settings…</p> : null}
      {error !== undefined ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
