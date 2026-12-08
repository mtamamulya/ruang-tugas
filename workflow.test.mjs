import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {makeHub} from './hub.mjs';
import {makeLocal} from './local.mjs';
import {createServer} from 'node:http';
import {once} from 'node:events';
const memory=()=>new DatabaseSync(':memory:');
async function listen(server,port=0){server.listen(port,'127.0.0.1');await once(server,'listening');return 'http://127.0.0.1:'+server.address().port;}
test('leader → anggota → hasil, pembatasan peran, dan percobaan ulang pengiriman',async t=>{
 let leader;
 const responses=[{criteria:'Ada ringkasan',tasks:[{name:'Penulis',brief:'Rangkum'}]},'Draf',{decision:'accept',final:'Ringkasan final'}];
 const hub=makeHub(memory(),key=>leader=key,async()=>responses.shift());
 const hubURL=await listen(hub);
 t.after(()=>hub.close());
 let drop=true,calls=0;
 const proxy=createServer(async(req,res)=>{
  if(req.url==='/finish' && drop){drop=false;res.writeHead(503);res.end(JSON.stringify({error:'offline'}));return;}
  const chunks=[];for await(const c of req)chunks.push(c);
  const r=await fetch(hubURL+req.url,{method:req.method,headers:{authorization:req.headers.authorization,'content-type':'application/json'},...(req.method==='POST'?{body:Buffer.concat(chunks)}:{})});
  res.writeHead(r.status);res.end(await r.text());
 });
 const proxyURL=await listen(proxy);t.after(()=>proxy.close());
 async function client(ai){
  const server=makeLocal({port:0,hub:proxyURL,db:memory(),ai});
  // Supply the exact listening port for the loopback origin guard.
  const temp=await listen(server), port=server.address().port;
  await new Promise(r=>server.close(r));
  const instance=makeLocal({port,hub:proxyURL,db:memory(),ai});
  await listen(instance,port);t.after(()=>instance.close());
  return async(path,data,origin=temp)=>{
   const r=await fetch(temp+path,data?{method:'POST',headers:{'content-type':'application/json',origin},body:JSON.stringify(data)}:{});
   return {status:r.status,...await r.json()};
  };
 }
 let owner;
 const leaderOutputs=[JSON.stringify({criteria:'Ada salam',tasks:[{name:'Penulis',brief:'Tulis salam'}]}),'Halo',JSON.stringify({decision:'accept',final:'Halo tim!'})];
 const main=await client({status:()=>({connected:true}),generate:async()=>leaderOutputs.shift() ?? JSON.stringify([{title:'Riset',brief:'Buat ringkasan.',owner}])});
 const member=await client({status:()=>({connected:true}),generate:async()=>{calls++;return 'Ringkasan untuk leader.';}});
 assert.equal((await main('/join',{key:leader})).status,200);
 const person=await main('/member',{name:'Rina'});owner=person.id;
 assert.equal((await member('/join',{key:person.token})).status,200);
 assert.equal((await member('/member',{name:'X'})).status,403);
 const command={id:crypto.randomUUID(),goal:'Sapa tim',useLeaderPlan:true};
 assert.equal((await member('/leader-plan',command)).status,403);
 assert.equal((await main('/leader-plan',{...command,useLeaderPlan:false})).status,403);
 assert.equal((await main('/leader-plan',command)).status,200);
 const localState=await main('/state');
 assert.equal(localState.planRuns[0].result,'Halo tim!');
 assert.equal(localState.board.autonomy.runs.length,0);
 assert.equal((await member('/state')).planRuns,undefined);
 const autonomous={tasks:{mode:'autonomous',id:crypto.randomUUID(),goal:'Buat ringkasan'}};
 assert.equal((await member('/tasks',autonomous)).status,403);
 assert.equal((await main('/tasks',autonomous)).status,200);
 assert.equal((await main('/state')).board.autonomy.runs[0].result,'Ringkasan final');
 assert.equal((await member('/state')).board.autonomy,undefined);
 assert.equal((await member('/run',{id:'x'},'https://other.example')).status,403);
 const plan=await main('/plan',{goal:'Rangkum laporan'});
 assert.equal((await main('/tasks',plan)).status,200);
 const task=(await member('/state')).board.tasks[0];
 assert.equal((await main('/run',{id:task.id})).status,403);
 assert.equal((await member('/run',{id:task.id})).status,503);
 assert.deepEqual((await member('/state')).pending,[task.id]);
 assert.equal((await member('/run',{id:task.id})).status,200);
 assert.equal((await member('/run',{id:task.id})).status,409);
 assert.equal(calls,1);
 const finished=(await main('/state')).board.tasks[0];
 assert.equal(finished.state,'done');assert.equal(finished.result,'Ringkasan untuk leader.');
});
