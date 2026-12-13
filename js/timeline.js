/**
 * 학생 상세 화면: 올해 출결 합계와, 출결·누가기록을 날짜순으로 섞은 타임라인
 */

import { $, showToast, make } from './ui.js';
import { today, dateLabel, schoolYearOf } from './dates.js';
import { onAttendanceChange, loadYear, hasYear, recordsInYear } from './attendance-data.js';
import { KINDS, REASONS, describeRecord, openSheet } from './attendance.js';
import { total } from './attendance-month.js';
import { onNotesChange, getNotes, loadNotes } from './notes-data.js';
import { NOTE_TAGS, makeNoteRow, makeOption, includesText } from './notes.js';

let student = null; // 보고 있는 학생

export async function showTimeline(next) {
  if (!student || student['학번'] !== next['학번']) {
    $('timeline-type').value = '';
    $('timeline-text').value = '';
  }
  student = next;
  render();
  try {
    await Promise.all([loadYear(schoolYearOf(today())), loadNotes()]);
  } catch (err) {
    // 연결 실패와 로그인 만료는 api.js가 이미 안내했다
    if (!err.cancelled && !err.needLogin) showToast(err.message, 6000);
  }
}

function render() {
  if (!student || $('screen-app').hidden || $('tab-students').hidden || $('students-detail').hidden) return;
  const year = schoolYearOf(today());
  const ready = hasYear(year) && getNotes() !== null;
  $('detail-content').hidden = !ready;
  if (!ready) return;

  const attendance = recordsInYear(year).filter((record) => record['학번'] === student['학번']);
  const notes = getNotes().filter((note) => note['학번'] === student['학번']);
  renderTotals(year, attendance);

  const type = $('timeline-type').value; // '', '출결', 또는 누가기록 태그
  const search = $('timeline-text').value;
  const items = [
    ...attendance.filter((record) => (!type || type === '출결')
      && includesText([record['종류'], record['사유'], record['메모']], search))
      .map((record) => ({ date: record['날짜'], make: () => makeAttendanceRow(record) })),
    ...notes.filter((note) => (!type || type === note['태그']) && includesText([note['내용'], note['태그']], search))
      .map((note) => ({ date: note['날짜'], make: () => makeNoteRow(note) })),
  ].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)); // 최신순

  $('timeline-empty').hidden = items.length > 0;
  $('timeline-empty').textContent = attendance.length + notes.length === 0
    ? '아직 기록이 없어요.' : '조건에 맞는 기록이 없어요.';
  $('timeline-rows').replaceChildren(...items.map((item) => item.make()));
}

/** 종류 4 × 사유 4 합계표. 결과는 '2(5)'처럼 교시 수를 함께 적는다. */
function renderTotals(year, records) {
  $('detail-totals-title').textContent = year + '학년도 출결 합계';
  const head = make('tr');
  head.append(make('th'), ...REASONS.map((reason) => make('th', '', reason)));
  const rows = KINDS.map((kind) => {
    const row = make('tr');
    row.append(make('th', '', kind), ...REASONS.map((reason) => make('td', '', total(records, kind, reason) || '0')));
    return row;
  });
  $('detail-totals').replaceChildren(head, ...rows);
}

function makeAttendanceRow(record) {
  const row = make('li', 'record-row');
  const text = make('div', 'record-text');
  text.append(make('div', '', dateLabel(record['날짜'])), ...describeRecord(record));
  const open = make('button', 'button', '열기');
  open.type = 'button';
  open.addEventListener('click', () => openSheet(student, record['날짜']));
  row.append(text, open);
  return row;
}

$('timeline-type').append(makeOption('출결', '출결'), ...NOTE_TAGS.map((tag) => makeOption(tag, tag)));
$('timeline-type').addEventListener('change', render);
$('timeline-text').addEventListener('input', render);
onAttendanceChange(render);
onNotesChange(render);

/** 로그인이 만료되면 보고 있던 내용을 지운다 */
export function clearTimeline() {
  student = null;
  $('detail-totals').replaceChildren();
  $('timeline-rows').replaceChildren();
}
