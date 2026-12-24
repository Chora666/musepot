// Isolate drafts, preferences and legacy migration from other tabs on a shared origin.
function memory(){
  const data=new Map();
  return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k),
    clear:()=>data.clear(),key:i=>[...data.keys()][i]??null,get length(){return data.size;}};
}
export const localStorage=memory(),sessionStorage=memory();
export const indexedDB={databases:async()=>[],open(){throw Error('Recording disabled in lab');}};
