import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { styles, validDirection, resolveDirection } from '../shared/direction.ts';
import { genres, detectGenre } from '../shared/genres.ts';

function verify(rows, keys) {
  assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
  for(const key of keys)for(const lang of [0,1]){
    assert.equal(new Set(rows.map(r=>r[key][lang])).size,rows.length);
    for(const row of rows){
      const value=row[key][lang];
      assert.ok(value.trim());
      assert.equal(/\p{Script=Han}/u.test(value),lang===0,value);
    }
  }
}

test('FD1 bilingual subjects and specific matches',()=>{
  assert.equal(genres.length,28);
  verify(genres,['name','story','visual','beat']);
  for(const genre of genres)for(const name of genre.name)assert.equal(detectGenre(name)?.id,genre.id,name);
  assert.equal(detectGenre('雨停了。'),undefined);
});


test('FD2 all combinations, stage boundaries and overrides',()=>{
  assert.equal(styles.length,13);
  verify(styles,['name','staging','camera','sound']);
  for(const g of genres){
    assert.ok(styles.find(s=>s.id===g.style));
    for(const s of styles)for(const [i,lang] of ['zh','en'].entries()){
      const prefs={genre:g.id,style:s.id};
      assert.ok(validDirection(prefs));
      const script=resolveDirection(prefs,'爱情 手持纪实',lang,'script');
      assert.equal(script.story,g.story[i]);
      assert.equal(script.staging,s.staging[i]);
      assert.ok(!script.camera);
      const shot=resolveDirection(prefs,'',lang,'shots');
      assert.equal(shot.visual,g.visual[i]);
      assert.equal(shot.camera,s.camera[i]);
      assert.equal(shot.sound,s.sound[i]);
      assert.ok(!shot.story&&!shot.staging);
      assert.equal(resolveDirection({},s.name[i],lang,'shot_prompt').style,s.id);
    }
  }
  for(const bad of [{style:'constructor'},{genre:'bad'},{prompt:'free'},[],null])assert.ok(!validDirection(bad));
  assert.equal(resolveDirection({},'雨停了','zh','shots'),undefined);
  assert.equal(resolveDirection({},'悬疑','zh','shots').style,'suspense');
  assert.equal(resolveDirection({},'悬疑','zh','shots','CT-006').style,'longtake');
});

test('FD14 documentary aliases, CT-012 and saved choices share the same genre',()=>{
  const template=JSON.parse(readFileSync(new URL('../templates/content/documentary.json',import.meta.url),'utf8'));
  assert.equal(template.id,'CT-012');
  for(const lang of ['zh','en']){
    const preset=resolveDirection({},'',lang,'script',template.id);
    assert.equal(preset.subject,template.title[lang]);
    assert.equal(preset.genre,'documentary');
    assert.equal(preset.style,'handheld');
    for(const text of ['纪录片','伪纪录片','Documentary','Mockumentary']){
      assert.deepEqual(resolveDirection({},text,lang,'script'),preset);
    }
    const old=resolveDirection({genre:'documentary',style:'mock'},'',lang,'shots');
    assert.equal(old.subject,preset.subject);
    assert.equal(old.method,lang==='zh'?'访谈反差':'Interview contrast');
    assert.equal(old.style,'mock');
  }
});

test('FD9 subject and direction index matches the shipped rules',()=>{
  const index=readFileSync(new URL('../templates/direction.md',import.meta.url),'utf8').split('\n');
  const expected=[
    ...genres.map(g=>[g.id,g.name[0],styles.find(s=>s.id===g.style).name[0],g.visual[0]]),
    ...styles.map(s=>[s.id,s.name[0],s.camera[0],s.sound[0]])
  ];
  assert.deepEqual(index.filter(line=>/^\| [a-z]+ \| /.test(line)),expected.map(row=>'| '+row.join(' | ')+' |'));
});
