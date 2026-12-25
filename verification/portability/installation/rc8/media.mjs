// Developer-only browser exercise. Supply a synthetic, silent video fixture.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

export async function importMedia(page,narrow,snap,clip){
  const button=(cn,en)=>page.getByRole('button',{name:narrow?en:cn,exact:true});
  const more=button('更多工具','More tools');
  if(await more.isVisible()){
    await more.click();
    await page.getByText(narrow?'Project shots':'项目分镜',{exact:true}).click();
  }else await button('项目分镜','Project shots').click();
  await button('加一镜','Add shot').click();
  assert.equal(await page.locator('.v-shot .v-duration input').inputValue(),'4');
  await button('手动交接','Manual handoff').click();
  const dialog=page.getByRole('dialog');
  const mode=dialog.getByLabel(narrow?'Handoff type':'交接类型');
  if(await mode.inputValue()!=='video')await mode.selectOption('video');
  const seconds=dialog.locator('.video-duration input');
  assert.equal(await seconds.inputValue(),'4');
  await seconds.fill('30');
  await dialog.getByLabel(narrow?'Prompt for this run':'本次提示词').fill('RC8');
  await dialog.getByLabel(narrow?'Choose result file':'选择导回文件').setInputFiles(clip);
  const save=button('保存为候选','Save candidate');
  const preview=dialog.locator('video');
  await preview.waitFor();
  if(narrow)await preview.evaluate(v=>v.play()).catch(err=>console.log(err.message));
  try {
    await save.click({trial:true,timeout:15000});
    await save.evaluate(el=>{el.click();el.click();});
  }
  catch(e){
    await snap('preview-failed');
    console.log(await dialog.innerText(),await preview.evaluate(v=>[v.readyState,v.error?.message,v.networkState]));
    throw e;
  }
  await dialog.waitFor({state:'hidden',timeout:60000});
  await page.locator('.v-shot .v-thumb').waitFor();
}

export async function verifyDownload(page,narrow,snap,clip){
  await page.locator('.resume-banner').click();
  await page.locator('.v-shot .v-thumb').click();
  const dialog=page.getByRole('dialog');
  const player=dialog.locator('video').first();
  await player.waitFor({state:'attached'});
  await player.evaluate(async video=>{
    const until=Date.now()+30000;
    while(!video.error&&video.readyState<1&&Date.now()<until)
      await new Promise(resolve=>setTimeout(resolve,100));
    if(video.error||!Number.isFinite(video.duration)||video.duration<=0)throw Error('Missing video metadata');
    await video.play();
    const start=video.currentTime;
    while(video.currentTime===start&&Date.now()<until)
      await new Promise(resolve=>setTimeout(resolve,100));
    video.pause();
    if(video.currentTime===start)throw Error('Playback stalled');
  });
  await dialog.getByRole('button',{name:/^(下载…|Download…|保存|Save)$/}).click();
  const panel=page.locator('.space-save');
  await panel.waitFor({timeout:30000});
  await snap('private-video');
  const downloading=page.waitForEvent('download');
  await panel.getByRole('button',{name:narrow?'Download':'下载',exact:true}).click();
  const download=await downloading;
  assert.match(download.suggestedFilename(),/\.(webm|mp4)$/i);
  const actual=readFileSync(await download.path());
  assert.deepEqual(actual,readFileSync(clip));
  console.log({narrow,bytes:actual.length,identical:true});
  await page.keyboard.press('Escape');
}
