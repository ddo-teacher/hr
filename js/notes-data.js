/**
 * 누가기록 자료: 서버에서 받아 두고, 저장·삭제가 끝나면 목록에 반영한다.
 *
 * 이 자료는 앱이 열려 있는 동안만 기억한다. 기기에 저장하지 않는다.
 */

import { callApi } from './api.js';

let notes = null; // 전체 누가기록(최신순). 아직 받지 않았으면 null
let saveCount = 0; // 저장이 끝난 횟수. 받는 도중에 저장이 끝났는지 알아내는 데 쓴다
let savingCount = 0; // 지금 저장 중인 개수
const listeners = [];

/** 자료가 바뀔 때마다 부를 함수를 더한다 */
export function onNotesChange(callback) {
  listeners.push(callback);
}

/** 받아 둔 누가기록. 아직 받지 않았으면 null */
export const getNotes = () => notes;

/** 서버에서 새로 받는다 */
export async function loadNotes() {
  for (;;) {
    const before = saveCount;
    const list = await callApi('listNotes');
    // 받는 사이에 저장이 끝났으면 받은 자료가 옛것일 수 있으므로 다시 받는다
    if (before === saveCount) {
      setNotes(list);
      return;
    }
  }
}

/** 새 기록 여러 건을 한 번에 저장한다. 학생마다 한 건씩 따로 만들어진다. */
export function createNotes(records) {
  return save('saveNotes', { records }, (saved) => saved);
}

export function updateNote(record) {
  return save('saveNote', { record }, (saved) => [saved]);
}

export function removeNote(id) {
  return save('deleteNote', { id }, () => [], [id]);
}

/** 서버에 저장한 뒤 목록을 고친다. 실패하면 목록은 그대로 두고 오류를 던진다. */
async function save(action, data, toRecords, removedIds = []) {
  savingCount += 1;
  try {
    const records = toRecords(await callApi(action, data));
    saveCount += 1;
    const changed = new Set([...removedIds, ...records.map((record) => record.id)]);
    if (notes) setNotes([...notes.filter((note) => !changed.has(note.id)), ...records]);
    else notify(); // 목록을 받은 적이 없어도 홈 화면은 저장된 것을 알아야 한다
  } finally {
    savingCount -= 1;
  }
}

function setNotes(list) {
  const key = (note) => note['날짜'] + ' ' + note['기록일시'];
  notes = [...list].sort((a, b) => (key(a) < key(b) ? 1 : key(a) > key(b) ? -1 : 0));
  notify();
}

function notify() {
  listeners.forEach((callback) => callback());
}

/** 로그인이 만료되면 받아 둔 자료를 지운다 */
export function clearNotesData() {
  notes = null;
}

// 저장이 끝나기 전에 창을 닫으려고 하면 브라우저가 한 번 물어보게 한다
window.addEventListener('beforeunload', (event) => {
  if (savingCount > 0) event.preventDefault();
});
