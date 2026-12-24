// 개인 연습 게시판 저장소 (Vercel Blob, private)
// VF_LOCAL_DIR 이 있으면 로컬 폴더에 저장 (테스트용)
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const LOCAL = process.env.VF_LOCAL_DIR;
let blob = null;
async function B() { if (!blob) blob = await import('@vercel/blob'); return blob; }

export async function putJSON(key, obj) {
    const body = JSON.stringify(obj);
    if (LOCAL) { const p = path.join(LOCAL, key); await fs.mkdir(path.dirname(p), { recursive: true }); await fs.writeFile(p, body); return; }
    const { put } = await B();
    await put(key, body, { access: 'private', allowOverwrite: true, addRandomSuffix: false, contentType: 'application/json', cacheControlMaxAge: 60 });
}

export async function getJSON(key) {
    if (LOCAL) { try { return JSON.parse(await fs.readFile(path.join(LOCAL, key), 'utf8')); } catch { return null; } }
    const { get } = await B();
    const r = await get(key, { access: 'private', useCache: false });
    if (!r || r.statusCode !== 200) return null;
    return JSON.parse(await new Response(r.stream).text());
}

export async function listKeys(prefix) {
    if (LOCAL) {
        try { return (await fs.readdir(path.join(LOCAL, prefix))).map(f => prefix + f); } catch { return []; }
    }
    const { list } = await B();
    const out = [];
    let cursor;
    do {
        const r = await list({ prefix, cursor, limit: 1000 });
        r.blobs.forEach(b => out.push(b.pathname));
        cursor = r.hasMore ? r.cursor : undefined;
    } while (cursor);
    return out;
}

export async function headKey(key) {
    if (LOCAL) { try { const st = await fs.stat(path.join(LOCAL, key)); return { size: st.size, type: '' }; } catch { return null; } }
    const { head } = await B();
    try { const h = await head(key); return { size: h.size, type: h.contentType }; } catch { return null; }
}

export async function signedUrl(key) {
    if (LOCAL) return '/__local/' + key;
    const { issueSignedToken, presignUrl } = await B();
    const validUntil = Date.now() + 60 * 60 * 1000;
    const tok = await issueSignedToken({ pathname: key, operations: ['get'], validUntil });
    const { presignedUrl } = await presignUrl(tok, { operation: 'get', pathname: key, access: 'private', validUntil });
    return presignedUrl;
}

export async function putFile(key, buf, contentType) {
    if (LOCAL) { const p = path.join(LOCAL, key); await fs.mkdir(path.dirname(p), { recursive: true }); await fs.writeFile(p, buf); return; }
    const { put } = await B();
    await put(key, buf, { access: 'private', allowOverwrite: false, addRandomSuffix: false, contentType });
}

export async function getFile(key) {
    if (LOCAL) { try { return { buf: await fs.readFile(path.join(LOCAL, key)), type: 'audio/mpeg' }; } catch { return null; } }
    const { get } = await B();
    const r = await get(key, { access: 'private' });
    if (!r || r.statusCode !== 200) return null;
    return { buf: Buffer.from(await new Response(r.stream).arrayBuffer()), type: r.blob.contentType || 'application/octet-stream' };
}

export async function delKeys(keys) {
    if (!keys.length) return;
    if (LOCAL) { for (const k of keys) await fs.rm(path.join(LOCAL, k), { force: true }); return; }
    const { del } = await B();
    await del(keys);
}

// ── 비밀번호 ──
export function hashPw(pw, salt) { return crypto.createHash('sha256').update(salt + ':' + pw).digest('hex'); }
function same(a, b) { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); }
export function isAdmin(pw) { const a = process.env.VF_ADMIN_PASSWORD; return !!a && !!pw && same(pw, a); }
export function role(post, pw) {
    if (isAdmin(pw)) return 'admin';
    if (post && pw && same(hashPw(pw, post.salt), post.pwHash)) return 'author';
    return null;
}
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const postKey = id => `practice/posts/${id}.json`;
export const validId = id => typeof id === 'string' && /^[a-z0-9]{6,20}$/.test(id);
export function newId() { return Date.now().toString(36) + crypto.randomBytes(4).toString('hex'); }

export async function readBody(req, max) {
    const chunks = []; let n = 0;
    for await (const c of req) { n += c.length; if (n > max) throw Object.assign(new Error('too large'), { code: 413 }); chunks.push(c); }
    return Buffer.concat(chunks);
}
// 보컬핏 앱(아이폰·안드로이드)에서 서버를 바로 부를 수 있게 허용하는 출처 (앱 안의 화면 주소)
export const APP_ORIGINS = ['capacitor://localhost', 'https://localhost', 'http://localhost', 'ionic://localhost'];
// 앱 출처면 허용 헤더를 붙이고, 미리 묻는 요청(OPTIONS)이면 바로 답해요. 답했으면 true.
export function appCors(req, res) {
    const origin = req.headers && req.headers.origin;
    if (origin && APP_ORIGINS.includes(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        res.setHeader('Access-Control-Max-Age', '600');
    }
    if (req.method === 'OPTIONS') { res.statusCode = 204; res.end(); return true; }
    return false;
}
export function send(res, status, obj) {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(obj));
}
