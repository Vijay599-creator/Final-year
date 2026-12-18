'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {validateMappings, provision} = require('../scripts/provisionBisLinks');
const input = [{accountId: 1, securetrustId: '6da6a0d0-585e-4180-9bf2-cf727788f007', securetrustRole:'beneficiary'}];
test('explicit approved mappings reject invalid roles and duplicates', () => {
  assert.deepEqual(validateMappings(input), input);
  assert.throws(() => validateMappings([...input, {...input[0], accountId:2}]));
  assert.throws(() => validateMappings([{...input[0], securetrustRole:'owner'}]));
});
test('dry-run rolls back, apply inserts, conflict rolls back', async () => {
  const source = {query:async()=>[{id:input[0].securetrustId,role:'beneficiary'}]};
  let calls = [], matches = [];
  const target = {query:async sql=>{
    calls.push(sql);
    if(sql.startsWith('SELECT id, role'))return [{id:1,role:'BENEFICIARY'}];
    if(sql.startsWith('SELECT account_id'))return matches;
    return [];
  }};
  assert.deepEqual(await provision(source,target,input,false),{mode:'dry-run',created:1,existing:0});
  assert.equal(calls.at(-1),'ROLLBACK');
  assert.ok(!calls.some(s=>s.startsWith('INSERT')));
  calls=[];
  await provision(source,target,input,true);
  assert.ok(calls.some(s=>s.startsWith('INSERT')));
  assert.equal(calls.at(-1),'COMMIT');
  matches=[{account_id:2,securetrust_id:input[0].securetrustId,securetrust_role:'beneficiary'}];
  await assert.rejects(provision(source,target,input,true),/conflicting/);
  assert.equal(calls.at(-1),'ROLLBACK');
});
