// Run with node --test tests/routine-keys.mjs. No external packages or live services.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createContext, runInContext } from 'node:vm';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
function section(start, stop) {
    const a = html.indexOf(start), b = html.indexOf(stop, a);
    assert.ok(a >= 0 && b > a, 'Missing routine definitions: ' + start);
    return html.slice(a, b);
}
// Load the real scales, picker, key builders, playback loop and transitions only.
const source = section('const NOTE_EN ', 'let scaleType =') +
    section('const WARMUP_STEPS =', 'const PRACTICE_NOTES =');
const routines = { wu: 'WARMUP_STEPS', wu2: 'WARMUP2_STEPS', hv: 'HEAVY_STEPS', lv: 'LIGHT_STEPS' };
const noop = () => {};

function fixture(id, scale = '1.5oct', start = null, voice = 'male') {
    const elements = new Map(), timers = new Set(), roots = [], tones = [];
    function element(key) {
        if (!elements.has(key)) elements.set(key, {
            style: {}, classList: { add: noop, remove: noop, toggle: noop },
            setAttribute: noop, scrollIntoView: noop,
        });
        return elements.get(key);
    }
    const context = createContext({
        document: { getElementById: element, querySelectorAll: () => [] },
        setTimeout(fn) { timers.add(fn); return fn; },
        clearTimeout(fn) { timers.delete(fn); },
        midiToTone: n => n, releaseWakeLock: noop,
        piano: { triggerAttackRelease: n => tones.push(n), releaseAll: noop },
        scale, start, voice,
        record(keys, seq, key, note) {
            if (note === 0) roots.push(keys[seq[key]].midi);
        },
    });
    const run = code => runInContext(code, context);
    run(source);
    run(`
        routineGuide = () => {};
        routineVisUpdate = (_, sc, ...args) => record(...args);
        ${routines[id]}.splice(0, ${routines[id]}.length, {
            scaleType: scale, start: { [voice]: start }, name: 'Test', syllable: 'Woo'
        });
        ${id}SetVoice(voice);
    `);
    function tick() {
        const fn = timers.values().next().value;
        assert.ok(fn, 'Expected a timer');
        timers.delete(fn);
        fn();
    }
    return {
        run, roots, tones, tick, element,
        keys: () => Array.from(context[id + 'BuildKeysFromRange'](scale), k => k.midi),
        select(mode, midi) {
            run(`${id}RangeMode = '${mode}'`);
            context[id + 'SelectNote'](midi);
        },
        play() { run(`${id}StepIdx = 0; ${id}Active = true; ${id}RunStep();`); },
        finish() {
            let budget = 5000;
            while (timers.size && --budget) tick();
            assert.ok(budget, 'Playback did not terminate');
        },
    };
}

test('Warmup 1: G3 coach start and student upper key E3 play only in E3', () => {
    const f = fixture('wu', '1.5oct', 55);
    f.select('high', 52);
    assert.match(f.element('wu-range-display').textContent, /E3/);
    const keys = f.keys();
    f.play(); f.finish();
    assert.deepEqual(f.roots, [52]);
    assert.deepEqual(f.tones, [52,56,59,64,68,71,69,66,63,59,57,54,52]);
    assert.deepEqual(keys, [52]);
});

test('Heavy descending: coach E3 and student lower key G3 play only in G3', () => {
    const f = fixture('hv', 'desc', 52);
    f.select('low', 55);
    f.play(); f.finish();
    assert.deepEqual(f.roots, [55]);
    assert.deepEqual(f.tones, [55,50,47,43]);
});

test('The heavy descending range hint uses the same bounds as playback', () => {
    const f = fixture('hv', 'desc', 52);
    f.select('low', 53);
    f.play();
    assert.deepEqual(f.keys(), [53]);
    assert.match(f.element('hv-range-hint').textContent, /F3 ~ F3$/);
    f.finish();
});

test('Light voice shows the arpeggio range for an arpeggio step', () => {
    const f = fixture('lv', '1358');
    f.select('high', 62);
    f.select('low', 50);
    f.run("lvSetVoice('male')");
    assert.equal(f.keys().at(-1), 60);
    assert.match(f.element('lv-range-hint').textContent, /C3 ~ C4$/);
});

for (const id of Object.keys(routines)) {
    test(id + ': the next step refreshes the displayed keys without another edit', () => {
        const f = fixture(id, '5tone', 55);
        f.select('high', 52);
        f.run(routines[id] + ".push({scaleType: '5tone', start: {male: 50}})");
        f.play();
        assert.match(f.element(id + '-range-hint').textContent, /E3 ~ E3/);
        for (let i = 0; i < 10; ++i) f.tick();
        assert.deepEqual(f.keys(), [50,51,52]);
        assert.match(f.element(id + '-range-hint').textContent, /D3 ~ E3/);
        f.finish();
        assert.deepEqual(f.roots, [52,50,51,52,51,50]);
    });
    test(id + ': a single bound beyond the preset never falls back to C3', () => {
        const upper = fixture(id), lower = fixture(id);
        upper.select('high', 47);
        lower.select('low', 62);
        assert.deepEqual(upper.keys(), [47]);
        assert.deepEqual(lower.keys(), [62]);
    });
    test(id + ': preserves defaults, transposition, valid bounds and invalid selection warnings', () => {
        const f = fixture(id, '1358s', 55);
        assert.deepEqual(f.keys(), Array.from({length: 13}, (_, i) => 55+i));
        f.select('high', 57);
        assert.deepEqual(f.keys(), [55,56,57]);
        f.select('low', 56);
        f.select('high', 56);
        assert.equal(f.element(id + '-range-warn').style.display, 'block');
        assert.deepEqual(f.keys(), [56,57]);
        f.play(); f.finish();
        assert.deepEqual(f.roots, [56,57,56]);
        assert.deepEqual(fixture(id, '5tone', null, 'female').keys(), [53,54,55,56,57,58,59,60]);
    });
    test(id + ': shortening the range while switching keys cancels stale chords', () => {
        const f = fixture(id, '1358', 51);
        f.play();
        for (let i = 0; i < 7; ++i) f.tick(); // first arpeggio ended, second chord pending
        assert.deepEqual(f.tones.slice(-3), [51,55,58]);
        f.tones.length = 0;
        f.roots.length = 0;
        f.select('high', 51);
        f.finish();
        assert.deepEqual(f.roots, [51]);
        assert.deepEqual(f.tones, [51,55,58,63,58,55,51]);
    });
    test(id + ': changing one bound mid-note restarts only the current step', () => {
        const f = fixture(id, '5tone', 55);
        f.play();
        f.tick();
        f.select('high', 52);
        f.select('high', 52); // repeated selection must not restart twice
        f.finish();
        assert.deepEqual(f.roots, [55,52]);
        assert.deepEqual(f.tones, [55,57,52,54,56,57,59,57,56,54,52]);
    });
    test(id + ': switching voice resets the custom range and the active sequence', () => {
        const f = fixture(id, '5tone', 55);
        f.select('high', 55);
        f.play();
        f.run(id + "SetVoice('female')");
        f.finish();
        assert.deepEqual(f.roots, [55,53,54,55,56,57,58,59,60,59,58,57,56,55,54,53]);
    });
}

test('All picker keys, both voices and every scale respect single and paired bounds', () => {
    for (const id of Object.keys(routines)) {
        const f = fixture(id);
        for (const voice of ['male', 'female']) {
            f.run(id + "SetVoice('" + voice + "')");
            for (const scale of f.run('Object.keys(SCALES)')) {
                const desc = id === 'hv' && scale === 'desc';
                const build = f.run(`(start, low, high) => {
                    const step = ${routines[id]}[0];
                    step.start[${id}Voice] = start;
                    ${id}CustomLow = low;
                    ${id}CustomHigh = high;
                    return ${id}BuildKeysFromRange('${scale}');
                }`);
                const base = build(null, null, null);
                const defaults = Array.from(base, k => k.midi);
                for (const start of [null, ...defaults]) {
                    const shift = start === null ? 0 : start - defaults[0];
                    assert.deepEqual(Array.from(build(start, null, null), k => k.midi),
                        defaults.map(m => m + shift));
                    for (let n = 36; n <= 84; ++n) {
                        const highOnly = build(start, null, n);
                        const lowOnly = build(start, n, null);
                        assert.equal(highOnly[desc ? 0 : highOnly.length-1].midi, n);
                        assert.equal(lowOnly[desc ? lowOnly.length-1 : 0].midi, n);
                        assert.ok(highOnly.every(k => k.midi <= n));
                        assert.ok(lowOnly.every(k => k.midi >= n));
                        if (n < 84) {
                            const pair = build(start, n, n+1);
                            assert.deepEqual(Array.from(pair, k => k.midi), desc ? [n+1,n] : [n,n+1]);
                        }
                    }
                }
            }
        }
    }
});
