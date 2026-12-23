// node --test tests/account.mjs
// 학생 계정: 가입·로그인·신청서 자동 입력·계정으로 글 열기·코치 초기화·계정 삭제
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

process.env.VF_LOCAL_DIR = await fs.mkdtemp(path.join(os.tmpdir(), 'acct-'));
process.env.VF_ADMIN_PASSWORD = 'admin-test-pw';
const account = (await import('../api/account.js')).default;
const practice = (await import('../api/practice.js')).default;
async function hit(handler, body, ip = '1.1.1.1') {
    const req = (async function* () { yield Buffer.from(JSON.stringify(body)); })();
    req.method = 'POST'; req.headers = { 'x-forwarded-for': ip };
    const res = { statusCode: 200, setHeader() {}, end(s) { this.body = JSON.parse(s); } };
    await handler(req, res);
    return { status: res.statusCode, ...res.body };
}
const A = b => hit(account, b);
const P = b => hit(practice, b);
const base = { password: 'secret12', agreePrivacy: true, agreeCopyright: true };

let tokA, tokB, postId;
test('가입: 수강생 구분·동의·중복 확인', async () => {
    assert.equal((await A({ action: 'signup', ...base, id: 'mina', name: '김민아', nick: '고음요정' })).status, 400); // 구분 없음
    assert.equal((await A({ action: 'signup', ...base, agreeCopyright: false, id: 'mina', name: '김민아', nick: '고음요정', type: 'student' })).status, 400);
    assert.equal((await A({ action: 'signup', ...base, id: 'M!', name: '김민아', nick: '고음요정', type: 'student' })).status, 400);
    const r = await A({ action: 'signup', ...base, id: 'Mina', name: '김민아', nick: '고음요정', type: 'student' });
    assert.equal(r.status, 200); assert.equal(r.user.id, 'mina'); assert.equal(r.user.typeLabel, '보컬핏 수강생');
    tokA = r.token;
    assert.equal((await A({ action: 'signup', ...base, id: 'mina', name: 'x', nick: '다른닉', type: 'guest' })).status, 409);
    assert.equal((await A({ action: 'signup', ...base, id: 'other', name: 'x', nick: '고음 요정', type: 'guest' })).status, 409);
    // 닉네임 중복으로 실패한 아이디는 다시 쓸 수 있음
    const b = await A({ action: 'signup', ...base, id: 'other', name: '박비수', nick: '비수', type: 'guest' });
    assert.equal(b.status, 200); tokB = b.token;
});

test('로그인·me', async () => {
    assert.equal((await A({ action: 'login', id: 'mina', password: 'wrong' })).status, 403);
    const r = await A({ action: 'login', id: 'MINA', password: 'secret12' });
    assert.equal(r.status, 200); assert.equal(r.user.nick, '고음요정');
    const me = await A({ action: 'me', token: r.token });
    assert.equal(me.user.name, '김민아');
    assert.equal((await A({ action: 'me', token: 'x'.repeat(40) })).status, 401);
});

test('신청서: 계정 이름·닉네임 자동, 글 비밀번호 없이 계정으로 열기', async () => {
    const c = await P({ action: 'create', token: tokA, nickname: '가짜', realName: '가짜', title: '고음', coach: 'kei' });
    assert.equal(c.status, 200); postId = c.id;
    const adm = await P({ action: 'list', password: 'admin-test-pw' });
    const p = adm.posts.find(x => x.id === postId);
    assert.equal(p.nickname, '고음요정'); assert.equal(p.realName, '김민아'); assert.equal(p.memberType, '보컬핏 수강생');
    const mine = await P({ action: 'list', token: tokA });
    assert.equal(mine.posts.find(x => x.id === postId).mine, true);
    assert.ok(!JSON.stringify(mine).includes('김민아'));
    assert.equal((await P({ action: 'list', token: tokB })).posts.find(x => x.id === postId).mine, false);
    const o = await P({ action: 'open', id: postId, token: tokA });
    assert.equal(o.role, 'author'); assert.equal(o.post.realName, '김민아');
    assert.equal((await P({ action: 'open', id: postId, token: tokB })).status, 403);
    assert.equal((await P({ action: 'comment', id: postId, token: tokA, text: '질문' })).status, 200);
});

test('로그인 없이 쓰는 예전 방식(글 비밀번호)도 그대로', async () => {
    const c = await P({ action: 'create', nickname: '옛방식', realName: '이름', password: 'pw1234', title: 't', coach: 'ryueun' });
    assert.equal(c.status, 200);
    assert.equal((await P({ action: 'open', id: c.id, password: 'pw1234' })).role, 'author');
});

test('코치: 목록·비밀번호 초기화 → 예전 로그인 끊김, 임시 비밀번호로 들어와 바꾸기', async () => {
    assert.equal((await A({ action: 'adminList', adminPassword: 'nope' })).status, 403);
    const l = await A({ action: 'adminList', adminPassword: 'admin-test-pw' });
    assert.equal(l.users.length, 2); assert.ok(!JSON.stringify(l).includes('hash'));
    const r = await A({ action: 'adminReset', adminPassword: 'admin-test-pw', id: 'mina' });
    assert.match(r.tempPassword, /^[a-z2-9]{8}$/);
    assert.equal((await A({ action: 'me', token: tokA })).status, 401);
    const li = await A({ action: 'login', id: 'mina', password: r.tempPassword });
    assert.equal(li.mustChange, true);
    const ch = await A({ action: 'changePw', token: li.token, password: r.tempPassword, newPassword: 'newpass99' });
    assert.equal(ch.status, 200);
    assert.equal((await A({ action: 'me', token: ch.token })).mustChange, false);
    tokA = ch.token;
    // 계정으로 쓴 글은 비밀번호를 바꿔도 계속 열림
    assert.equal((await P({ action: 'open', id: postId, token: tokA })).role, 'author');
});

test('계정 지우기', async () => {
    assert.equal((await A({ action: 'deleteMe', token: tokB, password: 'wrong' })).status, 403);
    assert.equal((await A({ action: 'deleteMe', token: tokB, password: 'secret12' })).status, 200);
    assert.equal((await A({ action: 'login', id: 'other', password: 'secret12' })).status, 403);
    // 닉네임 다시 쓸 수 있음
    assert.equal((await A({ action: 'signup', ...base, id: 'other2', name: 'y', nick: '비수', type: 'guest' })).status, 200);
});

test('로그인 많이 틀리면 잠시 막힘', async () => {
    let last;
    for (let i = 0; i < 21; i++) last = await hit(account, { action: 'login', id: 'mina', password: 'x' }, '9.9.9.9');
    assert.equal(last.status, 429);
});
