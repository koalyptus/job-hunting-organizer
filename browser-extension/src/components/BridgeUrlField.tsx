import { useState, type FormEvent } from 'react';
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
 * @param props - Component props.
 * @returns The bridge URL form.
 */
export function BridgeUrlField({ url, onSave }: BridgeUrlFieldProps) {
  const [value, setValue] = useState(url);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | undefined>();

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
          onChange={(event) => setValue(event.target.value)}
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
