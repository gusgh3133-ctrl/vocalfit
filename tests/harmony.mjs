import { readFileSync } from 'node:fs';
// 화음 연습: 키 안의 음으로 화음을 만드는지, 음역이 맞는지, 화면 연결이 되어 있는지 확인한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createContext, runInContext } from 'node:vm';

const read = f => readFile(new URL('../' + f, import.meta.url), 'utf8');
const [js, html, plus] = await Promise.all(['harmony.js', 'index.html', 'vf-plus.js'].map(read));
const box = { module: { exports: {} } };
runInContext(js, createContext(box));
const H = box.module.exports;
const pc = m => ((m % 12) + 12) % 12;

test('화음 음은 고른 키의 장조 음계 안에 있다', () => {
    for (let key = 0; key < 12; key++) {
        const scale = new Set(H.MAJOR.map(x => (x + key) % 12));
        for (const st of H.STAGES) for (const pt of H.PATTERNS) for (const v of ['male', 'female']) {
            const r = H.build(key, st.id, pt.id, v);
            assert.equal(r.melody.length, pt.notes.length);
            assert.equal(r.harmony.length, pt.notes.length);
            r.harmony.forEach(n => assert.ok(scale.has(pc(n.midi)), `${key} ${st.id} ${pt.id}`));
            r.melody.forEach(n => assert.ok(scale.has(pc(n.midi))));
        }
    }
});

test('3도 위는 반음 수가 아니라 음계 두 계단 위다 (C장조 도→미, 레→파)', () => {
    const r = H.build(0, '3up', 'scale', 'male');
    const gaps = r.melody.map((n, i) => r.harmony[i].midi - n.midi);
    assert.deepEqual([...new Set(gaps)].sort(), [3, 4]);
    assert.equal(H.noteKo(r.melody[1].midi), '레');
    assert.equal(H.noteKo(r.harmony[1].midi), '파');
});

test('단계별 음정 간격', () => {
    const gap = id => { const r = H.build(0, id, 'long', 'female'); return r.harmony.map((n, i) => n.midi - r.melody[i].midi); };
    gap('3down').forEach(g => assert.ok(g === -3 || g === -4));
    gap('6down').forEach(g => assert.ok(g === -8 || g === -9));
    gap('5up').forEach(g => assert.ok(g === 7 || g === 6));
    assert.deepEqual([...new Set(gap('oct'))], [12]);       // 여성: 피아노가 옥타브 아래
    const m = H.build(0, 'oct', 'long', 'male');
    assert.deepEqual([...new Set(m.harmony.map((n, i) => n.midi - m.melody[i].midi))], [-12]);
});

test('내가 부를 줄은 음역 안에 들어온다', () => {
    for (let key = 0; key < 12; key++) for (const st of H.STAGES) for (const pt of H.PATTERNS) {
        const male = H.build(key, st.id, pt.id, 'male').harmony.map(n => n.midi);
        const female = H.build(key, st.id, pt.id, 'female').harmony.map(n => n.midi);
        assert.ok(Math.min(...male) >= 45 && Math.max(...male) <= 67, `male ${key} ${st.id} ${pt.id} ${male}`);   // A2~G4
        assert.ok(Math.min(...female) >= 53 && Math.max(...female) <= 77, `female ${key} ${st.id} ${pt.id} ${female}`); // F3~F5
    }
});

test('화면 연결: 탭, 전체 메뉴, 화면 나갈 때 멈춤, 음정 판정 없음', () => {
    // 화면 이동은 앱과 같은 아래 탭(app/src/app.js)이 맡아요: 연습 › 화음 연습
    const app = readFileSync(new URL('../app/src/app.js', import.meta.url), 'utf8');
    assert.match(app, /harmony:\s+\{ tab: 'practice'/);
    assert.match(app, /\['harmony', '화음 연습'\]/);
    assert.match(app, /screen === 'harmony' && window\.harmonyInit/);
    assert.match(app, /prevScreen === 'harmony' && screen !== 'harmony' && window\.harmonyStop/);
    assert.match(html, /<section id="harmony-section" class="section"><\/section>/);
    assert.match(html, /src="harmony\.js"/);
    assert.match(html, /href="harmony\.css"/);
    assert.match(plus, /harmony: \{ title: '화음 연습 쓰는 법'/);
    // 음정 판정·저장·전송 없음
    assert.doesNotMatch(js, /vfGetMic|startMic|fetch\(|analyser|getPitch|autoCorrelate/);
});
