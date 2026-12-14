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

/**
 * 기록에 쓸 수 있는 날짜인지 확인한다.
 * PC에서 날짜 칸에 연도를 직접 치면 '0002-12-13'처럼 덜 쓴 날짜가 잠깐씩 들어온다.
 */
export const isUsableDate = (date) => /^20\d{2}-\d{2}-\d{2}$/.test(date);

/** 실제로 있는 날짜인지까지 확인한다. 주소에 적힌 날짜처럼 믿을 수 없는 값에 쓴다. */
export const isRealDate = (date) => isUsableDate(date) && addDays(date, 0) === date;

/** 며칠 뒤(음수면 며칠 전)의 날짜. 예: addDays('2027-03-01', -1) → '2027-02-28' */
export function addDays(date, count) {
  const d = toUtc(date);
  d.setUTCDate(d.getUTCDate() + count);
  return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()]
    .map((n) => String(n).padStart(2, '0')).join('-');
}

/** from에서 to까지 남은 날수. 지났으면 음수다. */
export function daysBetween(from, to) {
  return Math.round((toUtc(to) - toUtc(from)) / (24 * 60 * 60 * 1000));
}

/** 몇 달 뒤(음수면 몇 달 전). 예: addMonths('2027-01', -1) → '2026-12' */
export function addMonths(month, count) {
  const [year, number] = month.split('-').map(Number);
  const total = year * 12 + (number - 1) + count;
  return Math.floor(total / 12) + '-' + String((total % 12) + 1).padStart(2, '0');
}

/** 그 달의 날수. 예: '2028-02' → 29 */
export function daysInMonth(month) {
  return Number(addDays(addMonths(month, 1) + '-01', -1).slice(8));
}

/** 날짜나 달이 속한 학년도. 1~2월은 지난해 학년도다. 예: '2027-02' → '2026' */
export function schoolYearOf(date) {
  const [year, month] = date.split('-').map(Number);
  return String(month >= 3 ? year : year - 1);
}

/** 예: '2027-03' → '2027년 3월' */
export function monthLabel(month) {
  const [year, number] = month.split('-').map(Number);
  return year + '년 ' + number + '월';
}

/** 요일 한 글자. 예: '화' */
export function weekdayOf(date) {
  return WEEKDAYS[toUtc(date).getUTCDay()];
}

/** 화면에 보여 줄 날짜. 예: '3월 2일(화)' */
export function dateLabel(date) {
  const d = toUtc(date);
  return (d.getUTCMonth() + 1) + '월 ' + d.getUTCDate() + '일(' + weekdayOf(date) + ')';
}
