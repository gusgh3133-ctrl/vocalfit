// node --test tests/feedback-realname.mjs
// 개인 피드백: 실제 이름은 코치(관리자)와 글쓴이에게만 보이고, 목록에는 닉네임만 나옴
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

process.env.VF_LOCAL_DIR = await fs.mkdtemp(path.join(os.tmpdir(), 'rn-'));
process.env.VF_ADMIN_PASSWORD = 'admin-test-pw';
const handler = (await import('../api/practice.js')).default;
async function call(body) {
    const req = (async function* () { yield Buffer.from(JSON.stringify(body)); })();
    req.method = 'POST'; req.headers = {};
    const res = { setHeader() {}, end(s) { this.body = JSON.parse(s); } };
    await handler(req, res);
    return res.body;
}

test('실제 이름은 목록에서 숨기고 관리자·글쓴이에게만 보임', async () => {
    const { id } = await call({ action: 'create', nickname: '고음요정', realName: '가상 이름', password: 'pw1234', title: '고음', coach: 'kei' });
    const pub = await call({ action: 'list' });
    assert.equal(pub.posts[0].nickname, '고음요정');
    assert.ok(!JSON.stringify(pub).includes('가상 이름'));
    const adm = await call({ action: 'list', password: 'admin-test-pw' });
    assert.equal(adm.posts[0].realName, '가상 이름');
    const own = await call({ action: 'open', id, password: 'pw1234' });
    assert.equal(own.post.realName, '가상 이름');
});
