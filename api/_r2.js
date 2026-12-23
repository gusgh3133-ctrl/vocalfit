// 코노대결 영상 저장소 (Cloudflare R2, S3 호환) — 서명 주소만 만들고 파일은 브라우저가 직접 올리고 받아요.
// 필요한 환경 변수: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET
// VF_LOCAL_DIR 이 있으면 가짜 주소를 돌려줘요 (테스트용)
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const E = process.env;
const LOCAL = E.VF_LOCAL_DIR;
export const r2Ready = () => !!LOCAL || !!(E.R2_ACCOUNT_ID && E.R2_ACCESS_KEY_ID && E.R2_SECRET_ACCESS_KEY && E.R2_BUCKET);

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
        method, host: `${E.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
        uri: '/' + [E.R2_BUCKET, ...key.split('/')].map(enc).join('/'),
        region: 'auto', accessKey: E.R2_ACCESS_KEY_ID, secret: E.R2_SECRET_ACCESS_KEY,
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
