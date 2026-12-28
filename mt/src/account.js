(() => {
  const $ = id => document.getElementById(id);
  const call = async (path, body) => {
    const r = await fetch('/api/' + path, body ? { method:'POST', headers:{ 'X-App':'1', 'Content-Type':'application/json' }, body:JSON.stringify(body) } : {});
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Server error');
    return d;
  };
  const input = 'style="border:1px solid #cbd5e1;border-radius:10px;padding:9px"';

  $('who').insertAdjacentHTML('afterend', '<button id="pw-open" class="px-3 py-2 rounded-xl border text-xs font-bold">Password</button>');
  document.body.insertAdjacentHTML('beforeend', `<dialog id="pw-box" style="border:0;border-radius:18px;padding:24px;width:min(360px,92vw)"><form id="pw-form" style="display:grid;gap:10px">
    <b>Change your password</b><input name="old" type="password" placeholder="Current password" autocomplete="current-password" required ${input}>
    <input name="new" type="password" minlength="8" placeholder="New password (8+ characters)" autocomplete="new-password" required ${input}>
    <button class="btn-brand px-3 py-2 rounded-lg font-bold">Save</button><button type="button" id="pw-close">Cancel</button></form></dialog>`);
  $('pw-open').onclick = () => $('pw-box').showModal();
  $('pw-close').onclick = () => { $('pw-form').reset(); $('pw-box').close(); };
  $('pw-form').onsubmit = async e => {
    e.preventDefault();
    try { await call('password', Object.fromEntries(new FormData(e.target))); $('pw-close').onclick(); showToast('Password changed'); }
    catch (x) { $('pw-close').onclick(); showToast(x.message); }
  };

  $('tab-users').insertAdjacentHTML('beforeend', `<div class="card-ui p-5 mt-4 text-xs" style="display:grid;gap:10px">
    <b>Reset a forgotten password</b><form id="rs-form" class="flex flex-wrap gap-2"><select id="rs-user" required aria-label="Account" ${input}></select>
    <input id="rs-pw" type="text" minlength="8" placeholder="New password" required ${input}><button class="btn-brand px-3 py-2 rounded-lg font-bold">Reset</button></form>
    <b>Backup</b><p>Contains all accounts, tasks and attendance. Keep it private.</p>
    <div><button id="bk" class="btn-brand px-3 py-2 rounded-lg font-bold">Download backup</button></div></div>`);
  const fill = () => {
    let users = []; try { users = JSON.parse(localStorage.getItem('marmik_users')) || []; } catch {}
    $('rs-user').innerHTML = users.filter(u => u.role !== 'admin').map(u => `<option value="${esc(u.id)}">${esc(u.name)} (${esc(u.email)})</option>`).join('');
  };
  const go = window.switchTab;
  window.switchTab = t => { go(t); if (t === 'users') fill(); };
  $('rs-form').onsubmit = async e => {
    e.preventDefault();
    try { await call(`users/${$('rs-user').value}/password`, { new:$('rs-pw').value }); $('rs-pw').value = ''; showToast('Password reset'); }
    catch (x) { showToast(x.message); }
  };
  $('bk').onclick = async () => {
    try {
      const url = URL.createObjectURL(new Blob([JSON.stringify(await call('backup'))], { type:'application/json' }));
      Object.assign(document.createElement('a'), { href:url, download:`marmiktask-backup-${localISO()}.json` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (x) { showToast(x.message); }
  };
})();
