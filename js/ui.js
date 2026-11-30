// Rendering functions: each returns the HTML for one page
import { db, find, money, today, parse, iso, pad, attendanceStats, leaveBalance, monthRange, LEAVE_RATE } from './storage.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const state = {
  page: 'employees', empId: 'EMP-0001', month: today().slice(0, 7), date: today(),
  q: '', dept: '', desig: '', status: '', joinFrom: '', joinTo: '', sort: 'id', pageNo: 1, list: false
};
export const canEdit = () => document.getElementById('role').value !== 'Viewer';
const name = (list, id) => find(list, id)?.name ?? '-';
const edit = html => canEdit() ? html : '';
const button = (label, act, id = '') => `<button class="btn" data-act="${act}" data-id="${esc(id)}">${label}</button>`;
export const options = (items, selected, all) =>
  (all ? `<option value="">${all}</option>` : '') +
  items.map(x => {
    const [v, t] = typeof x === 'string' ? [x, x] : [x.id, x.name];
    return `<option value="${esc(v)}" ${v === selected ? 'selected' : ''}>${esc(t)}</option>`;
  }).join('');
export const table = (head, rows) => `<div class="scroll"><table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead>
  <tbody>${rows.join('') || `<tr><td colspan="${head.length}">No records found.</td></tr>`}</tbody></table></div>`;
const row = cells => `<tr>${cells.map(c => `<td>${c}</td>`).join('')}</tr>`;
const filter = (label, key, control) => `<label>${label}${control.replace('>', ` data-filter="${key}">`)}</label>`;
const monthFilter = () => filter('Month', 'month', `<input type="month" value="${state.month}">`);
const stat = (value, label) => `<article class="card"><p class="big">${value}</p><p class="muted">${label}</p></article>`;

function donut(parts, centre) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  const colours = ['#2f5c93', '#c7a458', '#a9b0ba', '#0f1424', '#7a9e7e', '#b06a5b'];
  let offset = 0;
  const arcs = parts.map((p, i) => {
    const share = p.value / total * 100;
    const arc = `<circle cx="60" cy="60" r="48" pathLength="100" stroke="${colours[i]}" stroke-dasharray="${share} ${100 - share}" stroke-dashoffset="${-offset}"/>`;
    offset += share;
    return arc;
  }).join('');
  const legend = parts.map((p, i) => `<li><i style="background:${colours[i]}"></i>${esc(p.label)} ${Math.round(p.value / total * 100)}%</li>`).join('');
  return `<svg class="donut" viewBox="0 0 120 120" role="img" aria-label="${parts.map(p => `${esc(p.label)} ${p.value}`).join(', ')}">
    <g fill="none" stroke-width="10" transform="rotate(-90 60 60)">${arcs}</g><text x="60" y="66">${centre}</text></svg><ul class="legend">${legend}</ul>`;
}

const staffed = () => db.employees.filter(e => e.status !== 'resigned');
const byDept = () => db.departments.map(d => ({ label: d.name, value: staffed().filter(e => e.deptId === d.id).length }));

// Next birthdays and work anniversaries within 30 days
function upcoming() {
  const now = parse(today());
  return staffed().flatMap(e => [['Birthday', e.dob], ['Anniversary', e.joinDate]].map(([type, date]) => {
    const next = parse(date);
    next.setFullYear(now.getFullYear());
    if (next < now) next.setFullYear(now.getFullYear() + 1);
    return { type, name: e.name, date: iso(next), days: Math.round((next - now) / 86400000) };
  })).filter(x => x.days <= 30).sort((a, b) => a.days - b.days);
}

function dashboard() {
  const month = today().slice(0, 7);
  const rates = staffed().map(e => attendanceStats(e.id, month)).filter(s => s.marked);
  const rate = rates.length ? Math.round(rates.reduce((s, x) => s + x.percent, 0) / rates.length) : 0;
  const onLeave = db.leaves.filter(l => l.status === 'approved' && l.from <= today() && l.to >= today()).length;
  const pending = db.leaves.filter(l => l.status === 'pending');
  return `<div class="stats">${stat(staffed().length, 'Headcount')}${stat(db.employees.filter(e => e.status === 'active').length, 'Active')}${stat(onLeave, 'On leave today')}${stat(rate + '%', 'Attendance this month')}</div>
    <div class="grid"><article class="card"><h2>Departments</h2>${donut(byDept(), staffed().length)}</article>
    <article class="card"><h2>Upcoming (30 days)</h2>${table(['Name', 'Event', 'Date'], upcoming().map(u => row([esc(u.name), u.type, u.date])))}</article>
    <article class="card"><h2>Pending leave requests</h2>${table(['Employee', 'Type', 'From'], pending.map(l => row([esc(name('employees', l.empId)), l.type, l.from])))}</article></div>`;
}

export function filtered() {
  const q = state.q.toLowerCase();
  return db.employees.filter(e =>
    `${e.name} ${e.id} ${e.email}`.toLowerCase().includes(q) &&
    (!state.dept || e.deptId === state.dept) &&
    (!state.desig || e.desigId === state.desig) &&
    (!state.status || e.status === state.status) &&
    (!state.joinFrom || e.joinDate >= state.joinFrom) &&
    (!state.joinTo || e.joinDate <= state.joinTo))
    .sort((a, b) => a[state.sort].localeCompare(b[state.sort]));
}

export function employeeRows() {
  const all = filtered();
  const pages = Math.max(1, Math.ceil(all.length / 10));
  state.pageNo = Math.min(state.pageNo, pages);
  const rows = all.slice((state.pageNo - 1) * 10, state.pageNo * 10).map(e => row([
    `<input type="checkbox" class="pick" value="${e.id}" aria-label="Select ${esc(e.name)}">`,
    e.id, `<button class="link" data-act="profile" data-id="${e.id}">${esc(e.name)}</button>`,
    esc(name('departments', e.deptId)), esc(name('designations', e.desigId)), e.joinDate, e.status,
    edit(button('Edit', 'emp-form', e.id) + button('Delete', 'emp-delete', e.id))]));
  return table(['', 'Code', 'Name', 'Department', 'Designation', 'Joined', 'Status', 'Actions'], rows) +
    `<p class="pager">${button('‹', 'prev')} Page ${state.pageNo} of ${pages} (${all.length}) ${button('›', 'next')}</p>`;
}

function employeeList() {
  return `<div class="card"><div class="filters">
    ${filter('Search', 'q', `<input type="search" value="${esc(state.q)}">`)}
    ${filter('Department', 'dept', `<select>${options(db.departments, state.dept, 'All')}</select>`)}
    ${filter('Designation', 'desig', `<select>${options(db.designations, state.desig, 'All')}</select>`)}
    ${filter('Status', 'status', `<select>${options(['active', 'notice', 'resigned'], state.status, 'All')}</select>`)}
    ${filter('Joined from', 'joinFrom', `<input type="date" value="${state.joinFrom}">`)}
    ${filter('Joined to', 'joinTo', `<input type="date" value="${state.joinTo}">`)}
    ${filter('Sort by', 'sort', `<select>${options([{ id: 'id', name: 'Code' }, { id: 'name', name: 'Name' }, { id: 'joinDate', name: 'Join date' }], state.sort)}</select>`)}
  </div>${edit(button('+ Add employee', 'emp-form') + button('Mark selected resigned', 'bulk'))}<div id="rows">${employeeRows()}</div></div>`;
}

function profile() {
  const e = find('employees', state.empId) ?? db.employees[0];
  if (!e) return employeeList();
  state.empId = e.id;
  const s = attendanceStats(e.id, today().slice(0, 7));
  const done = db.tasks.length ? Math.round(db.tasks.filter(t => t.done).length / db.tasks.length * 100) : 0;
  const formats = ['Office', 'Hybrid', 'Remote'].map(f => ({ label: f, value: staffed().filter(x => x.format === f).length }));
  const days = Math.max(0, Math.floor((new Date() - parse(e.joinDate)) / 86400000));
  const [y, m] = state.month.split('-').map(Number);
  const monday = new Date(y, m - 1, 1, 12);
  while (monday.getDay() !== 1) monday.setDate(monday.getDate() + 1);
  const isNow = state.month === today().slice(0, 7);
  if (isNow) { monday.setTime(parse(today()).getTime()); monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7); }
  const hours = [8, 9, 10, 11, 12, 13];
  const days7 = Array.from({ length: 7 }, (_, i) => { const d = new Date(monday); d.setDate(d.getDate() + i); return d; });
  const monthName = step => new Date(y, m - 1 + step, 1).toLocaleDateString('en-IN', { month: 'long' }).toUpperCase();
  const head = '<span></span>' + days7.map(d => `<b>${d.toLocaleDateString('en-IN', { weekday: 'short' }).toUpperCase()}, ${d.getDate()}</b>`).join('');
  const slots = hours.map(h => `<span>${h > 12 ? h + ':00' : h + ':00 ' + (h < 12 ? 'AM' : 'PM')}</span>` + days7.map(d =>
    `<div>${db.events.filter(v => v.date === iso(d) && Math.min(13, Math.max(8, parseInt(v.time, 10))) === h)
      .map(v => `<p class="event" title="${v.time} ${esc(v.title)}">${esc(v.title)}</p>`).join('')}</div>`).join('')).join('');
  return `<button class="link" data-act="list">GO BACK TO THE LIST OF EMPLOYEES &gt;</button>
  <div class="profile-grid">
    <article class="card photo" ${e.photo ? `style="background-image:url('${esc(e.photo)}')"` : ''}>
      <div class="glass"><h2>${esc(e.name)}</h2><p>${esc(name('designations', e.desigId))}</p></div></article>
    <article class="card format"><h2>Working format</h2>${donut(formats, staffed().length)}</article>
    <article class="card tasks"><h2>Onboarding tasks <span>${done}%</span></h2><progress max="100" value="${done}">${done}%</progress>
      <ul>${db.tasks.map((t, i) => `<li><label class="task"><img src="./assets/images/task${i + 1}.svg" alt="" width="48" height="48"><span>${esc(t.title)}<small>10:00</small></span><input type="checkbox" data-task="${i}" ${t.done ? 'checked' : ''} ${canEdit() ? '' : 'disabled'}></label></li>`).join('')}</ul></article>
    <article class="card calendar"><div class="cal-head">${button('‹ ' + monthName(-1), 'month', '-1')}<h2>${parse(state.month + '-01').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</h2>${button(monthName(1) + ' ›', 'month', '1')}</div>
      <div class="scroll"><div class="week">${head}${slots}</div></div>${edit(button('+ Event', 'event-form'))}</article>
    <div class="stats">
      <article class="card"><p class="big">${days}</p><p class="muted">DAYS IN THE COMPANY</p><progress max="${days || 1}" value="${days}"></progress></article>
      <article class="card tint"><p class="big">38</p><p class="muted">COMPLETED PROJECTS</p>${button('View all', 'projects', 'Completed')}</article>
      <article class="card"><p class="big">8</p><p class="muted">PROJECTS IN PROGRESS</p>${button('View all', 'projects', 'In progress')}</article>
      <article class="card tint"><p class="big">${money(e.basic * 1.4 + e.conveyance + e.special)}</p><p class="muted">SALARY (MONTHLY GROSS)</p></article>
      <article class="card"><p class="muted">Attendance ${s.percent}%</p>${button('Personal data', 'personal', e.id)}</article></div>
  </div>`;
}

function staff() {
  const block = (title, list, key) => `<article class="card"><h2>${title}</h2>${edit(button('+ Add', 'org-form', list))}
    ${table(['Name', 'Headcount', 'Actions'], db[list].map(x => row([esc(x.name), staffed().filter(e => e[key] === x.id).length,
      edit(button('Rename', 'org-form', `${list}:${x.id}`) + button('Delete', 'org-delete', `${list}:${x.id}`))])))}</article>`;
  return `<div class="grid">${block('Departments', 'departments', 'deptId')}${block('Designations', 'designations', 'desigId')}</div>`;
}

function vacancies() {
  return `<div class="card">${edit(button('+ Add vacancy', 'vac-form'))}${table(['Title', 'Department', 'Openings', ''],
    db.vacancies.map(v => row([esc(v.title), esc(name('departments', v.deptId)), v.openings, edit(button('Close', 'vac-delete', v.id))])))}</div>`;
}

function attendance() {
  const labels = [['', 'Not marked'], ['P', 'Present'], ['A', 'Absent'], ['H', 'Half-day'], ['L', 'Paid leave'], ['U', 'Unpaid leave'], ['W', 'WFH']].map(([id, n]) => ({ id, name: n }));
  const off = !canEdit() || state.date > today() || [0, 6].includes(parse(state.date).getDay());
  const rows = staffed().map(e => {
    const r = db.attendance[`${e.id}|${state.date}`] ?? { status: '', late: false };
    return row([esc(e.name), `<select data-att="${e.id}" aria-label="Status of ${esc(e.name)}" ${off ? 'disabled' : ''}>${options(labels, r.status)}</select>`,
      `<input type="checkbox" data-late="${e.id}" aria-label="Late: ${esc(e.name)}" ${r.late ? 'checked' : ''} ${off ? 'disabled' : ''}>`,
      attendanceStats(e.id, state.date.slice(0, 7)).percent + '%']);
  });
  const [from, to] = monthRange(state.month);
  const blanks = '<li aria-hidden="true"></li>'.repeat((parse(from).getDay() + 6) % 7);
  const cells = Array.from({ length: Number(to.slice(8)) }, (_, i) => {
    const r = db.attendance[`${state.empId}|${state.month}-${pad(i + 1)}`];
    return `<li class="s-${r?.status ?? 'none'}">${i + 1}<small>${r ? r.status + (r.late ? ' late' : '') : ''}</small></li>`;
  }).join('');
  return `<div class="card"><h2>Daily marking</h2><div class="filters">${filter('Date', 'date', `<input type="date" value="${state.date}" max="${today()}">`)}</div>
    ${edit(button('Mark all present', 'all-present'))}${table(['Employee', 'Status', 'Late', 'Month %'], rows)}</div>
    <div class="card"><h2>Monthly calendar</h2><div class="filters">${filter('Employee', 'empId', `<select>${options(db.employees, state.empId)}</select>`)}${monthFilter()}</div>
    <p class="muted">Week starts Monday. P present, A absent, H half-day, L paid leave, U unpaid, W WFH. 3 late marks = half day pay cut.</p>
    <ul class="month">${blanks}${cells}</ul></div>`;
}

function leave() {
  const rows = [...db.leaves].reverse().map(l => row([esc(name('employees', l.empId)), l.type, `${l.from} to ${l.to}`, esc(l.reason), l.status, esc(l.comment),
    l.status === 'pending' ? edit(button('Approve', 'approve', l.id) + button('Reject', 'reject', l.id)) : '']));
  const balances = staffed().map(e => row([esc(e.name), ...Object.keys(LEAVE_RATE).map(t => leaveBalance(e.id, t))]));
  return `<div class="card"><h2>Requests</h2>${edit(button('+ New request', 'leave-form'))}${table(['Employee', 'Type', 'Dates', 'Reason', 'Status', 'Comment', 'Actions'], rows)}</div>
    <div class="card"><h2>Balances (days)</h2>${table(['Employee', ...Object.keys(LEAVE_RATE)], balances)}</div>`;
}

function payroll() {
  const run = db.payroll[state.month];
  const rows = (run?.rows ?? []).map(p => row([esc(p.name), money(p.gross), p.lopDays, money(p.pf + p.pt + p.tds + p.lop), money(p.net), button('Payslip', 'payslip', p.empId)]));
  const actions = run?.locked ? '<b>🔒 Month locked</b>' : edit(button(run ? 'Regenerate' : 'Run payroll', 'run') + (run ? button('Lock month', 'lock') : ''));
  return `<div class="card"><div class="filters">${monthFilter()}</div>${actions}${run ? button('Export CSV', 'csv', 'payroll') : ''}
    ${table(['Employee', 'Gross', 'LOP days', 'Deductions', 'Net pay', ''], rows)}</div>`;
}

export function reportData(type) {
  if (type === 'attendance') return [['Employee', 'Present', 'Absent', 'Half', 'Percent'], ...staffed().map(e => {
    const s = attendanceStats(e.id, state.month); return [e.name, s.P + s.W, s.A, s.H, s.percent]; })];
  if (type === 'payroll') return [['Employee', 'Gross', 'LOP', 'PF', 'PT', 'TDS', 'Net'], ...(db.payroll[state.month]?.rows ?? []).map(p => [p.name, p.gross, p.lop, p.pf, p.pt, p.tds, p.net])];
  if (type === 'headcount') return [['Department', 'active', 'notice', 'resigned'], ...db.departments.map(d =>
    [d.name, ...['active', 'notice', 'resigned'].map(s => db.employees.filter(e => e.deptId === d.id && e.status === s).length)])];
  return [['Leave type', 'Approved requests'], ...[...Object.keys(LEAVE_RATE), 'Loss of Pay'].map(t =>
    [t, db.leaves.filter(l => l.type === t && l.status === 'approved' && l.from.startsWith(state.month)).length])];
}

function analytics() {
  const block = (title, type) => {
    const [head, ...rows] = reportData(type);
    return `<article class="card"><h2>${title}</h2>${button('Export CSV', 'csv', type)}${table(head, rows.map(r => row(r.map(esc))))}</article>`;
  };
  return `<div class="card"><div class="filters">${monthFilter()}</div>${button('Print reports', 'print')}</div>
    <div class="grid">${block('Attendance', 'attendance')}${block('Payroll register', 'payroll')}${block('Headcount', 'headcount')}${block('Leaves taken', 'leaves')}</div>`;
}

const settings = () => `<div class="card"><h2>Settings</h2><p>All data is stored only in this browser.</p>
  <p>The role switch is a demonstration, not real security.</p>${edit(button('Reset demo data', 'reset'))}</div>`;

export const pages = {
  dashboard: ['Dashboard', '▦', dashboard], staff: ['Staff', '♟', staff], vacancies: ['Vacancies', '▤', vacancies],
  employees: ['Employees', '●', () => state.list ? employeeList() : profile()], analytics: ['Analytics', '◔', analytics],
  leave: ['Leave', '▣', leave], attendance: ['Attendance', '✓', attendance], payroll: ['Payroll', '₹', payroll], settings: ['Settings', '☰', settings]
};