import {createHash,randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync,existsSync,renameSync} from 'node:fs';
import {join} from 'node:path';
import {createRemoteJWKSet,jwtVerify} from 'jose';
import OpenAI from 'openai';
import {ensure,secret} from './shared.mjs';

const issuer='https://auth.openai.com', resource='https://api.openai.com/v1';
const planScope='chatgpt.tokens.use.direct';
export function chatGPT(dir,callback){
  const file=join(dir,'registration.json');
  const profile=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{host:randomUUID()};
  function save(){writeFileSync(file+'.tmp',JSON.stringify(profile),{mode:0o600});renameSync(file+'.tmp',file);}
  save();
  let pending,session;
  function status(){return {connected:!!session && session.until>Date.now(),name:session?.name || ''};}
  return {
    status,
    logout(){session=null;pending=null;},
    async login(){
      const response=await fetch(issuer+'/.well-known/openid-configuration',{signal:AbortSignal.timeout(20000)});
      ensure(response.ok,'Layanan login belum tersedia.',502);
      const config=await response.json();
      ensure(config.issuer===issuer && ['authorization_endpoint','token_endpoint','jwks_uri'].every(k=>new URL(config[k]).origin===issuer),'Metadata login tidak valid.',502);
      pending={state:secret(),nonce:secret(),verifier:secret(),config,until:Date.now()+600000};
      const url=new URL(config.authorization_endpoint);
      url.search=new URLSearchParams({client_id:profile.client || 'dynamic_agent_client',response_type:'code',redirect_uri:callback,
        scope:'openid profile email resource.invoke '+planScope,resource,state:pending.state,nonce:pending.nonce,
        code_challenge_method:'S256',code_challenge:createHash('sha256').update(pending.verifier).digest('base64url'),
        ext_agent_host_id:profile.host,...(!profile.client?{agent_name_hint:'Ruang Tugas'}:{})}).toString();
      return {url:url.href};
    },
    async callback(params){
      ensure(pending && pending.until>Date.now() && params.getAll('state').length===1 && params.get('state')===pending.state,'Sesi login kedaluwarsa atau tidak cocok.');
      const request=pending;pending=null;
      ensure(!params.has('error') && params.getAll('code').length===1,'Login dibatalkan atau akses ditolak.');
      const client=params.get('client_id') || profile.client;
      ensure(client && client!=='dynamic_agent_client' && (!profile.client || client===profile.client),'Identitas aplikasi tidak cocok.');
      profile.client=client;save();
      const response=await fetch(request.config.token_endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(30000),body:new URLSearchParams({
        grant_type:'authorization_code',code:params.get('code'),client_id:client,redirect_uri:callback,code_verifier:request.verifier,resource})});
      ensure(response.ok,'Penukaran kode login gagal. Hubungkan ulang.',403);
      const token=await response.json();
      const {payload}=await jwtVerify(token.id_token,createRemoteJWKSet(new URL(request.config.jwks_uri)),{
        issuer,audience:client,algorithms:['RS256'],requiredClaims:['exp','iat','sub','nonce']});
      ensure(payload.nonce===request.nonce && (!profile.subject || profile.subject===payload.sub),'Identitas akun tidak cocok.',403);
      ensure(token.scope?.split(' ').includes(planScope) && token.access_token && Number(token.expires_in)>0,'Aktifkan izin penggunaan paket di workspace Business.',403);
      profile.subject=payload.sub;save();
      session={name:payload.email || payload.name || 'ChatGPT',access:token.access_token,until:Date.now()+1000*Number(token.expires_in)};
    },
    async generate(input,instructions){
      ensure(status().connected,'Hubungkan ChatGPT dan izinkan penggunaan paket.',401);
      const access=session.access;
      const catalog=await fetch(resource+'/models',{headers:{Authorization:'Bearer '+access},signal:AbortSignal.timeout(20000)});
      ensure(catalog.ok,'Daftar model tidak tersedia. Periksa izin dan batas workspace.',403);
      const models=await catalog.json();
      const model=models.models?.find(m=>m.visibility==='list' && m.slug)?.slug || models.data?.[0]?.id;
      ensure(model,'Tidak ada model tersedia untuk akun ini.',403);
      const api=new OpenAI({apiKey:access,baseURL:resource,maxRetries:0});
      const events=await api.responses.create({model,store:false,stream:true,instructions,input:[{role:'user',content:input}]},{signal:AbortSignal.timeout(8*60000)});
      let text='',completed=false;
      for await(const event of events){
        if(event.type==='response.output_text.delta') text+=event.delta;
        ensure(text.length<=220000,'Hasil terlalu panjang. Persempit tugas.',422);
        if(event.type==='response.completed') completed=true;
        ensure(!['error','response.failed','response.incomplete'].includes(event.type),'ChatGPT tidak menyelesaikan tugas.',502);
      }
      ensure(completed && text.trim(),'Respons terputus atau kosong.',502);
      return text.trim();
    }
  };
}
