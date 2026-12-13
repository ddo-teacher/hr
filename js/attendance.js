/**
 * '출결' 탭의 오늘 기록 화면(#attendance): 학생 이름 버튼과, 이름을 누르면 올라오는 입력창
 * 월별 보기(#attendance/month)는 attendance-month.js에 있다.
 */

import { $, showToast, onSubmit, make } from './ui.js';
import { today, addDays, dateLabel } from './dates.js';
import { getStudents, getActiveStudents } from './students.js';
import {
  onAttendanceChange, loadMonth, hasMonth, recordsOn, saveRecord, removeRecord, clearAttendanceData,
} from './attendance-data.js';

// 값은 gas/server.js의 ATTENDANCE_KINDS, ATTENDANCE_REASONS와 같아야 한다
export const KINDS = ['결석', '지각', '조퇴', '결과'];
export const REASONS = ['질병', '미인정', '기타', '출석인정'];
const PERIODS = [1, 2, 3, 4, 5, 6, 7];

// 종류마다 css/style.css에서 색을 정해 둔 이름
const KIND_CLASS = { '결석': 'is-absent', '지각': 'is-late', '조퇴': 'is-early', '결과': 'is-skip' };

let pickedDate = ''; // 고른 날짜. 빈 글자면 '오늘'이라서 자정이 지나면 저절로 바뀐다
let students = null; // 재학생. 아직 받지 않았으면 null

const currentDate = () => pickedDate || today();
const isOpen = () => !$('screen-app').hidden && !$('tab-attendance').hidden && !$('attendance-day').hidden;

// ───────────── 화면 보여 주기 ─────────────

export async function showDay() {
  render();
  const month = currentDate().slice(0, 7);
  try {
    // 출결은 다른 기기에서 바뀌었을 수 있으므로 탭을 열 때마다 새로 받는다
    await Promise.all([
      getStudents().then(async () => { students = await getActiveStudents(); }),
      loadMonth(month),
    ]);
  } catch (err) {
    // 연결 실패와 로그인 만료는 api.js가 이미 안내했다
    if (!err.cancelled && !err.needLogin) showToast(err.message);
  }
  render();
}

function render() {
  // 입력창은 월별 보기에서도 열 수 있다
  if ($('attendance-sheet').open) renderSheetRecords();
  if (!isOpen()) return;
  const date = currentDate();
  const ready = students !== null && hasMonth(date.slice(0, 7));
  $('input-date').value = date;
  $('button-today').hidden = date === today();
  $('attendance-empty').hidden = !(students && students.length === 0);

  const records = recordsOn(date);
  const buttons = (students || []).map((student) => {
    const mine = records.filter((record) => record['학번'] === student['학번']);
    return makeStudentButton(student, mine, ready);
  });
  $('attendance-students').replaceChildren(...buttons);
  $('attendance-summary').textContent = ready ? summarize(date, records) : '';
}

function makeStudentButton(student, records, ready) {
  const button = make('button', 'student-button');
  button.type = 'button';
  button.disabled = !ready; // 오늘 기록을 아직 모를 때 눌러 같은 기록을 또 넣지 않게 한다
  button.append(make('span', '', student['번호'] + ' ' + student['이름']));
  if (records.length > 0) {
    button.classList.add(stateClass(mostSerious(records)));
    button.append(make('span', 'student-state', sortRecords(records).map(shortName).join(' · ')));
  }
  button.addEventListener('click', () => openSheet(student, currentDate()));
  return button;
}

/** 출석인정은 종류와 상관없이 파랑, 나머지는 종류 색 */
export function stateClass(record) {
  return record['사유'] === '출석인정' ? 'is-approved' : KIND_CLASS[record['종류']];
}

/** 버튼에 적을 짧은 글자. 예: '지각', '인정결석' */
function shortName(record) {
  return (record['사유'] === '출석인정' ? '인정' : '') + record['종류'];
}

function sortRecords(records) {
  return [...records].sort((a, b) => KINDS.indexOf(a['종류']) - KINDS.indexOf(b['종류'])
    || parseInt(a['교시'] || 0, 10) - parseInt(b['교시'] || 0, 10));
}

/** 기록이 여러 건일 때 버튼 색을 정할 한 건: 출석인정이 아닌 것 먼저, 그다음 결석 → 지각 → 조퇴 → 결과 */
function mostSerious(records) {
  const sorted = sortRecords(records);
  return sorted.find((record) => record['사유'] !== '출석인정') || sorted[0];
}

/** 예: '오늘 결석 1 · 지각 2'. 화면에 보이는 학생(재학생)의 기록만 센다. */
function summarize(date, records) {
  const ids = new Set(students.map((student) => student['학번']));
  const shown = records.filter((record) => ids.has(record['학번']));
  const approved = shown.filter((record) => record['사유'] === '출석인정').length;
  const parts = KINDS.map((kind) => [kind,
    shown.filter((record) => record['종류'] === kind && record['사유'] !== '출석인정').length]);
  parts.push(['출석인정', approved]);
  const text = parts.filter(([, count]) => count > 0).map(([name, count]) => name + ' ' + count).join(' · ');
  return (date === today() ? '오늘' : dateLabel(date)) + ' ' + (text || '기록 없음 (전원 출석)');
}

// ───────────── 날짜 바꾸기 ─────────────

function changeDate(date) {
  pickedDate = date === today() ? '' : date;
  if (hasMonth(currentDate().slice(0, 7))) render();
  else showDay();
}

$('button-prev-day').addEventListener('click', () => changeDate(addDays(currentDate(), -1)));
$('button-next-day').addEventListener('click', () => changeDate(addDays(currentDate(), 1)));
$('button-today').addEventListener('click', () => changeDate(today()));
$('input-date').addEventListener('change', () => {
  // 달력에서 '지우기'를 누르면 빈 값이 오므로 원래 날짜로 되돌린다
  const date = $('input-date').value;
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) changeDate(date);
  else render();
});

// 다른 앱을 쓰다 돌아오면 새로 받는다. 입력 중일 때는 건드리지 않는다.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && isOpen() && !$('attendance-sheet').open) showDay();
});

// ───────────── 입력창 ─────────────

let target = null; // 입력창을 연 학생
let sheetDate = ''; // 입력창을 연 날짜. 열어 둔 채 자정이 지나도 바뀌지 않는다
let input = null; // 지금 고른 값: {id, kind, reason, periods}

/** 한 학생의 하루 출결 입력창을 연다 */
export function openSheet(student, date) {
  target = student;
  sheetDate = date;
  $('sheet-title').textContent = student['번호'] + '번 ' + student['이름'] + ' · ' + dateLabel(sheetDate);
  startInput(null);
  renderSheetRecords();
  $('attendance-sheet').showModal();
}

const closeSheet = () => $('attendance-sheet').close();

/** 기록 한 건의 내용을 화면 조각들로 만든다 */
export function describeRecord(record) {
  const parts = [make('span', 'badge ' + stateClass(record), record['종류']),
    ' ' + [record['사유'], record['교시'] && record['교시'] + '교시', record['메모']].filter(Boolean).join(' · ')];
  if (record['증빙필요'] === 'Y') {
    parts.push(make('div', 'help', record['증빙제출'] === 'Y' ? '증빙 제출함' : '증빙 미제출'));
  }
  if (record['나이스입력'] === 'Y') parts.push(make('span', 'badge is-neis-done', '나이스 입력 완료'));
  return parts;
}

/** 이 학생의 그날 기록 목록 */
function renderSheetRecords() {
  const records = sortRecords(recordsOn(sheetDate).filter((r) => r['학번'] === target['학번']));
  $('sheet-records').replaceChildren(...records.map((record) => {
    const row = make('li', 'record-row');
    const text = make('div', 'record-text');
    text.append(...describeRecord(record));
    row.append(text);

    if (record.saving) {
      row.append(make('span', 'help', '저장 중…'));
      return row;
    }
    const edit = make('button', 'button', '수정');
    edit.type = 'button';
    edit.addEventListener('click', () => startInput(record));
    const remove = make('button', 'button button-danger', '삭제');
    remove.type = 'button';
    remove.addEventListener('click', () => deleteRecord(record));
    row.append(edit, remove);
    return row;
  }));
}

/** 입력칸을 채운다. record가 없으면 새 기록이다. */
function startInput(record) {
  input = {
    id: record ? record.id : '',
    original: record,
    kind: record ? record['종류'] : '',
    reason: record ? record['사유'] : '',
    periods: record && record['교시'] ? record['교시'].split(',').map(Number) : [],
  };
  $('input-memo').value = record ? record['메모'] : '';
  $('input-proof').checked = Boolean(record) && record['증빙제출'] === 'Y';
  $('sheet-form-title').textContent = record ? '기록 수정' : '새 기록';
  $('button-cancel-edit').hidden = !record;
  $('form-attendance').querySelector('.form-error').hidden = true;
  renderInput();
}

/** 고른 값에 맞게 버튼을 칠하고, 필요한 칸만 보여 준다 */
function renderInput() {
  markPicked('pick-kind', (value) => value === input.kind);
  markPicked('pick-reason', (value) => value === input.reason);
  markPicked('pick-period', (value) => input.periods.includes(Number(value)));
  $('field-period').hidden = !input.kind || input.kind === '결석';
  $('label-period').textContent = input.kind === '결과' ? '교시 (여러 개 선택)' : '교시 (선택)';
  $('field-proof').hidden = !input.reason || input.reason === '미인정';
}

function markPicked(id, isPicked) {
  $(id).querySelectorAll('button').forEach((button) => {
    button.setAttribute('aria-pressed', String(isPicked(button.value)));
  });
}

/** 고르는 버튼 묶음을 만든다 */
function makeChoices(id, values, onPick, classOf = () => '') {
  $(id).replaceChildren(...values.map((value) => {
    const button = make('button', ('button choice ' + classOf(value)).trim(), value);
    button.type = 'button';
    button.value = value;
    button.addEventListener('click', () => {
      onPick(value);
      renderInput();
    });
    return button;
  }));
}

makeChoices('pick-kind', KINDS, (value) => {
  input.kind = value;
  // 결과만 교시를 여러 개 고를 수 있다
  if (value === '결석' || (value !== '결과' && input.periods.length > 1)) input.periods = [];
}, (value) => KIND_CLASS[value]);

makeChoices('pick-reason', REASONS, (value) => { input.reason = value; },
  (value) => (value === '출석인정' ? 'is-approved' : 'is-plain'));

makeChoices('pick-period', PERIODS, (value) => {
  const rest = input.periods.filter((period) => period !== value);
  if (rest.length < input.periods.length) input.periods = rest; // 다시 누르면 취소
  else input.periods = input.kind === '결과' ? [...rest, value] : [value];
}, () => 'is-plain');

onSubmit('form-attendance', async () => {
  if (!input.kind) throw new Error('결석, 지각, 조퇴, 결과 중에서 골라 주세요.');
  if (!input.reason) throw new Error('사유를 골라 주세요.');
  if (input.kind === '결과' && input.periods.length === 0) throw new Error('결과는 교시를 하나 이상 골라 주세요.');
  const needsProof = input.reason !== '미인정';
  const record = {
    ...input.original, // 수정할 때 나머지 칸(나이스입력 등)을 그대로 보여 주기 위해
    '날짜': sheetDate,
    '학번': target['학번'],
    '종류': input.kind,
    '사유': input.reason,
    '교시': [...input.periods].sort((a, b) => a - b).join(','),
    '메모': $('input-memo').value.trim(),
    '증빙필요': needsProof ? 'Y' : 'N',
    '증빙제출': needsProof && $('input-proof').checked ? 'Y' : 'N',
  };
  closeSheet();
  report(saveRecord(record), target['이름'] + ' ' + input.kind, '저장'); // 기다리지 않고 다음 학생을 누를 수 있다
});

function deleteRecord(record) {
  const what = target['이름'] + ' ' + record['종류'];
  if (!window.confirm(what + ' 기록을 지울까요?')) return;
  closeSheet();
  report(removeRecord(record), what, '삭제');
}

/** 저장이나 삭제가 끝나면 결과를 알린다 */
async function report(work, what, verb) {
  try {
    await work;
    showToast(verb + '됨');
  } catch (err) {
    const reason = err.cancelled ? '' : ' (' + err.message + ')';
    showToast(what + ' 기록을 ' + verb + '하지 못해 원래대로 되돌렸어요.' + reason, 6000);
  }
}

$('button-cancel-edit').addEventListener('click', () => startInput(null));
$('button-close-sheet').addEventListener('click', closeSheet);
// 입력창 바깥의 어두운 곳을 누르면 닫는다
$('attendance-sheet').addEventListener('click', (event) => {
  if (event.target === $('attendance-sheet')) closeSheet();
});

onAttendanceChange(render);

/** 로그인이 만료되면 보고 있던 내용을 지운다 */
export function clearAttendance() {
  if ($('attendance-sheet').open) closeSheet();
  students = null;
  clearAttendanceData();
}
