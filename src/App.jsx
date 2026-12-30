import { companies } from './data/companies';

export default function App() {
  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: '2rem' }}>
      <h1>Company Search</h1>
      <p>Setup placeholder. Loaded {companies.length} companies from companies.csv.</p>
    </main>
  );
}
