/**
 * 담임노트 시작 파일: 어떤 화면을 보여 줄지 정하고, 시작·로그인 화면과 탭 이동을 맡는다.
 *
 * 화면 순서
 *   주소 없음 → 주소 입력 → (비밀번호가 없으면) 비밀번호 만들기 / (있으면) 로그인
 *   → 학급 정보가 비어 있으면 학급 정보 입력 → 앱
 */

import { $, showToast, onSubmit } from './ui.js';
import { callApi } from './api.js';
import { getAddress, setAddress, getToken, setLogin, clearLogin } from './storage.js';
import { today, schoolYearOf, isRealDate } from './dates.js';
import { showStudents, clearStudents, onStudentDetail } from './students.js';
import { showHome, clearHome } from './home.js';
import { showDay, clearAttendance } from './attendance.js';
import { showMonth, clearMonth } from './attendance-month.js';
import { showNotes, clearNotes, reopenFailedNote } from './notes.js';
import { showTimeline, clearTimeline } from './timeline.js';
import { showSettings, useSettings } from './settings.js';
import { MENUS, renderSide } from './side-menu.js';

// 웹 앱 주소 모양 (학교·회사 계정은 가운데에 a/macros/도메인/이 들어간다)
const ADDRESS_PATTERN = /^https:\/\/script\.google\.com\/(a\/)?macros\/([\w.-]+\/)?s\/[\w-]+\/exec$/;

const SCREENS = ['address', 'password', 'login', 'class', 'app'];
const TABS = Object.keys(MENUS); // 큰 메뉴: home, attendance, notes, students, more

// ───────────── 화면 바꾸기 ─────────────

function showScreen(name) {
  SCREENS.forEach((screen) => { $('screen-' + screen).hidden = screen !== name; });
  // 이전에 적은 비밀번호와 오류 문구가 남지 않게 한다
  document.querySelectorAll('input[type="password"]').forEach((input) => { input.value = ''; });
  document.querySelectorAll('.form-error').forEach((error) => { error.hidden = true; });
  if (name !== 'app') $('screen-' + name).querySelector('input').focus();
}

/**
 * 주소 끝의 #home 같은 표시에 맞는 탭을 보여 준다. 뒤로 가기 버튼도 쓸 수 있다.
 * #students/20501처럼 '/' 뒤가 있으면 그 탭 안의 세부 화면이다.
 */
function showTab() {
  const [first, ...path] = location.hash.slice(1).split('/');
  const current = TABS.includes(first) ? first : 'home';
  TABS.forEach((tab) => {
    $('tab-' + tab).hidden = tab !== current;
    const link = document.querySelector('.menu a[href="#' + tab + '"]');
    if (tab === current) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  renderSide(current, path);
  window.scrollTo(0, 0);
  if (current === 'home') showHome();
  if (current === 'attendance') showAttendance(path);
  if (current === 'notes') showNotes();
  if (current === 'students') showStudents(path);
  if (current === 'more') showSettings();
}

/** 출결 탭의 '오늘'과 '월별' 중 하나를 보여 준다 */
function showAttendance([view, list, month]) {
  const isMonth = view === 'month';
  $('attendance-day').hidden = isMonth;
  $('attendance-month').hidden = !isMonth;
  $('link-day').setAttribute('aria-current', String(!isMonth));
  $('link-month').setAttribute('aria-current', String(isMonth));
  if (isMonth) showMonth(list, month);
  else if (view === 'today') showDay(today());
  else showDay(isRealDate(view) ? view : ''); // #attendance/2026-12-14처럼 날짜를 정해 열 수 있다
}

// ───────────── 첫 실행과 로그인 ─────────────

/** 서버에 교사 비밀번호가 이미 있는지 알아본다 */
async function hasTeacherPassword() {
  try {
    // 빈 비밀번호로 로그인해 보면, 비밀번호가 없을 때와 있을 때의 답이 다르다 (gas/server.js의 login)
    await callApi('login', { password: '' });
  } catch (err) {
    if (err.message.startsWith('아직 교사 비밀번호가 없어요')) return false;
    if (err.message.startsWith('비밀번호가 맞지 않아요')) return true;
    throw err;
  }
  return true;
}

onSubmit('form-address', async () => {
  const address = $('input-address').value.trim();
  if (!ADDRESS_PATTERN.test(address)) {
    throw new Error('주소를 확인해 주세요. https://script.google.com/ 으로 시작하고 /exec 로 끝나야 해요.');
  }
  const before = getAddress();
  setAddress(address);
  let ready;
  try {
    ready = await hasTeacherPassword();
  } catch (err) {
    setAddress(before); // 연결되지 않는 주소는 저장해 두지 않는다
    throw err;
  }
  clearLogin(); // 다른 주소에서 받은 토큰은 쓸 수 없다
  showScreen(ready ? 'login' : 'password');
});

onSubmit('form-password', async () => {
  const password = $('input-new-password').value;
  if (password.length < 8) throw new Error('비밀번호는 8자 이상으로 정해 주세요.');
  if (password !== $('input-new-password2').value) throw new Error('두 비밀번호가 서로 달라요.');
  try {
    setLogin(await callApi('initTeacher', { password }));
  } catch (err) {
    // 다른 기기에서 먼저 만들었거나, 만들어졌는데 답만 못 받은 경우
    if (!err.message.startsWith('교사 비밀번호가 이미 있어요')) throw err;
    showScreen('login');
    showToast('비밀번호가 이미 있어요. 로그인해 주세요.');
    return;
  }
  await openApp();
});

onSubmit('form-login', async () => {
  const password = $('input-login').value;
  if (!password) throw new Error('비밀번호를 적어 주세요.');
  setLogin(await callApi('login', { password }));
  await openApp();
});

$('button-change-address').addEventListener('click', () => {
  $('input-address').value = getAddress();
  showScreen('address');
});

// ───────────── 학급 정보 ─────────────

onSubmit('form-class', async () => {
  const settings = {
    '학년도': $('input-year').value.trim(),
    '학년': $('input-grade').value.trim(),
    '반': $('input-class').value.trim(),
    '담임명': $('input-teacher').value.trim(),
  };
  if (!/^20\d{2}$/.test(settings['학년도'])) throw new Error('학년도를 네 자리 숫자로 적어 주세요. (예: 2027)');
  if (!/^[1-6]$/.test(settings['학년'])) throw new Error('학년을 숫자로 적어 주세요.');
  if (!settings['반']) throw new Error('반을 적어 주세요.');
  if (!settings['담임명']) throw new Error('담임명을 적어 주세요.');
  startApp(await callApi('saveSettings', { settings }));
  showToast('저장됨');
});

// ───────────── 앱 열기와 로그아웃 ─────────────

/** 설정을 받아 온 뒤 앱을 연다. 학급 정보가 아직 없으면 먼저 입력받는다. */
async function openApp() {
  const settings = await callApi('getSettings');
  if (['학년도', '학년', '반', '담임명'].some((key) => !settings[key])) {
    $('input-year').value = settings['학년도'] || schoolYearOf(today());
    $('input-grade').value = settings['학년'];
    $('input-class').value = settings['반'];
    $('input-teacher').value = settings['담임명'];
    showScreen('class');
    return;
  }
  startApp(settings);
}

function startApp(settings) {
  useSettings(settings);
  $('class-name').textContent = '· ' +
    settings['학년도'] + '학년도 ' + settings['학년'] + '학년 ' + settings['반'].replace(/반$/, '') + '반';
  $('teacher-name').textContent = '· ' + settings['담임명'];
  // 시작할 때 이미 앱 화면을 보여 줬다면 다시 그리지 않는다 (같은 자료를 두 번 받지 않게)
  if ($('screen-app').hidden) {
    showScreen('app');
    showTab();
  }
  reopenFailedNote(); // 로그인이 만료되어 저장하지 못한 기록이 있으면 다시 연다
}

/** 받아 둔 학생 자료를 화면과 기억에서 모두 지운다 */
function clearAll() {
  clearStudents();
  clearAttendance();
  clearMonth();
  clearNotes();
  clearTimeline();
  clearHome();
}

function logout() {
  clearLogin();
  // 먼저 내용을 지우고 새로 연다. 지우지 않으면 브라우저의 '뒤로 가기'가 이전 화면을 되살릴 수 있다.
  clearAll();
  showScreen('login');
  location.replace(location.pathname);
}

// PC는 위쪽 파란 줄, 폰은 '설정' 탭에 있다
$('button-logout').addEventListener('click', logout);
$('button-logout-top').addEventListener('click', logout);

// 서버가 '로그인이 필요해요'라고 답하면 api.js가 이 신호를 보낸다
window.addEventListener('login-required', () => {
  clearAll();
  showScreen('login');
  showToast('로그인이 만료됐어요. 다시 로그인해 주세요.');
});

onStudentDetail(showTimeline);

window.addEventListener('hashchange', () => {
  if (!$('screen-app').hidden) showTab();
});

// ───────────── 시작 ─────────────

async function start() {
  if (!getAddress()) {
    showScreen('address');
  } else if (!getToken()) {
    showScreen('login');
  } else {
    // 답을 기다리는 동안 빈 화면이 보이지 않게 앱 틀을 먼저 보여 준다
    showScreen('app');
    showTab();
    try {
      await openApp();
    } catch (err) {
      // 연결 실패와 로그인 만료는 이미 안내했다. 그 밖의 오류만 알린다.
      if (!err.cancelled && !err.needLogin) showToast(err.message);
    }
  }
}

start();

// 글꼴(Noto Sans KR)은 화면을 그린 뒤에 받는다.
// 인터넷이 느리거나 막혀 있어도 기다리지 않고 맑은 고딕으로 바로 보인다.
const font = document.createElement('link');
font.rel = 'stylesheet';
font.referrerPolicy = 'no-referrer';
font.href = 'https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700&display=swap';
document.head.append(font);

// 앱으로 설치할 수 있게 해 주는 서비스 워커. 실패해도 앱은 그대로 쓸 수 있다.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch((err) => console.warn('서비스 워커 등록 실패', err));
}
