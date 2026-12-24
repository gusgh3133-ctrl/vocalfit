// node --test tests/lesson.mjs
// 레슨 과제: 코치가 학생 계정에 적고, 학생은 자기 것만 봐요
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

process.env.VF_LOCAL_DIR = await fs.mkdtemp(path.join(os.tmpdir(), 'lesson-'));
process.env.VF_ADMIN_PASSWORD = 'admin-test-pw';
process.env.VF_ADMIN_IDS = 'keicoach';
const account = (await import('../api/account.js')).default;
async function hit(body, ip = '2.2.2.2') {
    const req = (async function* () { yield Buffer.from(JSON.stringify(body)); })();
    req.method = 'POST'; req.headers = { 'x-forwarded-for': ip };
    const res = { statusCode: 200, setHeader() {}, end(s) { this.body = JSON.parse(s); } };
    await account(req, res);
    return { status: res.statusCode, ...res.body };
}
const base = { password: 'secret12', agreeAge: true, agreePrivacy: true, agreeCopyright: true };

test('코치가 적은 과제는 그 학생만 보고, 다른 학생·비로그인은 못 봐요', async () => {
    const a = await hit({ action: 'signup', ...base, id: 'stua', name: '김에이', nick: '에이', type: 'student' });
    const b = await hit({ action: 'signup', ...base, id: 'stub', name: '박비', nick: '비비', type: 'student' });
    const k = await hit({ action: 'signup', ...base, id: 'keicoach', name: '케이', nick: '케이코치', type: 'student' });
    assert.equal(a.status, 200); assert.equal(b.status, 200); assert.equal(k.status, 200);

    // 학생 토큰으로는 코치 기능 안 됨
    assert.equal((await hit({ action: 'adminLessonSave', token: a.token, id: 'stub', text: '몰래' })).status, 403);
    assert.equal((await hit({ action: 'adminLessonList', token: a.token, id: 'stub' })).status, 403);
    // 내용 없으면 안 됨
    assert.equal((await hit({ action: 'adminLessonSave', token: k.token, id: 'stua', text: '  ' })).status, 400);

    // 관리자 계정 토큰 / 관리자 비밀번호 둘 다 됨
    let r = await hit({ action: 'adminLessonSave', token: k.token, id: 'stua', date: '2026-12-20', text: '워밍업 2 느리게 매일' });
    assert.equal(r.status, 200); assert.equal(r.lessons.length, 1);
    r = await hit({ action: 'adminLessonSave', adminPassword: 'admin-test-pw', id: 'STUA', date: '2026-12-24', text: '고음에서 턱 힘 빼기\n립트릴 3분' });
    assert.equal(r.lessons.length, 2); assert.equal(r.lessons[0].date, '2026-12-24');   // 최신 날짜가 위
    const lid = r.lessons[1].lid;

    // 고치기
    r = await hit({ action: 'adminLessonSave', token: k.token, id: 'stua', lid, date: '2026-12-21', text: '워밍업 2 느리게 매일 (BPM 60)' });
    assert.equal(r.lessons.find(x => x.lid === lid).text, '워밍업 2 느리게 매일 (BPM 60)');
    assert.equal(r.lessons.length, 2);
    // 날짜가 잘못되면 오늘 날짜
    r = await hit({ action: 'adminLessonSave', token: k.token, id: 'stub', date: '어제', text: '비비 과제' });
    assert.match(r.lessons[0].date, /^\d{4}-\d{2}-\d{2}$/);

    // 학생은 자기 과제만
    const la = await hit({ action: 'lessonList', token: a.token });
    assert.equal(la.lessons.length, 2);
    assert.ok(!JSON.stringify(la).includes('비비 과제'));
    const lb = await hit({ action: 'lessonList', token: b.token });
    assert.deepEqual(lb.lessons.map(x => x.text), ['비비 과제']);
    // 다른 학생 아이디를 붙여도 자기 것만
    const trick = await hit({ action: 'lessonList', token: b.token, id: 'stua' });
    assert.deepEqual(trick.lessons.map(x => x.text), ['비비 과제']);
    assert.equal((await hit({ action: 'lessonList' })).status, 401);
    assert.equal((await hit({ action: 'lessonList', token: 'x'.repeat(40) })).status, 401);

    // 지우기
    r = await hit({ action: 'adminLessonDelete', token: k.token, id: 'stua', lid });
    assert.equal(r.lessons.length, 1);
    assert.equal((await hit({ action: 'lessonList', token: a.token })).lessons.length, 1);

    // 계정을 지우면 과제도 지워지고, 같은 아이디로 다시 가입해도 안 보임
    assert.equal((await hit({ action: 'adminDelete', token: k.token, id: 'stua' })).status, 200);
    const again = await hit({ action: 'signup', ...base, id: 'stua', name: '새사람', nick: '새닉', type: 'guest', purpose: 'hobby' });
    assert.equal((await hit({ action: 'lessonList', token: again.token })).lessons.length, 0);
});
