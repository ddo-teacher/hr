/**
 * '출결' 탭의 월별 보기: 학생 × 날짜 표, 학생별 합계, 월 마감 점검
 *
 * 화면 주소
 *   #attendance/month        표
 *   #attendance/month/proof  증빙 미제출 목록
 *   #attendance/month/neis   나이스 미입력 목록
 *   목록 뒤에 /2027-03처럼 달을 붙이면 그 달을 연다 (홈 화면에서 쓴다)
 */

import { $, showToast, make, fillRows } from './ui.js';
import { today, addMonths, monthLabel, dateLabel, daysInMonth, weekdayOf, schoolYearOf } from './dates.js';
import { getStudents } from './students.js';
import { makeOption } from './notes.js';
import { attendanceSettings, onSettingsChange } from './settings.js';
import {
  onAttendanceChange, loadYear, hasYear, recordsInMonth, recordsInYear, markDone,
} from './attendance-data.js';
import { KINDS, REASONS, stateClass, attendanceCells, openSheet, confirmRemove } from './attendance.js';

// 표에 적는 사유의 첫 글자. 예: 질병 결석 → '질결'
const REASON_LETTER = { '질병': '질', '미인정': '미', '기타': '기', '출석인정': '인' };

const LISTS = {
  proof: { title: '증빙 미제출', test: (r) => r['증빙필요'] === 'Y' && r['증빙제출'] !== 'Y' },
  neis: { title: '나이스 미입력', test: (r) => r['나이스입력'] !== 'Y' },
};

let pickedMonth = ''; // 고른 달 'YYYY-MM'. 빈 글자면 이번 달
let shownList = ''; // 'proof', 'neis', 또는 표를 볼 때는 빈 글자
let students = null; // 전출 학생을 포함한 명렬표

const currentMonth = () => pickedMonth || today().slice(0, 7);

// ───────────── 화면 보여 주기 ─────────────

export async function showMonth(listName = '', month = '') {
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) pickedMonth = month === today().slice(0, 7) ? '' : month;
  shownList = Object.keys(LISTS).includes(listName) ? listName : '';
  render();
  try {
    // 연간 결석을 계산해야 하므로 그 학년도 자료를 한 번에 받는다
    const [list] = await Promise.all([getStudents(), loadYear(schoolYearOf(currentMonth()))]);
    students = list;
  } catch (err) {
    // 연결 실패와 로그인 만료는 api.js가 이미 안내했다
    if (!err.cancelled && !err.needLogin) showToast(err.message, 6000);
  }
  render();
}

function render() {
  if ($('screen-app').hidden || $('tab-attendance').hidden || $('attendance-month').hidden) return;
  const month = currentMonth();
  $('month-title').textContent = monthLabel(month);
  renderQuery(month);
  $('button-this-month').hidden = month === today().slice(0, 7);

  const ready = students !== null && hasYear(schoolYearOf(month));
  $('month-content').hidden = !ready;
  if (!ready) return;

  const records = recordsInMonth(month);
  const rows = makeRows(records);
  renderCheck(records);
  $('month-list').hidden = shownList === '';
  $('month-table-box').hidden = shownList !== '';
  if (shownList) renderList(records, rows);
  else renderTable(month, records, rows);
}

/**
 * 표에 나올 학생들. 재학생은 모두, 전출 학생은 그 달 기록이 있을 때만 넣는다.
 * 명렬표에서 지운 학생의 기록도 빠뜨리지 않게 학번으로 보여 준다.
 */
function makeRows(records) {
  const withRecord = new Set(records.map((record) => record['학번']));
  const rows = students.filter((s) => s['상태'] !== '전출' || withRecord.has(s['학번']))
    .map((s) => ({ id: s['학번'], name: s['번호'] + ' ' + s['이름'], moved: s['상태'] === '전출', student: s }));
  const known = new Set(students.map((s) => s['학번']));
  [...withRecord].filter((id) => !known.has(id)).sort()
    .forEach((id) => rows.push({ id, name: id + ' (삭제됨)', moved: true, student: null }));
  return rows;
}

// ───────────── 월 마감 점검 ─────────────

function renderCheck(records) {
  Object.keys(LISTS).forEach((name) => {
    const link = $('link-' + name);
    link.textContent = LISTS[name].title + ' ' + records.filter(LISTS[name].test).length + '건';
    // 보고 있는 목록을 다시 누르면 표로 돌아간다
    link.href = shownList === name ? '#attendance/month' : '#attendance/month/' + name;
    if (shownList === name) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  });
  const left = records.filter(LISTS.neis.test).length;
  $('button-month-done').disabled = left === 0;
}

$('button-month-done').addEventListener('click', async () => {
  const month = currentMonth();
  const records = recordsInMonth(month);
  if (records.some((record) => record.saving)) {
    showToast('아직 저장 중인 기록이 있어요. 잠시 뒤 다시 눌러 주세요.');
    return;
  }
  const targets = records.filter(LISTS.neis.test);
  const noProof = records.filter(LISTS.proof.test).length;
  const sure = window.confirm(monthLabel(month) + ' 출결 ' + targets.length + '건을 모두 '
    + '\'나이스 입력 완료\'로 바꿀까요?\n\n'
    + (noProof > 0 ? '증빙 미제출이 ' + noProof + '건 남아 있어요.\n' : '')
    + '나이스에 실제로 옮긴 뒤에 눌러 주세요. 한꺼번에 되돌리는 기능은 없어요.');
  if (!sure) return;

  const button = $('button-month-done');
  button.disabled = true;
  try {
    await markDone(targets.map((record) => record.id));
    showToast('저장됨');
  } catch (err) {
    showToast('나이스 입력 완료로 바꾸지 못했어요.' + (err.cancelled ? '' : ' ' + err.message), 6000);
  }
  render();
});

function renderList(records, rows) {
  const list = LISTS[shownList];
  const found = records.filter(list.test).sort((a, b) => (a['날짜'] < b['날짜'] ? -1 : a['날짜'] > b['날짜'] ? 1 : 0));
  $('month-list-title').textContent = list.title;
  fillRows('month-list-rows', found.map((record) => {
    const row = rows.find((r) => r.id === record['학번']);
    const item = make('tr');
    const action = make('td', 'col-action');
    item.append(make('td', 'col-date', dateLabel(record['날짜'])), make('td', 'col-student', row.name),
      ...attendanceCells(record), action);
    // 명렬표에서 지운 학생의 기록은 고칠 수 없으므로 삭제만 할 수 있다
    const button = make('button', row.student ? 'button' : 'button button-danger', row.student ? '열기' : '삭제');
    button.type = 'button';
    button.disabled = Boolean(record.saving);
    button.addEventListener('click', () => {
      if (row.student) openSheet(row.student, record['날짜']);
      else confirmRemove(record, row.name);
    });
    action.append(button);
    return item;
  }));
}

// ───────────── 표 ─────────────

function renderTable(month, records, rows) {
  const { convert, convertCount, warnDays } = attendanceSettings();
  const days = Array.from({ length: daysInMonth(month) }, (_, i) => month + '-' + String(i + 1).padStart(2, '0'));
  const yearRecords = recordsInYear(schoolYearOf(month));

  const body = make('tbody');
  const warned = [];
  rows.forEach((row) => {
    const mine = records.filter((record) => record['학번'] === row.id);
    const mineYear = yearRecords.filter((record) => record['학번'] === row.id);
    const line = make('tr', row.moved ? 'is-moved-row' : '');
    const name = make('th', 'name-cell', row.name);
    name.scope = 'row';
    line.append(name);

    days.forEach((date) => {
      const cell = make('td', dayClass(date));
      mine.filter((record) => record['날짜'] === date).forEach((record) => {
        // 나이스에 옮긴 것은 회색으로 바꿔, 아직 옮기지 않은 것만 눈에 띄게 한다
        const color = record['나이스입력'] === 'Y' ? 'is-neis-done' : stateClass(record);
        cell.append(make('span', 'mark ' + color, symbol(record)));
      });
      line.append(cell);
    });

    KINDS.forEach((kind) => REASONS.forEach((reason) => {
      line.append(make('td', 'sum-cell', total(mine, kind, reason)));
    }));
    if (convert) {
      line.append(make('td', 'sum-cell', converted(mine, convertCount) || ''),
        make('td', 'sum-cell', converted(mineYear, convertCount) || ''));
    }
    if (warnDays > 0) {
      const absent = absentDays(mineYear);
      const over = absent >= warnDays;
      line.append(make('td', 'sum-cell' + (over ? ' is-warning' : ''), absent || ''));
      if (over) {
        name.classList.add('is-warning');
        warned.push(row.name + ' ' + absent + '일');
      }
    }
    body.append(line);
  });

  $('month-table').replaceChildren(makeHead(days, convert, warnDays > 0), body);
  $('month-warning').hidden = warned.length === 0;
  $('month-warning').textContent = '연간 결석 ' + warnDays + '일 이상: ' + warned.join(', ');
  $('month-convert-help').hidden = !convert;
  $('month-convert-help').textContent = '※ 환산 결석: 미인정 지각·조퇴·결과 ' + convertCount
    + '회를 미인정 결석 1일로 계산한 값이에요. 결석 합계에는 더하지 않았어요.';
}

function makeHead(days, convert, warn) {
  const head = make('thead');
  const top = make('tr');
  const bottom = make('tr');
  const addGroup = (title, names) => {
    const cell = make('th', 'sum-cell', title);
    cell.colSpan = names.length;
    top.append(cell);
    bottom.append(...names.map((name) => make('th', 'sum-cell', name)));
  };

  const name = make('th', 'name-cell', '이름');
  name.rowSpan = 2;
  top.append(name);
  days.forEach((date) => {
    top.append(make('th', dayClass(date), Number(date.slice(8))));
    bottom.append(make('th', dayClass(date), weekdayOf(date)));
  });
  KINDS.forEach((kind) => addGroup(kind === '결과' ? '결과 건수(교시 수)' : kind,
    REASONS.map((reason) => (reason === '출석인정' ? '인정' : reason))));
  if (convert) addGroup('환산 결석', ['이 달', '올해']);
  if (warn) addGroup('연간', ['결석']);
  head.append(top, bottom);
  return head;
}

function dayClass(date) {
  return 'day-cell' + (['토', '일'].includes(weekdayOf(date)) ? ' is-weekend' : '');
}

const periodCount = (record) => (record['교시'] ? record['교시'].split(',').length : 0);

/** 표에 적는 짧은 기호. 예: 질결, 미지, 기조, 질결과2 */
function symbol(record) {
  const kind = record['종류'];
  return REASON_LETTER[record['사유']] + (kind === '결과' ? '결과' + periodCount(record) : kind[0]);
}

/** 종류와 사유별 건수. 결과는 '2(5)'처럼 교시 수를 함께 적는다. 없으면 빈칸. */
export function total(records, kind, reason) {
  const found = records.filter((record) => record['종류'] === kind && record['사유'] === reason);
  if (found.length === 0) return '';
  if (kind !== '결과') return found.length;
  return found.length + '(' + found.reduce((sum, record) => sum + periodCount(record), 0) + ')';
}

/** 미인정 지각·조퇴·결과를 몇 회당 1일로 바꾼 결석 일수 */
function converted(records, count) {
  const found = records.filter((record) => record['사유'] === '미인정' && record['종류'] !== '결석');
  return Math.floor(found.length / count);
}

/** 결석한 날수. 출석인정 결석은 빼고, 같은 날 두 건이 있어도 하루로 센다. */
function absentDays(records) {
  return new Set(records.filter((record) => record['종류'] === '결석' && record['사유'] !== '출석인정')
    .map((record) => record['날짜'])).size;
}

// ───────────── 달 바꾸기 ─────────────

/** 조회 조건의 학년도와 월을 보고 있는 달에 맞춘다 */
function renderQuery(month) {
  const year = Number(schoolYearOf(month));
  const now = Number(schoolYearOf(today()));
  const from = Math.min(year, now - 2);
  const to = Math.max(year, now + 1);
  $('select-year').replaceChildren(...Array.from({ length: to - from + 1 },
    (_, i) => makeOption(String(from + i), String(from + i))));
  $('select-year').value = String(year);
  $('select-month').value = month.slice(5);
}

/** 고른 학년도와 월로 바꾼다. 1~2월은 다음 해의 달이다. */
function pickMonth() {
  const number = $('select-month').value;
  const year = Number($('select-year').value) + (Number(number) < 3 ? 1 : 0);
  changeMonth(year + '-' + number);
}

$('select-month').append(...[3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2]
  .map((n) => makeOption(String(n).padStart(2, '0'), n + '월')));
$('select-year').addEventListener('change', pickMonth);
$('select-month').addEventListener('change', pickMonth);
$('button-query-month').addEventListener('click', () => showMonth(shownList)); // 서버에서 새로 받는다

function changeMonth(month) {
  pickedMonth = month === today().slice(0, 7) ? '' : month;
  document.querySelector('.table-scroll').scrollLeft = 0; // 새 달은 1일부터 보여 준다
  if (hasYear(schoolYearOf(month))) render();
  else showMonth(shownList);
}

$('button-prev-month').addEventListener('click', () => changeMonth(addMonths(currentMonth(), -1)));
$('button-next-month').addEventListener('click', () => changeMonth(addMonths(currentMonth(), 1)));
$('button-this-month').addEventListener('click', () => changeMonth(today().slice(0, 7)));

onAttendanceChange(render);
onSettingsChange(render);

/** 로그인이 만료되면 보고 있던 내용을 지운다 */
export function clearMonth() {
  students = null;
  $('month-table').replaceChildren();
  $('month-list-rows').replaceChildren();
}
