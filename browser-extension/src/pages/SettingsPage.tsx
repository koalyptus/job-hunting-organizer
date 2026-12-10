import { useState } from 'react';
import type { ReactNode } from 'react';
import { SettingsPanel } from '@/src/components/SettingsPanel';
import { useBridgeSettings } from '@/src/hooks/useBridgeSettings';

/** Sections of the settings page; add entries here as more settings land. */
const TABS = [{ id: 'bridge', label: 'Bridge' }] as const;

/**
 * Options page content: settings grouped into tabs, currently the bridge.
 *
 * @returns The settings page.
 */
export function SettingsPage() {
  const { url, reachable, saveUrl, refresh } = useBridgeSettings();
  const [tab, setTab] = useState<string>('bridge');

  const panels: Record<string, ReactNode> = {
    bridge: <SettingsPanel url={url} reachable={reachable} onSave={saveUrl} onRefresh={refresh} />,
  };

  return (
    <div className="flex flex-col gap-4 p-4 text-sm">
      <h1 className="text-lg font-semibold">Settings</h1>

      <div role="tablist" aria-label="Settings sections" className="flex gap-1">
        {TABS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            role="tab"
            aria-selected={tab === entry.id}
            onClick={() => setTab(entry.id)}
            className="rounded-md px-2 py-1 text-xs font-medium"
          >
            {entry.label}
          </button>
        ))}
      </div>

      {panels[tab]}
    </div>
  );
}
