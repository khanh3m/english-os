// Xác minh access token của Supabase Auth bên trong hàm (verify_jwt = false ở nền tảng — xem ADR-0002 §2).
// Kiểm: chữ ký (ES256/RS256 qua JWKS; HS256 chỉ khi cấu hình rõ), iss, aud, role, sub (UUID), exp/iat (dung sai), không ẩn danh.
import { jwtVerify, createRemoteJWKSet, createLocalJWKSet, decodeProtectedHeader, errors as joseErrors } from 'jose';
import { ApiError } from './errors.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_TOKEN_LENGTH = 8192;

export function createVerifier({ issuer, jwksUrl, jwks, hs256Secret, audience = 'authenticated', clockToleranceSec = 30, now } = {}) {
  if (!issuer) throw new Error('auth: thiếu issuer');
  if (!jwksUrl && !jwks && !hs256Secret) throw new Error('auth: cần JWKS hoặc HS256 secret');
  const keySet = jwks ? createLocalJWKSet(jwks) : jwksUrl ? createRemoteJWKSet(new URL(jwksUrl), { cooldownDuration: 30_000, cacheMaxAge: 600_000 }) : null;
  const hsKey = hs256Secret ? new TextEncoder().encode(hs256Secret) : null;
  const algorithms = [...(keySet ? ['ES256', 'RS256'] : []), ...(hsKey ? ['HS256'] : [])];

  return async function verify(token) {
    if (typeof token !== 'string' || token.length === 0) throw new ApiError(401, 'auth_required', { retry: 'reauth' });
    if (token.length > MAX_TOKEN_LENGTH || token.split('.').length !== 3) throw new ApiError(401, 'auth_invalid', { retry: 'reauth' });
    let header;
    try { header = decodeProtectedHeader(token); } catch { throw new ApiError(401, 'auth_invalid', { retry: 'reauth' }); }
    if (!algorithms.includes(header.alg)) throw new ApiError(401, 'auth_invalid', { retry: 'reauth' });
    const key = header.alg === 'HS256' ? hsKey : keySet;
    let payload;
    try {
      ({ payload } = await jwtVerify(token, key, {
        issuer, audience, algorithms, clockTolerance: clockToleranceSec, requiredClaims: ['sub', 'exp', 'iat', 'role'],
        currentDate: now ? new Date(now()) : undefined,
      }));
    } catch (e) {
      if (e instanceof joseErrors.JWTExpired) throw new ApiError(401, 'auth_expired', { retry: 'reauth' });
      // Không phân biệt chữ ký sai / iss sai / aud sai cho client (tránh rò thông tin cấu hình).
      if (e instanceof joseErrors.JOSEError) throw new ApiError(401, 'auth_invalid', { retry: 'reauth', extra: { reason: e.code } });
      throw e; // lỗi mạng khi tải JWKS → 503
    }
    if (payload.role !== 'authenticated' || typeof payload.sub !== 'string' || !UUID_RE.test(payload.sub) || payload.is_anonymous === true) {
      throw new ApiError(401, 'auth_invalid', { retry: 'reauth', extra: { reason: 'claims' } });
    }
    // Chỉ chuyển cho DB các claim tối thiểu: không email, không metadata.
    return { sub: payload.sub.toLowerCase(), role: 'authenticated', aud: 'authenticated', exp: payload.exp, iat: payload.iat, iss: payload.iss };
  };
}

export function bearerToken(req) {
  const h = req.headers.get('authorization');
  if (!h) return null;
  const m = /^Bearer ([A-Za-z0-9._~+/=-]+)$/.exec(h.trim());
  return m ? m[1] : '';
}
