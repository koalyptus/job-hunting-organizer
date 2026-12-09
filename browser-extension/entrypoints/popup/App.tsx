import '../../src/app.css';
import { BridgeUrlField } from '@/src/components/BridgeUrlField';
import { CampaignsPanel } from '@/src/components/CampaignsPanel';
import { useBridge } from '@/src/hooks/useBridge';

export default function App() {
  const { status, campaigns, campaignsError, loading, refresh, saveBridgeUrl } = useBridge();

  return (
    <div className="flex min-h-screen flex-col gap-4 bg-background p-4 text-foreground">
      <CampaignsPanel
        status={status}
        campaigns={campaigns}
        campaignsError={campaignsError}
        loading={loading}
        onRefresh={refresh}
      />
      <BridgeUrlField url={status.url} onSave={saveBridgeUrl} />
    </div>
  );
}
