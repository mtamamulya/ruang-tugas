const $=s=>document.querySelector(s);
const modal=$('#modal'), panel=$('#modalbody');
let state,working=false,sequence=0;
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
 $('#leaders').hidden=board.me.role!=='leader';
 $('#acct').textContent=account.connected?'ChatGPT · '+account.name:'ChatGPT belum terhubung';
 $('#connect').textContent=account.connected?'Putuskan akun':'Hubungkan ChatGPT';
 $('#sync').textContent=state.busy?'Proses lokal sedang berjalan':'Tersinkron dengan hub';
 const opened=new Set([...document.querySelectorAll('details[open]')].map(n=>n.dataset.id));
 const lanes=['ready','running','done'].map((status,i)=>{
  const lane=el('section',undefined,'lane'),tasks=board.tasks.filter(t=>t.state===status);
  const title=el('h2',['Siap dikerjakan','Sedang berjalan','Hasil masuk'][i]);title.append(el('span',String(tasks.length),'count'));lane.append(title);
  if(!tasks.length)lane.append(el('p',['Belum ada tugas yang dibagikan.','Belum ada tugas berjalan.','Hasil tugas akan muncul di sini.'][i],'empty'));
  for(const task of tasks){
   const card=el('article',undefined,'card');
   card.append(el('small',board.people.find(p=>p.id===task.owner)?.name || 'Anggota'),el('h3',task.title),el('p',task.brief));
   if(status==='done'){
    const detail=el('details');detail.dataset.id=task.id;detail.open=opened.has(task.id);detail.append(el('summary','Lihat hasil'),el('pre',task.result));card.append(detail);
   }else if(task.owner===board.me.id){
    const waiting=state.pending.includes(task.id);
    if(waiting || status==='ready' || task.lease<Date.now()){
     const b=button(waiting?'Kirim ulang hasil':'Jalankan & kirim ke leader',()=>api('/run',{id:task.id}));
     b.disabled=working || state.busy || (!waiting && !account.connected);card.append(b);
    }
   }
   lane.append(card);
  }
  return lane;
 });
 $('#board').replaceChildren(...lanes);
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
await refresh();setInterval(refresh,4000);
