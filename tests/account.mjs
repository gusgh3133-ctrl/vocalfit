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
const base = { password: 'secret12', agreeAge: true, agreePrivacy: true, agreeCopyright: true };

let tokA, tokB, postId;
test('가입: 수강생 구분·동의·중복 확인', async () => {
    assert.equal((await A({ action: 'signup', ...base, id: 'mina', name: '김민아', nick: '고음요정' })).status, 400); // 구분 없음
    assert.equal((await A({ action: 'signup', ...base, agreeCopyright: false, id: 'mina', name: '김민아', nick: '고음요정', type: 'student' })).status, 400);
    assert.equal((await A({ action: 'signup', ...base, agreeAge: false, id: 'mina', name: '김민아', nick: '고음요정', type: 'student' })).status, 400); // 만 14세 미만
    assert.equal((await A({ action: 'signup', ...base, id: 'M!', name: '김민아', nick: '고음요정', type: 'student' })).status, 400);
    const r = await A({ action: 'signup', ...base, id: 'Mina', name: '김민아', nick: '고음요정', type: 'student' });
    assert.equal(r.status, 200); assert.equal(r.user.id, 'mina'); assert.equal(r.user.typeLabel, '보컬핏 수강생');
    tokA = r.token;
    assert.equal((await A({ action: 'signup', ...base, id: 'mina', name: 'x', nick: '다른닉', type: 'guest', purpose: 'hobby' })).status, 409);
    assert.equal((await A({ action: 'signup', ...base, id: 'other', name: 'x', nick: '고음 요정', type: 'guest', purpose: 'hobby' })).status, 409);
    // 닉네임 중복으로 실패한 아이디는 다시 쓸 수 있음
    const b = await A({ action: 'signup', ...base, id: 'other', name: '박비수', nick: '비수', type: 'guest', purpose: 'hobby' });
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
    assert.equal(r.tempPassword, '1234');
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

test('계정 지우기: 학생 본인은 못 지우고 관리자만', async () => {
    assert.equal((await A({ action: 'deleteMe', token: tokB, password: 'secret12' })).status, 400);
    assert.equal((await A({ action: 'adminDelete', token: tokB, id: 'other' })).status, 403);
    // 지우는 계정으로 쓴 피드백 글은 함께 지워지고, 다른 사람 글은 남음
    const bp = await P({ action: 'create', token: tokB, title: '비수 글', coach: 'kei' });
    assert.equal(bp.status, 200);
    const del = await A({ action: 'adminDelete', adminPassword: 'admin-test-pw', id: 'other' });
    assert.equal(del.status, 200); assert.equal(del.posts, 1);
    const left = (await P({ action: 'list', password: 'admin-test-pw' })).posts.map(x => x.id);
    assert.ok(!left.includes(bp.id)); assert.ok(left.includes(postId));
    assert.equal((await A({ action: 'login', id: 'other', password: 'secret12' })).status, 403);
    // 닉네임 다시 쓸 수 있음
    assert.equal((await A({ action: 'signup', ...base, id: 'other2', name: 'y', nick: '비수', type: 'guest', purpose: 'hobby' })).status, 200);
});

test('로그인 많이 틀리면 잠시 막힘', async () => {
    let last;
    for (let i = 0; i < 21; i++) last = await hit(account, { action: 'login', id: 'mina', password: 'x' }, '9.9.9.9');
    assert.equal(last.status, 429);
});

test('관리자로 지정한 계정(VF_ADMIN_IDS)은 관리자 비밀번호 없이 관리', async () => {
    const r = await A({ action: 'signup', ...base, id: 'coachkei', name: '케이', nick: '케이코치', type: 'student' });
    assert.equal(r.user.isAdmin, false);
    assert.equal((await A({ action: 'adminList', token: r.token })).status, 403);
    process.env.VF_ADMIN_IDS = 'coachkei, Ryueun';
    try {
        const me = await A({ action: 'me', token: r.token });
        assert.equal(me.user.isAdmin, true);
        const l = await A({ action: 'adminList', token: r.token });
        assert.ok(l.users.some(u => u.id === 'mina' && u.typeLabel === '보컬핏 수강생' && u.name === '김민아'));
        assert.ok(l.users.find(u => u.id === 'coachkei').isAdmin);
        assert.equal((await P({ action: 'admin', password: '@account', token: r.token })).ok, true);
        const lp = await P({ action: 'list', password: '@account', token: r.token });
        assert.equal(lp.admin, true); assert.equal(lp.posts.find(x => x.id === postId).realName, '김민아');
        assert.equal((await P({ action: 'open', id: postId, password: '@account', token: r.token })).role, 'admin');
        // 일반 학생 토큰은 관리자 아님
        assert.equal((await P({ action: 'admin', password: '@account', token: tokA })).status, 403);
        assert.equal((await A({ action: 'adminList', token: tokA })).status, 403);
        const routines = (await import('../api/routines.js')).default;
        assert.notEqual((await hit(routines, { action: 'save', password: '@account', token: tokA, config: {} })).status, 200);
    } finally { delete process.env.VF_ADMIN_IDS; }
});

test('매니저 지정·해제: 관리자가 계정을 매니저로 → 그 계정은 관리자', async () => {
    const st = await A({ action: 'signup', ...base, id: 'ryueun', name: '류은', nick: '류은코치', type: 'student' });
    assert.equal((await A({ action: 'adminSetManager', token: tokA, id: 'ryueun', manager: true })).status, 403);
    const set = await A({ action: 'adminSetManager', adminPassword: 'admin-test-pw', id: 'ryueun', manager: true });
    assert.equal(set.user.isAdmin, true);
    assert.equal((await A({ action: 'me', token: st.token })).user.isAdmin, true);
    assert.equal((await P({ action: 'list', password: '@account', token: st.token })).admin, true);
    // 매니저가 다른 계정을 매니저로 지정할 수 있음
    assert.equal((await A({ action: 'adminSetManager', token: st.token, id: 'mina', manager: true })).status, 200);
    assert.equal((await A({ action: 'adminSetManager', token: st.token, id: 'mina', manager: false })).user.isAdmin, false);
    // 대표 관리자(환경변수)는 해제·삭제 불가
    process.env.VF_ADMIN_IDS = 'coachkei';
    try {
        assert.equal((await A({ action: 'adminSetManager', token: st.token, id: 'coachkei', manager: false })).status, 400);
        assert.equal((await A({ action: 'adminDelete', token: st.token, id: 'coachkei' })).status, 400);
    } finally { delete process.env.VF_ADMIN_IDS; }
    await A({ action: 'adminSetManager', adminPassword: 'admin-test-pw', id: 'ryueun', manager: false });
    assert.equal((await A({ action: 'me', token: st.token })).user.isAdmin, false);
    assert.equal((await P({ action: 'list', password: '@account', token: st.token })).admin, false);
});

test('앱 캡처 기록: 로그인한 계정만 남고 관리자만 봄, 앱 출처 CORS', async () => {
    assert.equal((await A({ action: 'captureLog', screen: 'routine' })).status, 401);
    assert.equal((await A({ action: 'captureLog', token: tokA, screen: 'routine', platform: 'ios' })).status, 200);
    assert.equal((await A({ action: 'adminCaptures', token: tokA })).status, 403);
    const c = await A({ action: 'adminCaptures', adminPassword: 'admin-test-pw' });
    assert.equal(c.captures[0].id, 'mina'); assert.equal(c.captures[0].screen, 'routine');
    const req = (async function* () {})(); req.method = 'OPTIONS'; req.headers = { origin: 'capacitor://localhost' };
    const h = {}; const res = { setHeader(k, v) { h[k] = v; }, end() {} };
    await account(req, res);
    assert.equal(res.statusCode, 204); assert.equal(h['Access-Control-Allow-Origin'], 'capacitor://localhost');
});

test('비수강생 결제 확인: 코치만 표시, 목록에 결제 대기/확인', async () => {
    const g = await A({ action: 'signup', ...base, id: 'guest1', name: '비수강', nick: '게스트', type: 'guest', purpose: 'hobby' });
    const c = await P({ action: 'create', token: g.token, title: '고음', coach: 'kei' });
    let l = await P({ action: 'list', password: 'admin-test-pw' });
    assert.equal(l.posts.find(x => x.id === c.id).payment, 'wait');
    assert.equal(l.posts.find(x => x.id === postId).payment, undefined);   // 수강생 글은 표시 없음
    assert.equal((await P({ action: 'list', token: g.token })).posts.find(x => x.id === c.id).payment, undefined);
    assert.equal((await P({ action: 'setPaid', id: c.id, token: g.token, paid: true })).status, 403);
    const s = await P({ action: 'setPaid', id: c.id, password: 'admin-test-pw', paid: true });
    assert.ok(s.post.paidAt);
    l = await P({ action: 'list', password: 'admin-test-pw' });
    assert.equal(l.posts.find(x => x.id === c.id).payment, 'paid');
    assert.ok((await P({ action: 'open', id: c.id, token: g.token })).post.paidAt);
    await P({ action: 'setPaid', id: c.id, password: 'admin-test-pw', paid: false });
    assert.equal((await P({ action: 'list', password: 'admin-test-pw' })).posts.find(x => x.id === c.id).payment, 'wait');
});

test('비수강생은 취미/음성 관련 직업을 골라야 가입, 관리자 목록에 보임', async () => {
    assert.equal((await A({ action: 'signup', ...base, id: 'hobby1', name: 'h', nick: '취미러', type: 'guest' })).status, 400);
    const r = await A({ action: 'signup', ...base, id: 'hobby1', name: 'h', nick: '취미러', type: 'guest', purpose: 'pro' });
    assert.equal(r.user.typeLabel, '비수강생 · 음성 관련 직업');
    const s = await A({ action: 'signup', ...base, id: 'stu2', name: 's', nick: '수강2', type: 'student', purpose: 'pro' });
    assert.equal(s.user.typeLabel, '보컬핏 수강생');
    const l = await A({ action: 'adminList', adminPassword: 'admin-test-pw' });
    assert.equal(l.users.find(u => u.id === 'hobby1').typeLabel, '비수강생 · 음성 관련 직업');
});

test('탈퇴 요청: 본인이 요청·취소, 코치 목록에 표시, 코치가 지우면 앱이 삭제 완료를 알 수 있음', async () => {
    const r = await hit(account, { action: 'signup', ...base, id: 'leaver', name: '떠남', nick: '떠나요', type: 'guest', purpose: 'hobby' }, '2.2.2.2');   // 가입 횟수 제한 피해 다른 IP
    assert.equal((await A({ action: 'deleteRequest' })).status, 401);
    const q = await A({ action: 'deleteRequest', token: r.token });
    assert.equal(q.status, 200); assert.ok(q.user.deleteRequestedAt); assert.equal(q.days, 7);
    const first = q.user.deleteRequestedAt;
    assert.equal((await A({ action: 'deleteRequest', token: r.token })).user.deleteRequestedAt, first);   // 두 번 눌러도 처음 시각
    assert.equal((await A({ action: 'me', token: r.token })).user.deleteRequestedAt, first);
    assert.equal((await A({ action: 'adminList', adminPassword: 'admin-test-pw' })).users.find(u => u.id === 'leaver').deleteRequestedAt, first);
    assert.equal((await A({ action: 'deleteRequest', token: r.token, cancel: true })).user.deleteRequestedAt, undefined);
    await A({ action: 'deleteRequest', token: r.token });
    // 비밀번호 초기화로 끊긴 로그인은 '삭제'가 아님
    const other = await hit(account, { action: 'signup', ...base, id: 'stayer', name: '남음', nick: '남아요', type: 'student' }, '2.2.2.2');
    await A({ action: 'adminReset', adminPassword: 'admin-test-pw', id: 'stayer' });
    const m1 = await A({ action: 'me', token: other.token });
    assert.equal(m1.status, 401); assert.equal(m1.deleted, undefined);
    assert.equal((await A({ action: 'adminDelete', adminPassword: 'admin-test-pw', id: 'leaver' })).status, 200);
    const m2 = await A({ action: 'me', token: r.token });
    assert.equal(m2.status, 401); assert.equal(m2.deleted, true);
    assert.equal((await A({ action: 'me', token: 'y'.repeat(40) })).deleted, undefined);
});

const guestNoOf = async id => (await P({ action: 'list', password: 'admin-test-pw' })).posts.find(x => x.id === id).guestNo;
test('비수강생: 첫 신청은 1회차(무료), 그다음부터 2회차 이상, 글을 지워도 횟수는 줄지 않음, 코치만 봄', async () => {
    const g = await hit(account, { action: 'signup', ...base, id: 'freeone', name: '무료', nick: '첫무료', type: 'guest', purpose: 'hobby' }, '3.3.3.3');
    assert.equal(g.user.feedbackCount, undefined);   // 학생에게는 안 보냄
    const c1 = await P({ action: 'create', token: g.token, title: '1', coach: 'kei' });
    assert.equal(c1.guestNo, undefined);
    assert.equal(await guestNoOf(c1.id), 1);
    assert.equal((await P({ action: 'delete', id: c1.id, token: g.token })).status, 200);
    const c2 = await P({ action: 'create', token: g.token, title: '2', coach: 'kei' });
    assert.equal(await guestNoOf(c2.id), 2);
    assert.equal((await P({ action: 'open', id: c2.id, password: 'admin-test-pw' })).post.guestNo, 2);
    assert.equal((await P({ action: 'list', token: g.token })).posts.find(x => x.id === c2.id).guestNo, undefined);   // 목록 표시는 코치만
    assert.equal((await P({ action: 'open', id: c2.id, token: g.token })).post.guestNo, undefined);
    // 수강생은 세지 않음
    assert.equal(await guestNoOf((await P({ action: 'create', token: tokA, title: 's', coach: 'kei' })).id), undefined);
});

test('휴대폰 번호는 선택: 동의해야 저장, 본인과 코치만 봄', async () => {
    const base2 = { action: 'signup', ...base, name: '폰', type: 'guest', purpose: 'hobby' };
    assert.equal((await hit(account, { ...base2, id: 'phone1', nick: '폰1', phone: '010-1234-5678' }, '4.4.4.4')).status, 400);   // 동의 없음
    assert.equal((await hit(account, { ...base2, id: 'phone1', nick: '폰1', phone: '12345', agreePhone: true }, '4.4.4.4')).status, 400);
    const r = await hit(account, { ...base2, id: 'phone1', nick: '폰1', phone: '010-1234-5678', agreePhone: true }, '4.4.4.4');
    assert.equal(r.status, 200); assert.equal(r.user.phone, '01012345678');
    const n = await hit(account, { ...base2, id: 'phone2', nick: '폰2' }, '4.4.4.4');
    assert.equal(n.status, 200); assert.equal(n.user.phone, undefined);
    const l = await A({ action: 'adminList', adminPassword: 'admin-test-pw' });
    assert.equal(l.users.find(u => u.id === 'phone1').phone, '01012345678');
    // 다른 학생이 볼 수 있는 곳(피드백 목록)에는 없음
    assert.ok(!JSON.stringify(await P({ action: 'list', token: n.token })).includes('01012345678'));
});
