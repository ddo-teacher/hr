/**
 * 설정값: 앱을 열 때 서버에서 받은 설정을 보관하고, '더보기' 탭의 설정 양식을 맡는다.
 */

import { $, showToast, onSubmit } from './ui.js';
import { callApi } from './api.js';

let settings = null; // 서버의 설정 {키: 값}. 아직 받지 않았으면 null
let listener = () => {};

/** 설정이 바뀔 때마다 부를 함수를 정한다 */
export function onSettingsChange(callback) {
  listener = callback;
}

/** 서버에서 받은 설정을 보관한다 */
export function useSettings(value) {
  settings = value;
  fillForm();
  listener();
}

/** 출결 계산에 쓰는 설정. 아직 정하지 않은 것은 기본값으로 채운다. */
export function attendanceSettings() {
  const value = (key) => (settings && settings[key]) || '';
  return {
    deadlineDay: Number(value('출결마감일')) || 3, // 다음 달 며칠까지 나이스에 넣어야 하는지
    convert: value('환산사용') === 'Y', // 미인정 지각·조퇴·결과를 결석으로 환산할지
    convertCount: Number(value('환산횟수')) || 3, // 몇 회를 결석 1일로 볼지
    warnDays: Number(value('연간결석경고일수')) || 0, // 0이면 경고하지 않는다
  };
}

// ───────────── 설정 양식 ─────────────

export function showSettings() {
  fillForm();
}

function fillForm() {
  const current = attendanceSettings();
  $('input-deadline').value = current.deadlineDay;
  $('input-convert').checked = current.convert;
  $('input-convert-count').value = current.convertCount;
  $('input-warn-days').value = current.warnDays || '';
  $('form-settings').querySelector('.form-error').hidden = true;
  // 서버 값을 받기 전에 저장하면 기본값이 덮어쓰므로 잠가 둔다
  $('form-settings').querySelector('button').disabled = settings === null;
  showConvertCount();
}

function showConvertCount() {
  $('field-convert-count').hidden = !$('input-convert').checked;
}

$('input-convert').addEventListener('change', showConvertCount);

/** 정해진 범위의 자연수인지 확인한다 */
function readNumber(id, label, min, max) {
  const text = $(id).value.trim();
  if (!/^\d+$/.test(text) || Number(text) < min || Number(text) > max) {
    throw new Error(label + '은(는) ' + min + '~' + max + ' 사이의 숫자로 적어 주세요.');
  }
  return String(Number(text));
}

onSubmit('form-settings', async () => {
  // 28일까지만 받는다. 29~31일은 없는 달이 있다.
  const changes = {
    '출결마감일': readNumber('input-deadline', '마감일', 1, 28),
    '환산사용': $('input-convert').checked ? 'Y' : 'N',
    '연간결석경고일수': $('input-warn-days').value.trim() === ''
      ? '' : readNumber('input-warn-days', '경고 기준', 1, 200),
  };
  if ($('input-convert').checked) {
    changes['환산횟수'] = readNumber('input-convert-count', '환산 횟수', 2, 10);
  }
  useSettings(await callApi('saveSettings', { settings: changes }));
  showToast('저장됨');
});
