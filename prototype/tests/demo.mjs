// 参考原型：在新建的临时目录载入与参考截图相同的虚构样本，生成由本机模拟服务完成，不调用模型。
// 只供对照复现，样本不得导入正式库。用法（prototype/ 下，先构建）：
//   node --import tsx tests/demo.mjs                 启动 http://127.0.0.1:5197/
//   node --import tsx tests/demo.mjs --export 文件    导出含附件的样本备份后退出
import {once} from 'node:events';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const at=process.argv.indexOf('--export');
const out=at>0?process.argv[at+1]:undefined;
if(at>0&&!out)throw Error('用法：--export 文件.json');
process.env.MUSEPOT_DEMO='1';
process.env.API_PORT=out?'0':process.env.API_PORT??'5197';
process.env.DATA_DIR=mkdtempSync(join(tmpdir(),'musepot-demo-'));
const {seedReference}=await import('./fixture.mjs');
const {server}=await import('../server/index.ts');
if(!server.listening)await once(server,'listening');
const root='http://127.0.0.1:'+server.address().port;
await seedReference(root);
if(out){
  const dump=await (await fetch(root+'/api/export.json?files=1')).json();
  writeFileSync(out,JSON.stringify(dump,null,1)+'\n');
  server.close();
  console.log('已导出样本备份',out);
}else{
  console.log('参考原型 '+root+'/ ，数据在临时目录 '+process.env.DATA_DIR+'，按 Ctrl+C 结束。');
}
