/**
 * '홈' 탭: 월간 달력과, 지금 처리해야 할 일
 *
 * 필요한 자료는 서버의 getCalendarMonth 하나로 한 번에 받는다. (모양은 gas/server.js 참고)
 */

import { $, showToast, make, fillRows } from './ui.js';
import { callApi } from './api.js';
import {
  today, addDays, addMonths, dateLabel, daysBetween, daysInMonth, monthLabel, weekdayOf,
} from './dates.js';
import { keepStudents, studentsVersion } from './students.js';
import { onAttendanceChange, isSaving, saveRecord } from './attendance-data.js';
import { KINDS, stateClass, attendanceCells } from './attendance.js';
import { onNotesChange } from './notes-data.js';
import { newNote, noteCells } from './notes.js';

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const MAX_LINES = 3; // 달력 한 칸에 보여 줄 줄 수. 넘으면 '+n'으로 줄인다

let board = null; // 서버에서 받은 가장 새 자료. '처리할 일'에 쓴다. 아직 받지 않았으면 null
const calendars = new Map(); // '2026-12' → 그 달 달력의 {attendance, notes}
let pickedMonth = ''; // 보고 있는 달. 빈 글자면 이번 달
let pickedDate = ''; // 상세를 보고 있는 날. 빈 글자면 고르지 않음
let showNames = false; // '누가기록이 없는 학생'의 이름을 펼쳤는지
let loadCount = 0; // 늦게 도착한 옛 답이 새 자료를 덮어쓰지 않게 하는 번호
let ownSaves = 0; // 이 화면에서 '제출함'을 저장하고 있는 개수

const isOpen = () => !$('screen-app').hidden && !$('tab-home').hidden;
const thisMonth = () => today().slice(0, 7);
const currentMonth = () => pickedMonth || thisMonth();

// ───────────── 자료 받기 ─────────────

export async function showHome() {
  render(); // 전에 받은 자료가 있으면 먼저 보여 준다
  loadCount += 1;
  const mine = loadCount;
  const version = studentsVersion();
  const month = currentMonth();
  try {
    const data = await loadCalendar(month);
    if (mine !== loadCount) return;
    board = data;
    calendars.set(month, { attendance: data.attendance, notes: data.notes });
    keepStudents(data.students, version);
  } catch (err) {
    if (err.needLogin || mine !== loadCount) return;
    if (!err.cancelled) showToast(err.message, 6000);
    $('home-failed').hidden = board !== null;
    return;
  }
  render();
}

async function loadCalendar(month) {
  const days = calendarDays(month);
  const range = { from: days[0], to: days[days.length - 1] };
  try {
    return await callApi('getCalendarMonth', range);
  } catch (err) {
    if (!err.message.startsWith('알 수 없는 요청이에요')) throw err;
  }
  // 서버가 아직 옛 코드라면(refreshCode 실행 전) 전부터 있던 action 여러 개로 같은 자료를 모은다
  const months = [...new Set([range.from, month + '-01', range.to].map((date) => date.slice(0, 7)))];
  const [data, notes, ...lists] = await Promise.all([callApi('getDashboard'), callApi('listNotes'),
    ...months.map((m) => callApi('listAttendance', { month: m }))]);
  const inRange = (record) => record['날짜'] >= range.from && record['날짜'] <= range.to;
  return { ...data, attendance: lists.flat().filter(inRange), notes: notes.filter(inRange) };
}

// 시작할 때 실패했다면 설정도 받지 못했으므로 앱을 통째로 새로 연다
$('button-reload-home').addEventListener('click', () => location.reload());

// 홈을 보는 동안 다른 곳의 저장이 끝나면 새로 받는다
onNotesChange(() => { if (isOpen()) showHome(); });
onAttendanceChange(() => { if (isOpen() && ownSaves === 0 && !isSaving()) showHome(); });

// 다른 앱을 쓰다 돌아오면 새로 받는다. '제출함'을 저장하거나 기록을 쓰는 중이면 건드리지 않는다.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && isOpen() && ownSaves === 0 && !document.querySelector('dialog[open]')) showHome();
});

// ───────────── 화면 그리기 ─────────────

function render() {
  if (!isOpen()) return;
  $('home-failed').hidden = true;
  renderCalendar();
  renderDay();
  $('home-side').hidden = board === null;
  if (!board) return;
  renderTodo();
  renderSummary();
}

/** 달력에 나오는 날짜 전체. 첫 줄과 끝 줄은 지난달·다음 달 날짜로 채운다. */
function calendarDays(month) {
  const before = WEEK.indexOf(weekdayOf(month + '-01'));
  const count = Math.ceil((before + daysInMonth(month)) / 7) * 7;
  return Array.from({ length: count }, (_, i) => addDays(month + '-01', i - before));
}

/** 마감일 설정 (다음 달 며칠). 두 자리 글자 */
const deadlineDay = () => String(Number(board.deadlineDay) || 3).padStart(2, '0');

/**
 * 종류별 건수 [이름, 건수, 색 이름]. 출석인정은 종류와 상관없이 따로 센다.
 * 출결 화면의 요약과 같은 기준이다.
 */
function countKinds(records) {
  const groups = [
    ...KINDS.map((kind) => [kind, { '종류': kind, '사유': '' }]),
    ['출석인정', { '종류': '', '사유': '출석인정' }],
  ];
  const groupOf = (record) => (record['사유'] === '출석인정' ? '출석인정' : record['종류']);
  return groups.map(([name, sample]) => [
    name, records.filter((record) => groupOf(record) === name).length, stateClass(sample)]);
}

/** 하루 칸에 적을 줄들 [글, 색 이름]. 급한 것(마감)이 먼저다. */
function linesOf(date, { attendance, notes }) {
  const lines = [];
  if (board && date.slice(8) === deadlineDay()) lines.push(['출결 마감', 'is-deadline']);
  countKinds(attendance.filter((record) => record['날짜'] === date))
    .filter(([, count]) => count > 0)
    .forEach(([name, count, color]) => lines.push([name + ' ' + count, color]));
  const noteCount = notes.filter((note) => note['날짜'] === date).length;
  if (noteCount > 0) lines.push(['누가기록 ' + noteCount, 'is-note']);
  return lines;
}

function renderCalendar() {
  const month = currentMonth();
  const data = calendars.get(month) || { attendance: [], notes: [] };
  $('calendar-title').textContent = monthLabel(month);
  $('button-this-calendar').hidden = month === thisMonth();

  const head = make('thead');
  const names = make('tr');
  names.append(...WEEK.map((day) => {
    const cell = make('th', dayColor(day), day);
    cell.scope = 'col';
    cell.append(make('span', 'only-pc', '요일'));
    return cell;
  }));
  head.append(names);

  const days = calendarDays(month);
  const body = make('tbody');
  for (let i = 0; i < days.length; i += 7) {
    const week = make('tr');
    week.append(...days.slice(i, i + 7).map((date) => makeDay(date, month, data)));
    body.append(week);
  }
  // 칸을 새로 만들면 키보드로 고르던 자리를 잃으므로 같은 날짜로 되돌린다
  const focused = document.activeElement ? document.activeElement.dataset.date : '';
  $('calendar').replaceChildren(head, body);
  const again = focused ? $('calendar').querySelector('[data-date="' + focused + '"]') : null;
  if (again) again.focus({ preventScroll: true });
}

function dayColor(day) {
  if (day === '일') return 'is-sunday';
  return day === '토' ? 'is-saturday' : '';
}

function makeDay(date, month, data) {
  const color = dayColor(weekdayOf(date));
  const cell = make('td', color);
  if (date.slice(0, 7) !== month || color) cell.classList.add('is-gray');
  if (date === today()) cell.classList.add('is-today');
  if (date === pickedDate) cell.classList.add('is-picked');

  const lines = linesOf(date, data);
  const button = make('button', 'day');
  button.type = 'button';
  button.dataset.date = date;
  button.setAttribute('aria-pressed', String(date === pickedDate));
  button.setAttribute('aria-label', [dateLabel(date) + (date === today() ? ' 오늘' : ''),
    ...lines.map(([text]) => text)].join(', '));
  button.append(make('span', 'day-number', Number(date.slice(8))),
    ...lines.slice(0, MAX_LINES).map(([text, state]) => make('span', 'day-line ' + state, text)));
  if (lines.length > MAX_LINES) button.append(make('span', 'day-more', '+' + (lines.length - MAX_LINES)));
  button.addEventListener('click', () => {
    pickedDate = date;
    render();
    // 폰에서는 상세가 달력 아래에 있으므로 보이는 곳까지 내려 준다
    $('day-detail').scrollIntoView({ block: 'nearest' });
  });
  cell.append(button);
  return cell;
}

function changeMonth(month) {
  pickedMonth = month === thisMonth() ? '' : month;
  pickedDate = '';
  showHome();
}

$('button-prev-calendar').addEventListener('click', () => changeMonth(addMonths(currentMonth(), -1)));
$('button-next-calendar').addEventListener('click', () => changeMonth(addMonths(currentMonth(), 1)));
$('button-this-calendar').addEventListener('click', () => changeMonth(thisMonth()));

// ───────────── 고른 날 상세 ─────────────

function renderDay() {
  const data = calendars.get(currentMonth());
  const ready = pickedDate !== '' && board !== null && data !== undefined;
  $('day-detail').hidden = !ready;
  if (!ready) return;
  $('day-title').textContent = dateLabel(pickedDate);
  $('day-record').href = '#attendance/' + pickedDate;

  // 번호순으로, 같은 학생은 출결을 먼저 보여 준다
  const order = ({ record }) => board.students.findIndex((s) => s['학번'] === record['학번']);
  const items = [
    ...data.attendance.map((record) => ({ record, makeCells: attendanceCells })),
    ...data.notes.map((record) => ({ record, makeCells: noteCells })),
  ].filter(({ record }) => record['날짜'] === pickedDate).sort((a, b) => order(a) - order(b));
  fillRows('day-rows', items.map(({ record, makeCells }) => {
    const row = make('tr');
    row.append(make('td', 'col-student', nameOf(record['학번'])), ...makeCells(record));
    return row;
  }));
}

$('button-close-day').addEventListener('click', () => {
  pickedDate = '';
  render();
});

// ───────────── 처리할 일 ─────────────

/** 나이스 미입력이 있는 달들. 오래된 달이 먼저다. */
const unfinishedMonths = () => Object.keys(board.neisCounts).sort();

/** 그 달 출결의 마감일. 다음 달 N일이다. */
const deadlineOf = (month) => addMonths(month, 1) + '-' + deadlineDay();

function renderTodo() {
  const rows = [deadlineRow(), ...board.proof.map(proofRow), ...unfinishedMonths().map(neisRow)];
  if (board.noNote.length > 0) rows.push(noNoteRow());
  rows.forEach((row, i) => row.prepend(make('td', 'col-order', i + 1)));
  fillRows('todo-rows', rows);
}

/** 표의 한 행. 어디를 눌러도 href로 이동한다. extra에 든 체크칸은 따로 눌린다. */
function makeTodo(text, href, date, ...extra) {
  const row = make('tr', 'is-link');
  const link = make('a', 'todo-link', text);
  link.href = href;
  const box = make('div', 'todo-text');
  box.append(link, ...extra);
  const cell = make('td');
  cell.append(box);
  row.append(cell, make('td', 'col-date', date));
  row.addEventListener('click', (event) => {
    if (!event.target.closest('a, label')) link.click();
  });
  return row;
}

/**
 * 출결 마감. 이번 달 출결은 다음 달 N일이 마감이다.
 * 지난달 이전에 덜 옮긴 것이 있으면 그 달이 먼저이므로, 가장 오래된 달의 마감을 보여 준다.
 */
function deadlineRow() {
  const now = board.today.slice(0, 7);
  const month = unfinishedMonths().find((m) => m < now) || now;
  const deadline = deadlineOf(month);
  const left = daysBetween(board.today, deadline);

  let text = 'D-' + left;
  if (left === 0) text = 'D-day';
  if (left < 0) text = '마감이 ' + -left + '일 지났어요';
  const count = board.neisCounts[month] || 0;
  const extra = [make('span', left <= 0 && count > 0 ? 'is-warning' : 'todo-day', text)];
  if (count === 0) extra.push(make('span', 'help', '모두 처리했어요'));
  return makeTodo(monthLabel(month) + ' 출결 마감', '#attendance/month/neis/' + month, deadline, ...extra);
}

/** 증빙 미제출. 달과 상관없이 낼 때까지 남는다. '제출함'은 여기서 바로 체크할 수 있다. */
function proofRow(record) {
  const href = '#attendance/month/proof/' + record['날짜'].slice(0, 7);
  const text = '증빙 미제출 · ' + nameOf(record['학번']) + ' (' + record['사유'] + ' ' + record['종류'] + ')';
  // 명렬표에서 지운 학생의 기록은 고칠 수 없으므로, 눌러서 간 목록에서 지운다
  if (!board.students.some((s) => s['학번'] === record['학번'])) return makeTodo(text, href, record['날짜']);

  const label = make('label', 'check');
  const box = make('input');
  box.type = 'checkbox';
  box.checked = record['증빙제출'] === 'Y';
  box.disabled = Boolean(record.saving);
  box.addEventListener('change', () => saveProof(record, box.checked));
  label.append(box, '제출함');
  return makeTodo(text, href, record['날짜'], label);
}

/** 체크를 바로 저장한다. 잘못 눌렀을 때 다시 풀 수 있게, 홈을 새로 열 때까지 줄을 남겨 둔다. */
async function saveProof(record, submitted) {
  const { saving, ...original } = record;
  const value = submitted ? 'Y' : 'N';
  const change = (changes) => {
    if (!board) return; // 저장하는 사이에 로그인이 만료된 경우
    const update = (list) => list.map((r) => (r.id === record.id ? { ...r, ...changes } : r));
    board.proof = update(board.proof);
    calendars.forEach((data) => { data.attendance = update(data.attendance); });
    render();
  };
  loadCount += 1; // 받고 있던 옛 자료가 체크를 덮어쓰지 않게 한다
  ownSaves += 1;
  change({ '증빙제출': value, saving: true });
  try {
    await saveRecord({ ...original, '증빙제출': value });
    change({ saving: false });
    showToast('저장됨');
  } catch (err) {
    change({ '증빙제출': original['증빙제출'], saving: false });
    if (!err.needLogin) {
      showToast('저장하지 못해 원래대로 되돌렸어요.' + (err.cancelled ? '' : ' (' + err.message + ')'), 6000);
    }
  } finally {
    ownSaves -= 1;
  }
}

/** 나이스 미입력 출결 건수. 달마다 한 행이다. */
function neisRow(month) {
  return makeTodo('나이스 미입력 출결 ' + board.neisCounts[month] + '건 (' + monthLabel(month) + ')',
    '#attendance/month/neis/' + month, deadlineOf(month));
}

/** 이번 달 누가기록이 없는 학생. 행을 누르면 이름이 펼쳐지고, 이름을 누르면 그 학생의 기록을 쓴다. */
function noNoteRow() {
  const row = make('tr', 'is-link');
  const cell = make('td');
  const open = make('button', 'todo-link', '이번 달 누가기록이 없는 학생 ' + board.noNote.length + '명');
  open.type = 'button';
  open.setAttribute('aria-expanded', String(showNames));
  cell.append(open);
  if (showNames) {
    const names = make('div', 'todo-names');
    names.append(...board.noNote.map((id) => {
      const button = make('button', 'button', nameOf(id));
      button.type = 'button';
      button.addEventListener('click', () => newNote(id));
      return button;
    }));
    cell.append(names);
  }
  row.append(cell, make('td', 'col-date', showNames ? '접기 ▲' : '보기 ▼'));
  row.addEventListener('click', (event) => {
    if (event.target.closest('.todo-names')) return;
    showNames = !showNames;
    renderTodo();
  });
  return row;
}

// ───────────── 이번 달 요약 ─────────────

/** 보고 있는 달의 종류별 합계. 달력 양 끝에 보이는 다른 달 날짜는 세지 않는다. */
function renderSummary() {
  const month = currentMonth();
  const { attendance } = calendars.get(month) || { attendance: [] };
  $('summary-title').textContent = month === thisMonth() ? '이번 달 요약' : monthLabel(month) + ' 요약';
  const head = make('tr');
  const row = make('tr');
  countKinds(attendance.filter((record) => record['날짜'].startsWith(month + '-')))
    .forEach(([name, count, color]) => {
      head.append(make('th', '', name));
      row.append(make('td', count > 0 ? 'state-text ' + color : '', count));
    });
  const thead = make('thead');
  const body = make('tbody');
  thead.append(head);
  body.append(row);
  $('month-summary').replaceChildren(thead, body);
}

function nameOf(id) {
  const student = board.students.find((s) => s['학번'] === id);
  return student ? student['번호'] + ' ' + student['이름'] : id + ' (삭제됨)';
}

/** 로그인이 만료되면 보고 있던 내용을 지운다 */
export function clearHome() {
  loadCount += 1;
  board = null;
  calendars.clear();
  pickedMonth = '';
  pickedDate = '';
  showNames = false;
  ['calendar', 'day-rows', 'todo-rows', 'month-summary'].forEach((id) => $(id).replaceChildren());
  $('day-detail').hidden = true;
}
