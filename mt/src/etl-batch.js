
(() => {
const $=id=>document.getElementById(id), F=['date','staff','project','task','hours','start','end','status'];
const RX={date:/date|day/,staff:/staff|name|assignee|employee|resource/,project:/project|client/,task:/task|work|activity|description|particular/,hours:/hour|hrs|duration|time spent/,start:/start|in time|from|^in$/,end:/\bend\b|end time|out time|^to$|^out$/,status:/status|remark/};
const STRICT={date:/^date$/,task:/^(task|task description|work done)$/,hours:/^(total )?hours$/,start:/^start( time)?$/,end:/^end( time)?$/};
let sources=[];
const isSheet=g=>g.slice(0,10).some(r=>['task','start'].every(k=>r.some(c=>c.toLowerCase().startsWith(k)))&&r.some(c=>/^(present|attendance)/i.test(c)));
const me=()=>{try{return JSON.parse(localStorage.getItem('marmik_users')).find(u=>String(u.id)===sessionStorage.getItem('uid'))}catch{return null}};
const pad=n=>String(n).padStart(2,'0');
const str=v=>{if(!(v instanceof Date))return String(v??'').trim();const d=new Date(v.getTime()+30000);
 return d.getFullYear()<1901?pad(d.getHours())+':'+pad(d.getMinutes()):`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`};

function addSource(label,grid,file){
 grid=grid.map(r=>r.map(str)).filter(r=>r.some(Boolean));if(grid.length<2)return;
 if(isSheet(grid)){const who=me()?.role==='staff'?me().link:inferStaffFromFileName(file)||ws().activeStaff||'Imported Staff',d=convert(grid,who,localISO());
  sources.push({label,auto:true,ok:true,head:0,staff:who,map:{date:0,staff:1,project:2,task:3,hours:4,start:-1,end:-1,status:5},days:d.days,
   grid:[['Date','Staff','Project','Task','Hours','Status'],...d.rows.map(r=>[r.date,r.assignee,r.project,r.task,String(r.hours),r.status])]});return}
 let head=grid.slice(0,10).findIndex(r=>r.filter(c=>Object.values(RX).some(x=>x.test(c.toLowerCase()))).length>=2);if(head<0)head=0;
 const s={label,grid,head,staff:inferStaffFromFileName(file)||ws().activeStaff||''};guess(s);
 const h=grid[head].map(c=>c.toLowerCase()),has=k=>h.some(c=>STRICT[k].test(c));
 s.ok=has('date')&&has('task')&&(has('hours')||(has('start')&&has('end')));sources.push(s)}
function guess(s){const h=s.grid[s.head].map(c=>c.toLowerCase());s.map={};F.forEach(k=>s.map[k]=h.findIndex(c=>RX[k].test(c)))}

async function load(files){sources=[];const bad=[];
 for(const f of files){try{const text=/\.(csv|txt|tsv)$/i.test(f.name);
  if(text){const lines=(await f.text()).replace(/^\ufeff/,'').split(/\r?\n/),d=lines[0].includes('\t')?'\t':',';addSource(f.name,lines.map(l=>splitCsvLine(l,d)),f.name)}
  else{const wb=XLSX.read(new Uint8Array(await f.arrayBuffer()),{type:'array',cellDates:true});
   let tabs=wb.SheetNames.map(n=>[n,XLSX.utils.sheet_to_json(wb.Sheets[n],{header:1,raw:true,defval:''})]);const own=tabs.filter(t=>isSheet(t[1].map(r=>r.map(str))));if(own.length)tabs=own;
   tabs.forEach(([n,g])=>addSource(tabs.length>1?f.name+' / '+n:f.name,g,f.name))}
 }catch{bad.push(f.name)}}
 $('analyzer-file-status').textContent=`${sources.length} sheet(s) from ${files.length} file(s)`+(bad.length?`. Could not read: ${bad.join(', ')}`:'');draw();build()}

function draw(){$('etl-map').innerHTML=sources.map((s,i)=>s.auto?`<div class="src"><b>${esc(s.label)}</b> Tasksheet converted automatically for ${esc(s.staff)}: ${s.grid.length-1} task rows</div>`:`<div class="src"><b>${esc(s.label)}</b> ${s.ok?'Columns confirmed':'<span style="color:#b45309;font-weight:700">Please confirm the columns</span>'}
<div class="f"><label>Header row <input type="number" min="1" max="${s.grid.length}" value="${s.head+1}" style="width:60px" onchange="etlSet(${i},'head',this.value)"></label>
${F.map(k=>`<label>${k} <select onchange="etlSet(${i},'${k}',this.value)"><option value="-1">none</option>${s.grid[s.head].map((c,j)=>`<option value="${j}" ${s.map[k]===j?'selected':''}>${esc(c||'Column '+(j+1))}</option>`).join('')}</select></label>`).join('')}
<label>Staff if blank <input value="${esc(s.staff)}" onchange="etlSet(${i},'staff_default',this.value)"></label></div>
<small>First row: ${esc((s.grid[s.head+1]||[]).join(' | ').slice(0,160))}</small><br>${s.ok?'':`<button class="btn-brand px-3 py-1.5 rounded-lg font-bold" onclick="etlOk(${i})">Confirm columns</button>`}</div>`).join('')}
window.etlSet=(i,k,v)=>{const s=sources[i];if(k==='head'){s.head=Math.min(Math.max(1,+v||1),s.grid.length)-1;guess(s)}else if(k==='staff_default')s.staff=v.trim();else s.map[k]=+v;s.ok=false;draw();build()};
window.etlOk=i=>{const m=sources[i].map;if(m.date<0||m.task<0||(m.hours<0&&(m.start<0||m.end<0)))return showToast('Choose Date, Task, and Hours or both Start and End');sources[i].ok=true;draw();build()};

function build(){const sum=$('etl-sum');window.lastAnalysisResult=null;$('analyzer-textarea').value='';
 if(!sources.length||sources.some(s=>!s.ok)){sum.innerHTML=sources.length?'<p>Confirm every sheet to see the summary.</p>':'';renderAnalyzerPreview();return}
 const u=me(),q=v=>'"'+String(v).replace(/"/g,"'").replace(/\s+/g,' ')+'"',out=['Date,Staff,Project,Task,Hours,Start,End,Status'],from=[];let blank=0;
 sources.forEach(s=>s.grid.slice(s.head+1).forEach(r=>{const g=k=>s.map[k]>=0?r[s.map[k]]||'':'';if(!/\d/.test(g('date'))){blank++;return}
  const who=u?.role==='staff'?u.link:g('staff')||s.staff||'Imported Staff';from.push(s.label);
  out.push([g('date'),who,g('project'),g('task'),g('hours'),g('start'),g('end'),g('status')].map(q).join(','))}));
 if(from.length){$('analyzer-textarea').value=out.join('\n');runTasksheetAnalysis()}
 window.sheetDays={text:$('analyzer-textarea').value,days:sources.flatMap(s=>s.days||[])};
 const t={};(window.lastAnalysisResult||[]).forEach((r,i)=>{const x=t[r.assignee]||={rows:0,hours:0,off:0,flag:0,files:new Set()};x.rows++;x.files.add(from[i]);if(r.isOffDay)x.off++;else x.hours+=r.hours||0;if(r.warnings.length)x.flag++});
 sum.innerHTML=`<b>Per-staff summary, nothing saved yet</b><table><tr><th>Staff</th><th>Files</th><th>Rows</th><th>Hours</th><th>Off days</th><th>Flagged</th></tr>${Object.entries(t).map(([n,x])=>`<tr><td>${esc(n)}</td><td>${esc([...x.files].join(', '))}</td><td>${x.rows}</td><td>${x.hours.toFixed(1)}</td><td>${x.off}</td><td>${x.flag}</td></tr>`).join('')}</table>
 <p>${blank?blank+' row(s) without a date were left out. ':''}${from.length>2000?'More than 2000 rows: import fewer files at a time.':'Check the preview, then commit.'}</p>`}

$('csv-file-input').multiple=true;
$('csv-dropzone').insertAdjacentHTML('afterend','<div id="etl-map"></div><div id="etl-sum"></div>');
$('analyzer-textarea').insertAdjacentHTML('afterend','<button class="px-3 py-1.5 rounded-lg border text-xs font-bold" id="etl-paste">Map columns of pasted text</button>');
$('etl-paste').onclick=()=>{const l=$('analyzer-textarea').value.split(/\r?\n/),d=l[0].includes('\t')?'\t':',';sources=[];addSource('Pasted text',l.map(x=>splitCsvLine(x,d)),'');draw();build()};
const auto=$('auto-etl-toggle');if(auto){auto.checked=false;(auto.closest('label')||auto).style.display='none'}
addEventListener('change',e=>{if(e.target.id==='csv-file-input'){e.stopImmediatePropagation();load([...e.target.files]).then(()=>e.target.value='')}},true);
addEventListener('drop',e=>{if(e.target.closest?.('#csv-dropzone')){e.preventDefault();e.stopImmediatePropagation();load([...e.dataTransfer.files])}},true);

/* sign-off summary */
$('portal-grid').insertAdjacentHTML('beforebegin','<div id="so-bar" class="card-ui p-4"><b>Client sign-off summary</b><div class="flex flex-wrap gap-2 items-center"><select id="so-p" aria-label="Project"></select><label>From <input id="so-a" type="date"></label><label>To <input id="so-b" type="date"></label><button class="btn-brand px-3 py-2 rounded-lg font-bold" onclick="signoff()">Print / Save PDF</button></div></div>');
const fill=()=>{const sel=$('so-p'),old=sel.value;sel.innerHTML=[...new Set(ws().tasks.map(t=>t.project))].map(p=>`<option>${esc(p)}</option>`).join('');if(old)sel.value=old};
const rp=window.renderPortal;window.renderPortal=(...a)=>{rp(...a);fill()};
$('so-b').value=localISO();$('so-a').value=localISO().slice(0,8)+'01';
window.signoff=async()=>{const p=$('so-p').value,a=$('so-a').value,b=$('so-b').value;if(!p||!a||!b||a>b)return showToast('Choose a project and a valid date range');
 const r=await fetch('/api/summary?'+new URLSearchParams({project:p,from:a,to:b})),d=await r.json();if(!r.ok)return showToast(d.error);
 const table=(title,list)=>`<h2>${title} (${list.length})</h2>${list.length?`<table><tr><th>Date</th><th>Deliverable</th><th>Status</th><th>Hours</th></tr>${list.map(t=>`<tr><td>${esc(t.date)}</td><td>${esc(t.task)}</td><td>${esc(t.status)}</td><td>${t.hours}</td></tr>`).join('')}</table>`:'<p>None</p>'}`;
 const done=d.tasks.filter(t=>t.status==='Completed'),open=d.tasks.filter(t=>t.status!=='Completed');
 $('signoff').innerHTML=`<h1>${esc(p)}: sign-off summary</h1><p>${esc(a)} to ${esc(b)}. Prepared ${localISO()}.</p>
<h2>Total hours: ${d.hours}</h2><table><tr><th>Present (P)</th><th>Half day (H)</th><th>Short (A)</th><th>Leave (L)</th></tr><tr><td>${d.codes.P}</td><td>${d.codes.H}</td><td>${d.codes.A}</td><td>${d.codes.L}</td></tr></table>
<small>Staff-days for people who worked on this project. P, H and A reflect each day's total hours across all their work.</small>${table('Approved',done)}${table('Pending',open)}<div class="sign"><div>Client name and signature</div><div>Date</div></div>`;
 document.body.classList.add('printing-signoff');window.print()};
addEventListener('afterprint',()=>document.body.classList.remove('printing-signoff'));
})();
