/**
 * 여러 화면에서 함께 쓰는 표시 기능: 알림, 로딩, 다시 시도 안내
 */

export const $ = (id) => document.getElementById(id);

// ───── 짧은 알림 ─────

let toastTimer;

/** 화면 아래에 잠깐 나타나는 알림. 예: showToast('저장됨') */
export function showToast(message) {
  const toast = $('toast');
  toast.textContent = message;
  toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 2000);
}

// ───── 로딩 표시 ─────

let loadingCount = 0; // 동시에 여러 요청이 있을 수 있어서 개수를 센다

export function startLoading() {
  loadingCount += 1;
  $('loading').hidden = false;
}

export function endLoading() {
  loadingCount -= 1;
  $('loading').hidden = loadingCount === 0;
}

// ───── 다시 시도 안내 ─────

let waiting = []; // '다시 시도'를 기다리는 요청들

/**
 * 안내를 띄우고 사용자의 선택을 기다린다.
 * '다시 시도'를 누르면 true, '닫기'를 누르면 false.
 */
export function askRetry(message) {
  $('retry-message').textContent = message;
  $('retry-box').hidden = false;
  return new Promise((resolve) => { waiting.push(resolve); });
}

function answerRetry(answer) {
  $('retry-box').hidden = true;
  const list = waiting;
  waiting = [];
  list.forEach((resolve) => resolve(answer));
}

$('button-retry').addEventListener('click', () => answerRetry(true));
$('button-retry-close').addEventListener('click', () => answerRetry(false));
