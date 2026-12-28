import postgres from 'postgres';
import {createHash,randomBytes} from 'node:crypto';
import {rootCertificates} from 'node:tls';
import {supabaseCA} from '../deploy/supabase-ca.mjs';
import {review} from '../cloud/worker/reviews.ts';
import {adapter} from '../deploy/database.mjs';

let db;
function database(url) {
  const client = postgres(url, {
    prepare:false, ssl:{rejectUnauthorized:true,ca:[...rootCertificates,supabaseCA]}, max:2, idle_timeout:15, connect_timeout:10,
    types:{epoch:{to:20,from:[20],serialize:String,parse:Number}}
  });
  return async (sql,args)=>{
    const rows = await client.unsafe(sql,args);
    return {rows,count:rows.count};
  };
}
const hash = value => createHash('sha256').update(value).digest('hex');
const json = (body,status=200,headers={}) => Response.json(body,{status,headers});
const fail = (detail,status) => json({detail},status);
const cookie = (value,age) => ({
  'Set-Cookie':'__Host-agentflow='+value+'; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age='+age
});

// Never include raw database errors, SQL, credentials, or user data in logs or responses.
export function failureKind(error) {
  const code = String(error?.code || '');
  const message = String(error?.message || '');
  if (/certificate|self.signed|hostname.*match/i.test(message) || /CERT|TLS/.test(code)) return 'DB_TLS';
  if (/tenant or user not found|tenant not found/i.test(message)) return 'DB_POOLER_ROLE';
  if (code === '28P01' || code === '28000' || /password authentication failed/i.test(message)) return 'DB_AUTH';
  if (code === '42501') return 'DB_PERMISSION';
  if (code === '42P01' || code === '3F000' || code === '42703') return 'DB_SCHEMA';
  if (/timeout|ECONN|ENOTFOUND|EAI_AGAIN|CONNECT_TIMEOUT/i.test(code+' '+message)) return 'DB_NETWORK';
  if (/^[0-9A-Z]{5}$/.test(code)) return 'DB_'+code;
  return 'SERVICE_ERROR';
}
async function health(query) {
  try {
    await query('SELECT 1 FROM agentflow.reviews WHERE false',[]);
    return json({status:'ok'});
  } catch(error) {
    const kind=failureKind(error);
    console.error('AgentFlow health:',kind);
    return json({status:'unavailable',code:kind},503);
  }
}
export async function handle(request, env, query, send=fetch) {
  const url = new URL(request.url);
  const path = url.pathname;
  const post = request.method === 'POST';
  const headers = request.headers;
  const mcp = path === '/mcp';
  if (path === '/api/health' && request.method === 'GET') return health(query);
  if (!mcp && !path.startsWith('/api/')) return fail('Unknown route',404);
  if (post && !mcp && (headers.get('origin') !== url.origin ||
      headers.get('content-type')?.split(';')[0] !== 'application/json'))
    return fail('Use the dashboard on this site.',403);
  const auth = (route,options,token) => send(
    new URL('/auth/v1/'+route,env.SUPABASE_URL), {
      ...options,redirect:'error',signal:AbortSignal.timeout(10000),
      headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json',
        ...(token ? {Authorization:'Bearer '+token} : {})}
    });
  let owner,email;
  if (mcp) {
    const token = /^Bearer (af_[\w-]{43})$/.exec(headers.get('authorization'))?.[1];
    if (token) {
      const result = await query('SELECT owner FROM agentflow.clients WHERE digest=$1',[hash(token)]);
      owner = result.rows[0]?.owner;
    }
    if (!owner) return fail('Provide an AgentFlow MCP token.',401);
  } else {
    const session = headers.get('cookie')?.match(/(?:^|;\s*)__Host-agentflow=([\w.-]+)/)?.[1];
    if (post && path === '/api/logout') {
      if (session) await auth('logout?scope=local',{method:'POST'},session).catch(()=>{});
      return json({},200,cookie('',0));
    }
    if (post && path === '/api/login') {
      const {email,password} = await request.json().catch(()=>null) || {};
      if (typeof email !== 'string' || typeof password !== 'string') return fail('Enter email and password.',400);
      const res = await auth('token?grant_type=password',{method:'POST',body:JSON.stringify({email,password})});
      if (!res.ok) return res.status===429 ? fail('Too many attempts. Please wait.',429)
        : fail('Check your Supabase account email and password.',401);
      const data = await res.json();
      if (!data.access_token || !data.user?.email_confirmed_at) return fail('Confirm your email first.',403);
      return json({},200,cookie(data.access_token,data.expires_in));
    }
    if (!session) return fail('Please sign in.',401);
    const res = await auth('user',{method:'GET'},session);
    if (!res.ok) return json({detail:'Session expired. Sign in again.'},401,cookie('',0));
    const user = await res.json();
    if (!user.id || !user.email || !user.email_confirmed_at) return fail('Verified email required.',403);
    owner = user.id;
    email = user.email;
    if (path === '/api/session') return json({email});
    if (post && path === '/api/client') {
      const action = (await request.json().catch(()=>null))?.action;
      if (action === 'revoke') {
        await query('DELETE FROM agentflow.clients WHERE owner=$1',[owner]);
        return json({});
      }
      if (action !== 'rotate') return fail('Unknown action',400);
      const token = 'af_'+randomBytes(32).toString('base64url');
      await query('INSERT INTO agentflow.clients(owner,digest) VALUES($1,$2) ON CONFLICT(owner) DO UPDATE SET digest=excluded.digest',[owner,hash(token)]);
      return json({token});
    }
  }
  // Never forward client-supplied identity headers, cookies or Authorization.
  const trusted = new Headers({'oai-authenticated-user-id':owner});
  if (email) trusted.set('oai-authenticated-user-email',email);
  for (const key of ['origin','content-type']) if(headers.has(key)) trusted.set(key,headers.get(key));
  return review(new Request(url,{headers:trusted,method:request.method,body:post?await request.text():undefined}),
    {DB:adapter(query),VAULT_KEY:env.VAULT_KEY,PUSH_SIGNER:env.PUSH_SIGNER,
      GOOGLE_CLIENT_ID:env.GOOGLE_CLIENT_ID,GOOGLE_CLIENT_SECRET:env.GOOGLE_CLIENT_SECRET});
}

export default {
  async fetch(request) {
    let response;
    try {
      const env = process.env;
      if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY || !env.DATABASE_URL ||
          Buffer.from(env.VAULT_KEY||'','base64').length !== 32)
        response = fail('Server setup incomplete. Check Vercel environment settings.',503);
      else response = await handle(request,env,db??=database(env.DATABASE_URL));
    } catch (error) {
      const kind=failureKind(error);
      console.error('AgentFlow request failed:',kind);
      response = json({detail:'Service unavailable. Check the database connection and setup. ('+kind+')',code:kind},503);
    }
    const headers = new Headers(response.headers);
    headers.set('Cache-Control','private, no-store');
    return new Response(response.body,{status:response.status,headers});
  }
};
