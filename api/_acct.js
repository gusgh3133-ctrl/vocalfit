// 학생 계정 공통 (Upstash Redis — 코노대결과 같은 무료 저장소)
// 비밀번호는 scrypt 해시로만 저장해요. 원래 비밀번호는 누구도 볼 수 없어요.
import crypto from 'node:crypto';
import { kv, kvPipe, kvReady } from './_kv.js';

export { kvReady };
export const TYPES = { student: '보컬핏 수강생', guest: '비수강생' };
export const SESSION_DAYS = 90;

export const uKey = id => `acct:u:${id}`;
export const nKey = nick => `acct:n:${normNick(nick)}`;
export const sKey = tok => `acct:s:${sha(tok)}`;
export const IDS = 'acct:ids';

export const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
export const normId = s => (typeof s === 'string' ? s.trim().toLowerCase() : '');
export const validLoginId = id => /^[a-z0-9_]{4,16}$/.test(id);
export const normNick = s => String(s || '').normalize('NFC').replace(/\s+/g, '').toLowerCase();

export function hashPassword(pw, salt = crypto.randomBytes(16).toString('hex')) {
    const h = crypto.scryptSync(String(pw), salt, 32).toString('hex');
    return { salt, hash: h };
}
export function checkPassword(pw, user) {
    if (!user || !user.salt || !user.hash || typeof pw !== 'string') return false;
    const h = crypto.scryptSync(pw, user.salt, 32);
    const want = Buffer.from(user.hash, 'hex');
    return want.length === h.length && crypto.timingSafeEqual(want, h);
}

export async function getUser(id) {
    if (!validLoginId(id)) return null;
    const raw = await kv(['GET', uKey(id)]);
    try { return raw ? JSON.parse(raw) : null; } catch { return null; }
}
export const putUser = u => kv(['SET', uKey(u.id), JSON.stringify(u)]);

export async function newSession(u) {
    const tok = crypto.randomBytes(32).toString('base64url');
    await kvPipe([['SET', sKey(tok), JSON.stringify({ u: u.id, v: u.ver || 0 })], ['EXPIRE', sKey(tok), SESSION_DAYS * 86400]]);
    return tok;
}

// 토큰 → 계정 (없거나 만료·비밀번호 초기화됐으면 null). 저장소 문제면 null.
export async function sessionUser(tok) {
    if (typeof tok !== 'string' || tok.length < 20 || tok.length > 100 || !kvReady()) return null;
    try {
        const raw = await kv(['GET', sKey(tok)]);
        if (!raw) return null;
        const s = JSON.parse(raw);
        const u = await getUser(s.u);
        if (!u || (u.ver || 0) !== s.v) return null;
        return u;
    } catch { return null; }
}

// 화면에 보내도 되는 정보 (실제 이름은 본인·코치에게만 보내요)
export const publicUser = u => ({ id: u.id, name: u.name, nick: u.nick, type: u.type, typeLabel: TYPES[u.type] || '', createdAt: u.createdAt });

export function clientIp(req) {
    const h = (req.headers && (req.headers['x-forwarded-for'] || req.headers['x-real-ip'])) || '';
    return String(h).split(',')[0].trim() || 'local';
}
