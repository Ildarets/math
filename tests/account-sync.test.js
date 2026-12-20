import assert from 'node:assert/strict';
import test from 'node:test';
import {createProgressSync} from '../account-sync.js';

test('cloud saves are serialized and the latest progress uses the new revision', async () => {
  let release;
  const first = new Promise(resolve => { release = resolve; });
  const calls = [], saved = [], statuses = [];
  const sync = createProgressSync({
    async write(user, progress, revision) {
      calls.push([user, progress.xp, revision]);
      return calls.length === 1 ? first : revision+1;
    }
  },'pilot',{revision:2,progress:{xp:0},pending:false},value=>saved.push(value),value=>statuses.push(value));
  const done = sync.enqueue({xp:15});
  sync.enqueue({xp:35});
  release(3);
  assert.equal(await done,true);
  assert.deepEqual(calls,[['pilot',15,2],['pilot',35,3]]);
  assert.deepEqual(saved.at(-1),{revision:4,progress:{xp:35},pending:false});
  assert.equal(statuses.at(-1),'saved');
});

test('network failures leave a pending copy and can be retried', async () => {
  let attempts = 0, saved, status;
  const sync = createProgressSync({
    async write(_user, _progress, revision) {
      if (!attempts++) throw new Error('network');
      return revision+1;
    }
  },'pilot',{revision:0,progress:{},pending:false},value=>{saved=value},value=>{status=value});
  assert.equal(await sync.enqueue({xp:30}),false);
  assert.deepEqual(saved,{revision:0,progress:{xp:30},pending:true});
  assert.equal(status,'offline');
  assert.equal(await sync.flush(),true);
  assert.equal(saved.pending,false);
});

test('a revision conflict never overwrites newer cloud progress', async () => {
  let attempts = 0, saved, status;
  const sync = createProgressSync({
    async write() {
      attempts++;
      throw Object.assign(new Error('conflict'),{code:'PROGRESS_CONFLICT'});
    }
  },'pilot',{revision:3,progress:{},pending:false},value=>{saved=value},value=>{status=value});
  assert.equal(await sync.enqueue({xp:40}),false);
  assert.equal(await sync.enqueue({xp:45}),false);
  assert.equal(attempts,1);
  assert.deepEqual(saved,{revision:3,progress:{xp:45},pending:true});
  assert.equal(status,'conflict');
});
