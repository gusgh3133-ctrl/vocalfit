// 코노대결 하트·순위 저장소 (Upstash Redis REST)
// Vercel에서 Upstash를 연결하면 KV_REST_API_URL / KV_REST_API_TOKEN
// (또는 UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN)이 생겨요.
// VF_LOCAL_DIR 이 있으면 로컬 JSON 파일에 저장 (테스트용)
import fs from 'node:fs/promises';
import path from 'node:path';

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
const LOCAL = process.env.VF_LOCAL_DIR;

export const kvReady = () => !!LOCAL || (!!URL_ && !!TOKEN);

// ── 로컬(테스트) 구현: 쓰는 명령만 ──
let mem = null;
const localFile = () => path.join(LOCAL, 'kono-kv.json');
async function loadLocal() {
    if (mem) return mem;
    try { mem = JSON.parse(await fs.readFile(localFile(), 'utf8')); } catch { mem = {}; }
    return mem;
}
async function saveLocal() { await fs.mkdir(LOCAL, { recursive: true }); await fs.writeFile(localFile(), JSON.stringify(mem)); }
function runLocal(db, [c, ...a]) {
    const C = String(c).toUpperCase();
    const k = a[0];
    const set = () => (db[k] = db[k] && db[k].t === 's' ? db[k] : { t: 's', v: [] });
    const zs = () => (db[k] = db[k] && db[k].t === 'z' ? db[k] : { t: 'z', v: {} });
    switch (C) {
    case 'GET': return db[k] && db[k].t === 'v' ? db[k].v : null;
    case 'SET': {
        if (a.includes('NX') && db[k]) return null;
        db[k] = { t: 'v', v: String(a[1]) }; return 'OK';
    }
    case 'DEL': { let n = 0; a.forEach(x => { if (db[x]) { delete db[x]; n++; } }); return n; }
    case 'MGET': return a.map(x => (db[x] && db[x].t === 'v' ? db[x].v : null));
    case 'SADD': { const s = set(); let n = 0; a.slice(1).forEach(m => { if (!s.v.includes(String(m))) { s.v.push(String(m)); n++; } }); return n; }
    case 'SREM': { if (!db[k]) return 0; const before = db[k].v.length; db[k].v = db[k].v.filter(m => !a.slice(1).map(String).includes(m)); return before - db[k].v.length; }
    case 'SMEMBERS': return db[k] ? [...db[k].v] : [];
    case 'SCARD': return db[k] ? db[k].v.length : 0;
    case 'ZADD': { const z = zs(); let n = 0; for (let i = 1; i < a.length; i += 2) { if (!(a[i + 1] in z.v)) n++; z.v[a[i + 1]] = Number(a[i]); } return n; }
    case 'ZINCRBY': { const z = zs(); z.v[a[2]] = (z.v[a[2]] || 0) + Number(a[1]); return String(z.v[a[2]]); }
    case 'ZREM': { if (!db[k]) return 0; let n = 0; a.slice(1).forEach(m => { if (m in db[k].v) { delete db[k].v[m]; n++; } }); return n; }
    case 'ZSCORE': return db[k] && a[1] in db[k].v ? String(db[k].v[a[1]]) : null;
    case 'ZRANGE': {
        if (!db[k]) return [];
        const items = Object.entries(db[k].v).sort((x, y) => x[1] - y[1] || (x[0] < y[0] ? -1 : 1));
        return a.includes('WITHSCORES') ? items.flatMap(([m, s]) => [m, String(s)]) : items.map(([m]) => m);
    }
    case 'LPUSH': { db[k] = db[k] && db[k].t === 'l' ? db[k] : { t: 'l', v: [] }; a.slice(1).forEach(m => db[k].v.unshift(String(m))); return db[k].v.length; }
    case 'LTRIM': { if (db[k]) { const s = +a[1], e = +a[2]; db[k].v = db[k].v.slice(s, e < 0 ? db[k].v.length + e + 1 : e + 1); } return 'OK'; }
    case 'LRANGE': { if (!db[k]) return []; const s = +a[1], e = +a[2]; return db[k].v.slice(s, e < 0 ? db[k].v.length + e + 1 : e + 1); }
    case 'INCR': { db[k] = { t: 'v', v: String(Number(db[k] ? db[k].v : 0) + 1) }; return Number(db[k].v); }
    case 'EXPIRE': return db[k] ? 1 : 0;
    default: throw new Error('local kv: ' + C);
    }
}

// 명령 하나: kv(['SET', 'k', 'v'])
export async function kv(cmd) {
    const [r] = await kvPipe([cmd]);
    return r;
}
// 여러 명령을 한 번에 (순서대로 실행)
export async function kvPipe(cmds) {
    if (!cmds.length) return [];
    if (LOCAL) {
        const db = await loadLocal();
        const out = cmds.map(c => runLocal(db, c.map(String)));
        await saveLocal();
        return out;
    }
    if (!kvReady()) throw Object.assign(new Error('kv not ready'), { code: 503 });
    const r = await fetch(URL_.replace(/\/$/, '') + '/pipeline', {
        method: 'POST',
        headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(cmds.map(c => c.map(String))),
    });
    if (!r.ok) throw new Error('kv http ' + r.status);
    const arr = await r.json();
    return arr.map(x => { if (x.error) throw new Error('kv: ' + x.error); return x.result; });
}
