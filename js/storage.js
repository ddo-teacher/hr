/**
 * 이 기기에 저장하는 값 (localStorage)
 *
 * 저장하는 것은 웹 앱 주소, 로그인 토큰(만료시각 포함), 왼쪽 메뉴를 접었는지뿐이다. 학생 정보는 저장하지 않는다.
 * 브라우저 설정 때문에 저장이 막혀 있어도 앱이 멈추지 않게 try/catch로 감싸고,
 * 그때는 창을 닫을 때까지만 기억한다.
 */

// 같은 github.io 주소를 쓰는 다른 프로젝트와 섞이지 않게 이름 앞에 붙인다
const PREFIX = 'homeroomnote.';

const memory = {};

function read(name) {
  try {
    const value = localStorage.getItem(PREFIX + name);
    if (value !== null) return value;
  } catch (err) {
    // 저장소를 쓸 수 없으면 아래의 임시 기억을 쓴다
  }
  return memory[name] || '';
}

function write(name, value) {
  memory[name] = value;
  try {
    if (value) localStorage.setItem(PREFIX + name, value);
    else localStorage.removeItem(PREFIX + name);
  } catch (err) {
    // 임시 기억에는 이미 넣었으므로 그대로 진행한다
  }
}

/** PC의 왼쪽 메뉴를 접어 두었는지 */
export const isSideClosed = () => read('side') === 'closed';
export const setSideClosed = (closed) => write('side', closed ? 'closed' : '');

export const getAddress = () => read('address');
export const setAddress = (address) => write('address', address);

/** 로그인 토큰. 만료시각이 지났으면 빈 글자를 돌려준다. */
export function getToken() {
  return Number(read('expiresAt')) > Date.now() ? read('token') : '';
}

/** 서버가 준 {token, expiresAt}을 저장한다 */
export function setLogin(login) {
  write('token', login.token);
  write('expiresAt', String(login.expiresAt));
}

export function clearLogin() {
  write('token', '');
  write('expiresAt', '');
}
