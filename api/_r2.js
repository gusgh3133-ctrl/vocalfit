// 코노대결 영상 저장소 (Cloudflare R2, S3 호환) — 서명 주소만 만들고 파일은 브라우저가 직접 올리고 받아요.
// 필요한 환경 변수: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET
// VF_LOCAL_DIR 이 있으면 가짜 주소를 돌려줘요 (테스트용)
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const E = process.env;
const LOCAL = E.VF_LOCAL_DIR;
// 계정 ID 칸에 주소 전체(https://<id>.r2.cloudflarestorage.com/버킷)나 공백이 들어가도 ID만 골라 씀
export function r2AccountId(v = E.R2_ACCOUNT_ID) {
    let s = String(v || '').trim().toLowerCase();
    s = s.replace(/^[a-z]+:\/\//, '').split('/')[0];
    s = s.replace(/\.(?:[a-z]+\.)?r2\.cloudflarestorage\.com\.?$/, '');
    return s;
}
// 보컬핏 Cloudflare 계정 ID (공개 값: 버킷 Settings › S3 API 주소의 앞부분, 2026-12-24 케이 확인).
// Vercel의 R2_ACCOUNT_ID가 이 값과 다르면 이 값을 쓰고 로그에 '다름'만 남겨요 (값은 안 남김).
export const R2_ACCOUNT = '6fd8a9b9699adea82fd55203e2c3630f';
let warned = false;
function accountId() {
    const env = r2AccountId();
    if (env !== R2_ACCOUNT && !warned && !LOCAL) { warned = true; console.warn('[r2] Vercel R2_ACCOUNT_ID가 Cloudflare 계정 ID와 달라서 계정 ID 상수를 씀 (env 길이 ' + env.length + ')'); }
    return R2_ACCOUNT;
}
// EU 등 관할 구역 버킷이면 R2_JURISDICTION=eu (주소가 <id>.eu.r2.cloudflarestorage.com)
const jur = () => String(E.R2_JURISDICTION || '').trim().toLowerCase();
export const r2Host = () => `${accountId()}${/^[a-z]+$/.test(jur()) ? '.' + jur() : ''}.r2.cloudflarestorage.com`;
const bucket = () => String(E.R2_BUCKET || '').trim();
export const r2Ready = () => !!LOCAL || !!(E.R2_ACCESS_KEY_ID && E.R2_SECRET_ACCESS_KEY && bucket());

const enc = s => encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const hmac = (k, s) => crypto.createHmac('sha256', k).update(s).digest();

// AWS SigV4 쿼리 서명 주소 (테스트에서 AWS 공식 예시로 검사)
export function sigv4Url({ method, host, uri, region, accessKey, secret, expires, headers = {}, now }) {
    const iso = new Date(now).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const day = iso.slice(0, 8);
    const scope = `${day}/${region}/s3/aws4_request`;
    const h = { host, ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v).trim()])) };
    const names = Object.keys(h).sort();
    const q = {
        'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
        'X-Amz-Credential': `${accessKey}/${scope}`,
        'X-Amz-Date': iso,
        'X-Amz-Expires': String(expires),
        'X-Amz-SignedHeaders': names.join(';'),
    };
    const qs = Object.keys(q).sort().map(k => `${enc(k)}=${enc(q[k])}`).join('&');
    const canon = [method, uri, qs, names.map(n => `${n}:${h[n]}\n`).join(''), names.join(';'), 'UNSIGNED-PAYLOAD'].join('\n');
    const toSign = ['AWS4-HMAC-SHA256', iso, scope, sha(canon)].join('\n');
    let k = hmac('AWS4' + secret, day);
    for (const p of [region, 's3', 'aws4_request']) k = hmac(k, p);
    const sig = crypto.createHmac('sha256', k).update(toSign).digest('hex');
    return `https://${host}${uri}?${qs}&X-Amz-Signature=${sig}`;
}

// R2 주소. headers: 서명에 넣을 헤더 (예: content-length, content-type)
export function presign(method, key, { expires = 3600, headers = {}, now = Date.now() } = {}) {
    if (LOCAL) return `/__local/${key}?m=${method}`;
    return sigv4Url({
        method, host: r2Host(),
        uri: '/' + [bucket(), ...key.split('/')].map(enc).join('/'),
        region: 'auto', accessKey: String(E.R2_ACCESS_KEY_ID).trim(), secret: String(E.R2_SECRET_ACCESS_KEY).trim(),
        expires, headers, now,
    });
}

// 올라간 파일 크기·종류 확인 (없으면 null)
export async function headObject(key) {
    if (LOCAL) {
        try { const st = await fs.stat(path.join(LOCAL, key)); return { size: st.size, type: 'video/mp4' }; } catch { return null; }
    }
    const r = await fetch(presign('HEAD', key, { expires: 60 }), { method: 'HEAD' });
    if (!r.ok) return null;
    return { size: Number(r.headers.get('content-length') || 0), type: r.headers.get('content-type') || '' };
}

export async function deleteObject(key) {
    if (LOCAL) { await fs.rm(path.join(LOCAL, key), { force: true }); return; }
    const r = await fetch(presign('DELETE', key, { expires: 60 }), { method: 'DELETE' });
    if (!r.ok && r.status !== 404) throw new Error('r2 delete ' + r.status);
}
