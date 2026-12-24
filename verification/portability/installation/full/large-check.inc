  const input=JSON.parse(readFileSync(process.argv[3]));
  const {key,peer}=await act(a,'inspect');
  const transfer=(f,op,extra={})=>act(f,'largeTransfer',{op,...extra});
  const first=JSON.stringify({format:"musepot-workspace-2",version:"1.0.23",source:peer,destination:key,seq:1,body:input.body});
  const restore=async(f,raw,parts)=>{
    assert.equal((await transfer(f,'restore',{raw:raw.replace('train.mp4','other.mp4')})).status,422);
    for(const [part,data] of Object.entries(parts)){
      assert.equal((await transfer(f,'stage',{raw,part,data})).status,200);
    }
    assert.equal((await transfer(f,'restore',{raw})).status,200);
    const v=await transfer(f,'verify',{raw});
    assert.equal(v.status,200);
    assert.deepEqual(v.stats,{files:7,records:80,bytes:4984785});
    assert.equal(v.sha256,createHash('sha256').update(raw).digest('hex'));
  };
  await restore(a,first,input.parts);
  const {raw,sha256}=await transfer(a,'manifest');
  assert.equal(sha256,createHash('sha256').update(raw).digest('hex'));
  assert.equal(JSON.parse(raw).body,input.body);
  const parts={};
  for(const part of Object.keys(input.parts)){
    parts[part]=(await transfer(a,'part',{part})).data;
    assert.equal(parts[part],input.parts[part]);
  }
  assert.equal((await transfer(b,'restore',{raw:first})).status,409);
  const part=Object.keys(parts)[0];
  assert.equal((await transfer(b,'stage',{raw,part,data:'bad'})).status,422);
  assert.equal((await transfer(b,'stage',{raw,part,data:parts[part]})).status,200);
  await assert.rejects(transfer(b,'restore',{raw}));
  b.db.close();b=second(path);
  assert.deepEqual((await transfer(b,'resume',{raw})).received,[part]);
  await restore(b,raw,parts);
