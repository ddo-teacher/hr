/**
 * 출결 자료: 서버에서 받아 월별로 나눠 두고, 저장·삭제를 화면에 먼저 반영한다.
 *
 * 화면에 보이는 것 = 서버에서 받은 자료(months) + 아직 저장 중인 작업(pending)
 * 저장이 실패하면 그 작업만 빼면 되므로, 저절로 원래대로 돌아간다.
 *
 * 이 자료는 앱이 열려 있는 동안만 기억한다. 기기에 저장하지 않는다.
 */

import { callApi } from './api.js';
import { addMonths } from './dates.js';

const months = new Map(); // '2027-03' → 그 달의 출결 목록
let pending = []; // 저장 중인 작업: {month, id, record} (record가 null이면 삭제)
let saveCount = 0; // 저장이 끝난 횟수. 받는 도중에 저장이 끝났는지 알아내는 데 쓴다
const listeners = [];

/** 자료가 바뀔 때마다 부를 함수를 더한다 */
export function onAttendanceChange(callback) {
  listeners.push(callback);
}

const notify = () => listeners.forEach((callback) => callback());

/** 그 달의 출결을 서버에서 새로 받는다. month: 'YYYY-MM' */
export function loadMonth(month) {
  return load({ month }, [month]);
}

/** 그 학년도(3월~다음 해 2월)의 출결을 한 번에 받는다. year: '2027' */
export function loadYear(year) {
  return load({ year }, monthsOfYear(year));
}

const monthsOfYear = (year) => Array.from({ length: 12 }, (_, i) => addMonths(year + '-03', i));

async function load(range, targets) {
  for (;;) {
    const before = saveCount;
    const list = await callApi('listAttendance', range);
    // 받는 사이에 저장이 끝났으면 받은 자료가 옛것일 수 있으므로 다시 받는다
    if (before === saveCount) {
      targets.forEach((month) => {
        months.set(month, list.filter((record) => record['날짜'].startsWith(month + '-')));
      });
      notify();
      return;
    }
  }
}

/** 저장 중인 출결이 있는지 */
export const isSaving = () => pending.length > 0;

export const hasMonth = (month) => months.has(month);
export const hasYear = (year) => monthsOfYear(year).every(hasMonth);

/** 한 달의 출결 목록. 저장 중인 것에는 saving: true가 붙는다. */
export function recordsInMonth(month) {
  let list = months.get(month) || [];
  pending.filter((job) => job.month === month).forEach((job) => {
    const rest = list.filter((record) => record.id !== job.id);
    list = job.record ? [...rest, { ...job.record, saving: true }] : rest;
  });
  return list;
}

export const recordsOn = (date) => recordsInMonth(date.slice(0, 7)).filter((record) => record['날짜'] === date);

export const recordsInYear = (year) => monthsOfYear(year).flatMap(recordsInMonth);

/** 출결 한 건 저장. record.id가 없으면 새 기록이다. */
export function saveRecord(record) {
  if (record.id) return run(record['날짜'], record.id, record, 'saveAttendance', { record });
  // 새 기록의 번호를 여기서 정해 보낸다. '다시 시도'로 같은 요청이 두 번 가도 한 건만 저장된다.
  const newId = crypto.randomUUID();
  return run(record['날짜'], newId, { ...record, id: newId, '나이스입력': 'N' },
    'saveAttendance', { record: { ...record, newId } });
}

export function removeRecord(record) {
  return run(record['날짜'], record.id, null, 'deleteAttendance', { id: record.id });
}

/** 화면에 먼저 반영하고 서버에 보낸다. 실패하면 되돌린 뒤 오류를 던진다. */
async function run(date, id, record, action, data) {
  const job = { month: date.slice(0, 7), id, record };
  pending.push(job);
  notify();
  try {
    const saved = await callApi(action, data);
    saveCount += 1;
    if (months.has(job.month)) {
      const rest = months.get(job.month).filter((r) => r.id !== id);
      months.set(job.month, record ? [...rest, saved] : rest);
    }
  } finally {
    pending = pending.filter((other) => other !== job);
    notify();
  }
}

/** 여러 기록을 '나이스 입력 완료'로 바꾼다. 서버가 저장한 뒤에 화면을 바꾼다. */
export async function markDone(ids) {
  await callApi('markNeis', { ids });
  saveCount += 1;
  const done = new Set(ids);
  months.forEach((list, month) => {
    months.set(month, list.map((record) => (done.has(record.id) ? { ...record, '나이스입력': 'Y' } : record)));
  });
  notify();
}

/** 로그인이 만료되면 받아 둔 자료를 지운다 */
export function clearAttendanceData() {
  months.clear();
}

// 저장이 끝나기 전에 창을 닫으려고 하면 브라우저가 한 번 물어보게 한다
window.addEventListener('beforeunload', (event) => {
  if (pending.length > 0) event.preventDefault();
});
