import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/src/components/ui/button';

/** Props for {@link BridgeUrlField}. */
export interface BridgeUrlFieldProps {
  /** The currently configured bridge URL. */
  url: string;
  /** Persist the edited URL and refresh the popup state. */
  onSave: (url: string) => Promise<void>;
}

/**
 * Editable MCP bridge endpoint.
 *
 * The extension's `host_permissions` cover every loopback port (match patterns
 * match all ports unless one is given), so the bridge can move with
 * `jho mcp --http --port N` — but the popup still has to know the new URL.
 *
 * The field follows the configured URL — `useBridge` starts with an empty one
 * and fills it asynchronously — without overwriting text the user is editing.
 *
 * @param props - Component props.
 * @returns The bridge URL form.
 */
export function BridgeUrlField({ url, onSave }: BridgeUrlFieldProps) {
  const [value, setValue] = useState(url);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | undefined>();

  // Follow the configured URL, but only while the user is not editing: the
  // status reply is async and a setting change must not yank the text out
  // from under them.
  useEffect(() => {
    if (!dirty) setValue(url);
  }, [url, dirty]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();

    const next = value.trim();
    if (next === '') {
      setError('Enter the bridge URL.');
      return;
    }

    setSaving(true);

    try {
      await onSave(next);
      setValue(next);
      setDirty(false);
      setError(undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the bridge URL.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="flex flex-col gap-2" onSubmit={handleSubmit}>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        MCP bridge URL
        <input
          className="border-input h-9 rounded-md border bg-transparent px-2 text-sm"
          value={value}
          onChange={(event) => {
            setDirty(true);
            setValue(event.target.value);
          }}
          placeholder="http://127.0.0.1:7331/mcp"
          disabled={saving}
        />
      </label>
      {error !== undefined ? <p className="text-xs text-destructive">{error}</p> : null}
      <Button type="submit" size="sm" disabled={saving}>
        {saving ? 'Saving…' : 'Save'}
      </Button>
    </form>
  );
}
