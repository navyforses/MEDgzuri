const __name=x=>x;
// translate.mjs
function splitText(s) {
  const parts = [];
  while (s.length > 2100) {
    const part = s.slice(0, 2100);
    let i = part.lastIndexOf("\n");
    if (i < 1100) i = part.lastIndexOf(". ");
    if (i < 1100) i = part.lastIndexOf(" ");
    if (i < 1) return [];
    parts.push(s.slice(0, i + 1).trim());
    s = s.slice(i + 1).trim();
  }
  if (s) parts.push(s);
  return parts.length <= 12 ? parts : [];
}
__name(splitText, "splitText");

// web.mjs
var stages = ["\u10D0\u10EE\u10D0\u10DA\u10D8 \u10DB\u10DD\u10D7\u10EE\u10DD\u10D5\u10DC\u10D0", "\u10D3\u10DD\u10D9\u10E3\u10DB\u10D4\u10DC\u10E2\u10D4\u10D1\u10D8 \u10DB\u10DD\u10E1\u10D0\u10DB\u10D6\u10D0\u10D3\u10D4\u10D1\u10D4\u10DA\u10D8\u10D0", "\u10DB\u10DD\u10DB\u10EE\u10DB\u10D0\u10E0\u10D4\u10D1\u10DA\u10D8\u10E1 \u10D3\u10D0\u10E1\u10D0\u10D3\u10D0\u10E1\u10E2\u10E3\u10E0\u10D4\u10D1\u10D4\u10DA\u10D8", "\u10D2\u10D0\u10D2\u10D6\u10D0\u10D5\u10DC\u10D8\u10DA\u10D8", "\u10D3\u10D0\u10DB\u10D0\u10E2\u10D4\u10D1\u10D8\u10D7\u10D8 \u10D8\u10DC\u10E4\u10DD\u10E0\u10DB\u10D0\u10EA\u10D8\u10D0 \u10DB\u10DD\u10D7\u10EE\u10DD\u10D5\u10DC\u10D8\u10DA\u10D8\u10D0", "\u10D2\u10D0\u10D3\u10D0\u10EC\u10E7\u10D5\u10D4\u10E2\u10D8\u10DA\u10D4\u10D1\u10D0 \u10DB\u10D8\u10E6\u10D4\u10D1\u10E3\u10DA\u10D8\u10D0"];
var json = /* @__PURE__ */ __name((data, status = 200) => Response.json(data, { status, headers: {
  "cache-control": "private, no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer"
} }), "json");
var unavailable = /* @__PURE__ */ __name(() => json({ error: "\u10E1\u10D4\u10E0\u10D5\u10D8\u10E1\u10D8 \u10DB\u10D8\u10E3\u10EC\u10D5\u10D3\u10DD\u10DB\u10D4\u10DA\u10D8\u10D0" }, 503), "unavailable");
var denied = /* @__PURE__ */ __name(() => json({ error: "\u10EC\u10D5\u10D3\u10DD\u10DB\u10D0 \u10D0\u10D9\u10E0\u10EB\u10D0\u10DA\u10E3\u10DA\u10D8\u10D0" }, 403), "denied");
async function upstream(env2, path, body, token) {
  const headers = { apikey: env2.SUPABASE_PUBLISHABLE_KEY, "content-type": "application/json" };
  if (token) headers.Authorization = "Bearer " + token;
  const response = await fetch(env2.SUPABASE_URL + path, {
    method: body ? "POST" : "GET",
    headers,
    body: body ? JSON.stringify(body) : void 0,
    signal: AbortSignal.timeout(7e3),
    redirect: "manual"
  });
  if (!response.ok) return null;
  return response.json();
}
__name(upstream, "upstream");
// The authentication provider verifies the access token. Local parsing is an additional
// constraint only. Never authorize a request from locally decoded claims alone.
const isId = x => typeof x === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x) && !/^0{8}-(?:0000-){3}0{12}$/.test(x);
const live = exp => Number.isSafeInteger(exp) && Number.isSafeInteger(exp * 1000) && exp * 1000 > Date.now();
const bearer = req => req.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
const ended = () => json({error:'სესია დასრულდა.'},401);
const staffRoles = ['admin','operator'];
async function principal(env,token,signingOut=false){
  if (!env.MG_ADMIN_EMAIL || !token || token.length>8192) return null;
  const user=await upstream(env,'/auth/v1/user',null,token);
  if (!user?.email_confirmed_at || user.email!==env.MG_ADMIN_EMAIL || !isId(user.id)) return null;
  let claims;
  try {
    const parts=token.split('.');
    if (parts.length!==3 || !parts.every(p=>/^[A-Za-z0-9_-]+$/.test(p))) return null;
    const raw=parts[1].replace(/-/g,'+').replace(/_/g,'/');
    const binary=atob(raw.padEnd(Math.ceil(raw.length/4)*4,'='));
    claims=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(binary,c=>c.charCodeAt(0))));
  } catch {return null}
  if (claims?.sub!==user.id || !live(claims.exp) || !isId(claims.session_id)) return null;
  if (signingOut) return {expires_at:claims.exp};
  const rows=await upstream(env,'/rest/v1/profiles?select=id,role&id=eq.'+encodeURIComponent(user.id)+'&limit=2',null,token);
  if (!Array.isArray(rows) || rows.length!==1 || rows[0]?.id!==user.id ||
      !staffRoles.includes(rows[0]?.role) || !live(claims.exp)) return null;
  return {role:rows[0].role,expires_at:claims.exp};
}
async function signOut(env,token){
  const res=await fetch(env.SUPABASE_URL+'/auth/v1/logout?scope=local',{
    method:'POST',headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,authorization:'Bearer '+token},
    signal:AbortSignal.timeout(7000),redirect:'error'
  });
  return res.ok ? json({ok:true}) : unavailable();
}
const actions = {
  list:[], stage:['id','stage'], settings:['enabled'], add:['id'], toggle:['id','enabled'],
  fund:['id','source','checked','url','apply','title','type','criteria','disease','expires'],
  archive:['id','revision'],publish:['id','revision'],verify:['id','revision','ka'],
  translate:['id','revision','field','part']
};
const word=x=>typeof x==='string' && !!x.trim();
const identifier=x=>(word(x)&&x.length<=256)||(Number.isSafeInteger(x)&&x>0);
function command(b,role) {
  if(typeof b.action!=='string' || !Object.hasOwn(actions,b.action)) return false;
  if(role!=='admin' && !(role==='operator' && ['list','stage'].includes(b.action)))return false;
  const fields=actions[b.action];
  if(Object.keys(b).length!==fields.length+1 || !fields.every(k=>Object.hasOwn(b,k)))return false;
  if(fields.includes('id') && !identifier(b.id))return false;
  if(fields.includes('revision') && (!Number.isSafeInteger(b.revision)||b.revision<0||!word(b.id)))return false;
  if(fields.includes('enabled') && typeof b.enabled!=='boolean')return false;
  if(b.action==='stage')return Number.isInteger(b.stage)&&b.stage>=0&&b.stage<stages.length;
  if(b.action==='verify'){
    const base=['title','disease','criteria','type'];
    return b.ka && typeof b.ka==='object' && !Array.isArray(b.ka)
      && base.every(k=>word(b.ka[k]))
      && Object.keys(b.ka).every(k=>[...base,'residence','documents'].includes(k)&&word(b.ka[k])&&/[ა-ჰ]/.test(b.ka[k]));
  }
  if(b.action==='fund')return b.checked===true && typeof b.expires==='string' &&
    fields.filter(k=>!['checked','expires'].includes(k)).every(k=>word(b[k]));
  return true;
}
const take=(obj,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(obj,k)).map(k=>[k,obj[k]]));
function publicRow(row){
  // Only the original legacy RPC contract is accepted here. Never convert an
  // unverified/new-format record to a legacy published record by stripping status.
  if(!row||typeof row!=='object'||Array.isArray(row)||!word(row.id)||
    ['verification_status','approvedRevision','verifiedRevision','validUntil','kind','health','sources',
    'languageRevision','access','residents','insurance','rolling','program_id','center_status','registry_status',
    'schemaVersion','visible'].some(k=>Object.hasOwn(row,k)))return null;
  const out=take(row,['id','source_id','source_status','source_updated_at','original_url','published_at','revision','expires_at','last_checked_at','original','ka']);
  const translated=['title','type','criteria','disease','residence','documents'];
  if(out.ka)out.ka=take(out.ka,translated);
  if(out.original)out.original=take(out.original,[...translated,'apply','organization','country','centers','phase','sex','age','evidenceHash']);
  for(const [k,v] of Object.entries(out)){
    if(v===null||typeof v!=='object')continue;
    if(!['ka','original'].includes(k)||Object.values(v).some(x=>x!==null&&typeof x==='object'))return null;
  }
  return out;
}
function listForRole(result,role) {
  const requests=(result.requests??[]).map(r=>take(r,['id','record_id','email','stage']));
  const visible=role==='admin'?take(result,['settings','sources','records','queue']):{};
  return {...visible,requests,stages};
}
// Fixed enums only. This is a local runtime event, not a separate durable audit service.
function audit(action,role,status){
  const name=typeof action==='string'&&(Object.hasOwn(actions,action)||action==='logout')?action:'unknown';
  console.info(JSON.stringify({event:'mg.panel',at:new Date().toISOString(),request:crypto.randomUUID(),
    action:name,role:staffRoles.includes(role)?role:'none',status}));
}
async function checked(action,identity,execute){
  let status=503;
  try{
    const reply=await execute();
    if(identity && !live(identity.expires_at) && action==='list'){status=401;return ended()}
    status=reply.status;
    return reply;
  }finally{audit(action,identity?.role,status)}
}

async function handle(request, env2) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (/^\/grantkit(\/|$)/.test(path)) return Response.redirect(url.origin + "/?kind=fund", 302);
  if (!path.startsWith("/api/")) return env2.ASSETS ? env2.ASSETS.fetch(request) : json({}, 404);
  if (!["/api/auth", "/api/catalog"].includes(path)) return json({}, 404);
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(env2.SUPABASE_URL) || !env2.SUPABASE_PUBLISHABLE_KEY?.startsWith("sb_publishable_")) return unavailable();
  if (request.method === "GET" && path === "/api/catalog") {
    const rows = await upstream(env2, "/rest/v1/rpc/medgzuri_catalog", {});
    return Array.isArray(rows) ? json(rows.map(publicRow).filter(Boolean)) : unavailable();
  }
  if (request.method !== "POST") return json({}, 405);
  const origin = request.headers.get("Origin");
  if (env2.MG_SITE ? !["https://medgzuri.com", "https://www.medgzuri.com"].includes(origin) : origin !== url.origin) return denied();
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return json({}, 415);
  const length = Number(request.headers.get("content-length"));
  if (!length || length > 65536) return json({}, 413);
  const b = await request.json().catch(() => null);
  if (!b || typeof b !== "object" || Array.isArray(b)) return json({}, 400);
  if (path === "/api/auth") {
    const email = env2.MG_ADMIN_EMAIL;
    if (b.action==='session'||b.action==='logout'){
      if(Object.keys(b).length!==1)return denied();
      const token=bearer(request);
      const identity=await principal(env2,token,b.action==='logout');
      if(!identity)return ended();
      if(b.action==='logout')return checked('logout',identity,()=>signOut(env2,token));
      return json({user:{role:identity.role},expires_at:identity.expires_at});
    }
    if (!email || typeof b.email !== "string" || b.email.trim().toLowerCase() !== email) return denied();
    if (b.action === "send") {
      const callback = env2.MG_SITE ? "https://medgzuri.com/dashboard" : "http://127.0.0.1:39150/login";
      const sent = await upstream(env2, "/auth/v1/otp?redirect_to=" + encodeURIComponent(callback), { email, create_user: false });
      return sent ? json({ sent: true }) : unavailable();
    }
    if (env2.MG_SITE || b.action !== "verify" || typeof b.code !== "string" || b.code.length > 4096) return denied();
    let payload;
    if (/^\d{6,10}$/.test(b.code)) payload = { email, token: b.code, type: "email" };
    else {
      let link;
      try {
        link = new URL(b.code);
      } catch {
        return denied();
      }
      const hash = link.searchParams.get("token");
      if (link.origin !== env2.SUPABASE_URL || link.pathname !== "/auth/v1/verify" || !["signup", "magiclink", "email"].includes(link.searchParams.get("type")) || !hash || !/^[a-zA-Z0-9_-]{20,256}$/.test(hash)) return denied();
      payload = { token_hash: hash, type: "email" };
    }
    const session = await upstream(env2, "/auth/v1/verify", payload);
    if (session?.user?.email !== email || !session?.user?.email_confirmed_at) return denied();
    const identity=await principal(env2,session?.access_token);
    if(!identity)return denied();
    return json({access_token:session.access_token,expires_at:identity.expires_at,user:{role:identity.role}});
  }
  if (b.action === "support") {
    if (env2.MG_SUPPORT_ENABLED !== "true") return unavailable();
    if (b.consent !== true || typeof b.id !== "string" || typeof b.email !== "string" || b.email.length > 254 || Object.keys(b).some((key) => !["action", "id", "email", "consent"].includes(key))) return json({}, 400);
    const ok = await upstream(env2, "/rest/v1/rpc/medgzuri_support", { record_code: b.id, contact_email: b.email, consent: true });
    return ok === true ? json({ ok: true }) : json({}, 422);
  }
  const token=bearer(request);
  const identity=await principal(env2,token);
  return checked(b.action,identity,async()=>{
    if(!identity||!live(identity.expires_at))return ended();
    const {role}=identity;
    if(!command(b,role))return denied();
    return execute(env2,b,token,role,identity.expires_at);
  });
}
async function execute(env2,b,token,role,exp) {
  if (b.action === "publish") {
    if (role !== "admin" || typeof b.id !== "string" || !Number.isInteger(b.revision)) return denied();
    const result2 = await upstream(env2, "/rest/v1/rpc/mg_publish", { record_code: b.id, expected_revision: b.revision }, token);
    return result2?.ok ? json({ok:true}) : json({}, 422);
  }
  if (b.action === "translate") {
    if (role !== "admin" || !env2.KA || !["title", "type", "criteria", "disease"].includes(b.field)) return denied();
    const data = await upstream(env2, "/rest/v1/rpc/mg_panel", { cmd: { action: "list" } }, token);
    const record = data?.records?.find((x) => x.id === b.id && x.revision === b.revision);
    if (!record || !["ctg", "hw-cll"].includes(record.source_id) || !["Needs recheck", "Pending review"].includes(record.verification_status)) return denied();
    const source = record.original[b.field];
    if (typeof source !== "string" || source.length > 2e4) return json({}, 422);
    const chunks = splitText(source);
    if (!Number.isInteger(b.part) || !chunks[b.part]) return json({}, 422);
    if(!live(exp))return ended();
    const draft = await env2.KA.draft(chunks[b.part]);
    if(!live(exp))return ended();
    return draft ? json({ draft, parts: chunks.length }) : json({}, 422);
  }
  if (b.action === "settings" && (b.facebook || b.auto?.length)) return denied();
  if (!["list", "add", "fund", "archive", "verify", "toggle", "stage", "settings"].includes(b.action)) return denied();
  const result = await upstream(env2, "/rest/v1/rpc/mg_panel", { cmd: b }, token);
  if (!result) return json({}, 422);
  if(b.action==='list')return live(exp)?json(listForRole(result,role)):ended();
  return result.ok===false?json({},422):json({ok:true});
}
__name(handle, "handle");
var web_default = { async fetch(request, env2) {
  try {
    return await handle(request, env2);
  } catch {
    return unavailable();
  }
} };
export {
  web_default as default
};
