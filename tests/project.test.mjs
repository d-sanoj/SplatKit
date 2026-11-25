import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validate,shotHashes,stillTimes,stable} from '../cli/lib/project.mjs';

const base=()=>({
  meta:{duration:6,fps:30},
  cast:{ada:{build:{},pose:[[0,'stand']],look:[[0,'bo']]},bo:{build:{}}},
  shots:[{id:'one',from:0,to:3,camera:{pos:[0,1,5],look:'ada'}},{id:'two',from:3,to:6,camera:{follow:'bo'}}],
  captions:[{from:0.5,to:2,text:'hello'}],
  events:[{type:'dust',t:4,at:[0,0]}]
});
const p={dir:'/tmp/none'};

test('a valid scene has no errors', () => assert.deepEqual(validate(base(),null),[]));
test('validation explains common mistakes', () => {
  const d=base();d.shots[1].from=3.5;d.cast.ada.pose.push([1,'moonwalk']);d.cast.ada.look=[[0,'nobody']];d.events.push({type:'explode',t:1});
  const e=validate(d,null).join('\n');
  assert.match(e,/starts at 3.5s but the previous shot ends at 3s/);
  assert.match(e,/unknown pose "moonwalk"/);
  assert.match(e,/"nobody" is not a cast member/);
  assert.match(e,/unknown type "explode"/);
});
test('shots must cover the whole duration', () => {
  const d=base();d.meta.duration=8;assert.match(validate(d,null).join(),/shots end at 6s but meta.duration is 8s/);
});
test('hashes are stable across runs and key order', () => {
  assert.deepEqual(shotHashes(base(),p),shotHashes(base(),p));
  assert.equal(stable({b:1,a:[2,{d:3,c:4}]}),stable({a:[2,{c:4,d:3}],b:1}));
});
test('a caption change only affects the shots it overlaps', () => {
  const a=shotHashes(base(),p);const d=base();d.captions[0].text='hi there';const b=shotHashes(d,p);
  assert.notEqual(a.one,b.one);assert.equal(a.two,b.two);
});
test('an effect only affects shots from its start time on', () => {
  const a=shotHashes(base(),p);const d=base();d.events[0].count=99;const b=shotHashes(d,p);
  assert.equal(a.one,b.one);assert.notEqual(a.two,b.two);
});
test('a cast change affects every shot', () => {
  const a=shotHashes(base(),p);const d=base();d.cast.bo.build.height=0.8;const b=shotHashes(d,p);
  assert.notEqual(a.one,b.one);assert.notEqual(a.two,b.two);
});
test('default still times sit inside the shot', () => {
  for(const t of stillTimes({from:2,to:5}))assert.ok(t>2&&t<5);
  assert.deepEqual(stillTimes({from:0,to:4,stills:[1,2]}),[1,2]);
});
