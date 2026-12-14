/**
 * 왼쪽 메뉴(PC): 아이콘 줄과, 지금 보고 있는 큰 메뉴의 하위 메뉴. 화면 제목도 여기서 정한다.
 * 폰에서는 css가 왼쪽 메뉴를 숨기고 아래쪽 탭만 보여 준다.
 */

import { $, make, makeIcon } from './ui.js';
import { isSideClosed, setSideClosed } from './storage.js';

// 큰 메뉴마다 [보여 줄 이름, 주소]. 새 화면을 만들면 여기에 한 줄 더한다.
export const MENUS = {
  home: { title: '홈', links: [['월간일정', '#home'], ['오늘 출결 기록', '#attendance/today']] },
  attendance: {
    title: '출결',
    links: [['오늘 기록', '#attendance'], ['월별 집계', '#attendance/month'],
      ['증빙 미제출', '#attendance/month/proof'], ['나이스 미입력', '#attendance/month/neis']],
  },
  notes: { title: '누가기록', links: [['누가기록 목록', '#notes']] },
  students: {
    title: '학생',
    links: [['학생 목록', '#students'], ['명렬표 붙여넣기', '#students/paste'], ['학생 추가', '#students/new']],
  },
  more: { title: '설정', links: [['환경설정', '#more']] },
};

/** 지금 화면이 하위 메뉴 중 어느 것인지. 목록에 없는 화면(학생 상세 등)이면 빈 글자. */
function currentLink(tab, [first = '', second = '']) {
  if (tab === 'attendance') {
    if (first !== 'month') return '#attendance';
    return '#attendance/month' + (['proof', 'neis'].includes(second) ? '/' + second : '');
  }
  if (tab === 'students' && first) return ['paste', 'new'].includes(first) ? '#students/' + first : '';
  return '#' + tab;
}

/** 왼쪽 메뉴와 화면 제목을 지금 화면에 맞춘다. path는 주소에서 큰 메뉴 뒤의 부분이다. */
export function renderSide(tab, path) {
  $('side-icons').querySelectorAll('a').forEach((link) => mark(link, link.hash === '#' + tab));

  const { title, links } = MENUS[tab];
  const current = currentLink(tab, path);
  $('side-title').textContent = title;
  $('side-links').replaceChildren(...links.map(([name, address]) => {
    const item = make('li');
    const link = make('a', '', name);
    link.href = address;
    mark(link, address === current);
    item.append(link);
    return item;
  }));

  const found = links.find(([, address]) => address === current);
  $('tab-title').textContent = found ? found[0] : (path[0] === 'edit' ? '학생 수정' : '학생 상세');
  $('tab-title').hidden = tab === 'home'; // 홈은 '월간일정' 제목이 바로 나온다
}

function mark(link, isCurrent) {
  if (isCurrent) link.setAttribute('aria-current', 'page');
  else link.removeAttribute('aria-current');
}

$('side-icons').append(...Object.keys(MENUS).map((tab) => {
  const link = make('a');
  link.href = '#' + tab;
  link.title = MENUS[tab].title;
  link.setAttribute('aria-label', MENUS[tab].title);
  link.append(makeIcon(tab));
  return link;
}));

// ───────────── 접기와 펴기 ─────────────

function renderHandle() {
  const closed = isSideClosed();
  $('screen-app').classList.toggle('is-side-closed', closed);
  $('button-side').textContent = closed ? '▶' : '◀';
  $('button-side').setAttribute('aria-label', closed ? '메뉴 펴기' : '메뉴 접기');
  $('button-side').setAttribute('aria-expanded', String(!closed));
}

$('button-side').addEventListener('click', () => {
  setSideClosed(!isSideClosed());
  renderHandle();
});
renderHandle();
