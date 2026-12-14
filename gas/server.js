/**
 * 담임노트 서버 코드
 *
 * 이 파일은 GitHub에 있고, Apps Script의 Loader.gs가 불러와서 실행한다.
 * Loader가 부르는 함수는 두 개다: setup(), handleRequest(e)
 *
 * ★ 저장소가 Public이라 누구나 이 코드를 볼 수 있다.
 *   비밀번호, 비밀번호 해시, 비밀키, 웹 앱 주소, 학생 이름을 여기에 절대 적지 않는다.
 *   비밀번호 해시와 비밀키는 Apps Script의 '스크립트 속성'에서만 읽고 쓴다.
 */

// ───────────── 1. 기본 설정값 ─────────────

const TIME_ZONE = 'Asia/Seoul';
const MAX_STUDENTS = 25;
const MAX_PERIOD = 7; // 하루 최대 교시
const TOKEN_DAYS = 30; // 로그인 유지 기간(일)
const MIN_PASSWORD_LENGTH = 8;

// 스크립트 속성에 저장할 때 쓰는 이름표 (값이 아니라 이름이므로 공개되어도 괜찮다)
const PROP_SHEET_ID = 'SHEET_ID';
const PROP_TOKEN_SECRET = 'TOKEN_SECRET';
const PROP_TEACHER_SALT = 'TEACHER_SALT';
const PROP_TEACHER_HASH = 'TEACHER_HASH';

// 화면(js)은 이 문구를 받으면 로그인 화면으로 보낸다. 바꾸면 화면 코드도 함께 바꿔야 한다.
const LOGIN_REQUIRED = '로그인이 필요해요. 다시 로그인해 주세요.';

// 시트 탭 이름과 칸 제목
const TABS = {
  '설정': ['키', '값'],
  '학생': ['번호', '학번', '이름', '구분', '비밀번호해시', '비밀번호변경여부', '상태'],
  '출결': ['id', '기록일시', '날짜', '학번', '종류', '사유', '교시', '메모',
    '증빙필요', '증빙제출', '체험학습id', '나이스입력'],
  '누가기록': ['id', '기록일시', '날짜', '학번', '태그', '내용', '행특후보', '나이스입력'],
};

// 설정 탭에 저장할 수 있는 항목. 새 설정이 필요하면 여기에 추가한다.
const SETTING_KEYS = ['학년도', '학년', '반', '담임명', '출결마감일',
  '환산사용', '환산횟수', '연간결석경고일수',
  '결과보고서기한일수', '체험학습연간허용일수', '행특글자수제한'];

// 고를 수 있는 값
const STUDENT_TYPES = ['일반', '정원외'];
const STUDENT_STATES = ['재학', '전출'];
const ATTENDANCE_KINDS = ['결석', '지각', '조퇴', '결과'];
const ATTENDANCE_REASONS = ['질병', '미인정', '기타', '출석인정'];
const NOTE_TAGS = ['칭찬', '지도', '상담', '특이사항', '수상·활동'];

// 나이스입력 칸이 있는 탭 (markNeis가 id를 찾는 곳)
const NEIS_TABS = ['출결', '누가기록'];

// 나이스에 옮긴 뒤 이 칸들이 바뀌면 나이스입력을 다시 N으로 되돌린다.
const NEIS_FIELDS = {
  '출결': ['날짜', '학번', '종류', '사유', '교시'],
  '누가기록': ['날짜', '학번', '태그', '내용'],
};

/**
 * 화면에서 부를 수 있는 action 목록
 * - open: true  → 로그인 없이 실행 (login, initTeacher만)
 * - write: true → 저장 작업이므로 한 번에 하나씩만 실행
 */
const ACTIONS = {
  initTeacher: { run: initTeacher, open: true, write: true },
  login: { run: login, open: true },
  getSettings: { run: getSettings },
  saveSettings: { run: saveSettings, write: true },
  listStudents: { run: listStudents },
  saveStudents: { run: saveStudents, write: true },
  listAttendance: { run: listAttendance },
  saveAttendance: { run: saveAttendance, write: true },
  deleteAttendance: { run: deleteAttendance, write: true },
  listNotes: { run: listNotes },
  saveNote: { run: saveNote, write: true },
  saveNotes: { run: saveNotes, write: true },
  deleteNote: { run: deleteNote, write: true },
  markNeis: { run: markNeis, write: true },
  getDashboard: { run: getDashboard },
  getCalendarMonth: { run: getCalendarMonth },
};

// ───────────── 2. 요청 받기 ─────────────

// 사용자에게 그대로 보여 줘도 되는 오류. 그 밖의 오류는 내용을 숨기고 로그에만 남긴다.
class UserError extends Error {}

/** 모든 요청이 들어오는 입구. 응답은 항상 {ok:true, data} 또는 {ok:false, error} */
function handleRequest(e) {
  let result;
  try {
    result = { ok: true, data: runAction(parseRequest(e)) };
  } catch (err) {
    if (err instanceof UserError) {
      result = { ok: false, error: err.message };
    } else {
      // Apps Script 왼쪽 메뉴의 '실행'에서 볼 수 있다.
      console.error(err && err.stack ? err.stack : err);
      result = { ok: false, error: '서버에서 문제가 생겼어요. 잠시 뒤 다시 시도해 주세요.' };
    }
  }
  return ContentService.createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}

/** 요청 본문(JSON 글자)을 {action, token, data}로 바꾼다 */
function parseRequest(e) {
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    throw new UserError('요청 형식이 올바르지 않아요.');
  }
  if (!isObject(body)) throw new UserError('요청 형식이 올바르지 않아요.');
  return { action: body.action, token: body.token, data: isObject(body.data) ? body.data : {} };
}

/** 로그인을 확인한 뒤 action을 실행한다 */
function runAction(request) {
  const known = typeof request.action === 'string'
    && Object.prototype.hasOwnProperty.call(ACTIONS, request.action);
  const action = known ? ACTIONS[request.action] : null;

  // 로그인 확인이 먼저다. open이 아닌 것은 모두 교사 토큰이 있어야 한다.
  if (!action || !action.open) requireTeacher(request.token);
  if (!action) throw new UserError('알 수 없는 요청이에요.');

  return action.write ? withLock(() => action.run(request.data)) : action.run(request.data);
}

/** 여러 기기에서 동시에 저장해도 섞이지 않게 한 번에 하나씩 실행한다 */
function withLock(work) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    throw new UserError('다른 저장 작업이 진행 중이에요. 잠시 뒤 다시 시도해 주세요.');
  }
  try {
    const result = work();
    SpreadsheetApp.flush(); // 잠금을 풀기 전에 시트에 확실히 적는다
    return result;
  } finally {
    lock.releaseLock();
  }
}

// ───────────── 3. 처음 준비 ─────────────

/** 시트 탭과 비밀키를 만든다. 이미 있는 것은 건드리지 않으므로 여러 번 실행해도 안전하다. */
function setup() {
  withLock(() => {
    const book = SpreadsheetApp.getActiveSpreadsheet();
    if (!book) {
      throw new UserError('구글 시트의 [확장 프로그램 → Apps Script]로 연 편집기에서 실행해 주세요.');
    }
    const props = PropertiesService.getScriptProperties();
    props.setProperty(PROP_SHEET_ID, book.getId());

    // 토큰 서명용 비밀키. 바꾸면 모든 기기가 로그아웃된다.
    if (!props.getProperty(PROP_TOKEN_SECRET)) {
      props.setProperty(PROP_TOKEN_SECRET, Utilities.getUuid() + Utilities.getUuid());
    }

    Object.keys(TABS).forEach((name) => {
      if (book.getSheetByName(name)) {
        console.log("'" + name + "' 탭은 이미 있어서 건너뛰었어요.");
        return;
      }
      const titles = TABS[name];
      const sheet = book.insertSheet(name, book.getNumSheets());
      // 모든 칸을 '일반 텍스트'로 둔다. 날짜나 '6,7' 같은 교시가 멋대로 바뀌는 것을 막는다.
      sheet.getRange(1, 1, sheet.getMaxRows(), titles.length).setNumberFormat('@');
      sheet.getRange(1, 1, 1, titles.length).setValues([titles]).setFontWeight('bold');
      sheet.setFrozenRows(1);
      console.log("'" + name + "' 탭을 만들었어요.");
    });
  });
  console.log('준비가 끝났어요.');
}

// ───────────── 4. 로그인 ─────────────

/** 교사 비밀번호 처음 정하기. 이미 있으면 거절한다. data: {password} */
function initTeacher(data) {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty(PROP_TEACHER_HASH)) {
    throw new UserError('교사 비밀번호가 이미 있어요. 로그인해 주세요.');
  }
  const password = data.password;
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH || password.length > 100) {
    throw new UserError('비밀번호는 ' + MIN_PASSWORD_LENGTH + '자 이상으로 정해 주세요.');
  }
  const token = makeToken('teacher'); // setup을 안 했다면 여기서 멈춘다
  const salt = Utilities.getUuid();
  props.setProperties({
    [PROP_TEACHER_SALT]: salt,
    [PROP_TEACHER_HASH]: hashPassword(password, salt),
  });
  return token;
}

/** 교사 로그인. data: {password} → {token, expiresAt} */
function login(data) {
  const props = PropertiesService.getScriptProperties();
  const savedHash = props.getProperty(PROP_TEACHER_HASH);
  if (!savedHash) throw new UserError('아직 교사 비밀번호가 없어요. 먼저 비밀번호를 만들어 주세요.');

  const password = typeof data.password === 'string' ? data.password : '';
  if (!sameText(hashPassword(password, props.getProperty(PROP_TEACHER_SALT)), savedHash)) {
    throw new UserError('비밀번호가 맞지 않아요.');
  }
  return makeToken('teacher');
}

/** salt(무작위 글자)를 붙여 SHA-256 해시로 바꾼다. 해시에서 원래 비밀번호로 되돌릴 수 없다. */
function hashPassword(password, salt) {
  return Utilities.base64Encode(Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256, salt + ':' + password, Utilities.Charset.UTF_8));
}

/** 토큰 = 내용(역할, 만료시각) + '.' + 서명. 내용을 고치면 서명이 맞지 않게 된다. */
function makeToken(role) {
  const expiresAt = Date.now() + TOKEN_DAYS * 24 * 60 * 60 * 1000;
  const payload = Utilities.base64EncodeWebSafe(JSON.stringify({ role: role, exp: expiresAt }));
  return { token: payload + '.' + signText(payload), expiresAt: expiresAt };
}

function signText(text) {
  const secret = PropertiesService.getScriptProperties().getProperty(PROP_TOKEN_SECRET);
  if (!secret) throw new UserError('서버 준비가 안 됐어요. Apps Script에서 setup을 먼저 실행해 주세요.');
  return Utilities.base64EncodeWebSafe(
    Utilities.computeHmacSha256Signature(text, secret, Utilities.Charset.UTF_8));
}

/** 교사 토큰인지 확인한다. 아니면 오류를 내서 뒤의 작업을 막는다. */
function requireTeacher(token) {
  const parts = typeof token === 'string' ? token.split('.') : [];
  if (parts.length !== 2 || !sameText(signText(parts[0]), parts[1])) {
    throw new UserError(LOGIN_REQUIRED);
  }
  // 서명이 맞으므로 여기부터는 우리가 만든 내용이다.
  const payload = JSON.parse(
    Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString());
  if (payload.role !== 'teacher' || !(payload.exp > Date.now())) {
    throw new UserError(LOGIN_REQUIRED);
  }
}

/** 두 글자를 끝까지 비교한다 (걸린 시간으로 정답을 짐작하지 못하게) */
function sameText(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// ───────────── 5. 설정 ─────────────

/** 설정 전체를 {키: 값} 모양으로 돌려준다. 저장한 적 없는 값은 빈 글자다. */
function getSettings() {
  const settings = {};
  SETTING_KEYS.forEach((key) => { settings[key] = ''; });
  readTable('설정').rows.forEach((row) => {
    if (SETTING_KEYS.includes(row['키'])) settings[row['키']] = row['값'];
  });
  return settings;
}

/** 보낸 항목만 바꾼다. data: {settings: {키: 값}} */
function saveSettings(data) {
  if (!isObject(data.settings)) throw new UserError('저장할 설정이 없어요.');
  const changes = {};
  Object.keys(data.settings).forEach((key) => {
    if (!SETTING_KEYS.includes(key)) throw new UserError('알 수 없는 설정이에요: ' + key);
    changes[key] = cleanText(data.settings[key], 100, key);
  });

  const table = readTable('설정');
  const added = [];
  Object.keys(changes).forEach((key) => {
    const row = table.rows.find((r) => r['키'] === key);
    if (row) updateRow(table, row, { '값': changes[key] });
    else added.push({ '키': key, '값': changes[key] });
  });
  appendRows(table, added);
  return getSettings();
}

// ───────────── 6. 학생 ─────────────

/** 명렬표를 번호순으로 돌려준다. 비밀번호 해시는 절대 내보내지 않는다. */
function listStudents() {
  return readTable('학생').rows
    .map((row) => ({
      '번호': Number(row['번호']),
      '학번': row['학번'],
      '이름': row['이름'],
      '구분': row['구분'],
      '상태': row['상태'],
    }))
    .sort((a, b) => a['번호'] - b['번호']);
}

/**
 * 명렬표 전체를 새 목록으로 바꾼다. data: {students: [{번호, 학번, 이름, 구분, 상태}]}
 * 목록에 없는 학생은 명렬표에서 빠지므로, 화면은 항상 전체 학생을 보내야 한다.
 * 출결과 누가기록은 지우지 않는다.
 */
function saveStudents(data) {
  const list = data.students;
  if (!Array.isArray(list) || list.length === 0) throw new UserError('저장할 학생이 없어요.');
  if (list.length > MAX_STUDENTS) throw new UserError('학생은 최대 ' + MAX_STUDENTS + '명까지 등록할 수 있어요.');

  const table = readTable('학생');
  const seen = new Set();
  const rows = list.map((item, i) => {
    const where = (i + 1) + '번째 학생: ';
    if (!isObject(item)) throw new UserError(where + '정보가 올바르지 않아요.');
    const number = Number(item['번호']);
    if (!Number.isInteger(number) || number < 1) throw new UserError(where + '번호를 확인해 주세요.');
    const id = cleanText(item['학번'], 20, '학번');
    if (!/^\d+$/.test(id)) throw new UserError(where + '학번은 숫자로 적어 주세요.');
    if (seen.has(id)) throw new UserError('학번이 겹쳐요: ' + id);
    seen.add(id);
    const name = cleanText(item['이름'], 30, '이름');
    if (!name) throw new UserError(where + '이름을 적어 주세요.');

    // 이미 있던 학생이면 비밀번호 정보를 그대로 이어받는다 (2차에서 사용)
    const old = table.rows.find((r) => r['학번'] === id) || {};
    return {
      '번호': String(number),
      '학번': id,
      '이름': name,
      '구분': pick(item['구분'] || '일반', STUDENT_TYPES, '구분'),
      '비밀번호해시': old['비밀번호해시'] || '',
      '비밀번호변경여부': old['비밀번호변경여부'] || 'N',
      '상태': pick(item['상태'] || '재학', STUDENT_STATES, '상태'),
    };
  });

  // 새 목록을 먼저 적고 남는 줄을 비운다. 중간에 멈춰도 명렬표가 통째로 사라지지 않는다.
  writeRows(table, 2, rows);
  const extra = table.lastRow - (rows.length + 1);
  if (extra > 0) {
    table.sheet.getRange(rows.length + 2, 1, extra, table.titles.length).clearContent();
  }
  return listStudents();
}

// ───────────── 7. 출결 ─────────────

/**
 * 출결을 날짜순으로 돌려준다.
 * data: {month: 'YYYY-MM'}이면 한 달 치, {year: '2027'}이면 그 학년도(3월~다음 해 2월) 전체
 */
function listAttendance(data) {
  let from = data.month;
  let to = data.month;
  if (/^\d{4}$/.test(data.year)) {
    from = data.year + '-03';
    to = (Number(data.year) + 1) + '-02';
  } else if (typeof data.month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(data.month)) {
    throw new UserError('몇 월인지 확인해 주세요. (예: 2027-03)');
  }
  return readTable('출결').rows
    .filter((row) => row.id && row['날짜'].slice(0, 7) >= from && row['날짜'].slice(0, 7) <= to)
    .map(toRecord)
    .sort((a, b) => compareText(a['날짜'], b['날짜']) || compareText(a['기록일시'], b['기록일시']));
}

/** 출결 한 건 저장. data: {record: {...}}. record.id가 있으면 수정, 없으면 새로 만든다. */
function saveAttendance(data) {
  const input = recordInput(data);
  const kind = pick(input['종류'], ATTENDANCE_KINDS, '종류');
  const reason = pick(input['사유'], ATTENDANCE_REASONS, '사유');
  // 미인정만 증빙서류가 필요 없다.
  const needsProof = reason !== '미인정';
  return saveRecord('출결', input, {
    '날짜': checkDate(input['날짜']),
    '학번': checkStudent(input['학번'], studentIds()),
    '종류': kind,
    '사유': reason,
    '교시': checkPeriods(input['교시'], kind),
    '메모': cleanText(input['메모'], 500, '메모'),
    '증빙필요': needsProof ? 'Y' : 'N',
    '증빙제출': needsProof ? yesNo(input['증빙제출']) : 'N',
  });
}

/** 출결 한 건 지우기. data: {id} */
function deleteAttendance(data) {
  return deleteRecord('출결', data.id);
}

/** 교시를 '6,7' 모양으로 정리한다. 입력은 [6, 7] 또는 '6,7' 모두 된다. */
function checkPeriods(value, kind) {
  if (kind === '결석') return ''; // 결석은 하루 전체라서 교시가 없다
  const list = Array.isArray(value) ? value : String(value == null ? '' : value).split(',');
  const periods = [...new Set(list.map((p) => String(p).trim()).filter((p) => p !== '').map(Number))];
  if (periods.some((p) => !Number.isInteger(p) || p < 1 || p > MAX_PERIOD)) {
    throw new UserError('교시는 1~' + MAX_PERIOD + ' 중에서 골라 주세요.');
  }
  if (kind === '결과' && periods.length === 0) throw new UserError('결과는 교시를 하나 이상 골라 주세요.');
  if (kind !== '결과' && periods.length > 1) throw new UserError(kind + '은(는) 교시를 하나만 골라 주세요.');
  return periods.sort((a, b) => a - b).join(',');
}

// ───────────── 8. 누가기록 ─────────────

/** 누가기록을 최신순으로 돌려준다. data: {학번}을 주면 그 학생 것만. */
function listNotes(data) {
  const studentId = data['학번'] ? String(data['학번']) : '';
  return readTable('누가기록').rows
    .filter((row) => row.id && (!studentId || row['학번'] === studentId))
    .map(toRecord)
    .sort((a, b) => compareText(b['날짜'], a['날짜']) || compareText(b['기록일시'], a['기록일시']));
}

/** 누가기록 한 건 저장. data: {record: {...}}. record.id가 있으면 수정, 없으면 새로 만든다. */
function saveNote(data) {
  const input = recordInput(data);
  return saveRecord('누가기록', input, noteFields(input, studentIds()));
}

/**
 * 새 누가기록 여러 건을 한 번에 저장한다. data: {records: [{...}, {...}]}
 * 먼저 모두 확인하므로, 하나라도 잘못되면 아무것도 저장하지 않는다.
 */
function saveNotes(data) {
  const list = data.records;
  if (!Array.isArray(list) || list.length === 0) throw new UserError('저장할 기록이 없어요.');
  if (list.length > MAX_STUDENTS) throw new UserError('한 번에 ' + MAX_STUDENTS + '건까지 저장할 수 있어요.');

  const table = readTable('누가기록');
  const ids = studentIds();
  const records = list.map((input) => {
    if (!isObject(input)) throw new UserError('저장할 기록이 없어요.');
    return newRecord(input, noteFields(input, ids));
  });
  // 번호가 이미 있으면 앞선 요청이 저장된 것이다. 또 만들지 않고 내용만 맞춘다.
  const added = [];
  const saved = records.map((record) => {
    const row = table.rows.find((r) => r.id === record.id);
    if (row) return changeRecord(table, '누가기록', row, record);
    added.push(record);
    return completeRecord(table, record);
  });
  appendRows(table, added);
  return saved;
}

function noteFields(input, ids) {
  const text = cleanText(input['내용'], 2000, '내용');
  if (!text) throw new UserError('내용을 적어 주세요.');
  return {
    '날짜': checkDate(input['날짜']),
    '학번': checkStudent(input['학번'], ids),
    '태그': pick(input['태그'], NOTE_TAGS, '태그'),
    '내용': text,
    '행특후보': yesNo(input['행특후보']),
  };
}

/** 누가기록 한 건 지우기. data: {id} */
function deleteNote(data) {
  return deleteRecord('누가기록', data.id);
}

// ───────────── 9. 나이스 입력 완료 ─────────────

/** 여러 기록을 한 번에 '나이스 입력 완료'로 바꾼다. data: {ids: ['...', '...']} → {count} */
function markNeis(data) {
  if (!Array.isArray(data.ids) || data.ids.length === 0) throw new UserError('선택한 기록이 없어요.');
  const ids = new Set(data.ids.map(String));
  let count = 0;
  NEIS_TABS.forEach((name) => {
    const table = readTable(name);
    const targets = table.rows.filter((row) => row.id && ids.has(row.id));
    count += targets.length;
    if (!targets.some((row) => row['나이스입력'] !== 'Y')) return;
    // 한 줄씩 쓰면 느리므로 '나이스입력' 칸 전체를 한 번에 다시 적는다.
    const column = table.rows.map((row) => [row.id && ids.has(row.id) ? 'Y' : row['나이스입력']]);
    table.sheet.getRange(2, table.titles.indexOf('나이스입력') + 1, column.length, 1).setValues(column);
  });
  if (count === 0) throw new UserError('기록을 찾을 수 없어요. 화면을 새로 고쳐 주세요.');
  return { count: count };
}

// ───────────── 홈 화면 ─────────────

/**
 * 홈 화면에 필요한 자료를 한 번에 돌려준다.
 * - today: 오늘, deadlineDay: 출결 마감일 설정(비어 있을 수 있음), students: 명렬표
 * - proof: 증빙을 내지 않은 출결(오래된 것 먼저), todayRecords: 오늘 출결
 * - neisCounts: 달마다 나이스에 옮기지 않은 출결 건수. 예: {'2027-03': 2}
 * - noNote: 이번 달 누가기록이 하나도 없는 재학생의 학번
 */
function getDashboard() {
  return makeDashboard(recordsOf('출결'), recordsOf('누가기록'));
}

/** 탭의 기록 전체. 빈 줄과 시트 줄 번호는 뺀다. */
function recordsOf(tabName) {
  return readTable(tabName).rows.filter((row) => row.id).map(toRecord);
}

function makeDashboard(attendance, notes) {
  const today = nowText().slice(0, 10);
  const month = today.slice(0, 7);
  const students = listStudents();

  const neisCounts = {};
  attendance.filter((r) => r['나이스입력'] !== 'Y').forEach((r) => {
    const key = r['날짜'].slice(0, 7);
    neisCounts[key] = (neisCounts[key] || 0) + 1;
  });
  const noted = new Set(notes.filter((r) => r['날짜'].slice(0, 7) === month).map((r) => r['학번']));

  return {
    today: today,
    deadlineDay: getSettings()['출결마감일'],
    students: students,
    proof: attendance.filter((r) => r['증빙필요'] === 'Y' && r['증빙제출'] !== 'Y')
      .sort((a, b) => compareText(a['날짜'], b['날짜'])),
    neisCounts: neisCounts,
    todayRecords: attendance.filter((r) => r['날짜'] === today),
    noNote: students.filter((s) => s['상태'] !== '전출' && !noted.has(s['학번'])).map((s) => s['학번']),
  };
}

/**
 * 홈 달력에 필요한 자료를 한 번에 돌려준다. 읽기만 하고 아무것도 바꾸지 않는다.
 * data: {from, to} — 달력에 보이는 첫날과 마지막 날 (지난달·다음 달 날짜도 몇 칸 보인다)
 * 답: getDashboard의 자료 + attendance(그 기간의 출결) + notes(그 기간의 누가기록)
 */
function getCalendarMonth(data) {
  const from = checkDate(data.from);
  const to = checkDate(data.to);
  const attendance = recordsOf('출결');
  const notes = recordsOf('누가기록');
  const inRange = (list) => list.filter((r) => r['날짜'] >= from && r['날짜'] <= to)
    .sort((a, b) => compareText(a['날짜'], b['날짜']) || compareText(a['기록일시'], b['기록일시']));
  return Object.assign(makeDashboard(attendance, notes), {
    attendance: inRange(attendance),
    notes: inRange(notes),
  });
}

// ───────────── 10. 기록 저장·삭제 공통 ─────────────

/**
 * input.id가 없으면 새 기록을 만들고, 있으면 그 기록을 고친다. 저장된 기록을 돌려준다.
 * 새 기록은 화면이 정한 번호(input.newId)를 쓴다. 저장은 됐는데 답이 늦어 화면이 같은 요청을
 * 다시 보내도, 같은 번호가 이미 있으면 또 만들지 않는다.
 */
function saveRecord(tabName, input, fields) {
  const table = readTable(tabName);
  if (input.id) return changeRecord(table, tabName, findRecord(table, input.id), fields);

  const record = newRecord(input, fields);
  const saved = table.rows.find((row) => row.id === record.id);
  if (saved) return completeRecord(table, saved);
  appendRows(table, [record]);
  return completeRecord(table, record);
}

/** 새 기록에 공통 칸(id, 기록일시, 나이스입력)을 붙인다 */
function newRecord(input, fields) {
  const id = /^[0-9a-f-]{36}$/.test(input.newId) ? input.newId : Utilities.getUuid();
  return Object.assign({ id: id, '기록일시': nowText(), '나이스입력': 'N' }, fields);
}

/** 이미 있는 기록(row)의 내용을 고친다. id와 기록일시는 바꾸지 않는다. */
function changeRecord(table, tabName, row, fields) {
  const changes = Object.assign({}, fields, { id: row.id, '기록일시': row['기록일시'], '나이스입력': row['나이스입력'] });
  // 나이스에 옮긴 내용이 바뀌었으면 다시 옮겨야 하므로 '미입력'으로 되돌린다.
  if (NEIS_FIELDS[tabName].some((key) => fields[key] !== row[key])) changes['나이스입력'] = 'N';
  updateRow(table, row, changes);
  return completeRecord(table, Object.assign({}, row, changes));
}

function deleteRecord(tabName, id) {
  const table = readTable(tabName);
  const row = findRecord(table, id);
  table.sheet.deleteRow(row._row);
  return { id: row.id };
}

function findRecord(table, id) {
  const row = id ? table.rows.find((r) => r.id === String(id)) : null;
  if (!row) throw new UserError('기록을 찾을 수 없어요. 이미 지워졌을 수 있으니 화면을 새로 고쳐 주세요.');
  return row;
}

/** 화면에 보낼 때 시트 줄 번호(_row)는 뺀다 */
function toRecord(row) {
  const record = Object.assign({}, row);
  delete record._row;
  return record;
}

/** 빠진 칸을 빈 글자로 채워, 목록에서 읽은 것과 같은 모양으로 만든다 */
function completeRecord(table, record) {
  const result = {};
  table.titles.forEach((title) => { result[title] = record[title] == null ? '' : record[title]; });
  return result;
}

// ───────────── 11. 시트 읽기·쓰기 공통 ─────────────

let openedBook = null; // 요청 하나를 처리하는 동안 시트 파일을 한 번만 열기 위해 기억한다

function openBook() {
  if (!openedBook) {
    const id = PropertiesService.getScriptProperties().getProperty(PROP_SHEET_ID);
    openedBook = id ? SpreadsheetApp.openById(id) : null;
  }
  return openedBook;
}

/** 탭 하나를 읽는다. 첫 줄의 칸 제목으로 찾으므로 칸 순서가 바뀌어도 된다. */
function readTable(name) {
  const book = openBook();
  const sheet = book ? book.getSheetByName(name) : null;
  if (!sheet) throw new UserError("'" + name + "' 탭이 없어요. Apps Script에서 setup을 실행해 주세요.");

  const lastRow = sheet.getLastRow();
  const values = lastRow > 0
    ? sheet.getRange(1, 1, lastRow, sheet.getLastColumn()).getDisplayValues() : [[]];
  const titles = values[0];
  const missing = TABS[name].filter((title) => !titles.includes(title));
  if (missing.length > 0) {
    throw new UserError("'" + name + "' 탭의 첫 줄에 이 칸 제목이 없어요: " + missing.join(', '));
  }
  const rows = values.slice(1).map((cells, i) => {
    const row = { _row: i + 2 }; // 시트에서의 줄 번호
    titles.forEach((title, c) => { if (title) row[title] = fromCell(cells[c]); });
    return row;
  });
  return {
    sheet: sheet,
    titles: titles,
    lastRow: lastRow,
    // 학생 탭은 빈 줄을 뺀다. 다른 탭은 markNeis가 줄 순서대로 다시 적으므로 빈 줄도 남겨 둔다.
    rows: name === '학생' ? rows.filter((row) => row['학번']) : rows,
  };
}

/** startRow 줄부터 여러 줄을 한 번에 적는다 */
function writeRows(table, startRow, records) {
  if (records.length === 0) return;
  const sheet = table.sheet;
  const shortage = startRow + records.length - 1 - sheet.getMaxRows();
  if (shortage > 0) sheet.insertRowsAfter(sheet.getMaxRows(), shortage);
  const values = records.map((record) => table.titles.map((title) => toCell(record[title])));
  sheet.getRange(startRow, 1, values.length, table.titles.length).setNumberFormat('@').setValues(values);
}

function appendRows(table, records) {
  writeRows(table, table.lastRow + 1, records);
}

function updateRow(table, row, changes) {
  writeRows(table, row._row, [Object.assign({}, row, changes)]);
}

/** '='로 시작하는 글은 시트가 계산식으로 실행하므로, 앞에 빈칸을 하나 붙여 글자로 남긴다 */
function toCell(value) {
  const text = value == null ? '' : String(value);
  return text.startsWith('=') ? ' ' + text : text;
}

function fromCell(text) {
  return text.startsWith(' =') ? text.slice(1) : text;
}

// ───────────── 12. 입력값 확인 ─────────────

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function recordInput(data) {
  if (!isObject(data.record)) throw new UserError('저장할 기록이 없어요.');
  return data.record;
}

/** 앞뒤 빈칸을 없애고 길이를 확인한다 */
function cleanText(value, maxLength, label) {
  if (value == null) return '';
  if (typeof value === 'object') throw new UserError(label + ' 값이 올바르지 않아요.');
  const text = String(value).trim();
  if (text.length > maxLength) throw new UserError(label + '은(는) ' + maxLength + '자까지 쓸 수 있어요.');
  return text;
}

/** 정해진 값 중 하나인지 확인한다 */
function pick(value, choices, label) {
  if (!choices.includes(value)) throw new UserError(label + '을(를) 골라 주세요. (' + choices.join(', ') + ')');
  return value;
}

function yesNo(value) {
  return value === 'Y' || value === true ? 'Y' : 'N';
}

/** 20YY-MM-DD 모양이고 실제로 있는 날짜인지 확인한다 (2027-02-30이나 0027-03-02는 거절) */
function checkDate(value) {
  const m = typeof value === 'string' ? value.match(/^(20\d{2})-(\d{2})-(\d{2})$/) : null;
  const date = m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : null;
  if (!date || date.getUTCMonth() !== Number(m[2]) - 1 || date.getUTCDate() !== Number(m[3])) {
    throw new UserError('날짜를 확인해 주세요. (예: 2027-03-02)');
  }
  return value;
}

/** 명렬표에 있는 학번 전체 */
function studentIds() {
  return new Set(readTable('학생').rows.map((row) => row['학번']));
}

/** 명렬표에 있는 학번인지 확인한다 */
function checkStudent(value, ids) {
  const id = cleanText(value, 20, '학번');
  if (!ids.has(id)) {
    throw new UserError('명렬표에 없는 학생이에요.');
  }
  return id;
}

function compareText(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** 지금 시각 (한국 시간) */
function nowText() {
  return Utilities.formatDate(new Date(), TIME_ZONE, 'yyyy-MM-dd HH:mm:ss');
}
