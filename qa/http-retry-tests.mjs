import assert from 'node:assert/strict';
import {fetchJsonWithRetry} from '../pipeline/http-retry.mjs';
const ok = {ok: true, json: async () => ({value: 1})};
for (const mode of ['success','recover','exhaust','http','invalid-json']) {
  let calls=0, waits=0;
  const fetchImpl=async (_url, options)=>{
    calls++; assert.ok(options.signal);
    if (mode==='exhaust' || (mode==='recover' && calls===1)) throw new TypeError('connection failed');
    if (mode==='http') return {ok:false,status:429};
    if (mode==='invalid-json') return {ok:true,json:async()=>{throw new SyntaxError('bad json');}};
    return ok;
  };
  const work=fetchJsonWithRetry('https://example.invalid','test',{fetchImpl,sleep:async ms=>{assert.equal(ms,2000);waits++;}});
  if (['exhaust','http','invalid-json'].includes(mode)) await assert.rejects(work);
  else assert.deepEqual(await work,{value:1});
  assert.equal(calls,['recover','exhaust'].includes(mode)?2:1);
  assert.equal(waits,['recover','exhaust'].includes(mode)?1:0);
}
console.log('PASS: success once, transport recovery, bounded exhaustion, no HTTP/parse retry');

// Diagnostics must never log source URLs, query values, exception messages or unknown fields.
{
  const logs = [];
  const original = console.error;
  console.error = (...parts) => logs.push(parts.join(' '));
  try {
    const error = new TypeError('PRIVATE_ERROR_PAYLOAD');
    error.cause = {code: 'UND_ERR_CONNECT_TIMEOUT', message: 'PRIVATE_CAUSE_PAYLOAD'};
    await assert.rejects(fetchJsonWithRetry('https://private.invalid/?token=PRIVATE_URL', 'forecast', {
      fetchImpl: async () => {throw error;}, sleep: async () => {}
    }));
    const diagnostic = logs.filter(x => x.startsWith('transport '));
    assert.equal(diagnostic.length, 2);
    assert.match(diagnostic[0], /^transport source=forecast attempt=1 elapsed_ms=\d+ error=TypeError cause=UND_ERR_CONNECT_TIMEOUT$/);
    assert.match(diagnostic[1], /attempt=2/);
    assert.ok(!logs.join(' ').includes('PRIVATE'));
    logs.length = 0;
    const unknown = new TypeError('PRIVATE');
    unknown.name = 'PRIVATE_NAME'; unknown.cause = {code: 'PRIVATE_CODE'};
    await assert.rejects(fetchJsonWithRetry('https://private.invalid', 'PRIVATE_LABEL', {
      fetchImpl: async () => {throw unknown;}, sleep: async () => {}
    }));
    assert.deepEqual(logs.length, 1);
    assert.match(logs[0], /^transport source=unknown attempt=1 elapsed_ms=\d+ error=unknown cause=unknown$/);
    assert.ok(!logs.join(' ').includes('PRIVATE'));
  } finally {console.error = original;}
}
console.log('PASS: safe enum-only transport diagnostics, both attempts, unknown-field redaction');
