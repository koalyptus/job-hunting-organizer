/**
 * Props for {@link CampaignSelector}.
 */
export interface CampaignSelectorProps {
  /** Campaign names returned by the bridge. */
  campaigns: string[];
  /** Active campaign name. */
  campaign: string;
  /** True while the bridge is unavailable, still loading, or returned no campaigns. */
  disabled: boolean;
  /** True while the initial bridge read is in flight. */
  loading: boolean;
  /** Shown under the selector when the campaign list could not be read. */
  error?: string;
  /** Called with the campaign the user picks. */
  onChange: (campaign: string) => void;
}

/**
 * Campaign picker for the settings page.
 *
 * The list comes from `list_campaigns` through the bridge, so it can be stale
 * or empty while the bridge is down; the picker disables itself and shows the
 * reason instead of rendering a broken control. A selected campaign that is
 * missing from the list is kept visible so the active campaign is never hidden.
 *
 * @param props - Component props.
 * @returns The campaign selector JSX.
 */
export function CampaignSelector({
  campaigns,
  campaign,
  disabled,
  loading,
  error,
  onChange,
}: CampaignSelectorProps) {
  const options =
    campaigns.length > 0 && !campaigns.includes(campaign) ? [campaign, ...campaigns] : campaigns;

  return (
    <section className="flex flex-col gap-2">
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        Campaign
        <select
          className="border-input h-9 rounded-md border bg-transparent px-2 text-sm"
          value={campaign}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        >
          {options.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </label>
      {error !== undefined ? <p className="text-xs text-destructive">{error}</p> : null}
      {error === undefined && !loading && campaigns.length === 0 ? (
        <p className="text-xs text-muted-foreground">No campaigns returned by the bridge.</p>
      ) : null}
    </section>
  );
}
