'use strict';
const $=id=>document.getElementById(id);
if(location.hash.length>1){
  sessionStorage.setItem('review',location.hash.slice(1));
  history.replaceState(null,'',location.pathname);
}
const token=sessionStorage.getItem('review')||'';
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let state={requests:[],events:[]},view='queue',selected='',mode='',busy=false,sequence=0,timeout;
const paths={email:'M2 5h20v14H2z M2 6l10 7L22 6',task:'M4 3h16v18H4z M8 12l3 3 5-6',safe:'M12 2l8 4v6q0 6-8 10-8-4-8-10V6z M8 12l3 3 5-6'};
const icon=kind=>'<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="'+paths[kind]+'"/></svg>';
const stamp=t=>new Date(t*1000).toLocaleString(undefined,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
const type=k=>k==='task'?'Create task':'Email draft';
function notify(text){$('notice').textContent=text;$('notice').hidden=false;clearTimeout(timeout);timeout=setTimeout(()=>$('notice').hidden=true,3600)}
function error(message){$('error').hidden=!message;$('error').textContent=message}
async function api(path,data){
  const r=await fetch('/api/'+path,{method:data?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined});
  if(!r.ok){
    const reason=(await r.json().catch(()=>({}))).detail;
    throw new Error(Array.isArray(reason)?reason.map(x=>x.msg).join(' '):reason||'Could not reach the reviewer service.');
  }
  return r.json();
}
function show(next,id=''){view=next;selected=id;mode='';render()}
function empty(title,description,button){
  return '<div class="panel empty"><svg width="260" height="90" viewBox="0 0 260 90" aria-hidden="true"><path d="M35 45H225" stroke="#94b4b8" stroke-dasharray="4 5" stroke-width="2"/><g fill="#f3f7fa" stroke="#cad9e4"><rect x="6" y="20" width="50" height="50" rx="14"/><rect x="204" y="20" width="50" height="50" rx="14"/></g><g fill="none" stroke="#516778" stroke-width="2" stroke-linejoin="round"><path d="M26 37l-8 8 8 8m10-16 8 8-8 8M218 36h22v18h-22zM218 37l11 9 11-9"/></g><circle cx="130" cy="45" r="44" fill="#e3f6ef"/><circle cx="130" cy="45" r="33" fill="#087862"/><path d="M116 45l10 10 18-21" stroke="white" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg><h2>'+title+'</h2><p>'+description+'</p><button class="primary" id="emptyBtn">'+button+'</button></div>';
}
function letter(p){
 return '<div class="letter"><div class="recipient"><span>'+(p.kind==='email'?'To':'Project')+'</span>'+esc(p.destination)+'</div><div class="body">'+esc(p.body)+'</div></div>';
}
function render(){
 $('ai').hidden=!state.ollama;
 const pending=state.requests.filter(r=>r.status==='pending'),outputs=state.requests.filter(r=>r.output);
 $('count').textContent=pending.length;
 document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===view));
 $('title').textContent={queue:'Review queue',audit:'Audit log',outputs:'Outputs'}[view];
 $('sub').textContent={queue:'Review proposed actions before they run.',audit:'Select an event to inspect the original request and decision.',outputs:'Approved email drafts and tasks saved on this device.'}[view];
 const content=$('content');
 let rows=view==='queue'?pending:view==='outputs'?outputs:state.requests;
 if(!rows.length){
  const first=!state.requests.length;
  content.innerHTML=first?empty('Try your first review','Run a sample MCP client to propose two email drafts and a task. You decide which actions go ahead.','Create 3 sample requests'):empty(view==='outputs'?'No saved outputs':'All caught up',view==='outputs'?'Approve a proposal to save a draft or task here.':'There are no pending requests. New proposals appear here automatically.',view==='outputs'?'Review queue':'See audit log');
  $('emptyBtn').onclick=first?demo:()=>show(view==='outputs'?'queue':'audit');return;
 }
 if(view==='audit'&&!selected){
  const lookup=new Map(rows.map(r=>[r.id,r]));
  content.innerHTML='<div class="panel">'+state.events.map(e=>'<button class="log" data-id="'+e.request_id+'"><strong>'+esc(e.event)+'</strong><small>'+esc(e.actor)+'</small><span>'+esc(lookup.get(e.request_id).original.title)+'</span><time>'+stamp(e.at)+'</time></button>').join('')+'</div>';
  return;
 }
 const r=rows.find(x=>x.id===selected)||rows[0];selected=r.id;
 const p=r.output||r.original,email=p.kind==='email',open=view==='queue';
 const list=rows.map(x=>{
   const a=x.output||x.original;
   return '<button class="item '+(r.id===x.id?'selected':'')+'" data-id="'+x.id+'"><span class="symbol '+a.kind+'">'+icon(a.kind)+'</span><span class="copy"><span class="row between"><small>'+type(a.kind)+'</small><small>#'+x.id.slice(0,6)+'</small></span><strong>'+esc(a.title)+'</strong><p>'+esc(a.destination)+'</p></span></button>';
 }).join('');
 const effect=email?'Only saves a local draft. No email will be sent.':'Creates one task on the local board.';
 const detail='<div class="panel detail"><div class="row between"><div class="row"><span class="symbol '+p.kind+'">'+icon(p.kind)+'</span><b>'+type(p.kind)+'</b></div><span class="pill '+(open?'':r.output?'good':'muted')+'">'+(open?'Pending review':esc(r.status))+'</span></div><h2>'+esc(p.title)+'</h2><div class="meta"><code>#'+r.id.slice(0,6)+'</code> · '+stamp(r.created)+(open?' · Expires '+stamp(r.expires):'')+'</div>';
 let body=mode==='edit'?'<label for="dest">'+(email?'Recipient':'Project')+'</label><input id="dest" maxlength="180" value="'+esc(p.destination)+'"><label for="subject">'+(email?'Subject':'Title')+'</label><input id="subject" maxlength="160" value="'+esc(p.title)+'"><label for="text">'+(email?'Message':'Description')+'</label><textarea id="text" maxlength="5000">'+esc(p.body)+'</textarea>':letter(p);
 if(open){
  if(mode==='reject')body+='<label for="reason">Reason for rejection (optional, visible to the agent)</label><input id="reason" placeholder="Explain what should change" maxlength="500">';
  body+='<div class="effect">'+icon('safe')+(mode==='reject'?'Rejecting this request creates no output.':effect)+'</div><div class="actions">';
  body+=mode?'<button id="cancel">Cancel</button>':'<button id="edit">Edit</button><button class="reject" id="reject">Reject</button>';
  body+=mode==='reject'?'<button class="reject" id="confirm">Confirm rejection</button>':'<button class="primary" id="approve">'+(mode==='edit'?'Approve edits':email?'Approve draft':'Approve task')+'</button>';
  body+='</div>';
 }else{
  if(view==='outputs'){
   const status=state.deliveries[r.id];
   body+=status?'<p>'+esc(status)+'</p>':r.enabled?'<button id="deliver">'+(email?'Send via Gmail':'Post GitHub issue')+'</button> ':'<p>Delivery disabled. Check provider settings and destination.</p>';
  }
  if(r.output)body+='<button id="download">Download '+(email?'draft (.eml)':'task (.txt)')+'</button><br><br>';
  if(r.note)body+='<p>Reviewer note · '+esc(r.note)+'</p>';
  if(r.output&&JSON.stringify(r.output)!==JSON.stringify(r.original))body+='<details><summary>Original proposal</summary><strong>'+esc(r.original.title)+'</strong>'+letter(r.original)+'</details>';
  body+='<div class="caption">Request history</div>'+state.events.filter(e=>e.request_id===r.id).reverse().map(e=>'<p>'+stamp(e.at)+' · '+esc(e.actor)+' · '+esc(e.event)+'</p>').join('');
  if(view==='audit')body+='<br><button id="back">All events</button>';
 }
 content.innerHTML='<div class="grid"><aside class="panel list"><div class="row between panelTitle">'+(open?'Pending':view==='audit'?'Requests':'Saved')+'<small>'+rows.length+' total</small></div>'+list+'</aside>'+detail+body+'</div></div>';
}
$('content').addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b||busy)return;
 if(b.dataset.id){show(view,b.dataset.id);return}
 if(['edit','reject','cancel'].includes(b.id)){mode=b.id==='cancel'?'':b.id;render();(mode==='edit'?$('dest'):$('reason'))?.focus()}
 if(b.id==='deliver'){
  const id=selected,p=state.requests.find(x=>x.id===id).output;
  if(confirm((p.kind==='task'?'Publish issue to ':'Send email to ')+p.destination+'?\n\n'+p.title+'\n'+p.body)){
   busy=true; sequence++; b.disabled=true;
   api('deliver/'+id,p).then(x=>notify(x.status)).catch(e=>error(e.message)).finally(()=>{busy=false;b.disabled=false;refresh()});
  }
 }
 if(b.id==='download')download(selected).catch(e=>error(e.message));
 if(b.id==='back')show('audit');
 if(b.id==='approve'||b.id==='confirm'){
  const r=state.requests.find(x=>x.id===selected);
  const data={action:b.id==='approve'?'approve':'reject',note:$('reason')?.value||''};
  if(mode==='edit')data.edited={kind:r.original.kind,title:$('subject').value,destination:$('dest').value,body:$('text').value};
  submit('requests/'+r.id,data,data.action==='approve'?'Approved · Saved in Outputs':'Request rejected');
 }
});
async function refresh(){
 if(busy)return;
 const id=++sequence;
 try{
  const next=await api('state');
  if(id!==sequence)return;
  $('status').textContent='Local server';$('status').classList.add('ready');
  if(mode&&next.requests.some(x=>x.id===selected&&x.status==='pending'))return;
  if(JSON.stringify(next)!==JSON.stringify(state)||!$('content').children.length){
   mode='';state=next;render();
  }
 }catch(err){if(id===sequence){error(err.message);$('status').textContent='Disconnected';$('status').classList.remove('ready')}}
}
async function submit(url,data,message){
 if(busy)return;
 busy=true;sequence++;error('');$('demo').textContent='Working…';
 document.querySelectorAll('button').forEach(b=>b.disabled=true);
 try{
  const response=await api(url,data);
  mode='';selected=response.ids?.at(-1)||'';view='queue';notify(message);
 }catch(err){error(err.message)}
 finally{
  busy=false;$('demo').textContent='+  Run demo';document.querySelectorAll('button').forEach(b=>b.disabled=false);
  await refresh();
 }
}
function demo(){submit('demo',{},'3 proposals received through MCP')}
$('demo').onclick=demo;
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>show(b.dataset.view));
refresh();setInterval(refresh,3000);

async function download(id){
 const r=await fetch('/api/outputs/'+id,{headers:{Authorization:'Bearer '+token}});
 if(!r.ok)throw new Error('Could not download this output.');
 const a=document.createElement('a');
 a.href=URL.createObjectURL(await r.blob());
 a.download=state.requests.find(x=>x.id===id).output.kind==='email'?'draft.eml':'task.txt';
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}

$('ai').onclick=()=>{
 const kind=prompt('Type task or email','task');
 if(!['task','email'].includes(kind))return;
 const destination=prompt(kind==='task'?'Project (owner/repository)':'Recipient email');
 if(!destination)return;
 const instruction=prompt('What should the draft say?');
 if(instruction)submit('generate',{kind,destination,prompt:instruction},'Draft queued for review');
};
