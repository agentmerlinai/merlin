import { createRoot } from 'react-dom/client';
import ProbePage from './page';

const outlet = document.getElementById('app');
if (!outlet) throw new Error('probe: missing #app outlet');
createRoot(outlet).render(<ProbePage />);
