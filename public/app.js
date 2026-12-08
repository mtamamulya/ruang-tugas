const $=s=>document.querySelector(s);
const modal=$('#modal'), panel=$('#modalbody');
let state,working=false,sequence=0;
let taskFilter='all', boardSignature='';
const statusNames={all:'Semua',ready:'Siap dikerjakan',running:'Berjalan',done:'Hasil masuk'};
function el(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;}
function notice(text){$('#notice').textContent=text;$('#notice').hidden=!text;}
function show(title){panel.replaceChildren(el('h2',title));if(!modal.open)modal.showModal();}
function button(text,fn){const b=el('button',text);b.type='button';b.onclick=()=>action(fn);return b;}
async function api(path,data){
 const r=await fetch(path,data?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)}:{cache:'no-store'});
 const out=await r.json();if(!r.ok)throw Error(out.error || 'Permintaan gagal.');return out;
}
async function action(fn){
 if(working)return;working=true;notice('Memproses…');
 try{await fn();notice('');}catch(e){if(modal.open){panel.querySelector('[role=alert]')?.remove();const msg=el('p',e.message);msg.setAttribute('role','alert');panel.append(msg);}notice(e.message);}
 finally{working=false;await refresh();}
}
function input(parent,caption,tag='input',value=''){
 const label=el('label',caption),n=el(tag);label.append(n);parent.append(label);n.value=value;n.required=true;return n;
}
async function refresh(){
 const serial=++sequence;
 try{const next=await api('/state');if(serial!==sequence)return;state=next;render();}
 catch{if(serial===sequence)$('#sync').textContent='Hub terputus · mencoba kembali';}
}
function render(){
 const {board,account}=state;
 $('#welcome').hidden=!!board;$('#workspace').hidden=!board;
 $('#identity').textContent=board?board.me.name+' · '+(board.me.role==='leader'?'Leader':'Anggota'):'';
 if(!board)return;
 const auto=!!board.autonomy && officeMode==='auto';
 $('#mode-switch').hidden=!board.autonomy;
 $('#team-mode').setAttribute('aria-pressed',String(!auto));
 $('#auto-mode').setAttribute('aria-pressed',String(auto));
 $('#auto-panel').hidden=!auto;
 $('.account').hidden=auto && $('#auto-source').value==='api';
 $('.taskbook[aria-labelledby="board-title"]').hidden=auto;
 $('#room-title').textContent=auto?'Studio agen AI':'Ruang kerja';
 if(auto)renderAutonomy(board.autonomy);
 else renderOffice(board);
 $('#leaders').hidden=board.me.role!=='leader' || auto;
 $('#acct').textContent=account.connected?'ChatGPT · '+account.name:'ChatGPT belum terhubung';
 $('#connect').textContent=account.connected?'Putuskan akun':'Hubungkan ChatGPT';
 $('#sync').textContent=state.busy?'Proses lokal sedang berjalan':'Tersinkron dengan hub';
 const tasks=board.tasks.filter(t=>!selectedDesk || t.owner===selectedDesk);
 const signature=JSON.stringify([tasks,board.people,board.me.id,taskFilter,selectedDesk,state.pending,state.busy,working,account.connected,tasks.filter(t=>t.state==='running' && t.lease<Date.now()).map(t=>t.id)]);
 if(signature===boardSignature)return;
 boardSignature=signature;
 const filters=$('#taskfilters');
 for(const [key,name] of Object.entries(statusNames)){
  let tab=filters.querySelector('[data-filter="'+key+'"]');
  if(!tab){
   tab=el('button');tab.type='button';tab.dataset.filter=key;
   tab.append(el('span',name),el('small'));
   tab.onclick=()=>{taskFilter=key;render();};filters.append(tab);
  }
  tab.setAttribute('aria-pressed',String(taskFilter===key));
  tab.lastChild.textContent=key==='all'?tasks.length:tasks.filter(t=>t.state===key).length;
 }
 const opened=new Set([...$('#board').querySelectorAll('details[open]')].map(n=>n.dataset.id));
 const cards=[];
 for(const task of tasks.filter(t=>taskFilter==='all' || t.state===taskFilter)){
   const status=task.state, card=el('article',undefined,'taskrow');
   const icon=el('span',status==='done'?'✓':status==='running'?'◷':'≡','taskglyph '+status);
   icon.setAttribute('aria-hidden','true');
   const content=el('div',undefined,'taskcontent'), meta=el('div',undefined,'taskmeta');
   meta.append(el('span',board.people.find(p=>p.id===task.owner)?.name || 'Anggota'),el('span',statusNames[status],'pill '+status));
   content.append(el('h3',task.title),meta,el('p',task.brief));card.append(icon,content);
   if(status==='done'){
    const detail=el('details');detail.dataset.id=task.id;detail.open=opened.has(task.id);detail.append(el('summary','Lihat hasil'),el('pre',task.result));content.append(detail);
   }else if(task.owner===board.me.id){
    const waiting=state.pending.includes(task.id);
    if(waiting || status==='ready' || task.lease<Date.now()){
     const b=button(waiting?'Kirim ulang hasil':'Jalankan & kirim ke leader',()=>api('/run',{id:task.id}));
     b.disabled=working || state.busy || (!waiting && !account.connected);content.append(b);
    }
   }
   cards.push(card);
 }
 if(!cards.length)cards.push(el('p',{all:'Belum ada tugas.',ready:'Belum ada tugas yang siap dikerjakan.',running:'Belum ada tugas yang sedang berjalan.',done:'Belum ada hasil yang masuk.'}[taskFilter],'taskempty'));
 $('#board').replaceChildren(...cards);
}
$('#join').onsubmit=e=>{e.preventDefault();action(async()=>{await api('/join',{key:e.target.key.value});e.target.reset();});};
$('#close').onclick=()=>modal.close();
$('#connect').onclick=()=>action(async()=>{
 if(state.account.connected)await api('/logout',{});
 else {const {url}=await api('/login',{});location.assign(url);}
});
$('#leave').onclick=()=>action(()=>api('/leave',{}));
$('#invite').onclick=()=>{
 show('Tambah anggota');const name=input(panel,'Nama anggota');
 panel.append(button('Buat kunci pribadi',async()=>{
  const m=await api('/member',{name:name.value});show('Kunci untuk '+m.name);
  panel.append(el('p','Kirim kunci ini secara pribadi ke anggota. Kunci hanya ditampilkan sekali.'),el('code',m.token));
 }));
};
function editTasks(tasks){
 show('Bagikan tugas');const rows=[];
 for(const t of tasks){
  const box=el('fieldset');panel.append(box);
  const title=input(box,'Judul','input',t.title),brief=input(box,'Instruksi','textarea',t.brief),owner=input(box,'Penanggung jawab','select');
  for(const p of state.board.people){owner.add(new Option(p.name,p.id));}owner.value=t.owner;
  rows.push(()=>({title:title.value,brief:brief.value,owner:owner.value}));
 }
 panel.append(button('Bagikan ke anggota',async()=>{await api('/tasks',{tasks:rows.map(f=>f())});modal.close();}));
}
$('#create').onclick=()=>{
 show('Buat tugas');const goal=input(panel,'Apa yang ingin dicapai tim?','textarea');
 const ai=button('Susun dengan AI leader',async()=>editTasks((await api('/plan',{goal:goal.value})).tasks));
 ai.disabled=!state.account.connected;
 const actions=el('div',undefined,'actions');actions.append(ai,button('Tulis tugas sendiri',()=>editTasks([{title:'',brief:goal.value,owner:state.board.me.id}])));panel.append(actions);
 if(ai.disabled)panel.append(el('small','Hubungkan ChatGPT untuk menyusun rencana dengan AI.'));
};
let selectedDesk='',lastOffice='',officeScenes=[];
let officeMode='team',autoJobId='',autoSignature='',eventJob='',seenEvents=0,submission=null;
function switchOffice(mode){
 officeMode=mode;selectedDesk='';lastOffice='';journeys.clear();render();
}
$('#team-mode').onclick=()=>switchOffice('team');
$('#auto-mode').onclick=()=>switchOffice('auto');
$('#auto-source').onchange=()=>{submission=null;autoJobId='';eventJob='';journeys.clear();render();};
$('#auto-form').onsubmit=e=>{
 e.preventDefault();
 const goal=e.currentTarget.elements.goal.value.trim();
 if(!goal)return;
 if(submission?.goal!==goal)submission={mode:'autonomous',id:crypto.randomUUID(),goal};
 action(async()=>{
  const response=$('#auto-source').value==='plan'
   ?await api('/leader-plan',{id:submission.id,goal,useLeaderPlan:true})
   :await api('/tasks',{tasks:submission});
  autoJobId=response.id;submission=null;$('#auto-form').reset();
 });
};
function renderAutonomy({enabled,runs}){
 const usePlan=$('#auto-source').value==='plan';
 if(usePlan){runs=state.planRuns || [];enabled=Array.isArray(state.planRuns) && state.account.connected;}
 const job=runs.find(r=>r.id===autoJobId) || runs[0];
 const active=runs.some(r=>r.state==='active');
 $('#auto-access').textContent=usePlan
  ?(enabled?'Klik untuk mengizinkan perencanaan, pengerjaan, dan revisi otomatis di perangkat ini memakai paket '+state.account.name+' (maksimal 13 permintaan untuk perintah ini).':Array.isArray(state.planRuns)?'Hubungkan ChatGPT leader untuk menjalankan perintah.':'Mulai ulang klien leader untuk mengaktifkan paket ChatGPT.')
  :enabled?'Menggunakan OpenAI API hub · maksimal 3 agen dan 2 putaran revisi.':'Isi OPENAI_API_KEY pada file .env di folder repo pada komputer hub. Dashboard akan mendeteksinya otomatis.';
 $('#auto-form button').textContent=usePlan?'Jalankan dengan paket leader':'Jalankan dengan API';
 $('#auto-form button').disabled=!enabled || active || working;
 const leader={id:'auto-leader',role:'leader',name:'AI Leader',activity:job?.stage==='review'?'Memeriksa hasil':job?.stage==='planning'?'Menyusun rencana':'Meja leader'};
 const people=[leader,...(job?.agents || []).map((a,i)=>({id:'agent-'+i,name:a.name,role:'member',activity:a.state}))];
 renderOffice({me:leader,people,tasks:[]});
 $('#office-preview').hidden=true;
 if(job){
  if(eventJob!==job.id){journeys.clear();eventJob=job.id;seenEvents=job.state==='active'?0:job.events.length;}
  for(const ev of job.events.slice(seenEvents)){
   if(ev.stage==='assigned' || ev.stage==='revision')enqueue('agent-'+ev.agent,'pickup');
   if(ev.stage==='submitted'){enqueue('agent-'+ev.agent,'work');enqueue('agent-'+ev.agent,'delivery');}
  }
  seenEvents=job.events.length;
 }
 const sig=JSON.stringify([job,runs.map(r=>r.id)]);
 if(sig===autoSignature)return;
 autoSignature=sig;
 const out=$('#auto-runs');out.replaceChildren();
 if(!job)return;
 if(runs.length>1){
  const picker=input(out,'Riwayat perintah','select');
  for(const r of runs)picker.add(new Option(r.goal.slice(0,80),r.id));
  picker.value=job.id;picker.onchange=()=>{autoJobId=picker.value;render();};
 }
 out.append(el('h3',job.goal),el('p',job.message));
 if(job.criteria)out.append(el('small','Kriteria leader · '+job.criteria));
 for(const [i,a] of job.agents.entries()){
  const row=el('div',undefined,'agent-review');row.id='report-agent-'+i;
  row.append(el('strong',a.name+' · '+a.state),el('p',a.brief));
  if(a.note)row.append(el('small','Catatan review · '+a.note));
  if(a.draft){
   const details=el('details');details.append(el('summary','Baca draf'),el('pre',a.draft));row.append(details);
  }
  out.append(row);
 }
 const log=el('ol');
 for(const entry of job.events)log.append(el('li',entry.message));
 const details=el('details');details.append(el('summary','Riwayat proses'),log);out.append(details);
 if(job.result)out.append(el('h3','Hasil akhir'),el('pre',job.result));
}
const journeys=new Map();
let previousTasks=new Map(),viewer='';
const motionPreference=window.matchMedia('(prefers-reduced-motion: reduce)');
function enqueue(owner,kind,preview=false){
 if(motionPreference.matches)return;
 const queue=journeys.get(owner) || [];
 if(!preview && queue[0]?.preview)queue.length=0;
 queue.push({kind,preview,start:null});
 journeys.set(owner,queue);
}
function observeTasks(board){
 const entering=viewer!==board.me.id;
 if(entering){journeys.clear();previousTasks.clear();viewer=board.me.id;}
 for(const task of [...board.tasks].reverse()){
  const old=previousTasks.get(task.id);
  if(old===task.state || (entering && task.state!=='ready'))continue;
  if(!old)enqueue(task.owner,'pickup');
  if(task.state==='done'){
   enqueue(task.owner,'work');
   enqueue(task.owner,'delivery');
  }
 }
 previousTasks=new Map(board.tasks.map(t=>[t.id,t.state]));
}
$('#office-preview').onclick=()=>{
 const p=officeScenes.flatMap(s=>s.group).find(m=>m.role==='member' && m.status!=='Bekerja' && !journeys.has(m.id));
 if(!p)return;
 for(const kind of ['pickup','work','delivery'])enqueue(p.id,kind,true);
};
function selectDesk(id){
 if(officeMode==='auto'){
  (document.getElementById('report-'+id) || $('#auto-panel')).scrollIntoView({block:'start'});return;
 }
 taskFilter='all';
 selectedDesk=selectedDesk===id?'':id;
 render();
 document.querySelector('.boardhead').scrollIntoView({block:'start'});
}
$('#clear-filter').onclick=()=>selectDesk(selectedDesk);
function renderOffice(board){
 observeTasks(board);
 const staff=board.people.map(person=>{
  const tasks=board.tasks.filter(t=>t.owner===person.id);
  const status=tasks.some(t=>t.state==='running')?'Bekerja':tasks.some(t=>t.state==='ready')?'Ada tugas':tasks.length?'Hasil terkirim':'Meja siap';
  return {...person,status:person.activity || status};
 });
 if(!staff.some(p=>p.id===selectedDesk))selectedDesk='';
 const chosen=staff.find(p=>p.id===selectedDesk);
 $('#board-title').textContent=chosen?'Tugas · '+chosen.name:'Papan tugas';
 $('#clear-filter').hidden=!chosen;
 const signature=JSON.stringify([staff,selectedDesk]);
 if(signature===lastOffice)return;
 lastOffice=signature;officeScenes=[];
 $('#room-count').textContent=staff.length+' meja terisi';
 const floors=$('#floors');floors.replaceChildren();
 const leader=staff.find(p=>p.role==='leader') || {id:'leader-desk',role:'leader',name:'Leader',station:true,status:'Meja leader'};
 const members=staff.filter(p=>p.role!=='leader');
 $('#office-preview').hidden=!members.length || motionPreference.matches;
 for(let i=0;i<Math.max(1,members.length);i+=2){
  const group=[leader,...members.slice(i,i+2)],floor=el('div',undefined,'floor');
  const canvas=el('canvas');canvas.width=480;canvas.height=160;
  canvas.setAttribute('aria-label','Kantor pixel art dengan meja '+group.map(p=>p.name).join(', '));
  canvas.onclick=e=>{
   const box=canvas.getBoundingClientRect(),x=(e.clientX-box.left)*480/box.width,y=(e.clientY-box.top)*160/box.height;
   const n=centers.findIndex(cx=>Math.abs(cx-x)<51);
   if(group[n] && !group[n].station && y>66 && y<150)selectDesk(group[n].id);
  };
  const names=el('div',undefined,'desknames');
  for(const p of group){
   const b=el('button',undefined,'deskname');b.type='button';b.setAttribute('aria-pressed',String(selectedDesk===p.id));
   b.append(el('strong',p.name),el('small',(p.role==='leader'?'Leader':'Anggota')+' · '+p.status));
   b.disabled=!!p.station;b.onclick=()=>selectDesk(p.id);names.append(b);
  }
  floor.append(canvas,names);floors.append(floor);
  const labels=[...names.querySelectorAll('small')];
  officeScenes.push({canvas,group,labels});paintOffice(canvas,group,0,labels);
 }
}
const centers=[83,240,397];
function journeyAt(person,cx,now){
 const queue=journeys.get(person.id);
 if(!queue?.length)return null;
 const event=queue[0];
 event.start??=now;
 const elapsed=now-event.start;
 const path=[[cx,105],[cx+51,105],[cx+51,145],[centers[0]+51,145],[centers[0]+51,112]];
 const lengths=path.slice(1).map(([x,y],i)=>Math.abs(x-path[i][0])+Math.abs(y-path[i][1]));
 const distance=lengths.reduce((a,b)=>a+b,0),travel=distance*7;
 const end=event.kind==='work'?1200:travel*2+700;
 if(elapsed>=end){
  queue.shift();if(!queue.length)journeys.delete(person.id);
  return journeyAt(person,cx,now);
 }
 const demo=event.preview?'Pratinjau · ':'';
 if(event.kind==='work')return {typing:true,label:demo+'Mengerjakan tugas'};
 const returning=elapsed>travel+700,atLeader=elapsed>=travel && !returning;
 let along=Math.min(distance,(returning?end-elapsed:elapsed)/7);
 let x=cx,y=105;
 for(let i=0;i<lengths.length;i++){
  const ratio=Math.min(1,along/lengths[i]);
  x=path[i][0]+(path[i+1][0]-path[i][0])*ratio;
  y=path[i][1]+(path[i+1][1]-path[i][1])*ratio;
  if(along<=lengths[i])break;
  along-=lengths[i];
 }
 const pickup=event.kind==='pickup';
 const label=atLeader?(pickup?'Mengambil tugas':'Menyerahkan hasil'):returning?(pickup?'Membawa tugas':'Kembali ke meja'):(pickup?'Menuju leader':'Mengantar hasil');
 return {x:Math.round(x),y:Math.round(y),carry:pickup?elapsed>=travel+300:elapsed<travel+300,atLeader,label:demo+label,pickup};
}
function paintOffice(canvas,staff,frame,labels){
 const ctx=canvas.getContext('2d'),ink='#303e46',wood='#a86849',honey='#e2ad71';
 const rect=(x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h);};
 const box=(x,y,w,h,c)=>{rect(x,y,w,h,ink);rect(x+1,y+1,w-2,h-2,c);};
 const dot=(x,y,c)=>rect(x,y,2,2,c);
 function plant(x,y){
  rect(x-9,y+1,22,3,'#ba906c');box(x-6,y-9,13,11,'#d98661');rect(x-7,y-10,15,3,'#f0ac7f');
  rect(x,y-27,2,17,'#456b4a');
  for(const [dx,dy,k] of [[-9,-25,0],[3,-27,1],[-6,-30,1],[1,-37,0],[-11,-19,1],[1,-21,0]]){
   rect(x+dx,y+dy,7,6,k?'#669c68':'#397664');rect(x+dx+2,y+dy-2,4,3,k?'#90b576':'#528d6d');
  }
 }
 function windowWall(x){
  box(x,11,88,39,'#d4e9da');rect(x+3,14,82,30,'#a7d7d9');
  rect(x+7,18,12,2,'#e8ede1');rect(x+10,16,6,2,'#e8ede1');
  for(let j=0;j<9;j++){
   const h=6+(j*7)%14;rect(x+3+j*9,44-h,8,h,j%2?'#81b2b5':'#91bec0');
   for(let k=3;k<h;k+=5)rect(x+5+j*9,44-h+k,2,2,'#cee0d4');
  }
  rect(x+42,13,3,34,'#47666c');rect(x+2,32,84,2,'#668789');box(x-2,48,92,4,honey);
 }
 rect(0,0,480,160,'#f1dbc0');rect(0,0,480,5,'#50615d');rect(0,5,480,2,'#99a89a');
 rect(0,57,480,9,'#81a5a0');rect(0,63,480,5,'#4f706d');rect(0,68,480,92,'#e5bd8a');
 for(let y=69,row=0;y<160;y+=10,row++){
  rect(0,y,480,1,'#c79e72');
  for(let x=(row%3)*19;x<480;x+=66){
   rect(x,y,1,10,'#c79e72');rect(x+11,y+4,12,1,'#dab280');rect(x+26,y+7,5,1,'#d6ac7c');
  }
 }
 windowWall(41);windowWall(351);
 // Bookcase, pinboard, clock and pendant lights along the back wall.
 box(146,19,46,34,'#bd875e');
 for(let row=0;row<2;row++){
  for(let j=0;j<7;j++)box(149+j*5,23+row*14+(j%3),5,10-j%3,['#608983','#d79771','#e3ce93','#8e879d'][j%4]);
  rect(146,34+row*15,46,3,'#6e5146');
 }
 box(207,16,44,29,'#b67c54');rect(210,19,38,23,'#d39c67');
 for(const [x,y,color] of [[213,24,'#f4e5c4'],[226,21,'#a1c3b1'],[235,28,'#eed199']]){
  rect(x,y,8,10,color);dot(x+3,y,'#9c554b');rect(x+2,y+5,4,1,'#a8a18a');
 }
 box(267,17,16,16,'#f4ead3');rect(274,20,2,7,ink);rect(275,25,5,2,ink);
 for(const x of [18,322,461]){rect(x,0,1,12,ink);rect(x-4,12,9,3,'#607477');rect(x-7,15,15,4,'#43615e');rect(x-5,19,11,2,'#fff1bc');}
 plant(17,79);plant(459,79);
 // A woven runner across the shared aisle.
 box(22,144,436,12,'#70958c');rect(25,146,430,1,'#c7ceb1');rect(25,152,430,1,'#cad3b7');
 for(let x=32;x<449;x+=12){rect(x,149,4,1,'#bed1b6');dot(x+1,148,'#bed1b6');}
 const walkers=[];
 centers.forEach((cx,index)=>{
  const p=staff[index],trip=p?.role==='member'?journeyAt(p,cx,performance.now()):null;
  const active=trip?trip.typing:p?.status==='Bekerja';
  if(p && labels?.[index]){
   const caption=(p.role==='leader'?'Leader':'Anggota')+' · '+(trip?.label || p.status);
   if(labels[index].textContent!==caption)labels[index].textContent=caption;
  }
  rect(cx-46,126,96,7,'#bf9974');rect(cx-43,133,92,2,'#cea77e');
  if(p){
   let seed=0;for(const c of p.id)seed=(seed*31+c.charCodeAt(0))>>>0;
   const shirt=p.role==='leader'?'#327568':['#7475a6','#4b809c','#b06762'][seed%3];
   const skin=['#efbb91','#dca177','#c89069'][seed%3],hair=['#51403e','#513730','#674a3c'][seed%3];
   box(cx-12,88,25,23,'#526572');rect(cx-15,92,3,13,ink);rect(cx+13,92,3,13,ink);
   if(trip && !trip.typing)walkers.push({trip,shirt,skin,hair});
   else{
   box(cx-10,87,21,17,shirt);rect(cx-3,86,7,6,skin);
   box(cx-9,72,19,16,skin);rect(cx-10,71,20,5,hair);rect(cx-7,69,14,3,hair);
   rect(cx-9,75,4,5,hair);if(seed%2)rect(cx+6,74,4,8,hair);
   const blink=frame%12===8;
   rect(cx-4,80,2,blink?1:2,ink);rect(cx+4,80,2,blink?1:2,ink);rect(cx,85,3,1,'#a16c53');
   rect(cx-13,97,7,7,shirt);rect(cx+8,97,7,7,shirt);
   }
  }
  box(cx-43,103,86,10,honey);rect(cx-41,104,82,2,'#f3cb91');
  box(cx-39,111,5,17,wood);box(cx+33,111,5,17,wood);
  box(cx+16,113,14,12,'#ca9061');rect(cx+18,118,10,1,'#986b52');rect(cx+21,115,4,1,ink);
  box(cx-30,91,23,15,'#587984');rect(cx-28,93,19,10,p?'#92c8c5':'#718689');
  if(p){rect(cx-26,95,10,1,'#deede0');rect(cx-26,98,active?5+(frame%3)*3:6,1,'#cde6d1');}
  rect(cx-20,106,3,3,ink);rect(cx-24,108,11,2,ink);
  box(cx-1,104,16,4,'#c7bdb0');rect(cx+22,99,5,6,'#fff0d5');rect(cx+27,100,2,3,wood);
  if(p && active){rect(cx-7,101+(frame%2),5,3,'#e1a77b');rect(cx+6,102-(frame%2),5,3,'#e1a77b');}
  if(p?.id===selectedDesk){rect(cx-42,111,84,2,'#82cc74');}
 });
 for(const {trip,shirt,skin,hair} of walkers){
  const {x,y}=trip,step=trip.atLeader?0:Math.floor(performance.now()/145)%2;
  rect(x-9,y,19,2,'#b29370');
  box(x-7,y-10,5,10-step*2,'#47525b');box(x+2,y-10,5,8+step*2,'#47525b');
  box(x-9,y-23-step,18,16,shirt);box(x-8,y-36-step,16,15,skin);
  rect(x-9,y-37-step,17,5,hair);rect(x-8,y-33-step,3,4,hair);
  dot(x-4,y-29-step,ink);dot(x+3,y-29-step,ink);
  rect(x-11,y-18-step,4,7,skin);rect(x+8,y-18+step,4,7,skin);
  if(trip.carry || trip.atLeader){
   const sheetX=trip.atLeader?x-17:x+4;
   box(sheetX,y-19,11,13,trip.pickup?'#fff2c0':'#c9ebcb');
   rect(sheetX+3,y-15,5,1,ink);rect(sheetX+3,y-12,4,1,ink);
  }
 }
}
let officeFrame=0;
setInterval(()=>{
 if(document.hidden)return;
 if(motionPreference.matches && !journeys.size)return;
 if(motionPreference.matches)journeys.clear();
 const canPreview=officeScenes.some(scene=>scene.group.some(m=>m.role==='member' && m.status!=='Bekerja' && !journeys.has(m.id)));
 $('#office-preview').disabled=!canPreview;
 const nextFrame=Math.floor(performance.now()/320);
 if(!journeys.size && nextFrame===officeFrame)return;
 officeFrame=nextFrame;
 for(const scene of officeScenes)paintOffice(scene.canvas,scene.group,officeFrame,scene.labels);
},80);
await refresh();setInterval(refresh,4000);
