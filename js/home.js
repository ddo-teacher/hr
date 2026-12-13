/**
 * '홈' 탭: 지금 처리해야 할 것만 카드로 보여 주는 대시보드
 *
 * 필요한 자료는 서버의 getDashboard 하나로 한 번에 받는다. (모양은 gas/server.js의 getDashboard 참고)
 */

import { $, showToast, make } from './ui.js';
import { callApi } from './api.js';
import { addMonths, dateLabel, daysBetween, monthLabel } from './dates.js';
import { keepStudents, studentsVersion } from './students.js';
import { onAttendanceChange, isSaving, saveRecord } from './attendance-data.js';
import { countText, describeRecord } from './attendance.js';
import { onNotesChange } from './notes-data.js';
import { newNote } from './notes.js';

let board = null; // 서버에서 받은 자료. 아직 받지 않았으면 null
let loadCount = 0; // 늦게 도착한 옛 답이 새 자료를 덮어쓰지 않게 하는 번호
let ownSaves = 0; // 이 화면에서 '제출함'을 저장하고 있는 개수

const isOpen = () => !$('screen-app').hidden && !$('tab-home').hidden;

// ───────────── 자료 받기 ─────────────

export async function showHome() {
  render(); // 전에 받은 자료가 있으면 먼저 보여 준다
  loadCount += 1;
  const mine = loadCount;
  const version = studentsVersion();
  try {
    const data = await callApi('getDashboard');
    if (mine !== loadCount) return;
    board = data;
    keepStudents(data.students, version);
  } catch (err) {
    if (err.needLogin || mine !== loadCount) return;
    if (!err.cancelled) showToast(err.message, 6000);
    $('home-failed').hidden = board !== null;
    return;
  }
  render();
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

// ───────────── 카드 그리기 ─────────────

function render() {
  if (!isOpen()) return;
  $('home-failed').hidden = true;
  $('home-cards').replaceChildren(...(board
    ? [deadlineCard(), proofCard(), neisCard(), noNoteCard(), todayCard()] : []));
}

/** 카드 하나. done이 참이면 처리할 것이 없는 카드라서 한 줄로 작게 보여 준다. */
function makeCard(title, done, ...content) {
  const card = make('section', done ? 'card is-done' : 'card');
  card.append(make('h2', '', title), ...content);
  return card;
}

const allDone = () => make('span', '', '모두 처리했어요');

function makeLink(href, text) {
  const link = make('a', 'button', text);
  link.href = href;
  return link;
}

/** 나이스 미입력이 있는 달들. 오래된 달이 먼저다. */
const unfinishedMonths = () => Object.keys(board.neisCounts).sort();

/**
 * ① 출결 마감. 이번 달 출결은 다음 달 N일이 마감이다.
 * 지난달 이전에 덜 옮긴 것이 있으면 그 달이 먼저이므로, 가장 오래된 달의 마감을 보여 준다.
 */
function deadlineCard() {
  const thisMonth = board.today.slice(0, 7);
  const month = unfinishedMonths().find((m) => m < thisMonth) || thisMonth;
  const day = String(Number(board.deadlineDay) || 3).padStart(2, '0');
  const deadline = addMonths(month, 1) + '-' + day;
  const left = daysBetween(board.today, deadline);

  let text = 'D-' + left;
  if (left === 0) text = 'D-day';
  if (left < 0) text = '마감이 ' + -left + '일 지났어요';
  const name = monthLabel(month) + ' 출결 마감';
  const count = board.neisCounts[month] || 0;
  if (count === 0) {
    return makeCard(name, true, make('span', '', text + ' (' + dateLabel(deadline) + ') · 모두 처리했어요'));
  }
  return makeCard(name, false,
    make('p', left <= 0 ? 'card-number is-warning' : 'card-number', text),
    make('p', '', dateLabel(deadline) + '까지 · 나이스에 옮길 출결 ' + count + '건'),
    makeLink('#attendance/month/neis/' + month, '옮길 목록 보기'));
}

/** ② 증빙 미제출. 달과 상관없이 낼 때까지 남는다. */
function proofCard() {
  const left = board.proof.filter((record) => record['증빙제출'] !== 'Y').length;
  if (board.proof.length === 0) return makeCard('증빙 미제출', true, allDone());
  const list = make('ul', 'record-rows');
  list.append(...board.proof.map(makeProofRow));
  return makeCard('증빙 미제출 ' + left + '건', false, list);
}

function makeProofRow(record) {
  const row = make('li', 'record-row');
  const text = make('div', 'record-text');
  text.append(make('div', '', dateLabel(record['날짜']) + ' · ' + nameOf(record['학번'])),
    ...describeRecord({ ...record, '증빙필요': 'N', '나이스입력': 'N' })); // 종류와 사유만 보여 준다
  row.append(text);

  // 명렬표에서 지운 학생의 기록은 고칠 수 없으므로, 지울 수 있는 목록으로 보낸다
  if (!board.students.some((s) => s['학번'] === record['학번'])) {
    row.append(makeLink('#attendance/month/proof/' + record['날짜'].slice(0, 7), '목록에서 정리'));
    return row;
  }
  const label = make('label', 'check');
  const box = make('input');
  box.type = 'checkbox';
  box.checked = record['증빙제출'] === 'Y';
  box.disabled = Boolean(record.saving);
  box.addEventListener('change', () => saveProof(record, box.checked));
  label.append(box, '제출함');
  row.append(label);
  return row;
}

/** 체크를 바로 저장한다. 잘못 눌렀을 때 다시 풀 수 있게, 홈을 새로 열 때까지 줄을 남겨 둔다. */
async function saveProof(record, submitted) {
  const { saving, ...original } = record;
  const value = submitted ? 'Y' : 'N';
  const change = (changes) => {
    if (!board) return; // 저장하는 사이에 로그인이 만료된 경우
    board.proof = board.proof.map((r) => (r.id === record.id ? { ...r, ...changes } : r));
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

/** ③ 나이스 미입력 출결 건수. 달마다 바로 갈 수 있게 나눠 보여 준다. */
function neisCard() {
  const months = unfinishedMonths();
  if (months.length === 0) return makeCard('나이스 미입력 출결', true, allDone());
  const total = months.reduce((sum, month) => sum + board.neisCounts[month], 0);
  const links = make('div', 'toolbar');
  links.append(...months.map((month) => makeLink('#attendance/month/neis/' + month,
    monthLabel(month) + ' ' + board.neisCounts[month] + '건')));
  return makeCard('나이스 미입력 출결 ' + total + '건', false, links);
}

/** ④ 이번 달 누가기록이 없는 학생. 이름을 누르면 그 학생의 기록을 바로 쓴다. */
function noNoteCard() {
  const title = '이번 달 누가기록이 없는 학생';
  if (board.noNote.length === 0) return makeCard(title, true, allDone());
  const names = make('div', 'toolbar');
  names.append(...board.noNote.map((id) => {
    const button = make('button', 'button', nameOf(id));
    button.type = 'button';
    button.addEventListener('click', () => newNote(id));
    return button;
  }));
  return makeCard(title + ' ' + board.noNote.length + '명', false, names);
}

/** ⑤ 오늘 출결. 출결 화면과 같게 재학생의 기록만 센다. */
function todayCard() {
  const active = new Set(board.students.filter((s) => s['상태'] !== '전출').map((s) => s['학번']));
  const text = countText(board.todayRecords.filter((record) => active.has(record['학번'])));
  const title = '오늘 출결 · ' + dateLabel(board.today);
  if (!text) return makeCard(title, true, make('span', '', '기록 없음 (전원 출석)'), makeLink('#attendance/today', '기록하기'));
  return makeCard(title, false, make('p', 'card-number', text), makeLink('#attendance/today', '출결 보기'));
}

function nameOf(id) {
  const student = board.students.find((s) => s['학번'] === id);
  return student ? student['번호'] + ' ' + student['이름'] : id + ' (삭제됨)';
}

/** 로그인이 만료되면 보고 있던 내용을 지운다 */
export function clearHome() {
  loadCount += 1;
  board = null;
  $('home-cards').replaceChildren();
}
