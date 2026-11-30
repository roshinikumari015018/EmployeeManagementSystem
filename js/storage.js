// Data layer: seed data, localStorage and business rules
const KEY = 'ems:data';
export const pad = n => String(n).padStart(2, '0');
export const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => iso(new Date());
export const parse = s => new Date(s + 'T12:00:00');
export const money = n => '₹' + Math.round(n).toLocaleString('en-IN');
export const LEAVE_RATE = { Casual: 1.5, Sick: 1, Earned: 1.25 }; // days earned per month

export let db;

function seed() {
  const departments = ['Design', 'Development', 'HR', 'Finance', 'Marketing', 'Support']
    .map((name, i) => ({ id: 'D' + (i + 1), name }));
  const designations = ['UX Designer', 'Software Developer', 'HR Executive', 'Accountant', 'Marketing Executive', 'Support Engineer']
    .map((name, i) => ({ id: 'G' + (i + 1), name }));
  const names = ['Helen Vasilovsky', 'Olivia Timboys', 'Arun Kumar', 'Priya Sharma', 'Karthik Raja', 'Divya Nair', 'Rahul Verma', 'Sneha Iyer', 'Vijay Anand', 'Meena Lakshmi', 'Suresh Babu', 'Anitha Devi', 'Mohammed Ali', 'Kavya Reddy', 'John Peter', 'Lakshmi Priya', 'Deepak Singh', 'Nandhini S', 'Ajay Menon', 'Pooja Gupta', 'Ganesh Moorthy', 'Revathi K', 'Manoj Das', 'Swathi R', 'Naveen Joseph'];
  const employees = names.map((name, i) => ({
    id: 'EMP-' + String(i + 1).padStart(4, '0'),
    name,
    email: name.toLowerCase().replace(/ /g, '.') + '@nlcorp.example',
    phone: '90000' + String(10000 + i),
    deptId: 'D' + (i % 6 + 1),
    desigId: 'G' + (i % 6 + 1),
    joinDate: `${2022 + i % 4}-${pad(i % 12 + 1)}-${pad(i % 27 + 1)}`,
    dob: `${1990 + i % 12}-${pad((i + 10) % 12 + 1)}-${pad((i * 3) % 27 + 1)}`,
    status: i === 23 ? 'notice' : i === 24 ? 'resigned' : 'active',
    managerId: i > 1 ? 'EMP-0002' : '',
    format: ['Office', 'Hybrid', 'Remote'][i % 10 < 5 ? 0 : i % 10 < 8 ? 1 : 2],
    basic: 25000 + (i % 6) * 5000,
    conveyance: 1600,
    special: 5000,
    photo: ''
  }));

  // about 3 months of attendance, weekdays only
  const attendance = {};
  const end = new Date();
  const d = new Date(end.getFullYear(), end.getMonth() - 2, 1, 12);
  for (let n = 0; d <= end; d.setDate(d.getDate() + 1), n++) {
    if (d.getDay() === 0 || d.getDay() === 6) continue;
    employees.forEach((e, i) => {
      if (e.status === 'resigned') return;
      const r = (n * 7 + i * 11) % 41;
      const status = r === 0 ? 'A' : r === 1 ? 'H' : r === 2 ? 'W' : 'P';
      attendance[`${e.id}|${iso(d)}`] = { status, late: r === 5 };
    });
  }

  return {
    departments, designations, employees, attendance,
    leaves: [
      { id: 1, empId: 'EMP-0003', type: 'Casual', from: '2026-12-07', to: '2026-12-08', reason: 'Family function', status: 'pending', comment: '' },
      { id: 2, empId: 'EMP-0004', type: 'Sick', from: '2026-12-10', to: '2026-12-10', reason: 'Medical visit', status: 'pending', comment: '' }
    ],
    payroll: {},
    vacancies: [{ id: 1, title: 'UI Designer', deptId: 'D1', openings: 2 }],
    events: [{ date: today(), time: '10:00', title: 'Onboarding session' }],
    tasks: ['Onboarding session', 'Interview', 'Project update', 'HR policy review', 'Team meeting']
      .map((title, i) => ({ title, done: i < 4 }))
  };
}

export function load() {
  try { db = JSON.parse(localStorage.getItem(KEY)); } catch { db = null; }
  if (!db) { db = seed(); save(); }
}
export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* storage full or blocked */ }
}
export function reset() { db = seed(); save(); }
export const find = (list, id) => db[list].find(x => x.id === id);
export const nextId = list => Math.max(0, ...db[list].map(x => x.id)) + 1;

// Monday to Friday between two dates, both included
export function workDays(from, to) {
  const days = [];
  for (const d = parse(from); iso(d) <= to; d.setDate(d.getDate() + 1)) {
    if (d.getDay() !== 0 && d.getDay() !== 6) days.push(iso(d));
  }
  return days;
}
export const monthRange = month => {
  const [y, m] = month.split('-').map(Number);
  return [`${month}-01`, iso(new Date(y, m, 0, 12))];
};

export function attendanceStats(empId, month) {
  const days = workDays(...monthRange(month));
  const s = { P: 0, A: 0, H: 0, L: 0, W: 0, U: 0, late: 0, working: days.length, marked: 0 };
  days.forEach(day => {
    const r = db.attendance[`${empId}|${day}`];
    if (!r) return;
    s[r.status]++;
    s.marked++;
    if (r.late) s.late++;
  });
  s.percent = s.marked ? Math.round((s.P + s.W + s.H * 0.5) / s.marked * 100) : 0;
  return s;
}

export function leaveBalance(empId, type, year = new Date().getFullYear()) {
  const e = find('employees', empId);
  const now = new Date();
  const joined = parse(e.joinDate);
  const start = joined.getFullYear() === year ? joined.getMonth() : 0;
  const accrued = Math.max(0, now.getMonth() - start + 1) * LEAVE_RATE[type];
  const taken = db.leaves
    .filter(l => l.empId === empId && l.type === type && l.status === 'approved' && l.from.startsWith(String(year)))
    .reduce((sum, l) => sum + workDays(l.from, l.to).length, 0);
  return accrued - taken;
}

// Salary rules: HRA 40%, PF 12%, professional tax ₹200,
// TDS 10% above ₹50,000, loss of pay per working day
export function payslip(e, month) {
  const s = attendanceStats(e.id, month);
  const hra = Math.round(e.basic * 0.4);
  const gross = e.basic + hra + e.conveyance + e.special;
  const lopDays = s.A + s.U + s.H * 0.5 + Math.floor(s.late / 3) * 0.5;
  const lop = Math.round(gross / s.working * lopDays);
  const pf = Math.round(e.basic * 0.12);
  const pt = 200;
  const tds = Math.round(Math.max(0, gross - lop - pf - pt - 50000) * 0.1);
  return { empId: e.id, name: e.name, basic: e.basic, hra, conveyance: e.conveyance, special: e.special, gross, lopDays, lop, pf, pt, tds, net: gross - lop - pf - pt - tds };
}