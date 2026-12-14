/**
 * 여러 화면에서 함께 쓰는 기능: 화면 조각 만들기, 알림, 로딩, 다시 시도 안내, 입력 양식
 */

export const $ = (id) => document.getElementById(id);

/** 화면 조각 하나를 만든다. 예: make('span', 'student-number', 1) → <span class="student-number">1</span> */
export function make(tag, className = '', text = '') {
  const element = document.createElement(tag);
  if (className) element.className = className;
  // innerHTML 대신 textContent를 써서, 이름이나 메모에 든 글이 코드로 실행되지 않게 한다
  element.textContent = text;
  return element;
}

/** index.html에 그려 둔 선 아이콘을 꺼내 쓴다. 예: makeIcon('search') */
export function makeIcon(name) {
  const svgTag = (tag) => document.createElementNS('http://www.w3.org/2000/svg', tag);
  const icon = svgTag('svg');
  icon.setAttribute('class', 'icon');
  icon.setAttribute('aria-hidden', 'true');
  const use = svgTag('use');
  use.setAttribute('href', '#icon-' + name);
  icon.append(use);
  return icon;
}

/** 표의 본문(tbody)을 채운다. 줄이 하나도 없으면 돋보기 그림과 안내를 보여 준다. */
export function fillRows(bodyId, rows, emptyText = '조회된 데이터가 없습니다.') {
  const body = $(bodyId);
  if (rows.length > 0) {
    body.replaceChildren(...rows);
    return;
  }
  const row = make('tr', 'empty-row');
  const cell = make('td');
  cell.colSpan = body.closest('table').querySelectorAll('thead th').length;
  cell.append(makeIcon('search'), make('p', '', emptyText));
  row.append(cell);
  body.replaceChildren(row);
}

// ───── 짧은 알림 ─────

let toastTimer;

/** 화면 아래에 잠깐 나타나는 알림. 예: showToast('저장됨'). 긴 글은 time(1000 = 1초)을 늘린다. */
export function showToast(message, time = 2000) {
  const toast = $('toast');
  toast.textContent = message;
  toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('is-visible'), time);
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

// ───── 고르는 버튼 묶음 ─────

/**
 * 버튼 묶음을 만든다. choices는 [값, 보여 줄 글] 목록이고, 누르면 onPick(값)을 부른다.
 * classOf(값)은 골랐을 때의 색을 정하는 css 이름을 돌려준다.
 */
export function makeChoices(id, choices, onPick, classOf = () => 'is-plain') {
  $(id).replaceChildren(...choices.map(([value, text]) => {
    const button = make('button', 'button choice ' + classOf(value), text);
    button.type = 'button';
    button.value = value;
    button.addEventListener('click', () => onPick(value));
    return button;
  }));
}

/** 고른 버튼을 칠한다. isPicked(값)이 참이면 고른 것이다. */
export function markPicked(id, isPicked) {
  $(id).querySelectorAll('button').forEach((button) => {
    button.setAttribute('aria-pressed', String(isPicked(button.value)));
  });
}

// ───── 입력 양식 ─────

/**
 * 양식의 버튼을 눌렀을 때 할 일을 연결한다.
 * 처리하는 동안 버튼을 잠가 두 번 눌리지 않게 하고, 오류는 버튼 위에 보여 준다.
 */
export function onSubmit(formId, work) {
  const form = $(formId);
  const button = form.querySelector('button[type="submit"]');
  const error = form.querySelector('.form-error');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    button.disabled = true;
    error.hidden = true;
    try {
      await work();
    } catch (err) {
      // '다시 시도' 안내를 보고 닫은 경우에는 같은 말을 또 보여 주지 않는다
      if (!err.cancelled) {
        error.textContent = err.message;
        error.hidden = false;
      }
    } finally {
      button.disabled = false;
    }
  });
}
