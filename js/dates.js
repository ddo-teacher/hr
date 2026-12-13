/**
 * 날짜 계산. 날짜는 항상 'YYYY-MM-DD' 글자로 주고받는다.
 *
 * toISOString()은 한국 아침 시간에 하루 전 날짜를 주므로 쓰지 않는다.
 */

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

/** 오늘 (한국 날짜) */
export function today() {
  // 스웨덴식 표기가 'YYYY-MM-DD' 모양이라서 빌려 쓴다
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
}

// 시간대의 영향을 받지 않도록 계산은 모두 UTC로 한다
function toUtc(date) {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

/** 며칠 뒤(음수면 며칠 전)의 날짜. 예: addDays('2027-03-01', -1) → '2027-02-28' */
export function addDays(date, count) {
  const d = toUtc(date);
  d.setUTCDate(d.getUTCDate() + count);
  return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()]
    .map((n) => String(n).padStart(2, '0')).join('-');
}

/** 화면에 보여 줄 날짜. 예: '3월 2일(화)' */
export function dateLabel(date) {
  const d = toUtc(date);
  return (d.getUTCMonth() + 1) + '월 ' + d.getUTCDate() + '일(' + WEEKDAYS[d.getUTCDay()] + ')';
}
