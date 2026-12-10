import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { split,combine } from 'shamir-secret-sharing';

test('a recovery secret reconstructs with any configured threshold subset',async()=>{
  const secret=new Uint8Array(randomBytes(32));
  const shares=await split(secret,5,3);
  assert.equal(shares.length,5);
  assert.ok(shares.every(share=>Buffer.from(share).toString('base64url').length===44));
  assert.deepEqual(await combine([shares[4],shares[1],shares[3]]),secret);
  assert.deepEqual(await combine(shares),secret);
  assert.notDeepEqual(await combine([shares[0],shares[1]]),secret);
  await assert.rejects(()=>combine([shares[1],shares[1],shares[2]]));
});
