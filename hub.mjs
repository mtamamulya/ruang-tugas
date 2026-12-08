import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import {ensure,field,json,body,secret,hash,failure} from './shared.mjs';
import {apiProvider,autonomousRuns} from './autonomy.mjs';

export function makeHub(db, provision, generate) {
  const autonomy=autonomousRuns(db,generate,generate===undefined?apiProvider:undefined);
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS people(id TEXT PRIMARY KEY,name TEXT NOT NULL,role TEXT NOT NULL,keyhash TEXT UNIQUE);
    CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY,title TEXT,brief TEXT,owner TEXT REFERENCES people(id),
      state TEXT DEFAULT 'ready',run TEXT,lease INTEGER DEFAULT 0,result TEXT DEFAULT '',created INTEGER);`);
  const person = (name,role) => {
    const token=secret(), id=randomUUID();
    db.prepare('INSERT INTO people VALUES(?,?,?,?)').run(id,name,role,hash(token));
    return {id,name,token};
  };
  if (!db.prepare('SELECT id FROM people LIMIT 1').get()) provision(person('Leader','leader').token);
  return createServer(async(req,res)=>{
    try {
      const auth=req.headers.authorization || '';
      const me=db.prepare('SELECT id,name,role FROM people WHERE keyhash=?').get(hash(auth.replace(/^Bearer /,'')));
      ensure(auth.startsWith('Bearer ') && me,'Kunci tim tidak valid.',401);
      const leader=me.role==='leader';
      if(req.method==='GET' && req.url==='/board') {
        const people=leader ? db.prepare('SELECT id,name,role FROM people ORDER BY rowid').all() : [me];
        const tasks=db.prepare('SELECT id,title,brief,owner,state,result,created,lease FROM tasks WHERE ? OR owner=? ORDER BY created DESC,rowid DESC').all(Number(leader),me.id);
        return json(res,{me,people,tasks,...(leader?{autonomy:{enabled:autonomy.enabled,runs:autonomy.history()}}:{})});
      }
      ensure(req.method==='POST','Rute tidak tersedia.',404);
      const data=await body(req);
      if(req.url==='/members' || req.url==='/tasks') {
        ensure(leader,'Hanya leader yang dapat membagikan tugas.',403);
        if(req.url==='/members') return json(res,person(field(data.name,60),'member'),201);
        if(data.tasks?.mode==='autonomous')return json(res,autonomy.start(data.tasks.id,data.tasks.goal),202);
        ensure(Array.isArray(data.tasks) && data.tasks.length>0 && data.tasks.length<=20,'Jumlah tugas harus 1–20.');
        db.exec('BEGIN IMMEDIATE');
        try {
          for(const t of data.tasks) {
            ensure(db.prepare('SELECT id FROM people WHERE id=?').get(field(t.owner,64)),'Anggota tidak dikenal.');
            db.prepare('INSERT INTO tasks(id,title,brief,owner,created) VALUES(?,?,?,?,?)').run(randomUUID(),field(t.title,140),field(t.brief,12000),t.owner,Date.now());
          }
          db.exec('COMMIT');
        } catch(e){db.exec('ROLLBACK');throw e;}
        return json(res,{ok:true},201);
      }
      ensure(['/claim','/finish','/release'].includes(req.url),'Rute tidak tersedia.',404);
      const task=db.prepare('SELECT * FROM tasks WHERE id=? AND owner=?').get(field(data.id,64),me.id);
      ensure(task,'Tugas ini tidak tersedia untuk akun timmu.',403);
      const run=field(data.run,80);
      if(req.url==='/claim'){
        ensure(task.state==='ready' || (task.state==='running' && task.lease<Date.now()),'Tugas sudah diambil atau selesai.',409);
        db.prepare("UPDATE tasks SET state='running',run=?,lease=? WHERE id=?").run(run,Date.now()+15*60000,task.id);
        return json(res,{title:task.title,brief:task.brief});
      }
      ensure(task.run===run,'Percobaan ini sudah digantikan.',409);
      if(task.state==='done' && req.url==='/finish') return json(res,{ok:true});
      ensure(task.state==='running','Tugas sudah berubah.',409);
      if(req.url==='/finish')
        db.prepare("UPDATE tasks SET state='done',result=?,lease=0 WHERE id=?").run(field(data.result,220000),task.id);
      else db.prepare("UPDATE tasks SET state='ready',run=NULL,lease=0 WHERE id=?").run(task.id);
      json(res,{ok:true});
    } catch(e){failure(res,e);}
  });
}

if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const dir=resolve(process.env.RUANG_DATA || '.data','hub');
  mkdirSync(dir,{recursive:true,mode:0o700});
  const hub=makeHub(new DatabaseSync(join(dir,'board.sqlite')), token=>console.log('Kunci pribadi leader (simpan):',token));
  const port=Number(process.env.HUB_PORT || 4310);
  hub.listen(port,'127.0.0.1',()=>console.log('Hub tim aktif di http://127.0.0.1:'+port));
}
