/**
 * 누가기록: 어디서든 쓰는 '+ 기록' 입력창과 '기록' 탭
 */

import { $, showToast, onSubmit, make, makeChoices, markPicked, fillRows } from './ui.js';
import { today, dateLabel, isUsableDate } from './dates.js';
import { getStudents, getActiveStudents } from './students.js';
import {
  onNotesChange, getNotes, loadNotes, createNotes, updateNote, removeNote, clearNotesData,
} from './notes-data.js';

// 값은 gas/server.js의 NOTE_TAGS와 같아야 한다
export const NOTE_TAGS = ['칭찬', '지도', '상담', '특이사항', '수상·활동'];
const STAR_TAGS = ['칭찬', '수상·활동']; // 행특 후보 별표가 저절로 켜지는 태그

// ───────────── '누가기록' 탭 ─────────────

let students = null; // 전출 학생을 포함한 명렬표

export async function showNotes() {
  render();
  try {
    const [list] = await Promise.all([getStudents(), loadNotes()]);
    students = list;
    fillStudentFilter();
  } catch (err) {
    // 연결 실패와 로그인 만료는 api.js가 이미 안내했다
    if (!err.cancelled && !err.needLogin) showToast(err.message);
  }
  render();
}

function fillStudentFilter() {
  const select = $('filter-student');
  const picked = select.value;
  select.replaceChildren(makeOption('', '모든 학생'),
    ...students.map((s) => makeOption(s['학번'], s['번호'] + ' ' + s['이름'])));
  select.value = picked;
  if (select.selectedIndex < 0) select.value = ''; // 고른 학생이 명렬표에서 사라진 경우
}

export function makeOption(value, text) {
  const option = make('option', '', text);
  option.value = value;
  return option;
}

function render() {
  if ($('screen-app').hidden || $('tab-notes').hidden) return;
  const ready = students !== null && getNotes() !== null;
  $('notes-content').hidden = !ready;
  if (!ready) return;

  const studentId = $('filter-student').value;
  const tag = $('filter-tag').value;
  const found = getNotes().filter((note) => (!studentId || note['학번'] === studentId)
    && (!tag || note['태그'] === tag)
    && includesText([note['내용'], nameOf(note['학번'])], $('filter-text').value));
  const filtered = Boolean(studentId || tag || $('filter-text').value.trim());
  $('notes-summary').textContent = '기록 ' + found.length + '건';
  fillRows('notes-rows', found.map((note) => makeNoteRow(note, nameOf(note['학번']))),
    filtered ? '조건에 맞는 기록이 없어요.' : '아직 기록이 없어요. + 기록 버튼으로 써 보세요.');
}

function nameOf(id) {
  const student = students.find((s) => s['학번'] === id);
  return student ? student['번호'] + ' ' + student['이름'] : id + ' (삭제됨)';
}

/** 찾는 글이 들어 있는지 확인한다. 찾는 글이 비어 있으면 항상 맞다. */
export function includesText(texts, search) {
  const word = search.trim().toLowerCase();
  return texts.some((text) => text.toLowerCase().includes(word));
}

/** 누가기록 한 건을 표의 '태그'와 '내용' 칸으로 만든다 */
export function noteCells(note) {
  const tag = make('td', 'col-kind');
  tag.append(make('span', 'badge is-note', note['태그']));
  const text = make('td', 'col-text');
  if (note['행특후보'] === 'Y') text.append(make('div', 'star', '★ 행특 후보'));
  text.append(make('div', 'note-text', note['내용']));
  return [tag, text];
}

/** 누가기록 한 건을 표의 한 줄로 만든다. name은 학생 화면처럼 학생 칸이 없는 표에서는 비운다. */
export function makeNoteRow(note, name = '') {
  const row = make('tr');
  const action = make('td', 'col-action');
  const edit = make('button', 'button', '수정');
  edit.type = 'button';
  edit.addEventListener('click', () => editNote(note));
  action.append(edit);
  row.append(make('td', 'col-date', dateLabel(note['날짜'])));
  if (name) row.append(make('td', 'col-student', name));
  row.append(...noteCells(note), action);
  return row;
}

$('filter-tag').append(...NOTE_TAGS.map((tag) => makeOption(tag, tag)));
['filter-student', 'filter-tag'].forEach((id) => $(id).addEventListener('change', render));
$('filter-text').addEventListener('input', render);
$('button-query-notes').addEventListener('click', showNotes); // 서버에서 새로 받는다
onNotesChange(render);

// ───────────── 입력창 ─────────────

/**
 * 쓰고 있는 내용. 저장에 실패하면 이것으로 입력창을 다시 열어, 쓴 글이 사라지지 않게 한다.
 * {note: 수정할 기록 또는 null, title, students: 고른 학번들, newIds: {학번: 새 기록 번호},
 *  date, tag, text, star, starTouched, error}
 */
let draft = null;
let failedDrafts = []; // 저장에 실패해 다시 열기를 기다리는 것들

const isDirty = () => $('input-note').value.trim() !== (draft.note ? draft.note['내용'] : '');

/** 새 기록 입력창을 연다. studentId를 주면 그 학생을 미리 골라 둔다. */
export async function newNote(studentId) {
  let active;
  try {
    active = await getActiveStudents();
  } catch (err) {
    if (!err.cancelled && !err.needLogin) showToast(err.message);
    return;
  }
  if (active.length === 0) {
    showToast('재학생이 없어요. 학생 탭에서 명렬표를 먼저 등록해 주세요.');
    return;
  }
  openDraft({
    note: null, title: '누가기록', newIds: {}, date: today(), tag: '', text: '', star: false, starTouched: false,
    students: active.filter((s) => s['학번'] === studentId).map((s) => s['학번']),
  });
}

async function editNote(note) {
  const student = (await getStudents()).find((s) => s['학번'] === note['학번']);
  openDraft({
    note, title: (student ? student['이름'] : note['학번'] + ' (삭제됨)') + ' 기록 수정', students: [note['학번']],
    date: note['날짜'], tag: note['태그'], text: note['내용'], star: note['행특후보'] === 'Y', starTouched: true,
  });
}

async function openDraft(next) {
  const sheet = $('note-sheet');
  let active = null;
  try {
    active = await getActiveStudents();
  } catch (err) {
    if (!err.cancelled && !err.needLogin) showToast(err.message);
  }
  if (!active || sheet.open) {
    // 지금 열 수 없으면, 저장하지 못한 글은 다음 기회에 다시 열도록 남겨 둔다
    if (next.error) failedDrafts.push(next);
    return;
  }
  draft = next;
  $('note-title').textContent = draft.title;
  $('field-note-students').hidden = Boolean(draft.note); // 수정할 때 학생은 바꾸지 않는다
  $('form-note-delete').hidden = !draft.note;
  makeChoices('pick-student', active.map((s) => [s['학번'], s['번호'] + ' ' + s['이름']]), toggleStudent);
  $('input-note-date').value = draft.date;
  $('input-note').value = draft.text;
  renderDraft();
  document.querySelectorAll('#note-sheet .form-error').forEach((error) => { error.hidden = true; });
  if (draft.error) {
    const error = $('form-note').querySelector('.form-error');
    error.textContent = draft.error;
    error.hidden = false;
  }
  sheet.showModal();
}

/** 고른 값에 맞게 버튼을 칠한다 */
function renderDraft() {
  markPicked('pick-student', (value) => draft.students.includes(value));
  markPicked('pick-tag', (value) => value === draft.tag);
  $('input-star').checked = draft.star;
  $('label-note-students').textContent = '학생'
    + (draft.students.length > 0 ? ' (' + draft.students.length + '명 선택)' : ' (여러 명 선택할 수 있어요)');
}

function toggleStudent(id) {
  draft.students = draft.students.includes(id)
    ? draft.students.filter((other) => other !== id) : [...draft.students, id];
  renderDraft();
}

makeChoices('pick-tag', NOTE_TAGS.map((tag) => [tag, tag]), (tag) => {
  draft.tag = tag;
  // 별표를 직접 누른 적이 있으면 그 선택을 지킨다
  if (!draft.starTouched) draft.star = STAR_TAGS.includes(tag);
  renderDraft();
});

$('input-star').addEventListener('change', () => {
  draft.star = $('input-star').checked;
  draft.starTouched = true;
});

onSubmit('form-note', async () => {
  const date = $('input-note-date').value;
  const text = $('input-note').value.trim();
  if (draft.students.length === 0) throw new Error('학생을 골라 주세요.');
  if (!draft.tag) throw new Error('태그를 골라 주세요.');
  if (!text) throw new Error('내용을 적어 주세요.');
  if (!isUsableDate(date)) throw new Error('날짜를 확인해 주세요.');

  const sending = { ...draft, date, text };
  const fields = { '날짜': date, '태그': sending.tag, '내용': text, '행특후보': sending.star ? 'Y' : 'N' };
  let work;
  if (sending.note) {
    work = updateNote({ ...fields, id: sending.note.id, '학번': sending.note['학번'] });
  } else {
    // 기록 번호를 여기서 정해 두면, 저장을 다시 시도해도 같은 기록이 두 건 생기지 않는다
    sending.students.forEach((id) => {
      if (!sending.newIds[id]) sending.newIds[id] = crypto.randomUUID();
    });
    work = createNotes(sending.students.map((id) => ({ ...fields, '학번': id, newId: sending.newIds[id] })));
  }
  closeSheet();
  finish(work, sending); // 기다리지 않고 다른 일을 할 수 있다
});

/** 저장이 끝나면 알리고, 실패하면 쓴 내용 그대로 입력창을 다시 연다 */
async function finish(work, sending) {
  try {
    await work;
    showToast(sending.students.length > 1 ? sending.students.length + '명 저장됨' : '저장됨');
  } catch (err) {
    failedDrafts.push({
      ...sending,
      error: '저장하지 못했어요. 쓴 내용은 그대로 있으니 다시 저장해 주세요.' + (err.cancelled ? '' : ' (' + err.message + ')'),
    });
    reopenFailedNote();
  }
}

/** 저장에 실패한 기록이 있으면 입력창을 다시 연다. 로그인이 만료됐다면 다시 로그인한 뒤에 열린다. */
export function reopenFailedNote() {
  if (failedDrafts.length === 0 || $('screen-app').hidden || document.querySelector('dialog[open]')) return;
  openDraft(failedDrafts.shift());
}

onSubmit('form-note-delete', async () => {
  const { note } = draft;
  if (!window.confirm('이 기록을 지울까요?')) return;
  closeSheet();
  try {
    await removeNote(note.id);
    showToast('삭제됨');
  } catch (err) {
    showToast('기록을 지우지 못했어요.' + (err.cancelled ? '' : ' ' + err.message), 6000);
  }
});

let closedByCode = false; // 저장이나 삭제를 해서 닫았으면 true

function closeSheet() {
  closedByCode = true;
  $('note-sheet').close();
}

/**
 * 닫기 버튼, Esc 키, 폰의 뒤로 가기로 닫힌 경우, 쓰던 글이 있으면 물어보고 다시 연다.
 * 닫히기 전에 막는 방법은 브라우저가 무시할 때가 있어서, 닫힌 뒤에 확인한다.
 */
$('note-sheet').addEventListener('close', () => {
  const ask = !closedByCode && isDirty();
  closedByCode = false;
  if (ask && !window.confirm('쓰던 내용을 지우고 닫을까요?')) {
    openDraft({ ...draft, date: $('input-note-date').value, text: $('input-note').value });
  }
});

$('button-new-note').addEventListener('click', () => {
  // 학생 상세 화면에서 누르면 그 학생을 미리 골라 둔다
  const [, shownId] = location.hash.match(/^#students\/(\d+)$/) || [];
  newNote(shownId);
});
$('button-close-note').addEventListener('click', () => $('note-sheet').close());
// 어느 입력창이든 닫히면, 기다리던 실패한 기록을 연다
document.querySelectorAll('dialog').forEach((dialog) => dialog.addEventListener('close', reopenFailedNote));

/** 로그인이 만료되면 보고 있던 내용을 지운다. 쓰던 글은 다시 로그인하면 열리게 남겨 둔다. */
export function clearNotes() {
  if ($('note-sheet').open) {
    if (isDirty()) {
      failedDrafts.push({
        ...draft, date: $('input-note-date').value, text: $('input-note').value, error: '아직 저장하지 않은 기록이에요.',
      });
    }
    closeSheet();
  }
  students = null;
  $('notes-rows').replaceChildren();
  clearNotesData();
}
