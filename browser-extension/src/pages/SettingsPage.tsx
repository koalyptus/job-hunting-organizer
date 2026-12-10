import { SettingsPanel } from '@/src/components/SettingsPanel';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/src/components/ui/tabs';
import { useBridgeSettings } from '@/src/hooks/useBridgeSettings';

/**
 * Options page content: settings grouped into tabs, currently the bridge.
 * The tab bar uses the Radix Tabs primitive (components/ui/tabs), not a
 * hand-rolled implementation.
 *
 * @returns The settings page.
 */
export function SettingsPage() {
  const { url, reachable, saveUrl, refresh } = useBridgeSettings();

  return (
    <Tabs defaultValue="bridge" className="flex flex-col gap-4 p-4 text-sm">
      <h1 className="text-lg font-semibold">Settings</h1>

      <TabsList>
        <TabsTrigger value="bridge">Bridge</TabsTrigger>
      </TabsList>

      <TabsContent value="bridge">
        <SettingsPanel url={url} reachable={reachable} onSave={saveUrl} onRefresh={refresh} />
      </TabsContent>
    </Tabs>
  );
}
