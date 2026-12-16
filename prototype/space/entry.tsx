import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { revision } from '../../version.json';
import { mountProgress } from '../install/view.mjs';
import type { Encode, Invoke } from './bridge';

export function createMusePot(invoke: Invoke, encode: Encode, markup: string) {
  // Loading the workspace also migrates drafts. Defer the whole module until delivery.
  const Workspace = lazy(async () => {
    const { createWorkspace } = await import('./workspace');
    return { default: createWorkspace(invoke, encode) };
  });
  async function read() {
    const { result } = await invoke({payload:JSON.stringify({op:'installation',version:revision})});
    const { status, data } = JSON.parse(result);
    if (status !== 200 || data?.version !== revision) throw Error('Installation status unavailable');
    return data;
  }
  return function MusePotSpace() {
    const host = useRef<HTMLDivElement>(null);
    const [ready, setReady] = useState(false);
    useEffect(() => {
      if (ready) return;
      const element = host.current!;
      const root = element.shadowRoot ?? element.attachShadow({mode:'open'});
      root.innerHTML = markup;
      return mountProgress(root, read, () => setReady(true));
    }, [ready]);
    return ready ? <Suspense fallback={null}><Workspace /></Suspense> :
      <div hidden ref={host} style={{height:'100%'}} />;
  };
}
