import './migrate';
import { createRoot } from 'react-dom/client';
import './styles.css';
import './studio.css';
import './musepot.css';
import { App } from './App';
import { MusePotProvider } from './MusePot';

createRoot(document.getElementById('root')!).render(
  <MusePotProvider>
    <App />
  </MusePotProvider>,
);
