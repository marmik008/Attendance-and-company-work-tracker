
(() => {
const KEY='marmik_users', load=()=>{try{return JSON.parse(localStorage.getItem(KEY))||[]}catch{return[]}}, save=u=>localStorage.setItem(KEY,JSON.stringify(u));
const me=()=>{const u=load().find(x=>x.id===sessionStorage.getItem('uid'));return u&&u.approved?u:null};
const role=()=>me()?.role, admin=()=>role()==='admin', same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
const mine=t=>{const u=me();return !!u&&(admin()||(u.tenant===state.tenant&&(u.role==='staff'?same(t.assignee,u.link):u.link.split(',').some(p=>same(p.trim(),t.project)))))};
const TABS={admin:['dashboard','worklog','attendance','analyzer','portal','audit','users'],staff:['dashboard','worklog','attendance','analyzer'],client:['portal']};
const deny=()=>showToast('Your role cannot do that');
const hash=async(p,salt)=>{const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(p),'PBKDF2',false,['deriveBits']);
 return [...new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:new TextEncoder().encode(salt),iterations:100000},k,256))].join('.')};

/* scoped reading */
const realWs=ws; let scoped=false;
ws=()=>{const w=realWs(); if(!scoped||admin())return w; const u=me();
 return {...w,activeStaff:u?.link,tasks:w.tasks.filter(mine),attendance:w.attendance.filter(a=>role()==='staff'&&same(a.staff,u.link)),audit:w.audit.filter(a=>u&&a.by===u.id)}};
const wrap=(n,f)=>{const old=window[n];window[n]=(...a)=>f(old,...a)};
['renderDashboard','renderWorkLog','renderAttendance','renderPortal','renderAudit','exportCSV','populateStaffSelectors'].forEach(n=>wrap(n,(f,...a)=>{scoped=true;try{return f(...a)}finally{scoped=false}}));

/* guarded writing */
['cycleAttendance','addStaffMember','switchTenant','saveBranding','resetDemoData','openBrandingDrawer'].forEach(n=>wrap(n,(f,...a)=>admin()?f(...a):deny()));
const own=id=>{const t=realWs().tasks.find(x=>x.id===id);return t&&mine(t)?t:null};
['saveInlineTask','deleteTask'].forEach(n=>wrap(n,(f,id)=>{const t=own(id);return admin()||(role()==='staff'&&t&&t.status!=='Completed')?f(id):deny()}));
wrap('updateTaskStatus',(f,id,s)=>{const t=own(id);
 const ok=admin()||(t&&(role()==='staff'?t.status!=='Completed'&&s!=='Completed':role()==='client'&&t.status==='Review'&&['Completed','In Progress'].includes(s)));
 if(ok)return f(id,s); deny();renderWorkLog()});
wrap('reviewTask',(f,id,ok)=>(admin()||role()==='client')&&own(id)?.status==='Review'?f(id,ok):deny());
wrap('addManualTask',(f,e)=>{e.preventDefault();if(role()==='client'||!me())return deny();if(role()==='staff')document.getElementById('f-staff').value=me().link;f(e)});
wrap('commitCleanRows',(f,...a)=>{if(role()==='client'||!me())return deny();if(role()==='staff')(window.lastAnalysisResult||[]).forEach(r=>{r.assignee=me().link;if(r.status==='Completed')r.status='Review'});f(...a)});
wrap('quickCheckIn',f=>{if(role()!=='staff')return f();logAudit('Check-In',me().link+' checked in');renderDashboard();showToast('Checked in')});
wrap('logAudit',(f,a,d)=>{f(a,d);realWs().audit[0].by=me()?.id;saveState()});

/* users tab */
document.querySelector('main').insertAdjacentHTML('beforeend','<section id="tab-users" class="tab-panel hidden"><div class="card-ui p-5"><h2 class="font-bold">People and access</h2><div id="users"></div></div></section>');
document.querySelector('aside nav').insertAdjacentHTML('beforeend','<button data-tab="users" onclick="switchTab(\'users\')" class="nav-btn w-full flex items-center gap-3 px-3 py-2.5 rounded-lg"><i data-lucide="users" class="w-4 h-4"></i>People</button>');
document.querySelector('nav.fixed').insertAdjacentHTML('beforeend','<button onclick="switchTab(\'users\')" class="flex flex-col items-center gap-0.5 px-2 py-1"><i data-lucide="users" class="w-4 h-4"></i>People</button>');
document.querySelector('header > div:last-child').insertAdjacentHTML('beforeend','<span id="who"></span><button onclick="logout()" class="px-3 py-2 rounded-xl border text-xs font-bold">Log out</button>');
function renderUsers(){const box=document.getElementById('users');if(!admin()){box.innerHTML='';return}
 const form=`<form onsubmit="addUser(event)" class="space-y-2 text-xs"><b>Add a staff or client account (active immediately)</b>
 <select name="role" class="border rounded-lg p-2"><option value="staff">Staff</option><option value="client">Client</option></select>
 <input name="name" placeholder="Full name" required><input name="email" type="email" placeholder="Email" required><input name="pass" minlength="8" placeholder="Password (8+ characters)" required>
 <input name="link" placeholder="Staff: work-log name. Client: project names, separated by commas" required>
 <button class="btn-brand px-3 py-2 rounded-lg font-bold">Create account</button></form>`;
 box.innerHTML=form+(load().filter(u=>u.role!=='admin').map(u=>`<div class="border-t pt-3 text-xs space-y-2"><b>${esc(u.name)}</b> (${esc(u.role)}, ${esc(u.email)}, ${esc(u.tenant)}) ${u.approved?'Active':'Waiting for approval'}
 <input id="l-${u.id}" value="${esc(u.link)}" placeholder="${u.role==='staff'?'Name used in the work log':'Project names, separated by commas'}">
 <button class="btn-brand px-3 py-1.5 rounded-lg" onclick="setUser('${u.id}',true)">${u.approved?'Save':'Approve'}</button> <button class="border px-3 py-1.5 rounded-lg" onclick="setUser('${u.id}',false)">Block</button> <button class="border px-3 py-1.5 rounded-lg" style="color:#dc2626" onclick="delUser('${u.id}')">Delete</button></div>`).join('')||'<p class="text-xs">No staff or client accounts yet. Create one above.</p>')}
window.addUser=async e=>{e.preventDefault();if(!admin())return deny();
 const d=Object.fromEntries(new FormData(e.target)),email=d.email.trim().toLowerCase(),id=String(Date.now()),pw=await hash(d.pass,id),all=load();
 if(all.some(u=>u.email===email))return showToast('That email already has an account');
 all.push({id,name:d.name.trim(),email,pw,role:d.role==='client'?'client':'staff',tenant:state.tenant,approved:true,link:d.link.trim()});save(all);
 if(d.role==='staff'){ensureStaffRow(d.link.trim());saveState()}
 renderUsers();showToast('Account created. They can log in now.')};
window.setUser=(id,ok)=>{if(!admin())return deny();const all=load(),u=all.find(x=>x.id===id),link=document.getElementById('l-'+id).value.trim();
 if(ok&&!link)return showToast('Fill in the name or projects first');u.approved=ok;u.link=link;save(all);renderUsers();showToast(ok?'Access saved':'Access blocked')};
wrap('switchTab',(f,t)=>{if(!TABS[role()]?.includes(t))return deny();f(t);if(t==='users'){document.getElementById('page-title').textContent='People';renderUsers()}});

/* landing, login, register */
const gate=document.getElementById('gate');
window.landing=()=>{gate.hidden=false;gate.innerHTML=`<div class="w"><nav><span class="logo"><i>M</i>MarmikTask Cloud</span><span><button class="gl" onclick="authView('login')">Log in</button></span></nav>
<div class="hero lead"><div><h1>Work logged by your team, approved by your client.</h1><p>MarmikTask keeps daily tasks, attendance and deliverable sign-off together for studios and agencies.</p><button class="gb" onclick="authView('register')">Create account</button></div>
<div class="demo" aria-label="Example approval card"><small>Example: waiting for your approval</small><b>Homepage redesign</b><span>Logged by staff, 6.5 hours</span><div><em>Approve</em><i>Request changes</i></div></div></div>
<ol class="steps"><li><b>Staff log the work</b>Type tasks or import a sheet.</li><li><b>Attendance fills in</b>Logged hours mark each day.</li><li><b>Client signs off</b>They approve or ask for changes.</li></ol><div class="three"><div><h3>Admin</h3><p>Approve people, assign client projects, and manage attendance and branding.</p></div><div><h3>Staff</h3><p>Log your tasks, import tasksheets and send work for review.</p></div><div><h3>Client</h3><p>See progress on your projects, then approve work or ask for changes.</p></div></div></div>`};
window.authView=mode=>{const reg=mode==='register',first=!load().some(u=>u.role==='admin');
 gate.innerHTML=`<div class="w"><nav><span class="logo"><i>M</i>MarmikTask Cloud</span><button class="gl" onclick="landing()">Back</button></nav><div class="split"><div class="hero"><h1>One workspace for your team and clients.</h1><p>Admins manage access, staff log their work, and clients approve deliverables.</p></div><form id="auth"><h2><b>${reg?(first?'Set up the admin account':'Create account'):'Log in'}</b></h2>
${reg?`<input name="name" placeholder="Full name" required>${first?'':'<select name="role"><option value="staff">Staff</option><option value="client">Client</option></select><input type="hidden" name="tenant" value="marmik">'}`:''}
<input name="email" type="email" placeholder="Email" required><input name="pass" type="password" minlength="8" placeholder="Password (8+ characters)" required><p id="err" role="alert"></p><button class="gb">${reg?'Create account':'Log in'}</button>
<button type="button" onclick="authView('${reg?'login':'register'}')">${reg?'I already have an account':'Create an account'}</button></form></div></div>`;
 const pw=document.querySelector('#auth [name=pass]');pw.insertAdjacentHTML('afterend','<label class="show"><input type="checkbox"> Show password</label>');
 pw.nextSibling.firstChild.onchange=e=>pw.type=e.target.checked?'text':'password';
 document.getElementById('auth').onsubmit=async e=>{e.preventDefault();const d=Object.fromEntries(new FormData(e.target)),err=m=>document.getElementById('err').textContent=m,email=d.email.toLowerCase();
  const found=load().find(u=>u.email===email);
  if(reg){if(found)return err('That email is already registered.');const id=String(Date.now()),pw=await hash(d.pass,id),all=load(),isFirst=!all.some(u=>u.role==='admin');
   all.push({id,name:d.name.trim(),email,pw,role:isFirst?'admin':(d.role==='client'?'client':'staff'),tenant:d.tenant||'marmik',approved:isFirst,link:''});save(all);
   if(!isFirst){authView('login');return err('Account created. An admin must approve it before you can log in.')}sessionStorage.setItem('uid',id)}
  else{if(!found||found.pw!==await hash(d.pass,found.id))return err('Email or password is wrong.');if(!found.approved)return err('Your account is waiting for admin approval.');sessionStorage.setItem('uid',found.id)}
  enter()}};
window.enter=()=>{const u=me();if(!u)return landing();if(!admin())state.tenant=u.tenant;gate.hidden=true;
 document.querySelectorAll('aside nav button, nav.fixed button').forEach(b=>b.style.display=TABS[u.role].includes(b.getAttribute('onclick').split("'")[1])?'':'none');
 document.getElementById('tenant-switcher').hidden=!admin();document.querySelector('[onclick="openBrandingDrawer()"]').hidden=!admin();
 document.getElementById('active-staff-select').parentElement.hidden=!admin();
 const fs=document.getElementById('f-staff');fs.readOnly=u.role==='staff';fs.value=u.role==='staff'?u.link:'';
 document.getElementById('who').textContent=`${u.name} (${u.role})`;applyBranding();switchTab(TABS[u.role][0])};
window.logout=()=>{sessionStorage.removeItem('uid');location.reload()};
addEventListener('DOMContentLoaded',enter);
})();
