/**
 * 내 컴퓨터에서 앱을 미리 보는 도구. 앱에는 쓰이지 않는다.
 * 프로젝트 폴더의 preview.bat을 더블클릭하면 실행된다.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 5500;
const ADDRESS = 'http://localhost:' + PORT;
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
};

const server = http.createServer((request, response) => {
  let name = '';
  try {
    name = decodeURIComponent(request.url.split('?')[0]);
  } catch (err) {
    // 잘못된 주소는 아래에서 404가 된다
  }
  if (name.endsWith('/')) name += 'index.html';
  const file = path.join(ROOT, name);
  const type = TYPES[path.extname(file)];
  // 프로젝트 폴더 밖의 파일과 화면 파일이 아닌 것은 보여 주지 않는다
  if (!type || !file.startsWith(ROOT + path.sep) || !fs.existsSync(file)) {
    response.writeHead(404);
    response.end();
    return;
  }
  response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(response);
});

server.on('error', (err) => {
  console.log(err.code === 'EADDRINUSE'
    ? '이미 켜져 있어요. 브라우저에서 ' + ADDRESS + ' 를 열어 보세요.'
    : '미리보기를 켜지 못했어요: ' + err.message);
});

// 127.0.0.1로만 열어서 이 컴퓨터에서만 볼 수 있다
server.listen(PORT, '127.0.0.1', () => {
  console.log('미리보기: ' + ADDRESS);
  console.log('끝내려면 이 창을 닫으세요.');
  if (!process.argv.includes('--no-open')) exec('start "" "' + ADDRESS + '"');
});
