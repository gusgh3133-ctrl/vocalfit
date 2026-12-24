// 앱(아이폰·안드로이드) 출처에서만 서버 API 허용 헤더가 붙는지
import test from 'node:test';
import assert from 'node:assert/strict';
import { appCors } from '../api/_store.js';

const res = () => { const h = {}; return { h, statusCode: 200, setHeader: (k, v) => { h[k] = v; }, end() { this.ended = true; } }; };

test('app origins get CORS headers, preflight answered', () => {
    for (const origin of ['capacitor://localhost', 'https://localhost']) {
        const r = res();
        assert.equal(appCors({ method: 'OPTIONS', headers: { origin } }, r), true);
        assert.equal(r.statusCode, 204);
        assert.equal(r.h['Access-Control-Allow-Origin'], origin);
        const p = res();
        assert.equal(appCors({ method: 'POST', headers: { origin } }, p), false);
        assert.equal(p.h['Access-Control-Allow-Origin'], origin);
    }
});
test('other origins get nothing', () => {
    const r = res();
    assert.equal(appCors({ method: 'POST', headers: { origin: 'https://evil.example' } }, r), false);
    assert.equal(r.h['Access-Control-Allow-Origin'], undefined);
    assert.equal(appCors({ method: 'POST', headers: {} }, res()), false);
});
