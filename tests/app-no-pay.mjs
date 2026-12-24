// node --test tests/app-no-pay.mjs
// 비수강생 결제는 잠시 꺼 둠(PAY_ON=false): 웹·앱 모두 결제 안내 없음.
// 다시 켜면(PAY_ON=true) 웹에서만 보이고, 보컬핏 앱에서 연 화면(?from=app → html.vf-from-app)에는 여전히 없음
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createContext, runInContext } from 'node:vm';

const source = await readFile(new URL('../practice.js', import.meta.url), 'utf8');
let client = source;
const noop = () => {};
function load(fromApp, user) {
    const cls = new Set(fromApp ? ['vf-from-app'] : []);
    const window = Object.assign(new EventTarget(), { scrollY: 0, scrollTo: noop, vfPron: { SYLLABLES: [], CONS_NOTE: {}, CONS_GROUPS: [], VOWELS: [], ENDS: [], FEEL_SHORT: {}, FEELS: [] },
        vfAccount: { user: () => user || null, token: () => user ? 't' : '' } });
    const document = { documentElement: { classList: { contains: c => cls.has(c) } }, getElementById: () => null, querySelectorAll: () => [], querySelector: () => null };
    const store = { getItem: () => null, setItem: noop, removeItem: noop };
    const ctx = createContext({ window, document, Event, setTimeout: noop, confirm: () => false, sessionStorage: store, localStorage: store, fetch: async () => ({ ok: true, json: async () => ({}) }), SCALE_DATA: {} });
    runInContext(client.slice(0, client.lastIndexOf('})();')) + 'window.app = { S, viewHome, viewWrite, viewPost };})();', ctx);
    return window.app;
}
const PAY = /이용권|결제|가격|회당|map\.naver\.com/;
const guestPost = { id: 'g', title: 't', nickname: 'n', createdAt: 1, memberType: 'guest', realName: '이름', voices: [], plan: [], comments: [] };

const PAY_ON = /const PAY_ON = false;/;
test('결제를 꺼 둔 지금: 웹에서도 비수강생 결제 안내·코치 결제 대기 표시 없음', () => {
    assert.match(source, PAY_ON);
    const a = load(false, { id: 'g1', nick: 'n', name: '이름', type: 'guest' });
    assert.doesNotMatch(a.viewHome(), PAY);
    assert.doesNotMatch(a.viewWrite(), PAY);
    a.S.post = guestPost; a.S.role = 'author';
    assert.doesNotMatch(a.viewPost(), PAY);
});

test('결제를 다시 켜도 앱에서 연 화면: 홈·글쓰기·내 글에 결제 안내 없음', () => {
    client = source.replace(PAY_ON, 'const PAY_ON = true;');
    const a = load(true, { id: 'g1', nick: 'n', name: '이름', type: 'guest' });
    assert.doesNotMatch(a.viewHome(), PAY);
    assert.doesNotMatch(a.viewWrite(), PAY);
    a.S.post = guestPost; a.S.role = 'author';
    assert.doesNotMatch(a.viewPost(), PAY);
});

test('결제를 다시 켜면 웹에서는 비수강생 결제 안내가 보임', () => {
    client = source.replace(PAY_ON, 'const PAY_ON = true;');
    const a = load(false, { id: 'g1', nick: 'n', name: '이름', type: 'guest' });
    assert.match(a.viewHome(), /네이버에서 이용권 결제하기/);
    assert.match(a.viewWrite(), /네이버 이용권 결제/);
    a.S.post = guestPost; a.S.role = 'author';
    assert.match(a.viewPost(), /결제 안내/);
});

test('결제를 꺼 둔 동안: 비수강생 첫 신청은 무료 안내, 두 번째부터는 코치가 따로 연락', () => {
    client = source;
    const a = load(false, { id: 'g1', nick: 'n', name: '이름', type: 'guest', feedbackCount: 0 });
    assert.match(a.viewWrite(), /첫 피드백 1회가 무료/);
    const b = load(true, { id: 'g1', nick: 'n', name: '이름', type: 'guest', feedbackCount: 1 });
    assert.match(b.viewWrite(), /코치가 따로 연락드려요/);
    assert.doesNotMatch(b.viewWrite(), PAY);
    b.S.post = { ...guestPost, guestNo: 2 }; b.S.role = 'author';
    assert.match(b.viewPost(), /코치가 따로 연락드려요/);
    const s = load(false, { id: 's1', nick: 'n', name: '이름', type: 'student' });
    assert.doesNotMatch(s.viewWrite(), /무료|따로 연락/);
});
