// Isolated browser checks for the same hooks used inside the private workspace.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';

const {outputFiles}=await build({
  stdin:{contents:`import {createRoot} from 'react-dom/client';
    import {Picture,useMedia,useInterruptedMedia,retryInterruptedMedia} from './Media';
    import {Versions} from './Takes';
    import {useDraft,restorePrivateDrafts} from './drafts';
    import {bindSpace} from './transport';
    const calls=window.calls={};
    bindSpace(async(path,args)=>{
      if(args?.method==='GET'&&!path.startsWith('/api/files/'))return Response.json([]);
      const key=args?.method==='PATCH'?'save':path.split('/').pop();
      calls[key]=(calls[key]||0)+1;
      if(key==='save')throw new DOMException('lost','SaveUnconfirmed');
      if((key==='wait'&&calls[key]===1)||(key==='again'&&calls[key]<3))throw new DOMException('offline','ConnectionInterrupted');
      if(key==='denied')return new Response(null,{status:403});
      if(key==='digest')throw Error('Invalid file digest');
      if(key==='video'||key==='film'){
        if(calls[key]<=(key==='video'?1:2))throw new DOMException('offline','ConnectionInterrupted');
        return new Response(Uint8Array.from(atob(window.clip),c=>c.charCodeAt(0)),{headers:{'content-type':window.mime}});
      }
      return new Response(Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='),c=>c.charCodeAt(0)),{headers:{'content-type':'image/png'}});
    });
    await restorePrivateDrafts(location.hash||'original');
    window.ready=retryInterruptedMedia;
    function Media({id}){
      const url=useMedia('/api/files/'+id);
      return <span>{url?.startsWith('blob:')?'loaded':url}</span>;
    }
    function App(){
      const [row,edit,state]=useDraft('projects',{id:'demo',title:'stored'});
      const manual=useInterruptedMedia();
      return <><button onClick={()=>edit({title:'edited'})}>{row.title}</button><b>{state}</b>
        {manual&&<button onClick={()=>retryInterruptedMedia(true)}>Retry media</button>}
        <Picture src="/api/files/again" onError={e=>e.currentTarget.hidden=true}/>
        {['wait','wait','again','good','denied','digest'].map((id,i)=><Media key={i} id={id}/>)}</>;
    }
    const root=createRoot(document.querySelector('main'));
    window.showVideo=({clip,mime,file})=>{
      Object.assign(window,{clip,mime});
      const take={id:'take',file,poster:'art',spec:{video:true,refs:[],label:'Demo',aspect:'16:9',prompt:'Test'}};
      root.render(<Versions key={file} items={[take]} close={()=>{}} canvas/>);
    };
    root.render(<App/>);`,loader:'tsx',resolveDir:resolve('prototype/src')},
  jsx:'automatic',format:'esm',bundle:true,write:false,loader:{'.css':'empty'},inject:[resolve('prototype/install/hatch/browser-storage.mjs')]
});
for(const engine of [chromium,webkit]){
  const browser=await engine.launch();
  try{
    const page=await browser.newPage();
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(5000);
    const url='https://127.0.0.1:5188/';
    const outer='https://localhost:5173/';
    let external=0;
    const body='\uFEFF<meta charset="utf-8"><main></main><script type="module">'+outputFiles[0].text.replaceAll('</script','<\\/script')+'</script>';
    await page.route('**/*',route=>{
      if(route.request().url().startsWith('blob:'+url))return route.continue();
      if(route.request().url()===outer)return route.fulfill({contentType:'text/html',body:'<iframe name="embed" src="'+url+'"></iframe>'});
      if(route.request().url()!==url){external++;return route.abort();}
      return route.fulfill({contentType:'text/html; charset=utf-8',body});
    });
    await page.goto(url);
    await page.waitForFunction(()=>[...document.querySelectorAll('span')].filter(s=>s.textContent==='data:,').length===2);
    await page.evaluate(()=>{window.ready();window.ready();});
    await page.waitForFunction(()=>[...document.querySelectorAll('span')].filter(s=>s.textContent==='loaded').length===3);
    await page.evaluate(()=>{window.ready();window.ready();});
    assert.deepEqual(await page.evaluate(()=>window.calls),{wait:2,again:2,good:1,denied:1,digest:1});
    await page.getByText('Retry media').click();
    await page.waitForFunction(()=>document.querySelector('img')?.naturalWidth>0);
    assert.equal(await page.locator('img').isVisible(),true);
    assert.deepEqual(await page.evaluate(()=>window.calls),{wait:2,again:3,good:1,denied:1,digest:1});
    await page.evaluate(()=>history.replaceState({host:'keep'},''));
    await page.locator('button').click();
    await page.getByText('保存失败').waitFor();
    assert.equal(await page.evaluate(()=>history.state.host),'keep');
    await page.reload();
    await page.getByText('edited').waitFor();
    await page.evaluate(()=>window.dispatchEvent(new Event('online')));
    await page.waitForTimeout(800);
    assert.equal(await page.evaluate(()=>window.calls.save),undefined);
    await page.evaluate(()=>history.replaceState(history.state,'','#other'));
    await page.reload();
    await page.getByText('stored').waitFor();
    assert.equal(await page.evaluate(()=>window.calls.save),undefined);
    const mp4=engine===webkit;
    const clip=execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=blue:s=64x64:d=0.25',
      ...(mp4?['-c:v','libx264','-movflags','frag_keyframe+empty_moov','-f','mp4']:['-c:v','libvpx','-f','webm']),'pipe:1']);
    for(const file of ['video','film']){
      await page.evaluate(args=>window.showVideo(args),{file,clip:clip.toString('base64'),mime:mp4?'video/mp4':'video/webm'});
      await page.locator('.v-screen button').waitFor();
      await page.evaluate(()=>{window.ready();window.ready();});
      if(file==='film')await page.locator('.v-screen button').click();
      await page.waitForFunction(()=>document.querySelector('.v-screen video')?.videoWidth===64);
      assert.equal(await page.evaluate(file=>window.calls[file],file),file==='video'?2:3);
    }
    assert.deepEqual(errors,[]);
    const nested=await browser.newPage();
    await nested.route('**/*',async r=>{
      const dest=r.request().url();
      if(dest===outer)return r.fulfill({contentType:'text/html',body:'<iframe name="embed" src="'+url+'"></iframe>'});
      if(dest!==url){external++;return r.abort();}
      return r.fulfill({contentType:'text/html; charset=utf-8',body});
    });
    nested.setDefaultTimeout(5000);
    await nested.goto(outer);
    const frame=nested.frameLocator('iframe');
    await frame.locator('button').click();
    await frame.getByText('保存失败').waitFor();
    assert.equal(await nested.frame({name:'embed'}).evaluate(()=>JSON.stringify(window.sessionStorage).includes('edited')),false);
    await nested.reload();
    await frame.getByText('edited').waitFor();
    assert.equal(await nested.frame({name:'embed'}).evaluate(()=>window.calls.save),undefined);
    assert.equal(external,0);
    console.log(engine.name(),'shared media and video recovered automatically and manually, denied and corrupt skipped, drafts scoped, no replay');
  }finally{await browser.close();}
}
