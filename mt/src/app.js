
    const STORAGE_KEY = 'marmiktask_cloud_v2_state';
    const STATUSES = ['Pending','In Progress','Review','Completed'];
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const localISO = (d = new Date()) => new Date(d - d.getTimezoneOffset()*60000).toISOString().slice(0,10);
    const addDays = (iso, n) => { const d = new Date(iso + 'T12:00'); d.setDate(d.getDate() + n); return localISO(d); };
    const monday = iso => addDays(iso, -((new Date(iso + 'T12:00').getDay() + 6) % 7));
    let weekStart = monday(localISO());
    const weekDates = () => [0,1,2,3,4,5,6].map(i => addDays(weekStart, i));
    const dayLabel = d => new Date(d + 'T12:00').toLocaleDateString('en-IN', { weekday:'short', day:'numeric', month:'short' });
    const recs = row => weekDates().map(d => row.days[d] || '–');
    const newId = () => Date.now() * 1000 + Math.floor(Math.random() * 1000);
    const CODES = ['P','H','A','L'];
    function normalizeRow(row) {
      row.days ||= {};
      (row.records || []).forEach((c, i) => row.days[addDays('2026-12-21', i)] ||= c);
      delete row.records;
      Object.keys(row.days).forEach(d => { if (!CODES.includes(row.days[d])) delete row.days[d]; });
      return row;
    }
    function migrate() { Object.values(state.workspaces).forEach(w => w.attendance.forEach(normalizeRow)); }
    function moveWeek(n) { weekStart = n ? addDays(weekStart, n * 7) : monday(localISO()); renderAll(); }
    const attCode = h => h >= 8.5 ? 'P' : h >= 5 ? 'H' : 'A';
    function syncAttendance(staff, date) {
      const row = ensureStaffRow(staff);
      if (!row) return;
      const h = ws().tasks.filter(t => t.date === date && t.assignee.toLowerCase() === row.staff.toLowerCase()).reduce((n,t) => n + Number(t.hours || 0), 0);
      row.days[date] = attCode(h);
    }
    const THEME_PRESETS = {
      forest:   { name:'Forest Green',     primary:'#065F46', hover:'#047857', soft:'#ECFDF5', sidebar:'linear-gradient(180deg,#022C22,#064E3B)', bg:'#F8FAFC' },
      navy:     { name:'Executive Navy',   primary:'#1E40AF', hover:'#1D4ED8', soft:'#EFF6FF', sidebar:'linear-gradient(180deg,#0F172A,#1E3A8A)', bg:'#F8FAFC' },
      slate:    { name:'Nordic Slate',     primary:'#334155', hover:'#1E293B', soft:'#F1F5F9', sidebar:'linear-gradient(180deg,#0F172A,#334155)', bg:'#F8FAFC' },
      espresso: { name:'Warm Espresso',    primary:'#92400E', hover:'#B45309', soft:'#FEF3C7', sidebar:'linear-gradient(180deg,#451A03,#78350F)', bg:'#FFFBEB' },
      violet:   { name:'Royal Violet',     primary:'#6D28D9', hover:'#7C3AED', soft:'#F5F3FF', sidebar:'linear-gradient(180deg,#2E1065,#4C1D95)', bg:'#F8FAFC' },
      crimson:  { name:'Crimson Velvet',   primary:'#BE123C', hover:'#E11D48', soft:'#FFF1F2', sidebar:'linear-gradient(180deg,#4C0519,#881337)', bg:'#F8FAFC' },
      teal:     { name:'Ocean Teal',       primary:'#0F766E', hover:'#0D9488', soft:'#F0FDFA', sidebar:'linear-gradient(180deg,#042F2E,#115E59)', bg:'#F8FAFC' },
      obsidian: { name:'Midnight Obsidian',primary:'#111827', hover:'#374151', soft:'#F3F4F6', sidebar:'linear-gradient(180deg,#030712,#111827)', bg:'#F8FAFC' }
    };

    function defaultState() {
      return {
        tenant: 'marmik',
        theme: 'forest',
        workspaces: {
          marmik: {
            brandName: 'Marmik Studios',
            activeStaff: 'Marmik',
            tasks: [
              { id: 1, date: '2026-12-22', assignee: 'Marmik', project: 'Brand Refresh', task: 'Design Bento Dashboard UI', hours: 8.5, status: 'Completed' },
              { id: 2, date: '2026-12-23', assignee: 'Hirak',  project: 'Auto-ETL',      task: 'CSV parser & start/end calc', hours: 6.5, status: 'In Progress' },
              { id: 3, date: '2026-12-24', assignee: 'Marmik', project: 'Client Portal', task: 'Deliverable approval flow', hours: 4.0, status: 'Review' },
              { id: 4, date: '2026-12-25', assignee: 'Riya',   project: 'Mobile UX',     task: 'Bottom navigation polish', hours: 5.0, status: 'Pending' }
            ],
            attendance: [
              { staff: 'Marmik', records: ['P', 'P', 'H', 'P', 'P'] },
              { staff: 'Hirak',  records: ['P', 'H', 'P', 'P', 'A'] },
              { staff: 'Riya',   records: ['P', 'P', 'P', 'H', 'P'] }
            ],
            audit: [
              { time: '10:15 AM', action: 'Workspace Ready', details: 'Loaded MarmikTask Cloud v2 Bento Edition' }
            ]
          },
          apex: {
            brandName: 'Apex Digital Lab',
            activeStaff: 'Aarav',
            tasks: [
              { id: 101, date: '2026-12-22', assignee: 'Aarav', project: 'SaaS Launch', task: 'Prepare pitch deck', hours: 8.5, status: 'Completed' }
            ],
            attendance: [
              { staff: 'Aarav', records: ['P', 'P', 'P', 'P', 'H'] }
            ],
            audit: [
              { time: '09:00 AM', action: 'Tenant Switched', details: 'Initialized Apex Digital Lab' }
            ]
          }
        }
      };
    }

    let state = (() => {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        return saved ? JSON.parse(saved) : defaultState();
      } catch { return defaultState(); }
    })();

    let lastUploadedFileName = '';
    let lastWorkbook = null;
    window.lastAnalysisResult = null;
    let toastTimer = null;
    let lastDeletedTask = null;
    let editingTaskId = null;

    function ws() { return state.workspaces[state.tenant]; }
    function saveState() { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { showToast('Could not save: browser storage is full or blocked'); } }
    function logAudit(action, details) {
      const time = new Date().toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' });
      ws().audit.unshift({ time, action, details });
      if (ws().audit.length > 50) ws().audit.pop();
      saveState();
    }
    function showToast(msg, onUndo = null) {
      const el = document.getElementById('toast');
      const msgEl = document.getElementById('toast-msg');
      const undoBtn = document.getElementById('toast-undo-btn');
      if (!el || !msgEl) return;
      msgEl.textContent = msg;
      if (onUndo && undoBtn) {
        undoBtn.classList.remove('hidden');
        undoBtn.onclick = () => { onUndo(); el.classList.add('hidden'); };
      } else if (undoBtn) {
        undoBtn.classList.add('hidden');
      }
      el.classList.remove('hidden');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => el.classList.add('hidden'), onUndo ? 4000 : 3000);
    }

    function applyBranding() {
      const t = THEME_PRESETS[ws().theme || state.theme] || THEME_PRESETS.forest;
      document.documentElement.style.setProperty('--brand-primary', t.primary);
      document.documentElement.style.setProperty('--brand-primary-hover', t.hover);
      document.documentElement.style.setProperty('--brand-soft', t.soft);
      document.documentElement.style.setProperty('--sidebar-bg', t.sidebar);
      document.documentElement.style.setProperty('--page-bg', t.bg);
      const name = ws().brandName || 'Marmik Studios';
      document.getElementById('brand-name-display').textContent = name;
      document.getElementById('brand-logo-box').textContent = name.charAt(0).toUpperCase();
      document.getElementById('brand-name-input').value = name;
      const sw = document.getElementById('tenant-switcher'); sw.value = state.tenant; sw.selectedOptions[0].textContent = name;
      const grid = document.getElementById('theme-preset-grid');
      if (grid) {
        grid.innerHTML = Object.entries(THEME_PRESETS).map(([key, th]) => `
          <button onclick="ws().theme='${key}';saveState();applyBranding();showToast('Applied ${th.name} theme')"
            class="p-2.5 rounded-xl border ${(ws().theme||state.theme)===key?'border-slate-900 ring-2 ring-slate-900/10':'border-slate-200'} flex items-center gap-2 text-left text-[11px] font-semibold hover:bg-slate-50">
            <span class="w-4 h-4 rounded-full flex-shrink-0" style="background:${th.primary}"></span>
            <span class="truncate">${th.name}</span>
          </button>`).join('');
      }
    }

    function openBrandingDrawer() { document.getElementById('branding-drawer').classList.remove('hidden'); }
    function closeBrandingDrawer() { document.getElementById('branding-drawer').classList.add('hidden'); }
    function saveBranding() {
      ws().brandName = document.getElementById('brand-name-input').value.trim() || 'Marmik Studios';
      saveState(); applyBranding(); closeBrandingDrawer(); showToast('Branding saved!');
    }
    function resetDemoData() {
      state = defaultState(); migrate(); saveState(); applyBranding(); renderAll(); closeBrandingDrawer(); showToast('Demo data reset');
    }
    function switchTenant(tenantKey) {
      if (!state.workspaces[tenantKey]) return;
      state.tenant = tenantKey; saveState(); applyBranding(); renderAll(); showToast('Switched to ' + ws().brandName);
    }

    function switchTab(tab) {
      document.querySelectorAll('.tab-panel').forEach(p => { p.classList.add('hidden'); p.classList.remove('tab-animate'); });
      const active = document.getElementById('tab-' + tab);
      if (active) { active.classList.remove('hidden'); void active.offsetWidth; active.classList.add('tab-animate'); }
      document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('nav-active'));
      document.querySelector(`.nav-btn[data-tab="${tab}"]`)?.classList.add('nav-active');
      document.querySelectorAll('nav.fixed button').forEach(b => { const on = b.getAttribute('onclick')?.includes("'" + tab + "'"); b.style.color = on ? 'var(--brand-primary)' : ''; b.style.fontWeight = on ? '800' : ''; on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); });
      const titles = { dashboard:'Executive Dashboard', worklog:'Daily Work Log', attendance:'Attendance Matrix', analyzer:'Upload & Auto-ETL', portal:'Client Portal', audit:'Audit Log' };
      document.getElementById('page-title').textContent = titles[tab] || 'Dashboard';
      renderAll();
    }

    function statusBadge(s) {
      if (s === 'Completed') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      if (s === 'In Progress') return 'bg-sky-50 text-sky-700 border-sky-200';
      if (s === 'Review') return 'bg-amber-50 text-amber-700 border-amber-200';
      return 'bg-slate-100 text-slate-600 border-slate-200';
    }
    function attBadge(c) {
      if (c === 'P' || c === 'R') return 'bg-emerald-100 text-emerald-800';
      if (c === 'H') return 'bg-amber-100 text-amber-800';
      if (c === '–') return 'bg-slate-100 text-slate-400';
      if (c === 'L') return 'bg-sky-100 text-sky-800';
      if (c === '–') return 'bg-slate-100 text-slate-400';
      return 'bg-rose-100 text-rose-800';
    }

    function populateStaffSelectors() {
      const sel = document.getElementById('active-staff-select');
      if (!sel) return;
      const names = ws().attendance.map(a => a.staff);
      sel.innerHTML = names.map(n => `<option value="${esc(n)}" ${n===ws().activeStaff?'selected':''}>${esc(n)}</option>`).join('');
    }
    function ensureStaffRow(name) {
      const clean = (name || '').trim();
      if (!clean) return null;
      let row = ws().attendance.find(a => a.staff.toLowerCase() === clean.toLowerCase());
      if (!row) {
        row = { staff: clean, days: {} };
        ws().attendance.push(row);
      }
      return row;
    }

    function renderDashboard() {
      const tasks = ws().tasks;
      const total = tasks.length;
      const completed = tasks.filter(t => t.status === 'Completed').length;
      const hours = tasks.reduce((s, t) => s + (Number(t.hours) || 0), 0);
      document.getElementById('kpi-total').textContent = total;
      document.getElementById('kpi-completed').textContent = completed;
      document.getElementById('kpi-hours').textContent = hours.toFixed(1) + 'h';
      document.getElementById('kpi-staff').textContent = ws().attendance.length;

      const pct = total ? Math.round((completed / total) * 100) : 0;
      document.getElementById('donut-arc').setAttribute('stroke-dasharray', `${pct}, 100`);
      document.getElementById('donut-text').textContent = `${pct}%`;

      const legend = document.getElementById('donut-legend');
      if (legend) {
        const counts = {
          Completed: tasks.filter(t => t.status === 'Completed').length,
          'In Progress': tasks.filter(t => t.status === 'In Progress').length,
          Review: tasks.filter(t => t.status === 'Review').length,
          Pending: tasks.filter(t => t.status === 'Pending').length
        };
        const dots = { Completed:'bg-emerald-500', 'In Progress':'bg-sky-500', Review:'bg-amber-500', Pending:'bg-slate-400' };
        legend.innerHTML = Object.entries(counts).map(([k, v]) => `
          <div class="flex items-center justify-between px-2 py-1 rounded-lg bg-slate-50">
            <span class="flex items-center gap-1.5 text-slate-600"><span class="w-2 h-2 rounded-full ${dots[k]}"></span>${k}</span>
            <span class="font-bold text-slate-900">${v}</span>
          </div>`).join('');
      }

      document.getElementById('dashboard-recent').innerHTML = ws().audit.slice(0, 5).map(a => `
        <li class="py-2 flex items-center justify-between gap-2">
          <div class="min-w-0">
            <p class="font-semibold text-slate-800 truncate">${esc(a.action)}</p>
            <p class="text-[11px] text-slate-500 truncate">${esc(a.details)}</p>
          </div>
          <span class="text-[10px] text-slate-400 whitespace-nowrap">${esc(a.time)}</span>
        </li>`).join('');

      document.getElementById('dashboard-team-strip').innerHTML = ws().attendance.map(row => {
        const present = recs(row).filter(c => c === 'P' || c === 'R').length;
        return `
          <div class="p-3.5 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] card-interactive flex items-center justify-between gap-3">
            <div class="min-w-0">
              <p class="text-xs font-bold text-slate-900 truncate">${esc(row.staff)}</p>
              <p class="text-[10px] text-slate-500">${present} full days</p>
            </div>
            <div class="flex gap-1">
              ${recs(row).map(c => `<span class="w-5 h-5 rounded-md text-[9px] font-bold flex items-center justify-center ${attBadge(c)}">${esc(c)}</span>`).join('')}
            </div>
          </div>`;
      }).join('');
    }

    function setWorklogView(view) {
      const tw = document.getElementById('worklog-table-wrap');
      const kw = document.getElementById('worklog-kanban-wrap');
      const bt = document.getElementById('btn-view-table');
      const bk = document.getElementById('btn-view-kanban');
      if (view === 'kanban') {
        tw.classList.add('hidden'); kw.classList.remove('hidden');
        bk.className = 'px-3 py-1.5 rounded-xl text-xs font-semibold badge-brand';
        bt.className = 'px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 text-slate-600';
      } else {
        kw.classList.add('hidden'); tw.classList.remove('hidden');
        bt.className = 'px-3 py-1.5 rounded-xl text-xs font-semibold badge-brand';
        bk.className = 'px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 text-slate-600';
      }
    }

    function renderWorkLog() {
      const q = (document.getElementById('worklog-search')?.value || '').toLowerCase();
      const sf = document.getElementById('worklog-status-filter')?.value || 'All';
      const filtered = ws().tasks.filter(t => {
        const matchQ = !q || `${esc(t.assignee)} ${esc(t.project)} ${esc(t.task)}`.toLowerCase().includes(q);
        const matchS = sf === 'All' || t.status === sf;
        return matchQ && matchS;
      });

      const tbody = document.getElementById('worklog-tbody');
      if (tbody) {
        tbody.innerHTML = filtered.map(t => editingTaskId === t.id ? `
          <tr class="bg-emerald-50/40">
            <td class="p-2"><input id="edit-date-${t.id}" type="date" value="${esc(t.date)}" class="px-2 py-1 border rounded text-xs w-full" /></td>
            <td class="p-2 font-semibold">${esc(t.assignee)}</td>
            <td class="p-2"><input id="edit-proj-${t.id}" type="text" value="${esc(t.project)}" class="px-2 py-1 border rounded text-xs w-full" /></td>
            <td class="p-2"><input id="edit-task-${t.id}" type="text" value="${esc(t.task)}" class="px-2 py-1 border rounded text-xs w-full" /></td>
            <td class="p-2"><input id="edit-hrs-${t.id}" type="number" step="0.5" value="${esc(t.hours)}" class="px-2 py-1 border rounded text-xs w-16" /></td>
            <td class="p-2">${esc(t.status)}</td>
            <td class="p-2 text-right whitespace-nowrap space-x-1">
              <button onclick="saveInlineTask(${t.id})" class="px-2 py-1 rounded bg-emerald-700 text-white font-semibold">Save</button>
              <button onclick="editingTaskId=null;renderWorkLog()" class="px-2 py-1 rounded border text-slate-600">Cancel</button>
            </td>
          </tr>` : `
          <tr class="hover:bg-slate-50 cursor-pointer" ondblclick="editingTaskId=${t.id};renderWorkLog()" title="Double-click to edit inline">
            <td class="p-3 whitespace-nowrap">${esc(t.date)}</td>
            <td class="p-3 font-semibold">${esc(t.assignee)}</td>
            <td class="p-3">${esc(t.project)}</td>
            <td class="p-3">${esc(t.task)}</td>
            <td class="p-3 font-semibold">${Number(t.hours).toFixed(1)}h</td>
            <td class="p-3">
              <select onchange="updateTaskStatus(${t.id}, this.value)" class="px-2 py-1 rounded-lg border text-[11px] font-semibold ${statusBadge(t.status)}">
                ${['Pending','In Progress','Review','Completed'].map(s => `<option value="${s}" ${s===t.status?'selected':''}>${s}</option>`).join('')}
              </select>
            </td>
            <td class="p-3 text-right whitespace-nowrap space-x-2">
              <button onclick="editingTaskId=${t.id};renderWorkLog()" class="text-slate-500 hover:text-slate-800 font-semibold">Edit</button>
              <button onclick="deleteTask(${t.id})" class="text-rose-500 hover:text-rose-700 font-semibold">Delete</button>
            </td>
          </tr>`).join('') || `<tr><td colspan="7" class="p-6 text-center text-slate-400">No tasks match your filter.</td></tr>`;
      }

      const kbn = document.getElementById('worklog-kanban-wrap');
      if (kbn) {
        kbn.innerHTML = ['Pending', 'In Progress', 'Review', 'Completed'].map(col => {
          const items = filtered.filter(t => t.status === col);
          return `
            <div data-status="${col}" ondragover="event.preventDefault();this.classList.add('kanban-drop-active')" ondragleave="this.classList.remove('kanban-drop-active')" ondrop="handleKanbanDrop(event, '${col}', this)" class="p-3 rounded-2xl bg-slate-50 border-2 border-dashed border-slate-200 space-y-2 min-h-[180px] transition">
              <div class="flex items-center justify-between text-xs font-bold text-slate-700">
                <span>${col}</span>
                <span class="px-2 py-0.5 rounded-full bg-white border text-[10px]">${items.length}</span>
              </div>
              ${items.map(t => `
                <div draggable="true" ondragstart="event.dataTransfer.setData('text/plain', '${t.id}')" class="p-3 rounded-xl bg-white border border-slate-200 shadow-sm text-xs space-y-1 cursor-grab active:cursor-grabbing hover:border-slate-300 transition">
                  <p class="font-bold text-slate-900">${esc(t.task)}</p>
                  <p class="text-[11px] text-slate-500">${esc(t.assignee)} · ${esc(t.project)} · ${Number(t.hours).toFixed(1)}h</p>
                </div>`).join('')}
            </div>`;
        }).join('');
      }
    }

    function addManualTask(e) {
      e.preventDefault();
      const date = document.getElementById('f-date').value;
      const assignee = document.getElementById('f-staff').value.trim();
      const project = document.getElementById('f-project').value.trim();
      const task = document.getElementById('f-task').value.trim();
      const hours = Number(document.getElementById('f-hours').value) || 1;
      ws().tasks.unshift({ id: newId(), date, assignee, project, task, hours, status: 'Pending' });
      syncAttendance(assignee, date);
      logAudit('Task Added', `${assignee} logged "${task}" (${hours}h)`);
      e.target.reset();
      document.getElementById('f-date').value = localISO();
      renderAll();
      showToast(`Added task & synced ${assignee} to Attendance`);
    }

    function saveInlineTask(id) {
      const t = ws().tasks.find(x => x.id === id);
      if (!t) return;
      t.date = document.getElementById(`edit-date-${id}`).value || t.date;
      t.project = document.getElementById(`edit-proj-${id}`).value.trim() || t.project;
      t.task = document.getElementById(`edit-task-${id}`).value.trim() || t.task;
      t.hours = Number(document.getElementById(`edit-hrs-${id}`).value || t.hours);
      editingTaskId = null;
      syncAttendance(t.assignee, t.date); logAudit('Task Edited', `Updated "${t.task}" (${t.hours}h)`); renderAll(); showToast('Task updated');
    }

    function handleKanbanDrop(e, newStatus, el) {
      e.preventDefault(); el.classList.remove('kanban-drop-active');
      const id = Number(e.dataTransfer.getData('text/plain'));
      if (id) updateTaskStatus(id, newStatus);
    }

    function updateTaskStatus(id, status) {
      const t = ws().tasks.find(x => x.id === id);
      if (!t) return;
      t.status = status; saveState(); logAudit('Status Updated', `${t.task} → ${status}`); renderDashboard(); renderWorkLog();
    }

    function deleteTask(id) {
      const idx = ws().tasks.findIndex(x => x.id === id);
      if (idx < 0) return;
      lastDeletedTask = { item: ws().tasks[idx], index: idx };
      const list = ws().tasks; list.splice(idx, 1); saveState(); renderAll();
      showToast('Task deleted', () => {
        if (!lastDeletedTask) return;
        list.splice(lastDeletedTask.index, 0, lastDeletedTask.item);
        lastDeletedTask = null; saveState(); renderAll(); showToast('Task restored');
      });
    }

    function exportCSV() {
      const cell = v => { let x = String(v ?? ''); if (/^[=+\-@\t\r]/.test(x)) x = "'" + x; return '"' + x.replace(/"/g, '""') + '"'; };
      const lines = ['date,staff,project,task,status,hours', ...ws().tasks.map(t => [t.date, t.assignee, t.project, t.task, t.status, t.hours].map(cell).join(','))];
      const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type:'text/csv' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'marmiktask_export.csv'; a.click();
    }

    function pickWeek(d) { if (d) { weekStart = monday(d > localISO() ? localISO() : d); renderAll(); } }
    function renderAttendance() {
      const tbody = document.getElementById('attendance-tbody');
      if (!tbody) return;
      const days = weekDates(), current = weekStart >= monday(localISO());
      document.getElementById('week-label').textContent = `${current ? 'This week: ' : ''}${dayLabel(days[0])} to ${dayLabel(days[6])}, ${days[6].slice(0,4)}`;
      document.getElementById('week-next').disabled = current;
      document.getElementById('week-pick').max = localISO();
      document.querySelectorAll('[data-day]').forEach(th => th.textContent = dayLabel(weekDates()[th.dataset.day]));
      tbody.innerHTML = ws().attendance.map((row, ri) => {
        const present = recs(row).filter(c => c === 'P' || c === 'R').length;
        return `
          <tr class="hover:bg-slate-50">
            <td class="p-3 font-bold text-slate-900">${esc(row.staff)}</td>
            ${recs(row).map((code, i) => `
              <td class="p-3 text-center">
                <button onclick="cycleAttendance(${ri}, ${i})" aria-label="${esc(row.staff)} ${dayLabel(weekDates()[i])}: ${esc(code)}" class="w-8 h-8 rounded-lg font-bold text-xs ${attBadge(code)} hover:scale-105 transition">${esc(code)}</button>
              </td>`).join('')}
            <td class="p-3 text-center font-bold text-slate-800">${present}</td>
          </tr>`;
      }).join('');
    }
    function cycleAttendance(staff, idx) {
      const row = ws().attendance[staff];
      if (!row) return;
      row.days ||= {};
      const order = ['P','H','A','L'];
      const date = weekDates()[idx];
      const cur = order.indexOf(row.days[date]);
      row.days[date] = order[(cur + 1) % order.length];
      saveState(); renderAttendance(); renderDashboard();
    }
    function addStaffMember() {
      const inp = document.getElementById('new-staff-name');
      const name = inp.value.trim();
      if (!name) return;
      ensureStaffRow(name);
      logAudit('Staff Added', `Added ${name} to Attendance Matrix`);
      inp.value = ''; renderAll(); showToast(`Added ${name} to team!`);
    }
    function quickCheckIn() {
      logAudit('Check-In', `${ws().activeStaff} checked in`);
      renderDashboard(); showToast(`${ws().activeStaff} checked in!`);
    }

    function reviewTask(id, ok) {
      const t = ws().tasks.find(x => x.id === id);
      const note = document.getElementById('note-' + id).value.trim();
      if (!ok && !note) { showToast('Write what should change first'); return; }
      t.note = ok ? '' : note;
      updateTaskStatus(id, ok ? 'Completed' : 'In Progress');
      if (!ok) logAudit('Changes Requested', `${t.task}: ${note}`);
      renderAll(); showToast(ok ? 'Approved' : 'Changes requested');
    }
    function renderPortal() {
      const grid = document.getElementById('portal-grid');
      if (!grid) return;
      const projects = [...new Set(ws().tasks.map(t => t.project))];
      grid.innerHTML = projects.map(p => {
        const items = ws().tasks.filter(t => t.project === p);
        const done = items.filter(t => t.status === 'Completed').length;
        const pct = items.length ? Math.round((done / items.length) * 100) : 0;
        return `
          <div class="card-ui card-interactive p-5 space-y-3">
            <div class="flex items-center justify-between">
              <h3 class="text-sm font-bold text-slate-900 truncate">${esc(p)}</h3>
              <span class="px-2 py-0.5 rounded-full badge-brand text-[10px] font-bold">${pct}%</span>
            </div>
            <div class="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
              <div class="h-full rounded-full" style="width:${pct}%;background:var(--brand-primary)"></div>
            </div>
            <p class="text-[11px] text-slate-500">${done}/${items.length} deliverables completed</p>
            ${items.filter(t => t.status === 'Review').map(t => `<div class="border-t border-slate-100 pt-3 space-y-2"><p class="text-xs font-semibold">${esc(t.task)}</p><input id="note-${t.id}" placeholder="What should change?" aria-label="What should change?" class="w-full px-3 py-2 rounded-lg border text-xs"><div class="flex gap-2"><button onclick="reviewTask(${t.id},true)" class="btn-brand px-3 py-1.5 rounded-lg text-xs font-semibold">Approve</button><button onclick="reviewTask(${t.id},false)" class="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold">Request changes</button></div></div>`).join('')}
            ${items.filter(t => t.note).map(t => `<p class="text-xs text-amber-700">Changes requested on ${esc(t.task)}: ${esc(t.note)}</p>`).join('')}
          </div>`;
      }).join('');
    }

    function renderAudit() {
      const tbody = document.getElementById('audit-tbody');
      if (!tbody) return;
      tbody.innerHTML = ws().audit.map(a => `
        <tr class="hover:bg-slate-50">
          <td class="p-3 whitespace-nowrap text-slate-500">${esc(a.time)}</td>
          <td class="p-3 font-semibold text-slate-900">${esc(a.action)}</td>
          <td class="p-3 text-slate-600">${esc(a.details)}</td>
        </tr>`).join('');
    }

    /* -------- Smart CSV / Excel Auto-ETL Pipeline -------- */
