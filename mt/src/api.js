
/* Flask API adapter: the server enforces every rule */
(() => {
  const U = 'marmik_users';
  const api = async (path, method='GET', body) => {
    const r = await fetch('/api/' + path, { method, headers:{ 'X-App':'1', 'Content-Type':'application/json' }, body: body && JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.error || 'Server error'), { status:r.status });
    return d;
  };
  let who = null, seen = { t:new Map(), a:new Map() }, queue = Promise.resolve();
  if (!localStorage.getItem(STORAGE_KEY + '_local_backup')) localStorage.setItem(STORAGE_KEY + '_local_backup', localStorage.getItem(STORAGE_KEY) || '');
  localStorage.setItem(U, JSON.stringify([{ id:'-', role:'admin', email:'' }]));

  const taskRows = () => new Map(ws().tasks.map(t => [t.id, { id:t.id, tenant:state.tenant, date:t.date, assignee:t.assignee, project:t.project, task:t.task, hours:Number(t.hours)||0, status:t.status, note:t.note||'' }]));
  const attRows = () => new Map(ws().attendance.flatMap(r => Object.entries(r.days).filter(([,c]) => c !== '–').map(([date,code]) => [r.staff+'|'+date, { tenant:state.tenant, staff:r.staff, date, code }])));
  let brandSeen = '';
  const brand = () => JSON.stringify({ name:ws().brandName || 'Marmik Studios', theme:ws().theme || state.theme || 'forest' });
  const changed = (now, old) => [...now].filter(([k,v]) => JSON.stringify(v) !== JSON.stringify(old.get(k)));

  async function pull() {
    const d = await api('data'); who = d.me; state.tenant = who.tenant;
    const t = d.tasks, a = d.attendance;
    const w = ws();
    w.tasks = t.map(x => ({ ...x, hours:Number(x.hours) }));
    const names = new Set([...a.map(x => x.staff), ...t.map(x => x.assignee), ...(who.role === 'staff' ? [who.link] : []), ...d.users.filter(u => u.role === 'staff' && u.approved).map(u => u.link)]);
    const picked = w.activeStaff;
    w.attendance = [...names].map(staff => ({ staff, days:Object.fromEntries(a.filter(x => x.staff === staff).map(x => [x.date, x.code])) }));
    w.activeStaff = who.role === 'staff' ? who.link : (names.has(picked) ? picked : w.attendance[0]?.staff || '');
    if (d.brand) { w.brandName = d.brand.name; w.theme = d.brand.theme; }
    brandSeen = brand(); applyBranding();
    seen = { t:taskRows(), a:attRows() };
    localStorage.setItem(U, JSON.stringify(who.role === 'admin' ? d.users : [who])); sessionStorage.setItem('uid', who.id);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); renderAll();
  }

  const localSave = saveState;
  window.saveState = () => {
    localSave();
    if (!who || who.role === 'client') return;
    const t = taskRows(), a = attRows(), old = seen; seen = { t, a };
    const look = brand(), newLook = who.role === 'admin' && look !== brandSeen; brandSeen = look;
    queue = queue.then(async () => {
      if (newLook) await api('branding', 'PUT', JSON.parse(look));
      for (const [id, row] of changed(t, old.t)) await api(old.t.has(id) ? 'tasks/' + id : 'tasks', old.t.has(id) ? 'PATCH' : 'POST', row);
      for (const id of old.t.keys()) if (!t.has(id)) await api('tasks/' + id, 'DELETE');
      for (const [, row] of changed(a, old.a)) if (who.role === 'admin' || row.code === 'L') await api('attendance', 'PUT', row);
    }).catch(async e => { showToast('Not saved: ' + e.message); await pull(); });
  };
  const fail = e => showToast(e.message);
  window.commitCleanRows = () => {
    const list = window.lastAnalysisResult;
    if (!list?.length) return showToast('Analyse a sheet first');
    const rows = list.filter(r => r.isOffDay || (r.hours > 0 && r.hours <= 24)).map(r => ({ date:r.date, assignee:r.assignee || 'Imported Staff', project:r.project, task:r.task, hours:r.hours, off:!!r.isOffDay,
      status: who.role === 'staff' && r.status === 'Completed' ? 'Review' : r.status }));
    list.batch ||= Date.now() + '-' + Math.random().toString(36).slice(2);
    queue = queue.then(async () => {
      const days = window.sheetDays?.text === document.getElementById('analyzer-textarea').value ? window.sheetDays.days : [];
      const x = await api('import', 'POST', { batch_id:list.batch, rows, days });
      window.lastAnalysisResult = null; await pull(); setEtlStep(3);
      showToast(`Added ${x.added}, skipped ${x.skipped + list.length - rows.length}`);
    }).catch(fail);
  };

  window.reviewTask = async (id, good) => {
    const why = document.getElementById('note-' + id).value.trim();
    try { await api(`tasks/${id}/review`, 'POST', { ok:good, why }); await pull(); showToast(good ? 'Approved' : 'Changes requested'); } catch (e) { fail(e); }
  };
  window.delUser = async id => {
    if (!window.confirm('Delete this account? Tasks and attendance are kept.')) return;
    try { await api('users/' + id, 'DELETE'); await pull(); switchTab('users'); showToast('Account deleted'); } catch (e) { fail(e); }
  };
  window.setUser = async (id, approved) => {
    try { await api('users/' + id, 'PATCH', { approved, link:document.getElementById('l-' + id).value }); await pull(); switchTab('users'); showToast(approved ? 'Access saved' : 'Access blocked'); } catch (e) { fail(e); }
  };

  async function start() {
    try { await pull(); } catch (e) { who = null; sessionStorage.removeItem('uid'); if (e.status !== 401) showToast(e.message); return landing(); }
    enter(); document.getElementById('tenant-switcher').hidden = true;
  }

  const view = window.authView;
  window.authView = mode => {
    view(mode);
    document.getElementById('auth').onsubmit = async e => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(e.target)), say = m => document.getElementById('err').textContent = m;
      try {
        await api(mode === 'register' ? 'register' : 'login', 'POST', d);
        if (mode === 'register') { window.authView('login'); return say('Account created. Wait for admin approval.'); }
        await start();
      } catch (x) { say(x.message); }
    };
  };
  window.switchTenant = () => showToast('Your account belongs to one workspace');
  window.logout = async () => { await queue; await api('logout', 'POST', {}); sessionStorage.removeItem('uid'); localStorage.removeItem(U); location.reload(); };
  window.resetDemoData = () => showToast('Reset is turned off in cloud mode');
  window.addUser = async e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    try { await api('users', 'POST', d); await pull(); switchTab('users'); showToast('Account created. They can log in now.'); } catch (x) { fail(x); }
  };
  addEventListener('focus', () => { if (who && !document.querySelector('input:focus,textarea:focus')) queue = queue.then(pull).catch(() => {}); });
  addEventListener('DOMContentLoaded', () => start());
})();
