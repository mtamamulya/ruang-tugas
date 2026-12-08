import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import {chatGPT} from './chatgpt.mjs';
import {autonomousRuns} from './autonomy.mjs';
import {ensure,field,json,body,failure} from './shared.mjs';

export function makeLocal({port,hub,ai,db}){
  const origin='http://127.0.0.1:'+port;
  db.exec('CREATE TABLE IF NOT EXISTS outbox(hub TEXT,owner TEXT,id TEXT,run TEXT,result TEXT,PRIMARY KEY(hub,owner,id))');
  let key='',me=null,busy=false;
  let sessionVersion=0;
  const planServices=new Map();
  function leaderPlan(){
    ensure(me?.role==='leader','Khusus leader.',403);
    const owner=me.id;
    if(!planServices.has(owner)){
      const service=autonomousRuns(db,async(instructions,input,wantsJSON)=>{
        ensure(me?.id===owner && ai.status().connected && service.authorizedVersion===sessionVersion,'Sesi leader berubah atau kedaluwarsa. Hubungkan kembali untuk perintah baru.',401);
        let output;
        try{output=await ai.generate(JSON.stringify(input),instructions);}
        catch(error){throw new Error('Paket ChatGPT leader gagal memproses permintaan. Periksa koneksi, izin workspace, dan batas pemakaian.'+(error.status?' ('+error.status+')':''));}
        ensure(service.authorizedVersion===sessionVersion,'Otorisasi leader telah berubah.',401);
        return wantsJSON?JSON.parse(output.trim().replace(/^```(?:json)?\s*|\s*```$/gi,'')):output;
      },undefined,JSON.stringify([hub,owner]));
      planServices.set(owner,service);
    }
    return planServices.get(owner);
  }
  async function api(path,data,credential=key){
    const r=await fetch(new URL(path,hub),{method:data?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(12000),
      headers:{authorization:'Bearer '+credential,'content-type':'application/json'},...(data?{body:JSON.stringify(data)}:{})});
    const response=await r.json();
    ensure(r.ok,response.error || 'Hub tidak tersedia.',r.status);
    return response;
  }
  const queued=()=>db.prepare('SELECT id,run,result FROM outbox WHERE hub=? AND owner=?').all(hub,me.id);
  async function deliver(item){
    await api('/finish',item);
    db.prepare('DELETE FROM outbox WHERE hub=? AND owner=? AND id=? AND run=?').run(hub,me.id,item.id,item.run);
  }
  async function run(id){
    const pending=queued().find(t=>t.id===id);
    if(pending){await deliver(pending);return;}
    ensure(ai.status().connected,'Hubungkan ChatGPT lebih dulu.',401);
    const attempt={id,run:randomUUID()};
    const task=await api('/claim',attempt);
    let result;
    try {result=await ai.generate(task.title+'\n\n'+task.brief,'Kerjakan tugas milik pengguna yang tertera. Jawab dalam bahasa tugas.');}
    catch(error){await api('/release',attempt).catch(()=>{});throw error;}
    db.prepare('INSERT INTO outbox VALUES(?,?,?,?,?)').run(hub,me.id,id,attempt.run,result);
    await deliver({...attempt,result});
  }
  const server=createServer(async(req,res)=>{
    try{
      ensure(req.headers.host===new URL(origin).host,'Host tidak valid.',403);
      const url=new URL(req.url,origin);
      if(req.method==='GET' && url.pathname==='/auth/callback'){
        await ai.callback(url.searchParams);
        res.writeHead(303,{location:'/','referrer-policy':'no-referrer','cache-control':'no-store'});return res.end();
      }
      const assets={'/':['index.html','text/html'],'/app.js':['app.js','text/javascript'],'/style.css':['style.css','text/css']};
      if(req.method==='GET' && Object.hasOwn(assets,url.pathname)){
        const [file,type]=assets[url.pathname];
        res.writeHead(200,{'content-type':type+'; charset=utf-8','referrer-policy':'no-referrer','x-content-type-options':'nosniff',
          'content-security-policy':"default-src 'self'; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"});
        return res.end(readFileSync(new URL('./public/'+file,import.meta.url)));
      }
      if(req.method==='GET' && url.pathname==='/state'){
        const board=me?await api('/board'):null;
        return json(res,{board,account:ai.status(),busy,pending:me?queued().map(t=>t.id):[],
          ...(me?.role==='leader'?{planRuns:leaderPlan().history()}:{})});
      }
      ensure(req.method==='POST' && req.headers.origin===origin,'Aksi harus berasal dari dashboard lokal.',403);
      const data=await body(req);
      ensure(!busy,'Tunggu proses aktif selesai.',409);
      busy=true;
      try{
        let out={ok:true};
        if(url.pathname==='/join'){
          const token=field(data.key,120);
          const board=await api('/board',null,token);
          if(me && me.id!==board.me.id){sessionVersion++;ai.logout();}
          key=token;me=board.me;
        } else {
          ensure(me,'Masuk ke tim dulu.',401);
          switch(url.pathname){
            case '/login':sessionVersion++;out=await ai.login();break;
            case '/logout':sessionVersion++;ai.logout();break;
            case '/leave':sessionVersion++;ai.logout();me=null;key='';break;
            case '/leader-plan':{
              const service=leaderPlan();
              ensure(data.useLeaderPlan===true && ai.status().connected,'Hubungkan dan izinkan penggunaan paket leader untuk perintah ini.',403);
              const board=await api('/board');
              ensure(board.me.role==='leader' && board.me.id===me.id,'Akses leader diperlukan.',403);
              const activeRun=service.history().find(run=>run.state==='active');
              ensure(!activeRun || activeRun.id===data.id,'Satu pekerjaan otonom masih berjalan.',409);
              if(!activeRun)service.authorizedVersion=sessionVersion;
              out=service.start(data.id,data.goal);break;
            }
            case '/member':out=await api('/members',{name:data.name});break;
            case '/tasks':out=await api('/tasks',{tasks:data.tasks});break;
            case '/run':await run(field(data.id,64));break;
            case '/plan':{
              ensure(me.role==='leader','Khusus leader.',403);
              const board=await api('/board');
              const answer=await ai.generate(JSON.stringify({tujuan:field(data.goal,12000),anggota:board.people}),
                'Susun 1 sampai 12 tugas konkret. Berikan hanya array JSON dengan title, brief dan owner (id anggota yang tersedia).');
              let tasks;
              try{tasks=JSON.parse(answer.replace(/^\s*```(?:json)?\s*|\s*```\s*$/gi,''));}catch{}
              ensure(Array.isArray(tasks) && tasks.length && tasks.length<=12,'Rencana AI tidak valid. Coba ubah tujuan.',422);
              out={tasks:tasks.map(t=>{
                ensure(board.people.some(p=>p.id===t?.owner),'AI memilih anggota yang tidak dikenal.',422);
                return {owner:t.owner,title:field(t.title,140),brief:field(t.brief,12000)};
              })};break;
            }
            default:ensure(false,'Rute tidak tersedia.',404);
          }
        }
        json(res,out);
      } finally {busy=false;}
    }catch(e){failure(res,e);}
  });
  // Retry delivery only. A reconnect never starts a new model request.
  const retry=setInterval(async()=>{
    if(!me || busy)return;
    busy=true;
    try{
      for(const item of queued()) {
        try{await deliver(item);}
        catch{/* Keep this result; another task may still be deliverable. */}
      }
    }
    finally{busy=false;}
  },30000);
  retry.unref();
  server.once('close',()=>clearInterval(retry));
  return server;
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const port=Number(process.env.PORT || 4320);
  const hub=new URL(process.env.RUANG_HUB || 'http://127.0.0.1:4310');
  ensure(hub.protocol==='https:' || (hub.protocol==='http:' && hub.hostname==='127.0.0.1'),'Gunakan HTTPS atau tunnel ke loopback.');
  const dir=resolve(process.env.RUANG_DATA || '.data','local');
  mkdirSync(dir,{recursive:true,mode:0o700});
  const ai=chatGPT(dir,'http://127.0.0.1:'+port+'/auth/callback');
  makeLocal({port,hub:hub.origin,ai,db:new DatabaseSync(join(dir,'outbox.sqlite'))}).listen(port,'127.0.0.1',()=>console.log('Dashboard: http://127.0.0.1:'+port));
}
