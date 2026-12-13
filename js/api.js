/**
 * Apps Script와 주고받는 곳. 서버 요청은 모두 callApi 하나로 보낸다.
 *
 * 사용 예:
 *   const settings = await callApi('getSettings');
 *   await callApi('saveSettings', { settings: { '반': '1' } });
 */

import { getAddress, getToken, clearLogin } from './storage.js';
import { startLoading, endLoading, askRetry } from './ui.js';

const TIMEOUT = 40000; // 40초 안에 답이 없으면 실패로 본다

// gas/server.js의 LOGIN_REQUIRED 문구와 같은 말로 시작해야 한다
const LOGIN_REQUIRED = '로그인이 필요해요';

/** 서버가 거절했거나 요청이 실패했을 때의 오류. message는 화면에 그대로 보여 줘도 된다. */
export class ApiError extends Error {
  constructor(message, { cancelled = false, needLogin = false } = {}) {
    super(message);
    this.cancelled = cancelled; // '다시 시도' 안내를 이미 보고 닫았으면 true
    this.needLogin = needLogin; // 로그인이 만료되어 로그인 화면으로 보냈으면 true
  }
}

/**
 * 서버에 요청을 보내고 결과(data)를 돌려준다.
 * - 연결 실패: '다시 시도' 안내를 띄우고, 누르면 같은 요청을 다시 보낸다.
 * - 로그인 만료: 토큰을 지우고 로그인 화면으로 보낸다.
 * - 그 밖의 거절: ApiError를 던진다. 부른 쪽에서 err.message를 보여 준다.
 */
export async function callApi(action, data = {}) {
  for (;;) {
    const result = await send(action, data);
    if (result.ok) return result.data;

    const message = String(result.error || '알 수 없는 오류가 생겼어요.');
    if (message.startsWith(LOGIN_REQUIRED)) {
      clearLogin();
      window.dispatchEvent(new CustomEvent('login-required'));
      throw new ApiError(message, { needLogin: true });
    }
    // 서버가 바쁠 때의 문구도 '다시 시도해 주세요.'로 끝난다
    if (!message.endsWith('다시 시도해 주세요.')) throw new ApiError(message);
    if (!(await askRetry(message))) throw new ApiError(message, { cancelled: true });
  }
}

/** 요청을 한 번 보낸다. 연결이 안 되면 {ok:false, error} 모양으로 바꿔 돌려준다. */
async function send(action, data) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT);
  startLoading();
  try {
    const response = await fetch(getAddress(), {
      method: 'POST',
      // text/plain이어야 브라우저가 사전요청(CORS preflight)을 보내지 않는다
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, token: getToken(), data }),
      credentials: 'omit', // 브라우저에 로그인된 구글 계정의 영향을 받지 않게 한다
      cache: 'no-store',
      signal: controller.signal,
    });
    const result = JSON.parse(await response.text());
    if (!result || typeof result.ok !== 'boolean') throw new Error('응답 모양이 다름');
    return result;
  } catch (err) {
    return {
      ok: false,
      error: navigator.onLine === false
        ? '인터넷에 연결되어 있지 않아요. 연결을 확인하고 다시 시도해 주세요.'
        : '서버에 연결하지 못했어요. 인터넷과 웹 앱 주소를 확인하고 다시 시도해 주세요.',
    };
  } finally {
    clearTimeout(timer);
    endLoading();
  }
}
