// node --test tests/kono.mjs
// 코노대결 API(로컬 저장소)와 화면 그리기. 네트워크·R2·Upstash 없이 돌아감.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createContext, runInContext } from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kono-'));
process.env.VF_LOCAL_DIR = dir;
process.env.VF_ADMIN_PASSWORD = 'admin-test-pw';
const api = await import('../api/kono.js');
const { sigv4Url } = await import('../api/_r2.js');
const handler = api.default;
// 코노대결은 수강생 회원 전용: 테스트용 수강생·비수강생 계정 토큰
const accountApi = (await import('../api/account.js')).default;
async function acct(body) {
    const req = (async function* () { yield Buffer.from(JSON.stringify(body)); })();
    req.method = 'POST'; req.headers = { 'x-forwarded-for': '9.9.9.1' };
    const res = { setHeader() {}, end(s) { this.body = JSON.parse(s); } };
    await accountApi(req, res);
    return res.body;
}
const consent = { password: 'secret12', agreeAge: true, agreePrivacy: true, agreeCopyright: true };
const STU = (await acct({ action: 'signup', ...consent, id: 'konostu', name: '수강', nick: '코노수강', type: 'student' })).token;
const GUEST = (await acct({ action: 'signup', ...consent, id: 'konoguest', name: '비수', nick: '코노비수', type: 'guest', purpose: 'hobby' })).token;
const here = path.dirname(fileURLToPath(import.meta.url));

const KST = 9 * 3600e3;
const at = (y, m, d, h = 12) => Date.UTC(y, m - 1, d, h) - KST;   // 한국 시간
const dev = n => n.repeat(32).slice(0, 32);
const A = dev('a'), B = dev('b'), C = dev('c'), D = dev('d'), E = dev('e');

async function call(body, ip = '1.2.3.4') {
    if (body.token === undefined) body = { ...body, token: STU };
    const req = (async function* () { yield Buffer.from(JSON.stringify(body)); })();
    req.method = 'POST'; req.headers = { 'x-forwarded-for': ip };
    const res = { statusCode: 0, headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(s) { this.body = JSON.parse(s); } };
    await handler(req, res);
    return { status: res.statusCode, ...res.body };
}
const base = { nickname: '고음요정', song: '좋은 날', password: 'pw1234', size: 20e6, type: 'video/mp4', duration: 60, agree: true };
async function enter(over = {}) {
    const c = await call({ action: 'create', device: A, ...base, ...over });
    if (c.status !== 200) return c;
    const e = JSON.parse(JSON.parse(await fs.readFile(path.join(dir, 'kono-kv.json'), 'utf8'))[`kono:entry:${c.id}`].v);
    await fs.mkdir(path.join(dir, path.dirname(e.key)), { recursive: true });
    await fs.writeFile(path.join(dir, e.key), Buffer.alloc(10));
    const ok = await call({ action: 'confirm', id: c.id, password: over.password || base.password });
    assert.equal(ok.status, 200, JSON.stringify(ok));
    return { ...c, key: e.key };
}

test('SigV4 서명이 AWS 공식 예시와 같음', () => {
    const u = sigv4Url({ method: 'GET', host: 'examplebucket.s3.amazonaws.com', uri: '/test.txt', region: 'us-east-1',
        accessKey: 'AKIAIOSFODNN7EXAMPLE', secret: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY', expires: 86400, now: Date.UTC(2013, 4, 24) });
    assert.ok(u.endsWith('X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404'));
});

test('분기·달은 한국 시간 기준', () => {
    assert.equal(api.periodOf(Date.UTC(2026, 11, 31, 14, 59)).q, '2026Q4');
    assert.equal(api.periodOf(Date.UTC(2026, 11, 31, 15, 0)).q, '2027Q1');
    assert.equal(api.periodOf(Date.UTC(2026, 11, 31, 15, 0)).month, '202701');
    assert.equal(api.prevQuarter('2027Q1'), '2026Q4');
    const p = api.periodOf(at(2026, 5, 15));
    assert.equal(p.q, '2026Q2'); assert.equal(p.start, at(2026, 4, 1, 0)); assert.equal(p.end, at(2026, 7, 1, 0));
});

test('올리기 규칙: 길이·용량·형식·안내 체크', async () => {
    globalThis.__vfKonoNow = at(2026, 12, 5);
    assert.equal((await call({ action: 'create', device: A, ...base, duration: 250 })).status, 400);
    assert.equal((await call({ action: 'create', device: A, ...base, size: 501 * 1048576 })).status, 400);
    assert.equal((await call({ action: 'create', device: A, ...base, type: 'image/png' })).status, 400);
    assert.equal((await call({ action: 'create', device: A, ...base, agree: false })).status, 400);
    assert.equal((await call({ action: 'create', device: A, ...base, password: '12' })).status, 400);
});

test('업로드 확인 전에는 목록에 안 보이고, 확인 후 보임', async () => {
    globalThis.__vfKonoNow = at(2026, 12, 5);
    const c = await call({ action: 'create', device: A, ...base });
    assert.equal(c.status, 200); assert.ok(c.uploadUrl);
    let l = await call({ action: 'list', device: B });
    assert.equal(l.entries.length + l.top.length, 0);
    assert.equal((await call({ action: 'confirm', id: c.id, password: base.password })).status, 400);  // 파일 없음
    assert.equal((await call({ action: 'confirm', id: c.id, password: 'wrong' })).status, 403);
    await call({ action: 'delete', id: c.id, password: base.password });
    const e = await enter();
    l = await call({ action: 'list', device: B });
    assert.equal(l.entries.length, 1);
    assert.equal(l.entries[0].hearts, undefined, '1~3위 밖은 하트 수를 안 보냄');
    assert.equal(l.entries[0].nickname, '고음요정');
    const mineA = await call({ action: 'list', device: A });
    assert.equal(mineA.myMonthEntry, e.id);
    await call({ action: 'delete', id: e.id, password: base.password });
});

test('한 사람 한 달에 1개: 같은 기기·같은 닉네임은 막고, 다음 달엔 됨', async () => {
    globalThis.__vfKonoNow = at(2026, 11, 3);
    const first = await enter({ nickname: '박자왕' });
    assert.equal((await call({ action: 'create', device: A, ...base, nickname: '다른이름' })).status, 409);
    assert.equal((await call({ action: 'create', device: B, ...base, nickname: ' 박 자 왕 ' })).status, 409);
    // 막혔을 때 B 기기 자리를 잡아 두지 않음
    assert.equal((await call({ action: 'create', device: B, ...base, nickname: '새사람' })).status, 200);
    globalThis.__vfKonoNow = at(2026, 12, 1, 1);
    const next = await call({ action: 'create', device: A, ...base, nickname: '박자왕' });
    assert.equal(next.status, 200);
    // 지우면 이번 달 자리가 비어서 다시 올릴 수 있음
    await call({ action: 'delete', id: next.id, password: base.password });
    assert.equal((await call({ action: 'create', device: A, ...base, nickname: '박자왕' })).status, 200);
    void first;
});

test('하트: 기기당 1번(다시 누르면 취소), 내 영상은 못 누름, 1~3위만 순위 공개', async () => {
    await fs.rm(path.join(dir, 'kono-kv.json'), { force: true });
    globalThis.__vfKonoNow = at(2027, 2, 2);
    const devs = [A, B, C, D, E];
    const ids = [];
    for (let i = 0; i < 5; i++) {
        const c = await call({ action: 'create', device: devs[i], ...base, nickname: '참가' + i });
        const e = JSON.parse(JSON.parse(await fs.readFile(path.join(dir, 'kono-kv.json'), 'utf8'))[`kono:entry:${c.id}`].v);
        await fs.mkdir(path.join(dir, path.dirname(e.key)), { recursive: true });
        await fs.writeFile(path.join(dir, e.key), Buffer.alloc(10));
        await call({ action: 'confirm', id: c.id, password: base.password });
        ids.push(c.id);
        globalThis.__vfKonoNow += 1000;
    }
    assert.equal((await call({ action: 'heart', id: ids[0], device: A })).status, 400, '내 영상');
    const h = (i, d) => call({ action: 'heart', id: ids[i], device: d });
    assert.equal((await h(1, A)).on, true);
    assert.equal((await h(1, A)).on, false, '두 번째는 취소');
    await h(1, A); await h(1, C); await h(1, D);     // 1번 3개
    await h(2, A); await h(2, B);                     // 2번 2개
    await h(3, A); await h(0, B);                     // 3번·0번 1개 (0번이 먼저 올림)
    const l = await call({ action: 'list', device: A });
    assert.deepEqual(l.top.map(e => e.id), [ids[1], ids[2], ids[0]]);
    assert.deepEqual(l.top.map(e => e.hearts), [3, 2, 1]);
    assert.equal(l.top.length, 3);
    assert.deepEqual(l.entries.map(e => e.id), [ids[4], ids[3]], '나머지는 최신순');
    assert.ok(l.entries.every(e => e.hearts === undefined));
    assert.deepEqual(new Set(l.myHearts), new Set([ids[1], ids[2], ids[3]]));
    // 신고 3번이면 숨김 → 순위에서 빠짐, 관리자가 다시 보이면 하트 그대로
    for (const d of [B, C, D]) await call({ action: 'report', id: ids[1], device: d });
    let l2 = await call({ action: 'list', device: E });
    assert.ok(!l2.top.some(e => e.id === ids[1]) && !l2.entries.some(e => e.id === ids[1]));
    assert.equal((await call({ action: 'heart', id: ids[1], device: E })).status, 404);
    const adm = await call({ action: 'list', device: E, password: 'admin-test-pw' });
    assert.equal(adm.admin, true);
    const row = adm.adminAll.find(e => e.id === ids[1]);
    assert.equal(row.hidden, 'reported'); assert.equal(row.reports, 3);
    assert.equal((await call({ action: 'hide', id: ids[1], hidden: false, password: 'nope' })).status, 403);
    await call({ action: 'hide', id: ids[1], hidden: false, password: 'admin-test-pw' });
    l2 = await call({ action: 'list', device: E });
    assert.equal(l2.top[0].id, ids[1]); assert.equal(l2.top[0].hearts, 3);
    assert.equal(l2.adminAll, undefined, '일반 사용자는 전체 목록 없음');

    // 다음 분기: 지난 분기 하트 못 줌, 지난 분기 TOP 3 표시, 정리하면 1~3위만 남음
    globalThis.__vfKonoNow = at(2027, 4, 1, 9);
    const nq = await call({ action: 'list', device: E });
    assert.equal(nq.period.q, '2027Q2');
    assert.equal(nq.top.length, 0);
    assert.deepEqual(nq.prev.top.map(e => e.id), [ids[1], ids[2], ids[0]]);
    assert.equal((await call({ action: 'heart', id: ids[3], device: E })).status, 400);
    const cl = await call({ action: 'cleanup', password: 'admin-test-pw' });
    assert.equal(cl.removed, 2); assert.equal(cl.kept, 3);
    // 1년(4분기) 지나면 1~3위 영상도 지움
    globalThis.__vfKonoNow = at(2028, 1, 15, 9);
    const cl2 = await call({ action: 'cleanup', password: 'admin-test-pw' });
    assert.equal(cl2.expired, 3);
    for (const i of [0, 1, 2]) assert.equal((await call({ action: 'delete', id: ids[i], password: 'admin-test-pw' })).status, 404);
    globalThis.__vfKonoNow = at(2027, 4, 1, 9);
    for (const i of [3, 4]) assert.equal((await call({ action: 'delete', id: ids[i], password: 'admin-test-pw' })).status, 404);
});

test('한 곳에서 하트를 너무 많이 누르면 잠시 막음', async () => {
    await fs.rm(path.join(dir, 'kono-kv.json'), { force: true });
    globalThis.__vfKonoNow = at(2027, 5, 2);
    const e = await enter();
    let last;
    for (let i = 0; i < 121; i++) last = await call({ action: 'heart', id: e.id, device: (i.toString(16) + 'f'.repeat(32)).slice(0, 32) }, '9.9.9.9');
    assert.equal(last.status, 429);
});

test('저장소가 연결 안 되면 목록은 ready:false, 나머지는 준비 중', () => {
    const code = `
        const m = await import(${JSON.stringify(path.join(here, '../api/kono.js'))});
        const mk = b => { const r = (async function*(){ yield Buffer.from(JSON.stringify(b)); })(); r.method='POST'; r.headers={}; return r; };
        const out = [];
        for (const b of [{action:'list'}, {action:'create'}]) {
            const res = { setHeader(){}, end(s){ out.push([this.statusCode, JSON.parse(s)]); } };
            await m.default(mk(b), res);
        }
        console.log(JSON.stringify(out));`;
    const env = { ...process.env }; delete env.VF_LOCAL_DIR; delete env.KV_REST_API_URL; delete env.R2_BUCKET;
    const out = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', code], { env }).toString());
    assert.equal(out[0][0], 200); assert.equal(out[0][1].ready, false); assert.ok(out[0][1].period.q);
    assert.equal(out[1][0], 503);
});

// ── 화면 ──
async function renderClient(listReply, search = '') {
    const src = await fs.readFile(path.join(here, '../kono.js'), 'utf8');
    const sec = { innerHTML: '', addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; }, contains() { return true; } };
    const store = {};
    const ctx = createContext({
        window: {}, document: { getElementById: id => (id === 'kono-section' ? sec : null), createElement() { return {}; } },
        location: { search }, localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
        sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        crypto: { getRandomValues: a => a.fill(7) }, URL, Date, JSON, Math, Number, String, Set, Array, Object, Promise, setTimeout,
        fetch: async () => ({ ok: true, json: async () => listReply }),
    });
    runInContext(src, ctx);
    ctx.window.konoInit();
    await new Promise(r => setTimeout(r, 20));
    return sec.innerHTML;
}

test('화면: 저장소 연결 전엔 예시 화면, 올리기 버튼 잠김', async () => {
    const html = await renderClient({ ready: false, period: api.periodOf(Date.now()), limits: { maxBytes: 150 * 1048576, maxSec: 90 } });
    assert.match(html, /코노대결/);
    assert.match(html, /예시 화면/);
    assert.match(html, /1~3위만/);
    assert.match(html, /한 달에 영상 1개/);
    assert.match(html, /하트로만/);
    assert.match(html, /실력이 많이 향상한 사람은 <b>비포에프터 상<\/b>을 드립니다\./);
    assert.match(html, /1분 30초 · 150MB/);
    const html4 = await renderClient({ ready: false, period: api.periodOf(Date.now()), limits: { maxBytes: api.MAX_BYTES, maxSec: api.MAX_SEC } });
    assert.match(html4, /4분 · 500MB/);
    assert.match(html, /data-act="write" disabled/);
    assert.doesNotMatch(html, /댓글 쓰기|댓글 달기|<textarea/);
});

test('화면: TOP 3에 순위·하트 수, 나머지는 순위 없이', async () => {
    const v = (id, n, hearts) => ({ id, nickname: n, song: '노래' + id, url: 'https://x.example/' + id, type: 'video/mp4', createdAt: 1, ...(hearts != null ? { hearts } : {}) });
    const html = await renderClient({ ready: true, period: api.periodOf(Date.now()), limits: { maxBytes: 150 * 1048576, maxSec: 90 },
        top: [v('t1', '일등', 9), v('t2', '이등', 5), v('t3', '삼등', 2)], entries: [v('e1', '<b>나</b>')],
        myHearts: ['t2'], myMonthEntry: null, prev: { q: '2026Q3', top: [] }, admin: false });
    assert.match(html, /🥇<span>1위/); assert.match(html, /🥉<span>3위/);
    assert.match(html, /♥ 9/);
    assert.match(html, /data-id="t2" aria-pressed="true"/);
    assert.match(html, /&lt;b&gt;나&lt;\/b&gt;/, '이름은 이스케이프');
    assert.equal((html.match(/kn-count/g) || []).length, 3);
    assert.match(html, /data-act="write" >/);
    assert.match(html, /data-act="report"/);
});

test('웹 페이지에 코노대결 탭·메뉴·섹션·스크립트가 연결됨', async () => {
    const html = await fs.readFile(path.join(here, '../index.html'), 'utf8');
    assert.match(html, /data-screen="kono" onclick="switchTab\('kono'\)"/);
    assert.match(html, /mob-more-item" onclick="switchTab\('kono'\);closeMobMore\(\)"/);
    assert.match(html, /<section id="kono-section" class="section"><\/section>/);
    assert.match(html, /<script src="kono.js"><\/script>/);
    assert.match(html, /href="kono.css"/);
    assert.match(html, /tab === 'kono' && window.konoInit/);
    assert.match(html, /moreGroup = \[[^\]]*'kono'/);
});

test('수강생 전용: 비수강생·로그인 안 한 요청은 막고 관리자는 통과', async () => {
    for (const token of [GUEST, '']) {
        for (const action of ['list', 'create', 'heart']) {
            const r = await call({ action, token, device: A, id: 'abc' });
            assert.equal(r.status, 403); assert.equal(r.studentOnly, true);
        }
    }
    const adm = await call({ action: 'list', token: '', password: 'admin-test-pw', device: A });
    assert.notEqual(adm.status, 403);
});
