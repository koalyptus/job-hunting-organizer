import '../../src/app.css';
import { CampaignsPanel } from '@/src/components/CampaignsPanel';
import { useBridge } from '@/src/hooks/useBridge';

export default function App() {
  const { status, campaigns, loading, refresh } = useBridge();

  return (
    <CampaignsPanel status={status} campaigns={campaigns} loading={loading} onRefresh={refresh} />
  );
}
