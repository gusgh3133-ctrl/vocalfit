// R2 계정 ID 칸에 흔히 들어가는 잘못된 모양도 올바른 주소로
import test from 'node:test';
import assert from 'node:assert/strict';
import { r2AccountId } from '../api/_r2.js';

const id = '0123456789abcdef0123456789abcdef';
test('account id cleanup', () => {
    for (const v of [id, ` ${id}\n`, id.toUpperCase(), `https://${id}.r2.cloudflarestorage.com`, `https://${id}.r2.cloudflarestorage.com/vocalfit-kono`, `${id}.r2.cloudflarestorage.com`, `${id}.eu.r2.cloudflarestorage.com`])
        assert.equal(r2AccountId(v), id, JSON.stringify(v));
});
