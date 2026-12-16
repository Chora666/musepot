import '../src/migrate';
import '../src/styles.css';
import '../src/studio.css';
import '../src/musepot.css';
import './space.css';
import { saveFrom } from '../src/download';
import { Startup } from '../src/Startup';
import { MusePotProvider } from '../src/MusePot';
import { bindSpace } from '../src/transport';
import { createTransport, type Encode, type Invoke } from './bridge';

// The host imports this factory once, outside React's render cycle.
export function createWorkspace(invoke: Invoke, encode: Encode) {
  bindSpace(createTransport(invoke, encode));
  // Existing attachment links are also used inside dialogs rendered via portals.
  document.addEventListener('click', event => {
    const link=event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[download]');
    if (!link || event.defaultPrevented) return;
    const url=link.getAttribute('href');
    if (!url?.startsWith('/api/files/')) return;
    event.preventDefault();
    saveFrom(url,link.download || '',null);
  });
  return function MusePotSpace() {
    return <div id="mp-space"><MusePotProvider><Startup /></MusePotProvider></div>;
  };
}
