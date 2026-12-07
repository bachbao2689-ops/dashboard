import test from 'node:test';
import assert from 'node:assert/strict';
import {createBackendFetch,withDeadline,authFailureMessage,BACKEND_BUSY_MESSAGE,SESSION_EXPIRED_MESSAGE,isInvalidAuthSession} from '../src/lib/backendRequest.ts';

test('failed backend enters a cooldown without repeating requests or writes',async()=>{
 let calls=0,now=100;
 const request=createBackendFetch(async()=>{calls++;return new Response('{}',{status:calls===1?503:200});},{now:()=>now,retryMs:500});
 assert.equal((await request('https://backend.invalid/rest/v1/tasks',{method:'POST',body:'{}'})).status,503);
 await assert.rejects(request('https://backend.invalid/rest/v1/tasks',{method:'POST',body:'{}'}),/Máy chủ/);assert.equal(calls,1);
 assert.equal((await request('https://backend.invalid/rest/v1/tasks')).status,200);
 assert.equal((await request('https://backend.invalid/rest/v1/users')).status,200);
 now=601;assert.equal((await request('https://backend.invalid/rest/v1/tasks',{method:'POST',body:'{}'})).status,200);assert.equal(calls,4);
});
test('a stalled request is physically aborted and cannot occupy a connection forever',async()=>{
 let aborted=false;
 const request=createBackendFetch(async(_input,init)=>new Promise((_,reject)=>init.signal.addEventListener('abort',()=>{aborted=true;reject(init.signal.reason);})),{timeoutMs:5});
 await assert.rejects(request('https://backend.invalid/rest/v1/users'),/Máy chủ/);assert.equal(aborted,true);
});
test('navigation cancellation does not mark a healthy backend as unavailable',async()=>{
 const abort=new AbortController();abort.abort();let calls=0;
 const request=createBackendFetch(async(_input,init)=>{calls++;if(init.signal.aborted)throw new DOMException('Aborted','AbortError');return new Response('{}');});
 await assert.rejects(request('https://backend.invalid/rest/v1/tasks',{signal:abort.signal}));
 assert.equal((await request('https://backend.invalid/rest/v1/tasks')).status,200);assert.equal(calls,2);
});
test('auth waits are bounded; infrastructure errors differ from invalid credentials',async()=>{
 await assert.rejects(withDeadline(new Promise(()=>{}),5),/Máy chủ/);
 assert.equal(authFailureMessage({status:504,message:'context deadline exceeded'}),BACKEND_BUSY_MESSAGE);
 assert.equal(authFailureMessage({code:'invalid_credentials'}),'Email hoặc mật khẩu không đúng.');
});

test('Chat overload in the LAN proxy leaves profile and preview recovery available', async () => {
  let calls = 0, now = 100;
  const request = createBackendFetch(async (url) => {
    calls++;
    return new Response('{}', { status: String(url).endsWith('/chat_dm_latest') ? 504 : 200 });
  }, { now: () => now });
  const rest = 'http://dashboard.lan/_local-supabase/rest/v1/';
  const send = { method: 'POST' };
  assert.equal((await request(rest + 'rpc/chat_dm_latest', send)).status, 504);
  await assert.rejects(request(rest + 'rpc/chat_dm_latest', send), /Máy chủ/);
  assert.equal((await request(rest + 'rpc/admin_preview_status', send)).status, 200);
  assert.equal((await request(rest + 'users')).status, 200);
  now += 3000;
  assert.equal((await request(rest + 'rpc/chat_dm_latest', send)).status, 504);
  assert.equal(calls, 4);
});

test('server rate limit is honored and explicit recovery discards stale cooldown responses', async () => {
  let finish;
  const delayed = new Promise(resolve => { finish = resolve; });
  let calls = 0, now = 100;
  const request = createBackendFetch(async () => {
    calls++;
    return calls === 1 ? delayed : (calls === 2
      ? new Response('{}', { status: 429, headers: { 'Retry-After': '8' } })
      : new Response('{}'));
  }, { now: () => now });
  const users = 'https://backend.invalid/rest/v1/users';
  const previous = request(users);
  request.resetCooldown(['auth','data']);
  finish(new Response('{}', { status: 503 }));
  await previous;
  assert.equal((await request(users)).status, 429);
  now += 4000;
  await assert.rejects(request(users), /Máy chủ/);
  now += 4000;
  assert.equal((await request(users)).status, 200);
  assert.equal(calls, 3);
});

test('expired server sessions are distinguished from ordinary RLS denials', () => {
  const rejected = { code: '42501', message: 'A real signed-in session is required' };
  assert.equal(isInvalidAuthSession(rejected), true);
  assert.equal(authFailureMessage(rejected), SESSION_EXPIRED_MESSAGE);
  assert.equal(isInvalidAuthSession({ code: '42501', message: 'permission denied' }), false);
  assert.equal(isInvalidAuthSession({ code: 'refresh_token_not_found' }), true);
});
