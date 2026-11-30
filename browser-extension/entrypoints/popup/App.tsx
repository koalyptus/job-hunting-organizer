import '../../src/app.css';
import { useBridge } from '@/src/hooks/useBridge';

export default function App() {
  const { status, campaigns, loading, refresh } = useBridge();

  return (
    <div className="min-h-screen bg-jho-bg text-jho-text p-4">
      <h1 className="text-lg font-semibold">Campaigns</h1>
      <p>{status.ok ? 'Bridge connected' : 'Bridge unreachable'}</p>
      <p>Bridge URL: {status.url}</p>
      {status.error === undefined ? null : (
        <p role="alert" className="text-red-700">
          {status.error}
        </p>
      )}
      {loading ? <p>Loading…</p> : null}
      {status.ok && campaigns.length > 0 ? (
        <ul className="mt-3 list-disc pl-5">
          {campaigns.map((campaign) => (
            <li key={campaign.name}>{campaign.name}</li>
          ))}
        </ul>
      ) : null}
      {status.ok && !loading && campaigns.length === 0 ? (
        <p>No campaigns returned by the bridge.</p>
      ) : null}
      <button type="button" className="mt-3" onClick={() => void refresh()} disabled={loading}>
        Refresh
      </button>
    </div>
  );
}
