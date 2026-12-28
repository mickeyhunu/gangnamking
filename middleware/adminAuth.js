const crypto = require('crypto');

const SESSION_COOKIE = 'admin_session';
const SESSION_MS = 12 * 60 * 60 * 1000;
const MIN_PASSWORD_LENGTH = 10;
const FAILURE_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES_PER_CLIENT = 10;
const MAX_FAILURES_TOTAL = 200;

// 로그인 상태는 서버 메모리에만 둡니다. 서버를 재시작하면 다시 로그인해야 합니다.
const sessions = new Map();
let failures = [];

function getPassword() {
  const password = process.env.ADMIN_PASSWORD || '';
  return password.length >= MIN_PASSWORD_LENGTH ? password : '';
}

function isAdminConfigured() {
  return Boolean(getPassword());
}

function hash(value) {
  return crypto.createHash('sha256').update(String(value)).digest();
}

function getSessionToken(req) {
  const match = (req.headers.cookie || '').match(/(?:^|;\s*)admin_session=([\w-]+)/);
  return match ? match[1] : '';
}

function getCookieOptions(req) {
  return {
    httpOnly: true,
    sameSite: 'strict',
    secure: !['localhost', '127.0.0.1'].includes(req.hostname),
    path: '/admin',
  };
}

/** 맨 뒤 주소는 우리 서버의 nginx가 붙인 값이라 방문자가 바꿀 수 없습니다. */
function getClientAddress(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',').pop().trim();
  return forwarded || req.socket.remoteAddress;
}

function isLoggedIn(req) {
  const token = getSessionToken(req);
  const expiresAt = sessions.get(token);

  if (expiresAt && expiresAt <= Date.now()) {
    sessions.delete(token);
    return false;
  }

  return Boolean(expiresAt) && isAdminConfigured();
}

/** 결과: 'ok' | 'wrong' | 'blocked' */
function logIn(req, res, password) {
  const now = Date.now();
  const client = getClientAddress(req);
  failures = failures.filter((failure) => failure.at > now - FAILURE_WINDOW_MS);

  if (failures.length >= MAX_FAILURES_TOTAL
    || failures.filter((failure) => failure.client === client).length >= MAX_FAILURES_PER_CLIENT) {
    return 'blocked';
  }

  if (!isAdminConfigured() || !crypto.timingSafeEqual(hash(password), hash(getPassword()))) {
    failures.push({ client, at: now });
    return 'wrong';
  }

  sessions.forEach((expiresAt, token) => {
    if (expiresAt <= now) {
      sessions.delete(token);
    }
  });

  const token = crypto.randomBytes(32).toString('base64url');
  sessions.set(token, now + SESSION_MS);
  res.cookie(SESSION_COOKIE, token, { ...getCookieOptions(req), maxAge: SESSION_MS });
  return 'ok';
}

function logOut(req, res) {
  sessions.delete(getSessionToken(req));
  res.clearCookie(SESSION_COOKIE, getCookieOptions(req));
}

/** 관리 API는 로그인과 전용 헤더가 모두 필요합니다. 다른 사이트에서는 이 헤더를 보낼 수 없습니다. */
function requireAdmin(req, res, next) {
  if (!isLoggedIn(req)) {
    return res.status(401).json({ error: '로그인이 필요합니다.' });
  }

  if (req.get('X-Admin-Request') !== '1') {
    return res.status(403).json({ error: '허용되지 않은 요청입니다.' });
  }

  next();
}

module.exports = {
  isAdminConfigured,
  isLoggedIn,
  logIn,
  logOut,
  requireAdmin,
};
