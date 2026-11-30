// Entry point: events and actions
import { db, load, save, reset, find, nextId, today, money, workDays, payslip, leaveBalance, LEAVE_RATE } from './storage.js';
import { state, pages, options, esc, table, filtered, employeeRows, reportData, canEdit } from './ui.js';

const $ = s => document.querySelector(s);
const dialog = $('#dialog');

function render() {
  $('#nav').innerHTML = Object.entries(pages).map(([id, [label, icon]]) =>
    `<button data-page="${id}" ${id === state.page ? 'aria-current="page"' : ''}><span aria-hidden="true">${icon}</span>${label}</button>`).join('');
  $('#title').textContent = state.page === 'employees' && !state.list ? 'Hello Olivia' : pages[state.page][0];
  $('#view').innerHTML = pages[state.page][2]();
}
const commit = () => { save(); render(); };

function show(html) {
  $('#dialog-body').innerHTML = html;
  if (!dialog.open) dialog.showModal();
}
// Generic form: onSave returns an error message, or nothing on success
function form(title, fields, onSave) {
  show(`<h2>${title}</h2><form>${fields}<p class="error" role="alert"></p><button class="btn">Save</button></form>`);
  $('#dialog form').addEventListener('submit', async ev => {
    ev.preventDefault();
    const error = await onSave(Object.fromEntries(new FormData(ev.target)));
    if (error) { $('.error').textContent = error; return; }
    dialog.close();
    commit();
  });
}
const input = (label, key, value = '', type = 'text', extra = 'required') =>
  `<label>${label}<input name="${key}" type="${type}" value="${esc(value)}" ${extra}></label>`;
const select = (label, key, items, value, all) => `<label>${label}<select name="${key}">${options(items, value, all)}</select></label>`;

const readPhoto = file => new Promise(done => {
  const reader = new FileReader();
  reader.onload = () => done(reader.result);
  reader.readAsDataURL(file);
});

function employeeForm(id) {
  const e = find('employees', id) ?? { deptId: db.departments[0]?.id, desigId: db.designations[0]?.id, joinDate: today(), status: 'active', format: 'Office', basic: 25000, conveyance: 1600, special: 5000, photo: '' };
  form(id ? 'Edit employee' : 'Add employee',
    input('Name', 'name', e.name) + input('Email', 'email', e.email, 'email') +
    input('Phone (10 digits)', 'phone', e.phone, 'tel', 'required pattern="[0-9]{10}"') +
    select('Department', 'deptId', db.departments, e.deptId) + select('Designation', 'desigId', db.designations, e.desigId) +
    input('Join date', 'joinDate', e.joinDate, 'date') + input('Date of birth', 'dob', e.dob, 'date') +
    select('Status', 'status', ['active', 'notice', 'resigned'], e.status) +
    select('Reporting manager', 'managerId', db.employees.filter(x => x.id !== id), e.managerId, 'None') +
    select('Working format', 'format', ['Office', 'Hybrid', 'Remote'], e.format) +
    input('Basic salary', 'basic', e.basic, 'number', 'required min="0"') +
    input('Conveyance', 'conveyance', e.conveyance, 'number', 'required min="0"') +
    input('Special allowance', 'special', e.special, 'number', 'required min="0"') +
    input('Photo (under 200 KB)', 'file', '', 'file', 'accept="image/*"'),
    async data => {
      const { file, ...values } = data;
      values.name = values.name.trim();
      if (!values.name) return 'Name is required.';
      if (db.employees.some(x => x.id !== id && x.email.toLowerCase() === values.email.toLowerCase())) return 'This email is already used.';
      if (file.size > 200000) return 'Photo must be under 200 KB.';
      ['basic', 'conveyance', 'special'].forEach(k => { values[k] = Number(values[k]); });
      values.photo = file.size ? await readPhoto(file) : e.photo;
      if (id) Object.assign(e, values);
      else {
        const number = Math.max(0, ...db.employees.map(x => Number(x.id.slice(4)))) + 1;
        db.employees.push({ id: 'EMP-' + String(number).padStart(4, '0'), ...values });
      }
    });
}

function leaveForm() {
  form('New leave request',
    select('Employee', 'empId', db.employees.filter(e => e.status !== 'resigned'), state.empId) +
    select('Type', 'type', [...Object.keys(LEAVE_RATE), 'Loss of Pay'], 'Casual') +
    input('From', 'from', today(), 'date') + input('To', 'to', today(), 'date') + input('Reason', 'reason'),
    v => {
      if (v.to < v.from) return 'End date is before start date.';
      const days = workDays(v.from, v.to).length;
      if (!days) return 'Select at least one working day.';
      if (db.leaves.some(l => l.empId === v.empId && l.status !== 'rejected' && l.from <= v.to && l.to >= v.from)) return 'Dates overlap another request.';
      if (LEAVE_RATE[v.type] && days > leaveBalance(v.empId, v.type)) return 'Not enough balance. Choose Loss of Pay.';
      db.leaves.push({ id: nextId('leaves'), ...v, status: 'pending', comment: '' });
    });
}

function decide(id, status) {
  const l = find('leaves', Number(id));
  form(status === 'approved' ? 'Approve leave' : 'Reject leave', input('Comment (optional)', 'comment', '', 'text', ''), v => {
    const days = workDays(l.from, l.to);
    if (status === 'approved' && LEAVE_RATE[l.type] && days.length > leaveBalance(l.empId, l.type)) return 'Not enough balance.';
    Object.assign(l, { status, comment: v.comment });
    if (status === 'approved') days.forEach(d => { db.attendance[`${l.empId}|${d}`] = { status: LEAVE_RATE[l.type] ? 'L' : 'U', late: false }; });
  });
}

function words(n) {
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  if (n < 20) return ones[n];
  if (n < 100) return `${tens[Math.floor(n / 10)]} ${ones[n % 10]}`.trim();
  for (const [size, label] of [[10000000, 'Crore'], [100000, 'Lakh'], [1000, 'Thousand'], [100, 'Hundred']]) {
    if (n >= size) return `${words(Math.floor(n / size))} ${label} ${words(n % size)}`.trim();
  }
  return '';
}

function showPayslip(empId) {
  const p = db.payroll[state.month].rows.find(r => r.empId === empId);
  const lines = [['Basic', p.basic], ['HRA', p.hra], ['Conveyance', p.conveyance], ['Special', p.special], ['Gross', p.gross],
    ['Loss of pay', p.lop], ['PF', p.pf], ['Professional tax', p.pt], ['TDS', p.tds], ['Net pay', p.net]];
  show(`<div class="print-area"><h2>Payslip ${state.month}</h2><p>${esc(p.name)} (${p.empId})</p>
    ${table(['Component', 'Amount'], lines.map(([k, v]) => `<tr><td>${k}</td><td>${money(v)}</td></tr>`))}
    <p>Rupees ${p.net > 0 ? words(p.net) : 'Zero'} Only</p></div><button class="btn" data-act="print">Print</button>`);
}

function csv(type) {
  // a leading apostrophe stops spreadsheet formula injection
  const cell = v => `"${String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
  const blob = new Blob([reportData(type).map(r => r.map(cell).join(',')).join('\n')], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${type}-${state.month}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

const actions = {
  profile: id => { state.empId = id; state.list = false; render(); },
  list: () => { state.list = true; render(); },
  prev: () => { state.pageNo = Math.max(1, state.pageNo - 1); $('#rows').innerHTML = employeeRows(); },
  next: () => { state.pageNo++; $('#rows').innerHTML = employeeRows(); },
  'emp-form': id => employeeForm(id),
  'emp-delete': id => {
    const used = db.employees.some(e => e.managerId === id) || db.leaves.some(l => l.empId === id) ||
      Object.keys(db.attendance).some(k => k.startsWith(id + '|')) || Object.values(db.payroll).some(m => m.rows.some(r => r.empId === id));
    if (used) return show('<h2>Cannot delete</h2><p>This employee has records. Set the status to resigned instead.</p>');
    if (confirm('Delete this employee?')) { db.employees = db.employees.filter(e => e.id !== id); commit(); }
  },
  bulk: () => {
    const ids = [...document.querySelectorAll('.pick:checked')].map(c => c.value);
    if (!ids.length || !confirm(`Mark ${ids.length} employee(s) as resigned?`)) return;
    ids.forEach(id => { find('employees', id).status = 'resigned'; });
    commit();
  },
  personal: id => {
    const e = find('employees', id);
    const s = Object.entries({ Code: e.id, Email: e.email, Phone: e.phone, Joined: e.joinDate, 'Date of birth': e.dob, Status: e.status, Manager: find('employees', e.managerId)?.name ?? '-' });
    show(`<h2>${esc(e.name)}</h2>${table(['Field', 'Value'], s.map(([k, v]) => `<tr><td>${k}</td><td>${esc(v)}</td></tr>`))}`);
  },
  month: step => {
    const [y, m] = state.month.split('-').map(Number);
    const d = new Date(y, m - 1 + Number(step), 1);
    state.month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    render();
  },
  'event-form': () => form('Add event', input('Title', 'title') + input('Date', 'date', today(), 'date') + input('Time', 'time', '10:00', 'time'), v => { db.events.push(v); }),
  'org-form': key => {
    const [list, id] = key.split(':');
    const item = find(list, id);
    form(item ? 'Rename' : 'Add', input('Name', 'name', item?.name), v => {
      const value = v.name.trim();
      if (!value || db[list].some(x => x.id !== id && x.name.toLowerCase() === value.toLowerCase())) return 'Enter a unique name.';
      if (item) item.name = value;
      else db[list].push({ id: list[0] + Date.now(), name: value });
    });
  },
  'org-delete': key => {
    const [list, id] = key.split(':');
    const field = list === 'departments' ? 'deptId' : 'desigId';
    if (db.employees.some(e => e[field] === id) || db.vacancies.some(v => v[field] === id)) return show('<h2>Cannot delete</h2><p>It is still in use.</p>');
    db[list] = db[list].filter(x => x.id !== id);
    commit();
  },
  'vac-form': () => form('Add vacancy', input('Title', 'title') + select('Department', 'deptId', db.departments) + input('Openings', 'openings', 1, 'number', 'required min="1"'),
    v => { db.vacancies.push({ id: nextId('vacancies'), ...v }); }),
  'vac-delete': id => { db.vacancies = db.vacancies.filter(v => v.id !== Number(id)); commit(); },
  'all-present': () => {
    if (state.date > today() || [0, 6].includes(new Date(state.date + 'T12:00').getDay())) return show('<p>Choose a past or current working day.</p>');
    db.employees.filter(e => e.status !== 'resigned').forEach(e => { db.attendance[`${e.id}|${state.date}`] ??= { status: 'P', late: false }; });
    commit();
  },
  'leave-form': leaveForm,
  approve: id => decide(id, 'approved'),
  reject: id => decide(id, 'rejected'),
  run: () => {
    if (db.payroll[state.month]?.locked) return;
    if (state.month > today().slice(0, 7)) return show('<p>Payroll cannot be run for a future month.</p>');
    if (db.payroll[state.month] && !confirm('Replace the existing payroll for this month?')) return;
    const rows = db.employees.filter(e => e.status !== 'resigned' && e.joinDate.slice(0, 7) <= state.month).map(e => payslip(e, state.month));
    db.payroll[state.month] = { locked: false, rows };
    commit();
  },
  lock: () => { if (confirm('Lock this month? It cannot be changed afterwards.')) { db.payroll[state.month].locked = true; commit(); } },
  payslip: showPayslip,
  csv,
  print: () => window.print(),
  reset: () => { if (confirm('Erase all changes and restore demo data?')) { reset(); commit(); } },
  theme: () => document.body.classList.toggle('dark'),
  search: () => { state.page = 'employees'; state.list = true; render(); $('[data-filter="q"]').focus(); },
  notify: () => show(`<h2>Notifications</h2><p>${db.leaves.filter(l => l.status === 'pending').length} leave request(s) pending.</p>`),
  logout: () => show('<h2>Log out</h2><p>This is a demo. No login is connected.</p>'),
  projects: type => show(`<h2>${esc(type)} projects</h2><p>Sample figure. Project tracking is outside this system.</p>`),
  close: () => dialog.close(),
  insight: () => {
    const pending = db.leaves.filter(l => l.status === 'pending').length;
    show(`<h2>Quick insights</h2><p>${db.employees.filter(e => e.status === 'active').length} active employees.</p><p>${pending} leave request(s) pending.</p><p class="muted">Rule-based summary, not real AI.</p>`);
  }
};
// actions that only read data are allowed for the Viewer role
const readOnly = ['profile', 'list', 'prev', 'next', 'personal', 'month', 'payslip', 'csv', 'print', 'theme', 'close', 'insight', 'search', 'notify', 'logout', 'projects'];

document.addEventListener('click', ev => {
  const nav = ev.target.closest('[data-page]');
  if (nav) { state.page = nav.dataset.page; state.list = state.page === 'employees'; render(); return; }
  const el = ev.target.closest('[data-act]');
  if (!el) return;
  const { act, id } = el.dataset;
  if (canEdit() || readOnly.includes(act)) actions[act](id);
});

document.addEventListener('change', ev => {
  const { filter, att, late, task } = ev.target.dataset;
  if (ev.target.id === 'role') return render();
  if (filter && filter !== 'q') {
    if (ev.target.value || !['month', 'date'].includes(filter)) state[filter] = ev.target.value;
    if (filter === 'date') state.month = state.date.slice(0, 7);
    state.pageNo = 1;
    render();
  }
  if (!canEdit()) return;
  if (att) {
    const key = `${att}|${state.date}`;
    if (ev.target.value) db.attendance[key] = { late: false, ...db.attendance[key], status: ev.target.value };
    else delete db.attendance[key];
    commit();
  }
  if (late) {
    const record = db.attendance[`${late}|${state.date}`];
    if (record) record.late = ev.target.checked;
    commit();
  }
  if (task) { db.tasks[task].done = ev.target.checked; commit(); }
});

// search updates only the table so the input keeps focus
document.addEventListener('input', ev => {
  if (ev.target.dataset.filter !== 'q') return;
  state.q = ev.target.value;
  state.pageNo = 1;
  $('#rows').innerHTML = employeeRows();
});

load();
render();