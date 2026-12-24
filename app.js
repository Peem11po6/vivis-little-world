(() => {
'use strict';
const KEY = 'vivi-world-v1';
const $ = id=>document.getElementById(id);
const cloud = window.ViviCloud;
const p = ()=>data.players[data.active];
const clamp = n=>Math.max(0,Math.min(100,n));
const inFlight = new Set(), errors = new Map();
const makePlayer = (name,id='p'+crypto.randomUUID()) => ({
  name,id,stats:{food:82,fun:78,clean:88,love:90},letters:[],updated:Date.now()
});
function initial() {
  return {active:'p1',players:{p1:makePlayer('ผู้เล่นคนแรก','p1')}};
}
let data, blocked = false;
try {
  data = JSON.parse(localStorage.getItem(KEY)||'null') || initial();
  if (!data.players?.[data.active]) throw Error('storage');
} catch {
  blocked = true;
  data = initial();
}
function persist() {
  try {
    if (blocked) throw Error('bad save');
    localStorage.setItem(KEY,JSON.stringify(data));
    $('storageWarning').hidden = true;
    return true;
  } catch {
    $('storageWarning').hidden = false;
    $('storageWarning').textContent = 'บันทึกในเครื่องไม่ได้ กรุณาดาวน์โหลดข้อมูลผู้เล่นไว้ก่อนปิดหน้านี้';
    return false;
  }
}
function currentStats(player) {
  const elapsed=Math.min(12,Math.max(0,(Date.now()-player.updated)/36e5));
  const stats={...player.stats};
  const rates={food:1.7,fun:1.5,clean:.65,love:.18};
  for(const k in rates) stats[k]=clamp(stats[k]-elapsed*rates[k]);
  return stats;
}
function save() {
  const player=p();
  player.updated=Math.max(player.updated+1,Date.now());
  if (player.link) player.link.dirty=true;
  persist();
  renderStats();
  sync(player);
}
function renderStats() {
  const s=currentStats(p());
  $('stats').innerHTML=[['food','🐟 อิ่ม'],['fun','🧶 สนุก'],['clean','✿ สะอาด'],['love','♥ ความรัก']]
    .map(([k,n])=>'<div class="stat">'+n+' <b>'+Math.round(s[k])+'%</b><div class="bar"><i style="width:'+s[k]+'%"></i></div></div>').join('');
}
function renderPlayers() {
  $('players').replaceChildren(...Object.values(data.players).map(x=>new Option(x.name+(x.link?' · ออนไลน์':''),x.id)));
  $('players').value=data.active;
  $('rename').placeholder=p().name;
  $('mailName').textContent=p().name;
}
function renderLetters() {
  const q=$('search').value.trim().toLowerCase();
  const arr=p().letters.filter(x=>(x.title+x.body+x.author).toLowerCase().includes(q));
  $('letterList').replaceChildren();
  if (!arr.length) {
    const note=document.createElement('p');
    note.className='notice';
    note.textContent=q?'ไม่พบจดหมายที่ค้นหา':'ยังไม่มีจดหมายในกล่องนี้ ♡';
    $('letterList').append(note);
  }
  for (const l of arr) {
    const item=document.createElement('div');
    item.className='letter';
    const title=document.createElement('b'),by=document.createElement('small'),body=document.createElement('p');
    title.textContent='✉ '+l.title;
    by.textContent='จาก '+l.author+' · '+new Date(l.at).toLocaleString('th-TH');
    body.textContent=l.body;
    item.append(title,by,body);
    $('letterList').append(item);
  }
}
function hideKey() {
  $('keyBox').hidden=true;
  $('code').value='';
  $('copy').textContent='คัดลอกรหัส';
  $('reveal').textContent='ดูรหัสส่วนตัว';
  $('reveal').setAttribute('aria-expanded','false');
}
function status() {
  const player=p(), link=player.link, busy=inFlight.has(player);
  $('localOptions').hidden=!!link;
  $('linkedOptions').hidden=!link;
  $('syncNow').disabled=busy;
  $('logout').disabled=busy;
  let state='local', label='บันทึกในเครื่องนี้';
  if (link) {
    if (busy) { state='busy'; label='กำลังซิงก์…'; }
    else if (errors.has(player)) { state='error'; label=errors.get(player); }
    else if (cloud.pending(player)) { state='wait'; label='มีข้อมูลรอซิงก์'; }
    else {
      state='done';
      label='ซิงก์แล้ว · '+new Date(link.last).toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit'});
    }
  }
  $('syncStatus').textContent=label;
  $('syncStatus').dataset.state=state;
  $('mailStatus').textContent=label;
}
function refresh() {
  renderStats();
  renderPlayers();
  renderLetters();
  status();
}
async function sync(player) {
  if (!player.link || inFlight.has(player)) return;
  inFlight.add(player);
  errors.delete(player);
  if(player===p()) status();
  try {
    let more;
    do {
      const sent=cloud.pack(player);
      const remote=await cloud.request(sent);
      if(data.players[player.id]!==player) return;
      more=cloud.merge(player,sent,remote);
      if(!persist()) break;
      if(player===p()) {
        renderStats();
        if ($('mailName').textContent!==player.name) renderPlayers();
        if (remote.letters.length) renderLetters();
      }
    } while(more);
  } catch (e) {
    errors.set(player,e.message==='missing'?'ไม่พบผู้เล่นนี้บนระบบออนไลน์':
      'ซิงก์ไม่สำเร็จ จะลองใหม่เมื่อเชื่อมต่อได้');
  } finally {
    inFlight.delete(player);
    if(player===p()) status();
  }
}
function changePlayer(id) {
  data.active=id;
  for(const field of ['body','author','subject','search','rename','joinCode']) $(field).value='';
  $('notice').textContent='';
  $('joinStatus').textContent='';
  hideKey();
  persist();
  refresh();
  sync(p());
}
function checkDraft() {
  return !($('body').value.trim()||$('subject').value.trim()) || confirm('ยังมีจดหมายที่ไม่ได้เก็บ เปลี่ยนผู้เล่นและทิ้งฉบับร่างนี้ไหม');
}
$('connect').onclick=()=>{
  const player=p();
  if(player.link) return;
  cloud.connect(player);
  if(!persist()) { delete player.link; return; }
  renderPlayers();
  status();
  $('reveal').click();
  sync(player);
};
$('reveal').onclick=()=>{
  if(!$('keyBox').hidden || !p().link) return hideKey();
  $('code').value=p().link.code.match(/.{4}/g).join('-');
  $('keyBox').hidden=false;
  $('reveal').textContent='ซ่อนรหัส';
  $('reveal').setAttribute('aria-expanded','true');
};
$('copy').onclick=async()=>{
  try {
    await navigator.clipboard.writeText($('code').value);
    $('copy').textContent='คัดลอกแล้ว ♡';
  } catch {
    $('code').select();
    $('copy').textContent='เลือกข้อความแล้ว กดคัดลอกได้เลย';
  }
};
$('syncNow').onclick=()=>sync(p());
$('joinForm').onsubmit=async e=>{
  e.preventDefault();
  if($('join').disabled) return;
  const code=cloud.cleanCode($('joinCode').value);
  if(!code) { $('joinStatus').textContent='ใส่รหัสส่วนตัวให้ครบ 32 ตัวอักษร'; return; }
  const existing=Object.values(data.players).find(x=>x.link?.code===code);
  if(existing) {
    if(checkDraft()) changePlayer(existing.id);
    return;
  }
  $('join').disabled=true;
  $('joinStatus').textContent='กำลังเปิดกล่องจดหมาย…';
  try {
    const remote=await cloud.request({p_code:code});
    if(!checkDraft()) { $('joinStatus').textContent=''; return; }
    const player=cloud.open(code,remote);
    data.players[player.id]=player;
    changePlayer(player.id);
  } catch (err) {
    $('joinStatus').textContent=err.message==='missing'?'ไม่พบผู้เล่น ตรวจรหัสและลองซิงก์ที่เครื่องเดิมอีกครั้ง':'เปิดผู้เล่นไม่ได้ ลองตรวจอินเทอร์เน็ตแล้วลองใหม่';
  } finally {
    $('join').disabled=false;
  }
};
$('logout').onclick=()=>{
  const player=p();
  if(!player.link || inFlight.has(player)) return;
  if(cloud.pending(player)) {
    alert('ยังมีข้อมูลรอซิงก์ กรุณาซิงก์ให้เสร็จก่อนออกจากระบบ');
    sync(player); return;
  }
  if(!checkDraft() || !confirm('เก็บรหัสส่วนตัวไว้แล้วใช่ไหม บัญชีนี้จะถูกนำออกจากเบราว์เซอร์ แต่ยังเปิดข้อมูลออนไลน์ด้วยรหัสเดิมได้')) return;
  errors.delete(player);
  delete data.players[player.id];
  if(!Object.keys(data.players).length) data=initial();
  changePlayer(Object.keys(data.players)[0]);
};
$('addForm').onsubmit=e=>{
  e.preventDefault();
  const name=$('newName').value.trim();
  if(!name || !checkDraft()) return;
  const player=makePlayer(name);
  data.players[player.id]=player;
  $('newName').value='';
  changePlayer(player.id);
};
$('renameForm').onsubmit=e=>{
  e.preventDefault();
  const name=$('rename').value.trim();
  if(!name) return;
  p().stats=currentStats(p());
  p().name=name;
  $('rename').value='';
  renderPlayers();
  save();
};
$('players').onchange=e=>{
  if(!checkDraft()) { e.target.value=data.active; return; }
  changePlayer(e.target.value);
};
$('save').onclick=()=>{
  const body=$('body').value.trim();
  if(!body) { $('notice').textContent='เขียนข้อความก่อนนะ ♡'; $('body').focus(); return; }
  const player=p();
  const letter={
    id:crypto.randomUUID(),author:$('author').value.trim()||player.name,
    title:$('subject').value.trim()||'จดหมายถึงวีวี่',body,at:new Date().toISOString()
  };
  player.letters.unshift(letter);
  if(!persist()) { player.letters.shift(); return; }
  $('body').value=$('subject').value=$('search').value='';
  renderLetters();
  $('notice').textContent='เก็บจดหมายในเครื่องนี้แล้ว ♡';
  sync(player);
};
$('search').oninput=renderLetters;
$('backup').onclick=()=>{
  const {id,name,stats,letters,updated}=p();
  const backup={active:id,players:{[id]:{id,name,stats,letters,updated}}};
  const a=document.createElement('a');
  const url=URL.createObjectURL(new Blob([JSON.stringify(backup,null,2)],{type:'application/json'}));
  a.href=url;
  a.download='vivi-backup.json';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
};
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{
  document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('active',x.id===b.dataset.tab));
  document.querySelectorAll('[data-tab]').forEach(x=>x.classList.toggle('selected',x===b));
  hideKey();
  $('joinCode').value='';
  $('joinStatus').textContent='';
  refresh();
  if(b.dataset.tab!=='home') sync(p());
  window.scrollTo(0,0);
});
window.addEventListener('online',()=>Object.values(data.players).forEach(player=>{
  if(player===p()||cloud.pending(player)) sync(player);
}));
window.addEventListener('storage',e=>{
  if(e.key!==KEY || !e.newValue) return;
  const latest=JSON.parse(e.newValue);
  if(latest.players?.[latest.active]) {
    if(!latest.players[data.active]) {
      for(const field of ['body','author','subject','search','rename']) $(field).value='';
    } else latest.active=data.active;
    data=latest;
    hideKey();
    refresh();
  }
});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden) hideKey();
  else {renderStats();sync(p());}
});
setInterval(()=>{
  if(document.hidden) return;
  renderStats();
  for (const player of Object.values(data.players)) {
    if(player===p()||cloud.pending(player)) sync(player);
  }
},45000);

const actions=[['feed','🐟','ให้อาหาร'],['play','🧶','เล่นไหมพรม'],['pet','♡','ลูบหัว'],['brush','✿','แปรงขน'],['clean','💧','เช็ดตัว'],['sleep','🌙','กล่อมนอน'],['hug','💗','กอดวีวี่']];$('actions').innerHTML=actions.map(([id,icon,label])=>'<button data-act="'+id+'">'+icon+'<br>'+label+'</button>').join('');let activeAudio=null,ctx=null,master=null;function stopAudio(){if(activeAudio){activeAudio.pause();activeAudio.currentTime=0;activeAudio=null}}
function purr(){if(!$('sfx').checked)return;stopAudio();activeAudio=new Audio('https://upload.wikimedia.org/wikipedia/commons/d/db/Purring_cat.oga');activeAudio.volume=Number($('volume').value)/100*.42;activeAudio.play().catch(()=>{})}
function meow(){if(!$('sfx').checked)return;stopAudio();activeAudio=new Audio('https://upload.wikimedia.org/wikipedia/commons/6/62/Meow.ogg');activeAudio.volume=Number($('volume').value)/100*.55;activeAudio.play().catch(()=>{})}
function heart(){const h=document.createElement('span');h.className='heart';h.textContent='♡';h.style.left=(42+Math.random()*16)+'%';$('scene').appendChild(h);setTimeout(()=>h.remove(),1550)}
function pet(){const v=$('vivi');v.classList.remove('petted');void v.offsetWidth;v.classList.add('petted');heart();purr();$('speech').textContent='ครืดดด... วีวี่ชอบให้ลูบหัวจัง ♡';setTimeout(()=>v.classList.remove('petted'),1100)}$('vivi').addEventListener('click',pet);$('vivi').addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();pet()}});$('actions').addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(!b)return;const id=b.dataset.act,s=p().stats=currentStats(p());stopAudio();if(id==='feed'){s.food=clamp(s.food+30);meow()}if(id==='play'){s.fun=clamp(s.fun+32);s.food=clamp(s.food-5)}if(id==='pet'){s.love=clamp(s.love+12);pet()}if(id==='brush'){s.clean=clamp(s.clean+24);if(Math.random()<.4)purr()}if(id==='clean'){s.clean=clamp(s.clean+30)}if(id==='sleep'){s.fun=clamp(s.fun+10);s.food=clamp(s.food-2)}if(id==='hug'){s.love=clamp(s.love+16);purr();heart()}$('speech').textContent=actions.find(a=>a[0]===id)[2]+'กับวีวี่แล้วนะ ♡';save()});
let musicTimer;function music(on){clearInterval(musicTimer);if(!on||!window.AudioContext)return;ctx=ctx||new AudioContext();master=ctx.createGain();master.gain.value=Number($('volume').value)/100*.025;master.connect(ctx.destination);const notes=[261.6,329.6,392,329.6,293.7,349.2];let i=0;musicTimer=setInterval(()=>{const o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.value=notes[i++%notes.length];g.gain.setValueAtTime(.0001,ctx.currentTime);g.gain.linearRampToValueAtTime(.025,ctx.currentTime+.4);g.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+2.2);o.connect(g).connect(master);o.start();o.stop(ctx.currentTime+2.3)},1500)}$('music').onchange=e=>music(e.target.checked);$('sfx').onchange=e=>{if(!e.target.checked)stopAudio()};
persist();
refresh();
sync(p());
})();
