// Converts the team's tasksheet layout. Same rules as sheet_sync.gs
const PROJECT = 'General';
// 12-hour times without AM/PM: anything before 7 o'clock is afternoon
function clock(text) {
  const m = String(text).trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const h = Number(m[1]);
  return (h < 7 ? h + 12 : h) * 60 + Number(m[2]);
}
function isoDate(text) {
  let m = String(text).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[1] + '-' + m[2] + '-' + m[3];
  m = String(text).trim().match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);   // day first
  return m ? m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2) : '';
}

// Turns one tab into the app's format: one row per date and task, plus one attendance code per day
function convert(values, staff, today) {
  const head = values.findIndex(r => r.some(c => /^task/i.test(c.trim())) && r.some(c => /^start/i.test(c.trim())));
  if (head < 0) throw new Error('No Task/Start headers for ' + staff);
  const find = rx => values[head].findIndex(c => rx.test(c.trim()));
  const col = { date:Math.max(find(/^date/i), 0), task:find(/^task/i), start:find(/^start/i), end:find(/^end/i),
    status:find(/^status/i), att:find(/^(present|attendance)/i), total:find(/^total/i) };
  const days = {}; let date = '';
  values.slice(head + 1).forEach(r => {
    const get = k => col[k] < 0 ? '' : String(r[col[k]] || '').trim();
    if (get('date')) date = isoDate(get('date'));
    if (!date || date > today) return;          // future rows are only placeholders
    const day = days[date] = days[date] || { code:'', total:0, tasks:{} };
    const task = get('task'), att = get('att').toLowerCase(), off = /holiday/i.test(task + ' ' + get('status') + ' ' + att);
    if (off) day.code = 'L';
    else if (/^half/.test(att)) day.code = 'H';
    else if (/^absent/.test(att)) day.code = 'A';
    else if (/^present/.test(att)) day.code = 'P';
    const total = get('total').match(/^(\d+):(\d{2})/);
    if (total) day.total = Number(total[1]) + Number(total[2]) / 60;
    if (!task || off || /^(lunch|break|absent)\b/i.test(task)) return;
    const a = clock(get('start')); let b = clock(get('end'));
    if (a !== null && b !== null && b <= a) b += 720;
    const key = task.toLowerCase(), said = get('status').toLowerCase();
    const status = said.indexOf('in progress') === 0 ? 'In Progress' : said.indexOf('completed') === 0 ? 'Completed' : 'Pending';
    const t = day.tasks[key] = day.tasks[key] || { task, mins:0, status };
    if (a !== null && b !== null) t.mins += b - a;
    if (status !== 'Completed') t.status = status;
  });
  const rows = [], attendance = [];
  Object.keys(days).forEach(d => {
    const day = days[d], list = Object.keys(day.tasks).map(k => day.tasks[k]);
    if (day.code) attendance.push({ assignee:staff, date:d, code:day.code });
    list.forEach(t => {
      const hours = t.mins ? t.mins / 60 : (list.length === 1 ? day.total : 0);   // e.g. "full day"
      if (hours > 0) rows.push({ date:d, assignee:staff, project:PROJECT, task:t.task, hours:Math.round(hours * 100) / 100, status:t.status });
    });
  });
  return { rows, days:attendance };
}

