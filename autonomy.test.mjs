import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {setImmediate as tick} from 'node:timers/promises';
import {autonomousRuns} from './autonomy.mjs';

const plan={criteria:'Ada dua bagian',tasks:[{name:'Penulis',brief:'Tulis pembuka'},{name:'Editor',brief:'Tulis penutup'}]};
const revision={decision:'revise',revisions:[{agent:0,note:'Sertakan sapaan'}]};
function fixture(answers){
 const calls=[];
 const db=new DatabaseSync(':memory:');
 const service=autonomousRuns(db,async(_,input)=>{calls.push(input);return answers.shift();});
 return {service,db,calls};
}
async function finish(service){
 for(let i=0;i<100;i++){const [job]=service.history();if(job.state!=='active')return job;await tick();}
 throw Error('Pekerjaan tidak selesai');
}
test('leader memberi revisi hanya ke agen terkait dan menyimpan hasil final',async()=>{
 const {service,calls,db}=fixture([plan,'Awal','Akhir',revision,'Halo!',{decision:'accept',final:'Halo! Akhir'}]);
 const id=randomUUID();
 service.start(id,'Buat salam');service.start(id,'Buat salam');
 assert.throws(()=>service.start(randomUUID(),'Lainnya'),/masih berjalan/);
 const job=await finish(service);
 assert.equal(job.state,'done');assert.equal(job.result,'Halo! Akhir');assert.equal(calls.length,6);
 assert.equal(calls[4].previous,'Awal');assert.equal(calls[4].feedback,'Sertakan sapaan');
 assert.deepEqual(job.events.map(e=>e.stage),['planning','assigned','submitted','assigned','submitted','review','revision','submitted','review','done']);
 assert.equal(autonomousRuns(db,null).history()[0].result,job.result);
});
test('leader berhenti setelah dua revisi dan menyimpan draf',async()=>{
 const {service}=fixture([plan,'a','b',revision,'c',revision,'d',revision]);
 service.start(randomUUID(),'Tes batas');
 const job=await finish(service);
 assert.equal(job.state,'blocked');assert.equal(job.agents[0].draft,'d');assert.equal(job.result,undefined);
});
test('kunci API yang belum disetel tidak membuat pekerjaan',()=>{
 const service=autonomousRuns(new DatabaseSync(':memory:'),null);
 assert.throws(()=>service.start(randomUUID(),'Tes'),/OPENAI_API_KEY/);assert.deepEqual(service.history(),[]);
});
