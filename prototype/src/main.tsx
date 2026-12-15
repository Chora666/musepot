import './migrate';
import { createRoot } from 'react-dom/client';
import './styles.css';
import './studio.css';
import './musepot.css';
import { Startup } from './Startup';
import { MusePotProvider } from './MusePot';

createRoot(document.getElementById('root')!).render(
  <MusePotProvider>
    <Startup />
  </MusePotProvider>,
);
