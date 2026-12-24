// node --test tests/app-no-pay.mjs
// 보컬핏 앱에서 연 화면(?from=app → html.vf-from-app)에는 결제·이용권·가격 안내가 없고, 웹에서는 그대로 보임
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createContext, runInContext } from 'node:vm';

const client = await readFile(new URL('../practice.js', import.meta.url), 'utf8');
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

test('앱에서 연 화면: 홈·글쓰기·내 글에 결제 안내 없음', () => {
    const a = load(true, { id: 'g1', nick: 'n', name: '이름', type: 'guest' });
    assert.doesNotMatch(a.viewHome(), PAY);
    assert.doesNotMatch(a.viewWrite(), PAY);
    a.S.post = guestPost; a.S.role = 'author';
    assert.doesNotMatch(a.viewPost(), PAY);
});

test('웹에서는 비수강생 결제 안내가 그대로 보임', () => {
    const a = load(false, { id: 'g1', nick: 'n', name: '이름', type: 'guest' });
    assert.match(a.viewHome(), /네이버에서 이용권 결제하기/);
    assert.match(a.viewWrite(), /네이버 이용권 결제/);
    a.S.post = guestPost; a.S.role = 'author';
    assert.match(a.viewPost(), /결제 안내/);
});
