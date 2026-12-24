import Installation from './App';
import {connect,bytesToBase64} from './port.mjs';
export function createApp(api){
  connect(api);
  return Installation;
}
// The isolated build mounts this same workspace with its own restricted RPC.
export function openWorkspace(invoke){
  return import('./musepot/space/workspace').then(m=>({default:m.createWorkspace(invoke,bytesToBase64)}));
}
export {createTransport} from './musepot/space/bridge';
export {bytesToBase64};
