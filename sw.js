/**
 * 서비스 워커: 앱 설치(PWA)에 필요한 파일
 *
 * - 화면 파일(html, css, js, 아이콘)만 다룬다. 항상 인터넷에서 새 파일을 먼저 받고,
 *   받지 못했을 때만 저장해 둔 파일을 쓴다. 그래서 고친 내용이 바로 보인다.
 * - Apps Script 요청과 응답(학생 정보)은 건드리지도, 저장하지도 않는다.
 */

// 디자인을 크게 바꾸면 번호를 올린다. 설치된 앱에 남은 옛 파일이 지워진다.
const CACHE = 'homeroomnote-v2';

// 새 화면 파일을 만들면 여기에도 추가한다
const FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  'js/app.js',
  'js/api.js',
  'js/attendance-data.js',
  'js/attendance-month.js',
  'js/attendance.js',
  'js/dates.js',
  'js/home.js',
  'js/notes-data.js',
  'js/notes.js',
  'js/settings.js',
  'js/side-menu.js',
  'js/storage.js',
  'js/students.js',
  'js/timeline.js',
  'js/ui.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

// 목록에 있는 화면 파일의 전체 주소
const FILE_URLS = new Set(FILES.map((file) => new URL(file, self.location).href));

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  // 이 앱의 옛 저장분만 지운다 (같은 github.io 주소의 다른 프로젝트 것은 그대로 둔다)
  event.waitUntil(caches.keys().then((names) => Promise.all(
    names.filter((name) => name.startsWith('homeroomnote-') && name !== CACHE)
      .map((name) => caches.delete(name)))));
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  const address = url.origin + url.pathname;
  // 목록에 없는 요청(Apps Script 등)은 손대지 않고 브라우저에 맡긴다
  if (event.request.method !== 'GET' || !FILE_URLS.has(address)) return;
  event.respondWith(loadFile(address));
});

async function loadFile(address) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(address, { cache: 'no-cache' });
    if (response.ok) await cache.put(address, response.clone());
    return response;
  } catch (err) {
    return (await cache.match(address)) || Response.error();
  }
}
