// Server-only adapter for URL queries emitted by the embedded bridge.
export class URLSearchParams {
  constructor(input=''){
    const decode=value=>decodeURIComponent(value.replace(/\+/g,' '));
    this.pairs=input.split('&').filter(Boolean).map(pair=>{
      const i=pair.indexOf('=');
      return i<0?[decode(pair),'']:[decode(pair.slice(0,i)),decode(pair.slice(i+1))];
    });
  }
  has(k){return this.pairs.some(([key])=>key===k);}
  get(k){return this.pairs.find(([key])=>key===k)?.[1]??null;}
  [Symbol.iterator](){return this.pairs[Symbol.iterator]();}
}
export {atob,'crypto.randomUUID'} from '../business/runtime.mjs';
