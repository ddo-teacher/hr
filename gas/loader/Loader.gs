/**
 * 담임노트 Loader
 *
 * 이 파일만 Apps Script 편집기에 붙여넣는다.
 * 실제 서버 코드는 GitHub의 gas/server.js에 있고, 여기서 불러와 실행한다.
 *
 * 편집기에서 직접 실행하는 함수
 * - setup       : 처음 한 번. 시트 탭을 만든다.
 * - refreshCode : server.js를 고쳐 GitHub에 올린 뒤. 최신 코드를 바로 반영한다.
 */

const CODE_URL = 'https://raw.githubusercontent.com/ddo-teacher/hr/main/gas/server.js';

const CACHE_SECONDS = 600; // 받은 코드를 10분 동안 다시 쓴다
const RETRY_SECONDS = 60; // 백업 코드로 실행 중일 때는 1분 뒤 GitHub에 다시 물어본다

// 한 칸에 넣을 수 있는 크기: 캐시 100KB, 스크립트 속성 9KB.
// 한글은 한 글자가 3바이트라서 글자 수로는 이만큼씩 나눈다.
const CACHE_PIECE = 30000;
const BACKUP_PIECE = 2900;

/** 앱 화면에서 보낸 모든 요청이 들어오는 곳 */
function doPost(e) {
  let server;
  try {
    server = loadServer_();
  } catch (err) {
    console.error(err && err.stack ? err.stack : err);
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: '서버 코드를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  return server.handleRequest(e);
}

/** 처음 한 번 실행: 시트 탭 만들기 */
function setup() {
  loadServer_().setup();
}

/** GitHub의 최신 코드를 바로 반영하기 */
function refreshCode() {
  const before = readBackup_();
  CacheService.getScriptCache().remove('CODE_INFO');
  const code = fetchCode_(); // 실패하면 여기서 빨간 오류가 보인다. 앱은 백업 코드로 계속 동작한다.
  saveCode_(code);

  if (code === before) {
    console.log('이전과 같은 코드예요. 방금 GitHub에 올렸다면 5분쯤 뒤에 refreshCode를 다시 실행해 주세요. '
      + '(GitHub가 파일을 새로 내보내는 데 최대 5분이 걸려요)');
  } else {
    console.log('새 코드를 반영했어요.');
  }
}

// ───────────── 아래는 안에서만 쓰는 함수 ─────────────

/** 코드를 구해서 실행할 수 있는 상태로 만든다. 순서: 캐시 → GitHub → 백업 */
function loadServer_() {
  const cached = readCache_();
  if (cached) return runCode_(cached);

  try {
    const code = fetchCode_();
    const server = runCode_(code);
    saveCode_(code);
    return server;
  } catch (err) {
    console.warn('GitHub에서 코드를 받지 못해 백업으로 실행해요: ' + err);
    const backup = readBackup_();
    if (!backup) throw err;
    writeCache_(backup, RETRY_SECONDS);
    return runCode_(backup);
  }
}

/** GitHub에서 코드를 받는다. 이상한 코드면 오류를 낸다. */
function fetchCode_() {
  const response = UrlFetchApp.fetch(CODE_URL, { muteHttpExceptions: true });
  if (response.getResponseCode() !== 200) {
    throw new Error('GitHub 응답 번호 ' + response.getResponseCode());
  }
  const code = response.getContentText('UTF-8');
  runCode_(code); // 문법 오류가 있거나 잘린 코드는 여기서 걸러진다
  return code;
}

/** 글자로 된 코드를 실제 함수로 바꾼다 */
function runCode_(code) {
  return new Function(code + '\n;return { handleRequest: handleRequest, setup: setup };')();
}

function saveCode_(code) {
  writeCache_(code, CACHE_SECONDS);
  if (readBackup_() !== code) writeBackup_(code);
}

// 조각 이름에 코드마다 다른 번호(id)를 넣어, 옛 조각과 새 조각이 섞이지 않게 한다.
function writeCache_(code, seconds) {
  const cache = CacheService.getScriptCache();
  const id = codeId_(code);
  const pieces = split_(code, CACHE_PIECE);
  const values = {};
  pieces.forEach(function (piece, i) { values['CODE_' + id + '_' + i] = piece; });
  cache.putAll(values, seconds);
  cache.put('CODE_INFO', JSON.stringify({ id: id, count: pieces.length }), seconds);
}

function readCache_() {
  const cache = CacheService.getScriptCache();
  const info = JSON.parse(cache.get('CODE_INFO') || 'null');
  if (!info) return null;
  const names = [];
  for (let i = 0; i < info.count; i++) names.push('CODE_' + info.id + '_' + i);
  const values = cache.getAll(names);
  // 조각이 하나라도 사라졌으면 처음부터 다시 받는다
  if (names.some(function (name) { return !values[name]; })) return null;
  return names.map(function (name) { return values[name]; }).join('');
}

function writeBackup_(code) {
  const pieces = split_(code, BACKUP_PIECE);
  const values = { BACKUP_INFO: JSON.stringify({ id: codeId_(code), count: pieces.length }) };
  pieces.forEach(function (piece, i) { values['BACKUP_' + i] = piece; });
  PropertiesService.getScriptProperties().setProperties(values); // 다른 속성(비밀키 등)은 그대로 남는다
}

function readBackup_() {
  const all = PropertiesService.getScriptProperties().getProperties();
  const info = JSON.parse(all.BACKUP_INFO || 'null');
  if (!info) return null;
  let code = '';
  for (let i = 0; i < info.count; i++) code += all['BACKUP_' + i] || '';
  return codeId_(code) === info.id ? code : null; // 빠진 조각이 있으면 쓰지 않는다
}

/** 코드 내용으로 만든 고유 번호. 내용이 같으면 번호도 같다. */
function codeId_(code) {
  return Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, code, Utilities.Charset.UTF_8));
}

function split_(text, size) {
  const pieces = [];
  for (let i = 0; i < text.length; i += size) pieces.push(text.slice(i, i + size));
  return pieces;
}
