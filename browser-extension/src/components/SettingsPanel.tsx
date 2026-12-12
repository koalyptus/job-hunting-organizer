import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/src/components/ui/button';
import { BRIDGE_URL_ERROR, isValidBridgeUrl } from '@/src/bridge/settings';

/** Link to the setup guide for the local MCP bridge. */
const SETUP_DOC_URL =
  'https://github.com/koalyptus/job-hunting-organizer/blob/main/docs/mcp-http-transport.md';

/** Props for {@link SettingsPanel}. */
export interface SettingsPanelProps {
  /** The configured bridge address. */
  url: string;
  /** Whether the bridge answered, or null while the first reply is in flight. */
  reachable: boolean | null;
  /** Persist the edited address and refresh the bridge state. */
  onSave: (url: string) => Promise<void>;
  /** Re-read the bridge address and whether it answers. */
  onRefresh: () => Promise<void>;
  /**
   * Disable saving while the bridge is unreachable. The address field stays
   * editable; only the save action is blocked.
   */
  disabled?: boolean;
}

/**
 * Settings screen for the extension.
 *
 * The bridge is a local helper the user runs, so the page explains that in
 * plain language, keeps the technical URL in an advanced block, and documents
 * how to start the bridge. All state arrives through props from
 * `useBridgeSettings()`; the panel never calls the bridge itself.
 *
 * @param props - Component props.
 * @returns The settings panel JSX.
 */
export function SettingsPanel({
  url,
  reachable,
  onSave,
  onRefresh,
  disabled = false,
}: SettingsPanelProps) {
  const [draft, setDraft] = useState(url);
  const [dirty, setDirty] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | undefined>();

  // Follow the saved address, but only while the user is not editing: the
  // status reply is async and a save must not yank the text out from under
  // them.
  useEffect(() => {
    if (!dirty) setDraft(url);
  }, [url, dirty]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();

    if (disabled) {
      return;
    }

    const next = draft.trim();

    if (next === '') {
      setError('Enter the bridge address.');
      return;
    }

    if (!isValidBridgeUrl(next)) {
      setError(BRIDGE_URL_ERROR);
      return;
    }

    setError(undefined);
    setSubmitting(true);

    try {
      await onSave(next);
      setDirty(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the bridge address.');
    } finally {
      setSubmitting(false);
    }
  }

  const status =
    reachable === null
      ? 'Checking the local bridge…'
      : reachable
        ? 'The local bridge is running.'
        : "The local bridge isn't running.";

  return (
    <div className="flex flex-col gap-6 text-sm">
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold">Local bridge</h2>
        <p className="text-xs text-muted-foreground">
          The bridge is the small local program that connects this extension to your JHO campaigns.
          It runs on this computer. The extension cannot start it — you start it yourself.
        </p>
        <p className="text-xs">{status}</p>
        {disabled ? (
          <p className="text-xs text-muted-foreground">
            The bridge is offline, so saves are disabled.
          </p>
        ) : null}

        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => void onRefresh()}>
            Refresh status
          </Button>
        </div>

        <div className="flex flex-col gap-2 border-border border-t pt-3">
          <h3 className="text-xs font-semibold text-muted-foreground">Advanced: bridge address</h3>
          <form className="flex flex-col gap-2" onSubmit={handleSubmit}>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Bridge address
              <input
                className="border-input h-9 rounded-md border bg-transparent px-2 text-sm"
                value={draft}
                onChange={(event) => {
                  setDirty(true);
                  setDraft(event.target.value);
                }}
                placeholder="http://127.0.0.1:7331/mcp"
                disabled={submitting}
                spellCheck={false}
              />
            </label>
            <p className="text-xs text-muted-foreground">
              Must be the local bridge — 127.0.0.1 or localhost, on any port, without a user or
              password.
            </p>
            {error !== undefined ? <p className="text-xs text-destructive">{error}</p> : null}
            <div>
              <Button type="submit" size="sm" disabled={submitting || disabled}>
                {submitting ? 'Saving…' : 'Save'}
              </Button>
            </div>
          </form>
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold">Starting the bridge</h2>
        <p className="text-xs text-muted-foreground">
          The extension does not start the bridge. Open a terminal and run:
        </p>

        <div className="flex flex-col gap-1">
          <p className="text-xs font-semibold">macOS or Linux</p>
          <pre className="bg-muted overflow-x-auto rounded-md p-2 text-xs">
            JHO_MCP_UNSAFE_HTTP=1 jho mcp --http
          </pre>
        </div>

        <div className="flex flex-col gap-1">
          <p className="text-xs font-semibold">Windows (PowerShell)</p>
          <pre className="bg-muted overflow-x-auto rounded-md p-2 text-xs">
            $env:JHO_MCP_UNSAFE_HTTP=1; jho mcp --http
          </pre>
        </div>

        <div className="flex flex-col gap-1">
          <p className="text-xs font-semibold">Windows (Command Prompt)</p>
          <pre className="bg-muted overflow-x-auto rounded-md p-2 text-xs">
            set JHO_MCP_UNSAFE_HTTP=1 {'&&'} jho mcp --http
          </pre>
        </div>

        <p className="text-xs text-muted-foreground">
          Add <code className="rounded bg-muted px-1">--port N</code> if your bridge uses another
          port, then save that address above. See the setup guide for details.
        </p>
        <a
          className="text-primary text-xs underline"
          href={SETUP_DOC_URL}
          target="_blank"
          rel="noreferrer"
        >
          Setup guide
        </a>
      </section>
    </div>
  );
}
