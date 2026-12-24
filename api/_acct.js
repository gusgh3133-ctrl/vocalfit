// 학생 계정 공통 (Upstash Redis — 코노대결과 같은 무료 저장소)
// 비밀번호는 scrypt 해시로만 저장해요. 원래 비밀번호는 누구도 볼 수 없어요.
import crypto from 'node:crypto';
import { kv, kvPipe, kvReady } from './_kv.js';

export { kvReady };
export const TYPES = { student: '보컬핏 수강생', guest: '비수강생' };
export const PURPOSES = { hobby: '취미', pro: '음성 관련 직업' };   // 비수강생만 고름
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

// 관리자 계정: ① 처음 관리자(대표)는 Vercel 환경변수 VF_ADMIN_IDS (쉼표로 구분, 예: kei)
//             ② 그 뒤 매니저는 '계정 정보' 화면의 매니저 설정으로 지정·해제 (u.manager)
export const adminIds = () => String(process.env.VF_ADMIN_IDS || '').split(',').map(normId).filter(validLoginId);
export const isOwnerUser = u => !!u && adminIds().includes(u.id);
export const isAdminUser = u => !!u && (isOwnerUser(u) || u.manager === true);
export const RESET_PASSWORD = '1234';   // 코치가 '초기화'를 누르면 이 비밀번호로 돌아가요
// 요청이 관리자인지: 관리자 비밀번호, 또는 관리자로 지정된 계정으로 로그인한 상태
export async function adminByToken(tok) { return isAdminUser(await sessionUser(tok)); }

// 화면에 보내도 되는 정보 (실제 이름은 본인·코치에게만 보내요)
// 탈퇴 요청을 받으면 이 기간 안에 코치가 계정을 지워요 (개인정보처리방침 9번과 같게)
export const DELETE_DAYS = 7;

export const publicUser = u => ({ id: u.id, name: u.name, nick: u.nick, type: u.type, typeLabel: (TYPES[u.type] || '') + (u.type === 'guest' && PURPOSES[u.purpose] ? ` · ${PURPOSES[u.purpose]}` : ''), purpose: u.purpose || '', createdAt: u.createdAt, isAdmin: isAdminUser(u), manager: u.manager === true, owner: isOwnerUser(u), ...(u.deleteRequestedAt ? { deleteRequestedAt: u.deleteRequestedAt } : {}), ...(u.type === 'guest' ? { feedbackCount: u.feedbackCount || 0 } : {}) });

export function clientIp(req) {
    const h = (req.headers && (req.headers['x-forwarded-for'] || req.headers['x-real-ip'])) || '';
    return String(h).split(',')[0].trim() || 'local';
}
