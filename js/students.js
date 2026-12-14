/**
 * '학생' 탭: 명렬표 보기, 붙여넣기 등록, 추가·수정·삭제, 학생별 상세 화면
 *
 * 화면 주소
 *   #students             목록
 *   #students/paste       붙여넣기 등록
 *   #students/new         한 명 추가
 *   #students/edit/학번   수정
 *   #students/학번        상세
 */

import { $, showToast, onSubmit, make, fillRows } from './ui.js';
import { callApi } from './api.js';

const MAX_STUDENTS = 25; // gas/server.js의 MAX_STUDENTS와 같아야 한다
const MAX_NUMBER = 99; // 번호 칸에 학번을 잘못 넣은 것을 알아채기 위한 한도

const VIEWS = ['list', 'paste', 'form', 'detail'];

// ───────────── 학생 자료 (다른 탭에서도 함께 쓴다) ─────────────

// 이 자료는 화면이 열려 있는 동안만 기억한다. 기기에 저장하지 않는다.
let students = null; // 아직 받지 않았으면 null
let changeCount = 0; // 늦게 도착한 옛 답이 새 자료를 덮어쓰지 않게 하는 번호

/** 서버에서 명렬표를 새로 받는다 */
async function loadStudents() {
  changeCount += 1;
  const mine = changeCount;
  const list = await callApi('listStudents');
  if (mine === changeCount) students = list;
  return list;
}

/** 이미 받은 명렬표가 있으면 그대로 쓰고, 없으면 받아 온다 */
export async function getStudents() {
  return students || loadStudents();
}

/** 재학생만. 출결 버튼 목록처럼 전출 학생을 빼야 하는 곳에서 쓴다. */
export async function getActiveStudents() {
  return (await getStudents()).filter((student) => student['상태'] !== '전출');
}

/** 명렬표가 바뀐 횟수. 홈 화면이 자료를 받기 전에 적어 두었다가 keepStudents에 돌려준다. */
export const studentsVersion = () => changeCount;

/**
 * 홈 화면이 함께 받은 최신 명렬표를 보관해, 다른 탭도 그것을 쓰게 한다.
 * 받는 사이에 이 기기에서 명렬표를 고쳤으면 받은 것이 옛것이므로 버린다.
 */
export function keepStudents(list, version) {
  if (version === changeCount) students = list;
}

export function clearStudents() {
  changeCount += 1;
  students = null;
}

/**
 * 명렬표를 고쳐서 저장한다. change는 지금 목록을 받아 새 목록을 돌려주는 함수다.
 * 서버는 명렬표를 통째로 바꾸므로, 다른 기기에서 고친 내용이 사라지지 않게
 * 저장 직전에 최신 목록을 다시 받아 그 위에 고친다.
 */
async function updateStudents(change) {
  const latest = await callApi('listStudents');
  const next = change(latest);
  if (next.length > MAX_STUDENTS) {
    throw new Error('학생은 최대 ' + MAX_STUDENTS + '명까지 등록할 수 있어요. (저장하면 ' + next.length + '명)');
  }
  const saved = await callApi('saveStudents', { students: next });
  changeCount += 1;
  students = saved;
}

// ───────────── 화면 고르기 ─────────────

let shownPath = ''; // 지금 보여 주는 화면. 늦게 도착한 답이 다른 화면을 바꾸지 않게 한다

/** 주소의 #students/ 뒷부분을 받아 알맞은 화면을 보여 준다. 예: ['edit', '20501'] */
export async function showStudents(path) {
  const key = path.join('/');
  shownPath = key;
  const [first = '', second = ''] = path;

  if (first === '') return showList();
  if (first === 'paste') return showPaste();
  if (first === 'new') return showForm(null);

  // 수정과 상세는 학생 자료가 있어야 그릴 수 있다
  showView('');
  let student;
  try {
    const id = first === 'edit' ? second : first;
    student = (await getStudents()).find((s) => s['학번'] === id);
  } catch (err) {
    showLoadError(err);
    return undefined;
  }
  if (shownPath !== key) return undefined;
  if (!student) {
    showToast('명렬표에 없는 학생이에요.');
    location.replace('#students');
    return undefined;
  }
  return first === 'edit' ? showForm(student) : showDetail(student);
}

function showView(name) {
  VIEWS.forEach((view) => { $('students-' + view).hidden = view !== name; });
}

function showLoadError(err) {
  // 연결 실패와 로그인 만료는 api.js가 이미 안내했다
  if (!err.cancelled && !err.needLogin) showToast(err.message);
}

// ───────────── 목록 ─────────────

async function showList() {
  showView('list');
  renderList(); // 이미 받은 자료가 있으면 먼저 보여 주고
  try {
    await loadStudents(); // 다른 기기에서 바뀐 것이 있는지 새로 받는다
  } catch (err) {
    showLoadError(err);
  }
  if (shownPath === '') renderList();
}

function renderList() {
  if (!students) {
    $('students-rows').replaceChildren();
    $('students-summary').textContent = '';
    return;
  }
  const moved = students.filter((s) => s['상태'] === '전출').length;
  $('students-summary').textContent = students.length === 0
    ? '아직 등록한 학생이 없어요. 명렬표를 붙여넣어 주세요.'
    : '재학 ' + (students.length - moved) + '명' + (moved ? ' · 전출 ' + moved + '명' : '');

  const state = $('filter-state').value;
  const word = $('filter-name').value.trim().toLowerCase();
  const found = students.filter((s) => (!state || s['상태'] === state)
    && (s['이름'].toLowerCase().includes(word) || s['학번'].includes(word)));
  fillRows('students-rows', found.map(makeStudentRow));
}

function makeStudentRow(student) {
  const row = make('tr', student['상태'] === '전출' ? 'student-row is-moved' : 'student-row');
  const link = make('a', 'student-name', student['이름']);
  link.href = '#students/' + student['학번'];
  const edit = make('a', 'button', '수정');
  edit.href = '#students/edit/' + student['학번'];
  edit.setAttribute('aria-label', student['이름'] + ' 수정');

  const name = make('td');
  const action = make('td');
  name.append(link);
  action.append(edit);
  row.append(make('td', '', student['번호']), make('td', '', student['학번']), name,
    make('td', '', student['구분']), make('td', '', student['상태']), action);
  return row;
}

$('filter-state').addEventListener('change', renderList);
$('filter-name').addEventListener('input', renderList);
$('button-query-students').addEventListener('click', showList); // 서버에서 새로 받는다

/** 학번과, 보통과 다른 점(정원외·전출)만 짧게 적는다 */
function describe(student) {
  return [student['학번'], student['구분'] === '정원외' && '정원외', student['상태'] === '전출' && '전출']
    .filter(Boolean).join(' · ');
}

// ───────────── 붙여넣기 등록 ─────────────

let pasted = []; // 미리보기를 통과해 등록을 기다리는 학생들

function showPaste() {
  $('input-paste').value = '';
  hidePreview();
  showView('paste');
}

function hidePreview() {
  pasted = [];
  $('form-register').hidden = true;
}

/**
 * 붙여넣은 글을 줄마다 {번호, 학번, 이름, error}로 바꾼다.
 * 엑셀에서 복사하면 칸 사이가 탭이고, 손으로 쓰면 빈칸이다.
 */
function parsePaste(text) {
  const seen = new Set();
  return text.split(/\r?\n/)
    .map((line) => {
      if (!line.includes('\t')) {
        const [number = '', id = '', ...name] = line.trim().split(/\s+/);
        return [number, id, name.join(' ')]; // 이름 안에 빈칸이 있을 수 있다
      }
      const cells = line.split('\t').map((cell) => cell.trim());
      while (cells.length > 0 && cells[0] === '') cells.shift();
      // 네 번째 칸부터(성별, 생년월일 등)는 저장하지 않으므로 버린다
      return [cells[0] || '', cells[1] || '', cells[2] || ''];
    })
    .filter(([number]) => number !== '' && number !== '번호') // 빈 줄과 제목 줄은 건너뛴다
    .map(([number, id, name]) => {
      let error = checkStudent(number, id, name);
      if (!error && seen.has(id)) error = '학번이 겹쳐요';
      seen.add(id);
      return { '번호': number, '학번': id, '이름': name, error };
    });
}

/** 잘못된 점을 짧은 말로 돌려준다. 문제가 없으면 빈 글자. */
function checkStudent(number, id, name) {
  if (!/^\d+$/.test(number) || Number(number) < 1 || Number(number) > MAX_NUMBER) return '번호를 확인해 주세요';
  if (!/^\d+$/.test(id) || id.length > 20) return '학번은 숫자로 적어 주세요';
  if (!name) return '이름이 없어요';
  if (/\d/.test(name)) return '이름에 숫자가 있어요';
  if (name.length > 30) return '이름이 너무 길어요';
  return '';
}

/** 지금 명렬표에 붙여넣은 학생을 합친다. 같은 학번은 번호와 이름만 바꾸고, 없던 학번은 더한다. */
function mergeStudents(current, incoming) {
  const added = incoming.filter((item) => !current.some((s) => s['학번'] === item['학번']));
  return current
    .map((student) => ({ ...student, ...incoming.find((item) => item['학번'] === student['학번']) }))
    .concat(added);
}

onSubmit('form-paste', async () => {
  hidePreview();
  const rows = parsePaste($('input-paste').value);
  if (rows.length === 0) throw new Error('붙여넣은 내용이 없어요. 번호, 학번, 이름 세 칸을 복사해 주세요.');

  const current = await getStudents();
  const body = $('preview-rows');
  body.replaceChildren();
  rows.forEach((row) => {
    const old = current.find((s) => s['학번'] === row['학번']);
    let note = '새로 등록';
    if (old) {
      note = old['이름'] === row['이름'] && old['번호'] === Number(row['번호'])
        ? '이미 있음' : '바뀜 (지금: ' + old['번호'] + '번 ' + old['이름'] + ')';
    }
    const line = make('tr', row.error ? 'is-error' : '');
    line.append(make('td', '', row['번호']), make('td', '', row['학번']),
      make('td', '', row['이름']), make('td', '', row.error || note));
    body.append(line);
  });

  const wrong = rows.filter((row) => row.error).length;
  const total = mergeStudents(current, rows).length;
  let problem = '';
  if (wrong > 0) problem = '빨간 줄 ' + wrong + '개를 위 칸에서 고친 뒤 미리보기를 다시 눌러 주세요.';
  else if (total > MAX_STUDENTS) {
    problem = '등록하면 모두 ' + total + '명이 돼요. 최대 ' + MAX_STUDENTS + '명까지 등록할 수 있어요.';
  }
  $('preview-summary').textContent = problem || rows.length + '명을 등록할까요? 이름과 학번이 맞는지 확인해 주세요.';
  $('button-register').disabled = problem !== '';
  if (!problem) {
    pasted = rows.map((row) => ({ '번호': Number(row['번호']), '학번': row['학번'], '이름': row['이름'] }));
  }
  $('form-register').hidden = false;
});

// 미리보기 뒤에 글을 고치면, 본 것과 다른 내용이 등록되지 않게 미리보기를 닫는다
$('input-paste').addEventListener('input', hidePreview);

onSubmit('form-register', async () => {
  const incoming = pasted;
  if (incoming.length === 0) return;
  await updateStudents((current) => mergeStudents(current, incoming));
  finish(incoming.length + '명 저장됨', '#students/paste');
});

// ───────────── 한 명 추가·수정·삭제 ─────────────

let editing = null; // 수정 중인 학생. 추가할 때는 null

function showForm(student) {
  editing = student;
  $('student-form-title').textContent = student ? '학생 수정' : '학생 추가';
  $('input-student-number').value = student ? student['번호'] : '';
  $('input-student-id').value = student ? student['학번'] : '';
  $('input-student-name').value = student ? student['이름'] : '';
  $('input-student-type').value = student ? student['구분'] : '일반';
  $('input-student-state').value = student ? student['상태'] : '재학';
  // 출결과 누가기록이 학번으로 연결되므로, 학번을 바꾸면 기록과 끊어진다
  $('input-student-id').readOnly = Boolean(student);
  $('student-id-help').hidden = !student;
  $('form-delete').hidden = !student;
  document.querySelectorAll('#students-form .form-error').forEach((error) => { error.hidden = true; });
  showView('form');
}

onSubmit('form-student', async () => {
  const target = editing;
  const number = $('input-student-number').value.trim();
  const id = $('input-student-id').value.trim();
  const name = $('input-student-name').value.trim();
  const problem = checkStudent(number, id, name);
  if (problem) throw new Error(problem + '.');
  const student = {
    '번호': Number(number),
    '학번': id,
    '이름': name,
    '구분': $('input-student-type').value,
    '상태': $('input-student-state').value,
  };

  const from = location.hash;
  await updateStudents((current) => {
    const exists = current.some((s) => s['학번'] === id);
    if (!target) {
      if (exists) throw new Error('이미 등록된 학번이에요.');
      return [...current, student];
    }
    if (!exists) throw new Error('이미 지워진 학생이에요. 목록을 다시 확인해 주세요.');
    return current.map((s) => (s['학번'] === id ? student : s));
  });
  finish('저장됨', from);
});

onSubmit('form-delete', async () => {
  const target = editing;
  const sure = window.confirm(target['이름'] + ' 학생을 명렬표에서 지울까요?\n\n'
    + '전학 간 학생이라면 지우지 말고 상태를 \'전출\'로 바꿔 주세요. '
    + '지우면 이 학생의 출결과 기록에 이름이 나오지 않아요.');
  if (!sure) return;
  const from = location.hash;
  await updateStudents((current) => {
    const next = current.filter((s) => s['학번'] !== target['학번']);
    if (next.length === 0) throw new Error('마지막 한 명은 지울 수 없어요. 다른 학생을 먼저 추가해 주세요.');
    return next;
  });
  finish('삭제됨', from);
});

/** 저장이 끝나면 목록으로 돌아간다. 기다리는 동안 다른 화면으로 갔으면 그대로 둔다. */
function finish(message, from) {
  showToast(message);
  if (location.hash === from) location.replace('#students');
}

// ───────────── 상세 ─────────────

let detailListener = () => {};

/** 상세 화면을 열 때 부를 함수를 정한다. 아래쪽의 타임라인은 timeline.js가 그린다. */
export function onStudentDetail(callback) {
  detailListener = callback;
}

function showDetail(student) {
  $('detail-name').textContent = student['이름'];
  $('detail-info').textContent = student['번호'] + '번 · ' + describe(student);
  $('detail-edit').href = '#students/edit/' + student['학번'];
  showView('detail');
  detailListener(student);
}
