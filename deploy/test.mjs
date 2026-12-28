import assert from 'node:assert/strict';
import {handle, failureKind} from '../api/index.mjs';
import {fixture} from './fixture.mjs';
import {randomBytes,X509Certificate} from 'node:crypto';
import {supabaseCA} from './supabase-ca.mjs';
const certificate = new X509Certificate(supabaseCA);
assert.equal(certificate.ca,true);
assert.match(certificate.subject,/Supabase Root 2021 CA/);
assert.ok(certificate.verify(certificate.publicKey));
const {query} = await fixture();
const origin = 'https://agent.test';
const env = {SUPABASE_URL:'https://test.supabase.co',SUPABASE_PUBLISHABLE_KEY:'public', VAULT_KEY:randomBytes(32).toString('base64')};
const user = {id:'owner',email:'owner@example.test',email_confirmed_at:'yes'};
const auth = async (url,options)=>{
  if (url.pathname.endsWith('/token')) return Response.json({user,access_token:'good',expires_in:3600});
  if(options.headers.Authorization !== 'Bearer good') return new Response(null,{status:401});
  return Response.json(user);
};
const call = (path,data,headers={})=>handle(new Request(origin+path,{
  method:data?'POST':'GET',body:JSON.stringify(data),
  headers:{origin,'content-type':'application/json','oai-authenticated-user-id':'victim',...headers}
}),env,query,auth);
assert.equal((await call('/api/state')).status,401);
assert.deepEqual(await (await call('/api/health')).json(),{status:'ok'});
assert.equal(failureKind({message:'Tenant or user not found'}),'DB_POOLER_ROLE');
assert.equal(failureKind({code:'28P01',message:'do not disclose secret'}),'DB_AUTH');
assert.equal(failureKind({code:'42501'}),'DB_PERMISSION');
const unhealthy=await handle(new Request(origin+'/api/health'),env,async()=>{throw Object.assign(new Error('secret connection URL'),{code:'28P01'})},auth);
assert.deepEqual(await unhealthy.json(),{status:'unavailable',code:'DB_AUTH'});

assert.equal((await call('/api/session',undefined,{cookie:'__Host-agentflow=bad'})).status,401);
const login = await call('/api/login',{email:user.email,password:'test'});
const cookie = login.headers.get('set-cookie');
assert.match(cookie,/HttpOnly; SameSite=Lax; Secure/);
const session = {cookie:cookie.split(';')[0]};
assert.equal((await call('/api/client',{action:'rotate'},{...session,origin:'https://evil.test'})).status,403);
const rotate = async ()=>({authorization:'Bearer '+(await (await call('/api/client',{action:'rotate'},session)).json()).token});
const old = await rotate(), agent = await rotate();
const rpc = {jsonrpc:'2.0',id:1,method:'tools/list'};
assert.equal((await call('/mcp',rpc,session)).status,401);
assert.equal((await call('/mcp',rpc,old)).status,401);
assert.equal((await call('/api/state',undefined,agent)).status,401);
assert.equal((await (await call('/mcp',rpc,agent)).json()).result.tools.length,5);
await call('/mcp',{...rpc,method:'tools/call',params:{name:'propose_email',arguments:{
 recipient:'test@example.org',subject:'Subject',body:'Test',request_key:'abc'
}}},agent);
const state = await (await call('/api/state',undefined,session)).json();
assert.equal(state.requests[0].status,'pending');
assert.equal((await query('SELECT owner FROM agentflow.reviews',[])).rows[0].owner,user.id);
await call('/api/client',{action:'revoke'},session);
assert.equal((await call('/mcp',rpc,agent)).status,401);
console.log('Session validation, spoofing protection, MCP isolation, proposal and revocation passed');
