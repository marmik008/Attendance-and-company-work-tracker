    function inferStaffFromFileName(name) {
      if (!name) return '';
      const base = name.replace(/\.[^.]+$/, '').split(/[\._\-\s]/)[0];
      if (!base || /^(sheet|tasksheet|export|report|data)$/i.test(base)) return '';
      return base.charAt(0).toUpperCase() + base.slice(1).toLowerCase();
    }
    function splitCsvLine(line, delim = ',') {
      const res = []; let cur = ''; let inQ = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') { inQ = !inQ; }
        else if (ch === delim && !inQ) { res.push(cur.trim()); cur = ''; }
        else { cur += ch; }
      }
      res.push(cur.trim()); return res;
    }
    function parseTimeToMinutes(str) {
      if (!str) return null;
      const m = String(str).trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i);
      if (!m) return null;
      let h = Number(m[1]), min = Number(m[2]);
      if (m[3]) {
        const ap = m[3].toUpperCase();
        if (ap === 'PM' && h < 12) h += 12;
        if (ap === 'AM' && h === 12) h = 0;
      }
      return h * 60 + min;
    }
    function calcHoursFromStartEnd(start, end) {
      const s = parseTimeToMinutes(start), e = parseTimeToMinutes(end);
      if (s === null || e === null) return 0;
      let diff = e - s; if (diff < 0) diff += 1440;
      return Math.round((diff / 60) * 100) / 100;
    }
    function parseDurationHours(val) {
      if (!val) return 0;
      const s = String(val).trim();
      if (/^\d{1,2}:\d{2}/.test(s)) {
        const [h, m] = s.split(':').map(Number);
        return Math.round((h + (m || 0) / 60) * 100) / 100;
      }
      const n = parseFloat(s.replace(/[^\d.]/g, ''));
      return isNaN(n) ? 0 : n;
    }
    function normalizeDateStr(raw) {
      if (!raw) return localISO();
      const s = String(raw).trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
      const m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2}|\d{4})$/);
      const d = m ? new Date(Number(m[3].length === 2 ? '20' + m[3] : m[3]), m[2] - 1, Number(m[1])) : new Date(s);
      if (!isNaN(d.getTime())) return localISO(d);
      return localISO();
    }
    function parseDelimitedText(text) {
      const lines = (text || '').split(/\r?\n/).filter(l => l.trim());
      if (!lines.length) return [];
      const delim = lines[0].includes('\t') ? '\t' : ',';
      let headerIdx = 0;
      for (let i = 0; i < Math.min(10, lines.length); i++) {
        if (/date|task|work|activity|hours|start/i.test(lines[i])) { headerIdx = i; break; }
      }
      const headers = splitCsvLine(lines[headerIdx], delim).map(h => h.toLowerCase());
      const findCol = rx => headers.findIndex(h => rx.test(h));
      const cDate = findCol(/date/);
      const cStaff = findCol(/staff|name|assignee|employee/);
      const cProj = findCol(/project|client/);
      const cTask = findCol(/task|work done|activity|description|particular/);
      const cHrs = findCol(/total hour|hour|duration|time spent/);
      const cStart = findCol(/start|in time|from/);
      const cEnd = findCol(/\bend\b|end time|out time|^to$/);
      const cStatus = findCol(/status|remark/);
      const fallbackStaff = inferStaffFromFileName(lastUploadedFileName) || ws().activeStaff || 'Imported Staff';

      const rows = [];
      for (let i = headerIdx + 1; i < lines.length; i++) {
        const cols = splitCsvLine(lines[i], delim);
        if (!cols.length || cols.every(c => !c)) continue;
        let hrs = cHrs >= 0 ? parseDurationHours(cols[cHrs]) : 0;
        if (!hrs && cStart >= 0 && cEnd >= 0) hrs = calcHoursFromStartEnd(cols[cStart], cols[cEnd]);
        rows.push({
          date: normalizeDateStr(cDate >= 0 ? cols[cDate] : ''),
          assignee: (cStaff >= 0 && cols[cStaff]) ? cols[cStaff] : fallbackStaff,
          project: (cProj >= 0 && cols[cProj]) ? cols[cProj] : 'General',
          task: (cTask >= 0 && cols[cTask]) ? cols[cTask] : cols.join(' | ').slice(0, 60),
          status: STATUSES.find(x => x.toLowerCase() === String(cols[cStatus] || '').toLowerCase()) || (/holiday|leave|off|absent/i.test(cols[cStatus] || '') ? cols[cStatus] : /pending|progress|review/i.test(cols[cStatus] || '') ? 'Pending' : 'Completed'),
          hours: hrs
        });
      }
      return rows;
    }

    function setEtlStep(step) {
      const wrap = document.getElementById('etl-stepper');
      if (!wrap) return;
      wrap.classList.remove('hidden');
      [1, 2, 3].forEach(i => {
        const el = document.getElementById('etl-step-' + i);
        if (!el) return;
        el.className = i <= step ? 'p-2 rounded-xl badge-brand font-bold transition' : 'p-2 rounded-xl bg-slate-100 text-slate-500 transition';
      });
    }

    function handleUploadedTasksheetFile(file) {
      if (!file) return;
      lastUploadedFileName = file.name;
      document.getElementById('analyzer-file-status').textContent = `Loaded: ${file.name}`;
      const ext = file.name.split('.').pop().toLowerCase();
      const reader = new FileReader();
      if (ext === 'xlsx' || ext === 'xls') {
        reader.onload = e => {
          const wb = XLSX.read(new Uint8Array(e.target.result), { type:'array' });
          lastWorkbook = wb;
          const picker = document.getElementById('excel-sheet-picker');
          const sel = document.getElementById('excel-sheet-select');
          if (wb.SheetNames.length > 1) {
            picker.classList.remove('hidden');
            sel.innerHTML = wb.SheetNames.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
          } else { picker.classList.add('hidden'); }
          loadSelectedExcelSheet(wb.SheetNames[0]);
        };
        reader.readAsArrayBuffer(file);
      } else {
        reader.onload = e => {
          document.getElementById('analyzer-textarea').value = e.target.result;
          setEtlStep(1);
          runTasksheetAnalysis();
          if (document.getElementById('auto-etl-toggle')?.checked) {
            autoFixAnalysisIssues(); commitCleanRows(true);
          }
        };
        reader.readAsText(file);
      }
    }
    function loadSelectedExcelSheet(sheetName) {
      if (!lastWorkbook) return;
      const csv = XLSX.utils.sheet_to_csv(lastWorkbook.Sheets[sheetName]);
      document.getElementById('analyzer-textarea').value = csv;
      setEtlStep(1);
      runTasksheetAnalysis();
      if (document.getElementById('auto-etl-toggle')?.checked) {
        autoFixAnalysisIssues(); commitCleanRows(true);
      }
    }

    function runTasksheetAnalysis() {
      const raw = document.getElementById('analyzer-textarea').value;
      const rows = parseDelimitedText(raw);
      const seen = new Set();
      setEtlStep(1);
      window.lastAnalysisResult = rows.map(r => {
        const isOffDay = /\b(absent|holiday|sunday|week\s*off|leave|off)\b/i.test(`${esc(r.task)} ${r.status}`);
        const key = `${esc(r.date)}|${esc(r.assignee)}|${esc(r.task)}`.toLowerCase();
        const warnings = [];
        if (seen.has(key)) warnings.push('Duplicate');
        seen.add(key);
        if (!isOffDay && r.hours <= 0) warnings.push('0h');
        if (r.hours > 12) warnings.push('>12h');
        return { ...r, isOffDay, warnings };
      });
      renderAnalyzerPreview();
    }
    function autoFixAnalysisIssues() {
      if (!window.lastAnalysisResult) runTasksheetAnalysis();
      const seen = new Set();
      setEtlStep(2);
      window.lastAnalysisResult = (window.lastAnalysisResult || []).filter(r => {
        const key = `${esc(r.date)}|${esc(r.assignee)}|${esc(r.task)}`.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        r.warnings = r.warnings.filter(w => w !== 'Duplicate');
        return true;
      });
      renderAnalyzerPreview();
      showToast('Duplicates removed. Check flagged hours before syncing.');
    }
    function renderAnalyzerPreview() {
      const list = window.lastAnalysisResult || [];
      document.getElementById('analyzer-results').classList.remove('hidden');
      document.getElementById('analyzer-summary').textContent = `Parsed ${list.length} row(s) · Staff detected: ${[...new Set(list.map(r => r.assignee))].join(', ') || 'None'}`;
      document.getElementById('analyzer-preview-body').innerHTML = list.map(r => `
        <tr>
          <td class="p-2">${esc(r.date)}</td>
          <td class="p-2 font-semibold">${esc(r.assignee)}</td>
          <td class="p-2">${esc(r.project)}</td>
          <td class="p-2">${esc(r.task)}</td>
          <td class="p-2 font-semibold">${Number(r.hours).toFixed(1)}h</td>
          <td class="p-2">${r.isOffDay ? '<span class="text-sky-700 font-bold">Attendance Only</span>' : (r.warnings.length ? `<span class="text-amber-600 font-bold">${r.warnings.join(', ')}</span>` : '<span class="text-emerald-700 font-bold">✓ Valid</span>')}</td>
        </tr>`).join('');
    }
    function commitCleanRows(ignoreWarnings = true) {
      const list = window.lastAnalysisResult || [];
      if (!list.length) { showToast('Nothing to commit yet'); return; }
      let added = 0, skipped = 0;
      list.forEach(r => {
        const staff = r.assignee || 'Imported Staff';
        const row = ensureStaffRow(staff);
        if (r.isOffDay) { row.days[r.date] = 'L'; return; }
        const dup = ws().tasks.some(t => t.date === r.date && t.assignee === staff && t.task === r.task);
        if (dup || !(r.hours > 0 && r.hours <= 24)) { skipped++; return; }
        ws().tasks.unshift({ id: newId(), date: r.date, assignee: staff, project: r.project, task: r.task, hours: r.hours, status: r.status });
        added++;
        syncAttendance(staff, r.date);
      });
      const addedTasks = added;
      setEtlStep(3);
      logAudit('ETL Committed', `Synced ${addedTasks} task(s) & updated Attendance Matrix`);
      renderAll();
      showToast(`Added ${added}, skipped ${skipped} (duplicate or 0h)`);
    }
    function clearAnalyzer() {
      document.getElementById('analyzer-textarea').value = '';
      document.getElementById('analyzer-file-status').textContent = 'No file selected yet';
      document.getElementById('analyzer-results').classList.add('hidden');
      document.getElementById('etl-stepper').classList.add('hidden');
      window.lastAnalysisResult = null;
    }
    function downloadSampleXLSX() {
      const data = [
        ['Date', 'Staff', 'Project', 'Task', 'Start Time', 'End Time', 'Status'],
        ['2026-12-22', 'Hirak', 'ETL Sync', 'Build CSV normalizer', '09:30', '18:00', 'Completed'],
        ['2026-12-23', 'Hirak', 'Dashboard', 'Add Bento Grid KPIs', '10:00', '15:30', 'Completed'],
        ['2026-12-24', 'Hirak', 'Holiday', 'Week Off', '', '', 'Holiday']
      ];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(data), 'Sheet1');
      XLSX.writeFile(wb, 'Hirak_Sample_Tasksheet.xlsx');
    }

