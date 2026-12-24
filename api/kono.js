// 코노대결 API — POST JSON { action, ... }
// 영상: Cloudflare R2 (브라우저가 서명 주소로 직접 올림) · 하트·순위: Upstash Redis
// 연결: Vercel 환경 변수 R2_ACCOUNT_ID·R2_ACCESS_KEY_ID·R2_SECRET_ACCESS_KEY·R2_BUCKET(버킷 CORS에 사이트 주소 PUT·GET·HEAD 허용)
//       + Upstash for Redis 연결(KV_REST_API_URL·KV_REST_API_TOKEN). 둘 다 있어야 코노대결이 열려요.
// 규칙: 분기별 순위, 1~3위만 공개, 한 사람(닉네임·기기) 한 달에 영상 1개, 하트는 기기당 영상마다 1번, 댓글 없음
import crypto from 'node:crypto';
import { kv, kvPipe, kvReady } from './_kv.js';
import { presign, headObject, deleteObject, r2Ready } from './_r2.js';
import { hashPw, isAdmin as isAdminPw, sleep, readBody, send, appCors } from './_store.js';
import { sessionUser, isAdminUser } from './_acct.js';

export const MAX_BYTES = 500 * 1024 * 1024;   // 영상 하나 500MB (폰 영상 4분쯤)
export const MAX_SEC = 240;                    // 4분
export const REPORT_HIDE = 3;                  // 신고 3번이면 자동으로 숨김 (관리자가 다시 보이게 할 수 있음)
const HEART_PER_HOUR = 120;                    // 한 곳(IP)에서 한 시간에 누를 수 있는 하트
const TYPES = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm', 'video/x-m4v': 'm4v' };
const KST = 9 * 3600 * 1000;
const P = 'kono:';

const now = () => (typeof globalThis.__vfKonoNow === 'number' ? globalThis.__vfKonoNow : Date.now());
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const validId = id => typeof id === 'string' && /^[a-z0-9]{6,24}$/.test(id);
const validDev = d => typeof d === 'string' && /^[a-f0-9]{32}$/.test(d);
const devHash = d => crypto.createHash('sha256').update('kono-dev:' + d).digest('hex').slice(0, 32);
const nickKey = n => n.normalize('NFC').replace(/\s+/g, '').toLowerCase();
const newId = () => now().toString(36) + crypto.randomBytes(4).toString('hex');

// 분기·달 (한국 시간 기준)
export function periodOf(t) {
    const d = new Date(t + KST);
    const y = d.getUTCFullYear(), m = d.getUTCMonth();
    const qn = Math.floor(m / 3) + 1;
    const start = Date.UTC(y, (qn - 1) * 3, 1) - KST;
    const end = Date.UTC(qn === 4 ? y + 1 : y, qn === 4 ? 0 : qn * 3, 1) - KST;
    return { q: `${y}Q${qn}`, year: y, qn, month: `${y}${String(m + 1).padStart(2, '0')}`, start, end };
}
export const prevQuarter = q => { const [y, n] = q.split('Q').map(Number); return n === 1 ? `${y - 1}Q4` : `${y}Q${n - 1}`; };

const K = {
    entry: id => `${P}entry:${id}`,
    rank: q => `${P}q:${q}:rank`,          // ZSET id → 하트 수 (공개 중인 영상만)
    all: q => `${P}q:${q}:all`,            // SET 그 분기 모든 영상 (숨김 포함, 관리자용)
    hearts: id => `${P}hearts:${id}`,      // SET 하트 누른 기기
    myHearts: (dh, q) => `${P}dev:${dh}:${q}`,
    reports: id => `${P}reports:${id}`,
    nick: (m, n) => `${P}m:${m}:n:${n}`,
    dev: (m, dh) => `${P}m:${m}:d:${dh}`,
    rl: (ip, h) => `${P}rl:${ip}:${h}`,
};

const getEntry = async id => { const s = await kv(['GET', K.entry(id)]); return s ? JSON.parse(s) : null; };
const putEntry = e => kv(['SET', K.entry(e.id), JSON.stringify(e)]);
function isOwner(e, pw) {
    if (!e || !pw) return false;
    const a = Buffer.from(hashPw(pw, e.salt)), b = Buffer.from(e.pwHash);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function pub(e, { hearts = null, admin = false, reports = 0 } = {}) {
    const o = { id: e.id, nickname: e.nickname, song: e.song, createdAt: e.createdAt, duration: e.duration || null,
        type: e.type, url: presign('GET', e.key, { expires: 3 * 3600 }) };
    if (hearts !== null) o.hearts = hearts;
    if (admin) Object.assign(o, { hidden: e.hidden || false, status: e.status, size: e.size, reports, heartsAll: e._hearts || 0 });
    return o;
}
function ipHash(req) {
    const ip = String((req.headers && (req.headers['x-forwarded-for'] || req.headers['x-real-ip'])) || '').split(',')[0].trim() || 'none';
    return crypto.createHash('sha256').update('kono-ip:' + ip).digest('hex').slice(0, 16);
}

// 한 분기 순위: 하트 많은 순, 같으면 먼저 올린 영상
async function ranking(q) {
    const flat = await kv(['ZRANGE', K.rank(q), '0', '-1', 'WITHSCORES']) || [];
    const ids = [], score = {};
    for (let i = 0; i < flat.length; i += 2) { ids.push(flat[i]); score[flat[i]] = Number(flat[i + 1]) || 0; }
    if (!ids.length) return [];
    const raw = await kv(['MGET', ...ids.map(K.entry)]);
    return raw.map((s, i) => (s ? { ...JSON.parse(s), _hearts: score[ids[i]] } : null))
        .filter(e => e && e.status === 'live' && !e.hidden)
        .sort((a, b) => b._hearts - a._hearts || a.createdAt - b.createdAt);
}
const top3 = list => list.filter(e => e._hearts > 0).slice(0, 3);

// 영상과 관련 키를 모두 지움 (한 달 1개 자리도 비움)
async function removeEntry(e) {
    const cmds = [['ZREM', K.rank(e.q), e.id], ['SREM', K.all(e.q), e.id], ['DEL', K.entry(e.id), K.hearts(e.id), K.reports(e.id)]];
    const [n, d] = await kvPipe([['GET', K.nick(e.month, e.nickKey)], ['GET', K.dev(e.month, e.devHash)]]);
    if (n === e.id) cmds.push(['DEL', K.nick(e.month, e.nickKey)]);
    if (d === e.id) cmds.push(['DEL', K.dev(e.month, e.devHash)]);
    await kvPipe(cmds);
    if (e.key) { try { await deleteObject(e.key); } catch (err) { console.error('kono r2 delete', err); } }
}

export default async function handler(req, res) {
    if (appCors(req, res)) return;
    if (req.method !== 'POST') return send(res, 405, { error: '잘못된 요청이에요.' });
    let b;
    try { b = JSON.parse((await readBody(req, 20000)).toString('utf8') || '{}'); }
    catch { return send(res, 400, { error: '잘못된 요청이에요.' }); }
    // 관리자: 관리자 비밀번호, 또는 관리자로 지정된 계정(토큰)
    const tokUser = b.token && kvReady() ? await sessionUser(b.token).catch(() => null) : null;
    const tokAdmin = isAdminUser(tokUser);
    const isAdmin = pw => tokAdmin || isAdminPw(pw);
    // 코노대결은 보컬핏 수강생 회원(또는 관리자)만
    const STUDENT_ONLY = ['list', 'create', 'confirm', 'heart', 'report'];
    const ready = kvReady() && r2Ready();
    const per = periodOf(now());
    if (!ready) return send(res, b.action === 'list' ? 200 : 503, b.action === 'list'
        ? { ready: false, period: per, limits: { maxBytes: MAX_BYTES, maxSec: MAX_SEC } }
        : { error: '코노대결은 아직 준비 중이에요.' });

    if (STUDENT_ONLY.includes(b.action) && !isAdmin(b.password) && !(tokUser && tokUser.type === 'student'))
        return send(res, 403, { error: '코노대결은 보컬핏 수강생 회원만 이용할 수 있어요.', studentOnly: true });

    try {
        switch (b.action) {
        case 'list': {
            const admin = isAdmin(b.password);
            const list = await ranking(per.q);
            const top = top3(list);
            const topIds = new Set(top.map(e => e.id));
            const dh = validDev(b.device) ? devHash(b.device) : null;
            const [mine, myMonth] = dh
                ? await kvPipe([['SMEMBERS', K.myHearts(dh, per.q)], ['GET', K.dev(per.month, dh)]])
                : [[], null];
            const prev = top3(await ranking(prevQuarter(per.q)));
            const out = {
                ready: true, period: per, limits: { maxBytes: MAX_BYTES, maxSec: MAX_SEC },
                top: top.map(e => pub(e, { hearts: e._hearts })),
                // 1~3위 밖 영상은 순위·하트 수 없이 최신순
                entries: list.filter(e => !topIds.has(e.id)).sort((a, x) => x.createdAt - a.createdAt).map(e => pub(e)),
                myHearts: mine || [],
                myMonthEntry: myMonth || null,
                prev: { q: prevQuarter(per.q), top: prev.map(e => pub(e, { hearts: e._hearts })) },
                admin,
            };
            if (admin) {
                const ids = await kv(['SMEMBERS', K.all(per.q)]) || [];
                const raw = ids.length ? await kv(['MGET', ...ids.map(K.entry)]) : [];
                const es = raw.map(s => (s ? JSON.parse(s) : null)).filter(Boolean);
                const counts = es.length ? await kvPipe(es.flatMap(e => [['SCARD', K.reports(e.id)], ['ZSCORE', K.rank(e.q), e.id]])) : [];
                out.adminAll = es.map((e, i) => pub({ ...e, _hearts: Number(counts[i * 2 + 1]) || 0 }, { admin: true, reports: counts[i * 2] || 0 }))
                    .sort((a, x) => x.createdAt - a.createdAt);
            }
            return send(res, 200, out);
        }
        case 'create': {
            // 1단계: 자리 맡기 + 업로드 주소 발급
            const nickname = str(b.nickname, 20), song = str(b.song, 60);
            const password = typeof b.password === 'string' ? b.password : '';
            const size = Number(b.size), duration = Number(b.duration);
            const type = String(b.type || '').toLowerCase();
            if (!validDev(b.device)) return send(res, 400, { error: '잠시 후 다시 시도해 주세요.' });
            if (!nickname) return send(res, 400, { error: '닉네임을 적어 주세요.' });
            if (!song) return send(res, 400, { error: '부른 노래 제목을 적어 주세요.' });
            if (password.length < 4 || password.length > 20) return send(res, 400, { error: '비밀번호는 4~20자로 정해 주세요.' });
            if (!TYPES[type]) return send(res, 400, { error: 'mp4·mov·webm 영상만 올릴 수 있어요.' });
            if (!(size > 0) || size > MAX_BYTES) return send(res, 400, { error: `영상은 ${MAX_BYTES / 1048576}MB까지 올릴 수 있어요.` });
            if (!(duration > 0) || duration > MAX_SEC + 1) return send(res, 400, { error: `영상은 ${MAX_SEC / 60 | 0}분${MAX_SEC % 60 ? ` ${MAX_SEC % 60}초` : ''}까지 올릴 수 있어요. 하이라이트만 잘라서 올려 주세요.` });
            if (b.agree !== true) return send(res, 400, { error: '참가 안내를 확인해 주세요.' });
            const dh = devHash(b.device), nk = nickKey(nickname), id = newId();
            // 올리다 멈춘 자리(1시간 지난 업로드 중 글)는 비워 줌
            for (const key of [K.nick(per.month, nk), K.dev(per.month, dh)]) {
                const old = await kv(['GET', key]);
                if (old) {
                    const e = await getEntry(old);
                    if (!e) await kv(['DEL', key]);
                    else if (e.status === 'uploading' && now() - e.createdAt > 3600 * 1000) await removeEntry(e);
                }
            }
            const [a, c] = await kvPipe([['SET', K.nick(per.month, nk), id, 'NX'], ['SET', K.dev(per.month, dh), id, 'NX']]);
            if (a !== 'OK' || c !== 'OK') {
                const undo = [];
                if (a === 'OK') undo.push(['DEL', K.nick(per.month, nk)]);
                if (c === 'OK') undo.push(['DEL', K.dev(per.month, dh)]);
                await kvPipe(undo);
                return send(res, 409, { error: '이번 달에는 이미 영상을 올렸어요. 다음 달 1일부터 다시 올릴 수 있어요.' });
            }
            const salt = crypto.randomBytes(8).toString('hex');
            const key = `kono/${per.q}/${id}.${TYPES[type]}`;
            const e = { id, q: per.q, month: per.month, nickname, nickKey: nk, song, key, type, size, duration: Math.round(duration),
                status: 'uploading', hidden: false, salt, pwHash: hashPw(password, salt), devHash: dh, createdAt: now() };
            await kvPipe([['SET', K.entry(id), JSON.stringify(e)], ['SADD', K.all(per.q), id]]);
            const uploadUrl = presign('PUT', key, { expires: 3600, headers: { 'content-length': size, 'content-type': type } });
            return send(res, 200, { id, uploadUrl });
        }
        case 'confirm': {
            // 2단계: 올라간 파일 확인 후 공개
            if (!validId(b.id)) return send(res, 400, { error: '없는 영상이에요.' });
            const e = await getEntry(b.id);
            if (!e) return send(res, 404, { error: '없는 영상이에요.' });
            if (!isOwner(e, b.password)) { await sleep(600); return send(res, 403, { error: '비밀번호가 맞지 않아요.' }); }
            if (e.status === 'live') return send(res, 200, { ok: true });
            const h = await headObject(e.key);
            if (!h) return send(res, 400, { error: '영상이 아직 다 올라가지 않았어요. 다시 올려 주세요.' });
            if (h.size > MAX_BYTES) { await removeEntry(e); return send(res, 400, { error: '영상이 너무 커요.' }); }
            e.status = 'live'; e.size = h.size; e.liveAt = now();
            await kvPipe([['SET', K.entry(e.id), JSON.stringify(e)], ['ZADD', K.rank(e.q), '0', e.id]]);
            return send(res, 200, { ok: true });
        }
        case 'heart': {
            // 하트 주기/취소 (toggle). 지난 분기 영상은 순위가 끝나서 못 눌러요.
            if (!validId(b.id) || !validDev(b.device)) return send(res, 400, { error: '잘못된 요청이에요.' });
            const e = await getEntry(b.id);
            if (!e || e.status !== 'live' || e.hidden) return send(res, 404, { error: '없는 영상이에요.' });
            if (e.q !== per.q) return send(res, 400, { error: '지난 분기 영상은 하트를 줄 수 없어요.' });
            const dh = devHash(b.device);
            if (dh === e.devHash) return send(res, 400, { error: '내 영상에는 하트를 줄 수 없어요.' });
            const hourKey = K.rl(ipHash(req), Math.floor(now() / 3600000));
            const [cnt] = await kvPipe([['INCR', hourKey], ['EXPIRE', hourKey, '3700']]);
            if (cnt > HEART_PER_HOUR) return send(res, 429, { error: '하트를 너무 많이 눌렀어요. 잠시 후 다시 해 주세요.' });
            let on;
            if (await kv(['SADD', K.hearts(e.id), dh]) === 1) {
                await kvPipe([['ZINCRBY', K.rank(e.q), '1', e.id], ['SADD', K.myHearts(dh, e.q), e.id]]);
                on = true;
            } else {
                await kvPipe([['SREM', K.hearts(e.id), dh], ['ZINCRBY', K.rank(e.q), '-1', e.id], ['SREM', K.myHearts(dh, e.q), e.id]]);
                on = false;
            }
            return send(res, 200, { on });
        }
        case 'report': {
            if (!validId(b.id) || !validDev(b.device)) return send(res, 400, { error: '잘못된 요청이에요.' });
            const e = await getEntry(b.id);
            if (!e) return send(res, 404, { error: '없는 영상이에요.' });
            await kv(['SADD', K.reports(e.id), devHash(b.device)]);
            const n = await kv(['SCARD', K.reports(e.id)]);
            if (n >= REPORT_HIDE && !e.hidden) {
                e.hidden = 'reported';
                await kvPipe([['SET', K.entry(e.id), JSON.stringify(e)], ['ZREM', K.rank(e.q), e.id]]);
            }
            return send(res, 200, { ok: true });
        }
        case 'delete': {
            if (!validId(b.id)) return send(res, 400, { error: '없는 영상이에요.' });
            const e = await getEntry(b.id);
            if (!e) return send(res, 404, { error: '없는 영상이에요.' });
            if (!isAdmin(b.password) && !isOwner(e, b.password)) { await sleep(600); return send(res, 403, { error: '비밀번호가 맞지 않아요.' }); }
            await removeEntry(e);
            return send(res, 200, { ok: true });
        }
        case 'hide': {
            // 관리자: 숨기기 / 다시 보이기 (하트는 그대로 남음)
            if (!isAdmin(b.password)) { await sleep(600); return send(res, 403, { error: '관리자만 할 수 있어요.' }); }
            if (!validId(b.id)) return send(res, 400, { error: '없는 영상이에요.' });
            const e = await getEntry(b.id);
            if (!e) return send(res, 404, { error: '없는 영상이에요.' });
            if (b.hidden) {
                e.hidden = 'admin';
                await kvPipe([['SET', K.entry(e.id), JSON.stringify(e)], ['ZREM', K.rank(e.q), e.id]]);
            } else {
                e.hidden = false;
                const n = await kv(['SCARD', K.hearts(e.id)]);
                const cmds = [['SET', K.entry(e.id), JSON.stringify(e)], ['DEL', K.reports(e.id)]];
                if (e.status === 'live') cmds.push(['ZADD', K.rank(e.q), String(n || 0), e.id]);
                await kvPipe(cmds);
            }
            return send(res, 200, { ok: true });
        }
        case 'cleanup': {
            // 관리자: 지난 분기 영상 중 1~3위만 남기고 지우기 (저장 공간 아끼기)
            if (!isAdmin(b.password)) { await sleep(600); return send(res, 403, { error: '관리자만 할 수 있어요.' }); }
            const q = typeof b.q === 'string' && /^\d{4}Q[1-4]$/.test(b.q) ? b.q : prevQuarter(per.q);
            if (q >= per.q) return send(res, 400, { error: '끝난 분기만 정리할 수 있어요.' });
            const keep = new Set(top3(await ranking(q)).map(e => e.id));
            const ids = await kv(['SMEMBERS', K.all(q)]) || [];
            let removed = 0;
            for (const id of ids) {
                if (keep.has(id)) continue;
                const e = await getEntry(id);
                if (e) { await removeEntry(e); removed++; } else await kv(['SREM', K.all(q), id]);
            }
            // 개인정보처리방침: 1~3위 영상도 1년(4분기)이 지나면 지워요
            let old = per.q;
            for (let i = 0; i < 4; i++) old = prevQuarter(old);
            let expired = 0;
            for (const id of await kv(['SMEMBERS', K.all(old)]) || []) {
                const e = await getEntry(id);
                if (e) { await removeEntry(e); expired++; } else await kv(['SREM', K.all(old), id]);
            }
            return send(res, 200, { ok: true, removed, kept: keep.size, expired });
        }
        default:
            return send(res, 400, { error: '잘못된 요청이에요.' });
        }
    } catch (e) {
        console.error('kono api', b && b.action, e);
        return send(res, e.code === 413 ? 413 : 500, { error: '잠시 후 다시 시도해 주세요.' });
    }
}
