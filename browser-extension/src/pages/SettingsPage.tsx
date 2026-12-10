import { SettingsPanel } from '@/src/components/SettingsPanel';
import { useBridgeSettings } from '@/src/hooks/useBridgeSettings';

/**
 * Options page content: bridge settings wired to the bridge.
 *
 * @returns The settings page.
 */
export function SettingsPage() {
  const { url, reachable, saveUrl } = useBridgeSettings();

  return <SettingsPanel url={url} reachable={reachable} onSave={saveUrl} />;
}
