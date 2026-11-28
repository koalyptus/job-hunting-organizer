import '../../src/app.css';

const DUMMY_CAMPAIGNS = ['default', 'freelance', 'contract'];

export default function App() {
  return (
    <div className="min-h-screen bg-jho-bg text-jho-text p-4">
      <h1 className="text-lg font-semibold">Campaigns</h1>
      <ul className="mt-3 list-disc pl-5">
        {DUMMY_CAMPAIGNS.map((campaign) => (
          <li key={campaign}>{campaign}</li>
        ))}
      </ul>
    </div>
  );
}
