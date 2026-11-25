import {test} from 'node:test';
import assert from 'node:assert/strict';
import {statusOf,decide,gate} from '../cli/lib/review.mjs';

const shots=[{id:'a'},{id:'b'}];
const hashes={a:'h1',b:'h2'};
const by='test-reviewer';

test('a shot with no decision is pending', () => {
  assert.equal(statusOf({shots:{}},'a','stills','h1').status,'pending');
});
test('an approval goes stale when the shot changes', () => {
  const r=decide({shots:{}},{shot:'a',stage:'stills',decision:'approved',by,hash:'h1'});
  assert.equal(statusOf(r,'a','stills','h1').status,'approved');
  const s=statusOf(r,'a','stills','h1-edited');
  assert.equal(s.status,'stale');assert.equal(s.was,'approved');
});
test('preview is blocked until every shot has approved stills', () => {
  let r={shots:{}};
  assert.deepEqual(gate(r,hashes,shots,'preview').blocking.map(b=>b.id),['a','b']);
  r=decide(r,{shot:'a',stage:'stills',decision:'approved',by,hash:'h1'});
  r=decide(r,{shot:'b',stage:'stills',decision:'changes',notes:'too dark',by,hash:'h2'});
  const g=gate(r,hashes,shots,'preview');
  assert.equal(g.ok,false);assert.deepEqual(g.blocking,[{id:'b',status:'changes'}]);
  r=decide(r,{shot:'b',stage:'stills',decision:'approved',by,hash:'h2'});
  assert.equal(gate(r,hashes,shots,'preview').ok,true);
});
test('final needs approved previews, and a stale preview blocks it', () => {
  let r={shots:{}};
  for(const s of shots){r=decide(r,{shot:s.id,stage:'stills',decision:'approved',by,hash:hashes[s.id]});r=decide(r,{shot:s.id,stage:'preview',decision:'approved',by,hash:hashes[s.id]});}
  assert.equal(gate(r,hashes,shots,'final').ok,true);
  assert.equal(gate(r,{...hashes,b:'h2-edited'},shots,'final').ok,false);
});
test('a new stills decision on a changed shot clears its old preview decision', () => {
  let r=decide({shots:{}},{shot:'a',stage:'preview',decision:'approved',by,hash:'h1'});
  r=decide(r,{shot:'a',stage:'stills',decision:'approved',by,hash:'h1b'});
  assert.equal(r.shots.a.preview,undefined);
});
test('decisions are validated', () => {
  assert.throws(()=>decide({shots:{}},{shot:'a',stage:'final',decision:'approved',by,hash:'h'}));
  assert.throws(()=>decide({shots:{}},{shot:'a',stage:'stills',decision:'maybe',by,hash:'h'}));
});
