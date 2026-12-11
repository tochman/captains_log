import { createRoot } from 'react-dom/client';
import { App } from './App';

const Placeholder = () => <p>Coming in user story 1.</p>;

createRoot(document.getElementById('root')!).render(<App screens={{ record: Placeholder, pending: Placeholder }} />);
