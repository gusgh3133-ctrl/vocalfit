// Offline: run the real exercise player against a virtual clock and a recording piano double.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Script, createContext, runInContext } from 'node:vm';

// Optionally pass the local app's index.html when running this file directly.
const html = await readFile(process.argv[2] || new URL('../index.html', import.meta.url), 'utf8');
function slice(start, end) {
    const a = html.indexOf(start), b = html.indexOf(end, a);
    assert.ok(a >= 0 && b > a, 'Missing ' + start);
    return html.slice(a, b);
}
const script = new Script(
    slice('let voice      =', 'let _wakeLock') +
    slice('const NOTE_EN ', '// PIANO INIT') +
    slice('function switchTab(', 'function toggleMobMore(') +
    slice('function getRangeHint()', 'const WARMUP_STEPS =') +
    slice('let ROUTINE_BPM =', 'function toggleAccordion(') +
    'piano = testPiano;'
);
const noop = () => {};
const notes = ['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B'];
const tone = midi => notes[midi % 12] + (Math.floor(midi / 12) - 1);
const triad = root => [root, root+4, root+7].map(tone);

function player({scale='1358', voice='male', bpm=120, key=0, mode='auto'} = {}) {
    const elements = new Map(), timers = new Map(), events = [];
    let now = 0, id = 0;
    function element(name) {
        if (!elements.has(name)) elements.set(name, {
            style: {}, classList: {toggle:noop, add:noop, remove:noop},
        });
        return elements.get(name);
    }
    element('play-card').style.display = 'none';
    const ctx = createContext({
        document: {getElementById:element, querySelectorAll: () => [], querySelector: () => null},
        currentTab:'exercise', vfToneStart:noop, ensurePianoReady:noop, acquireWakeLock:noop, releaseWakeLock:noop,
        wuActive:false, wu2Active:false, hvActive:false, lvActive:false, riffActive:false, specRunning:false, isMicOn:false,
        testPiano: {
            triggerAttackRelease(note, duration) { events.push({at:now, note, duration}); },
            releaseAll:noop,
        },
        setTimeout(fn, ms) { timers.set(++id,{fn, ms}); return id; },
        clearTimeout(key) { timers.delete(key); },
    });
    script.runInContext(ctx);
    const run = src => runInContext(src,ctx);
    ctx.setVoice(voice);
    ctx.setScaleType(scale);
    ctx.updateBPM(bpm);
    ctx.setProgMode(mode);
    ctx.selKey(key);
    function tick(count=1) {
        let played;
        while (count--) {
            assert.equal(timers.size, 1, 'one pending playback timer');
            const [key, {fn,ms}] = timers.entries().next().value;
            timers.delete(key);
            now += ms;
            const start = events.length;
            fn();
            played = events.slice(start).map(e => e.note);
        }
        return played;
    }
    return {ctx, run, tick, timers, events, element, length:ctx.curScale().notes.length};
}

test('rapid start while the piano loads yields only one timer and one set of chords', async () => {
    const p = player();
    await Promise.all([p.ctx.startEx(), p.ctx.startEx()]);
    assert.equal(p.events.length, 1);
    assert.deepEqual(p.tick(p.length), triad(48));
    assert.equal(p.timers.size, 1);
});

test('C3 → C#3: same two chords as a routine, one beat apart, two beats to the next pattern', async () => {
    const p = player({bpm:120});
    await p.ctx.startEx();
    assert.deepEqual(p.events.map(e => e.note), ['C3']);
    assert.deepEqual(p.tick(p.length), ['C3','E3','G3']);
    assert.equal(p.element('play-key-label').textContent, 'C3 → C#3');
    assert.equal(p.element('play-note').textContent, 'C3');
    assert.deepEqual(p.tick(), ['C#3','F3','Ab3']);
    assert.equal(p.element('play-note').textContent, 'C#3');
    assert.equal(p.element('play-sub').textContent, '다음 시작음');
    assert.deepEqual(p.tick(), ['C#3']);
    assert.equal(p.element('play-key-label').textContent, '키: C#3');
    assert.equal(p.run('ROUTINE_BPM'), 90);
    const actual = p.events.slice(p.length).map(e => ({...e, at:e.at - 3500}));
    assert.deepEqual(actual.map(e => e.at), [0,0,0,500,500,500,1500]);
    assert.ok(actual.slice(0,6).every(e => e.duration === 0.425));
    const routine = player();
    routine.run('ROUTINE_BPM = 120; playChordTransition(48,49,() => piano.triggerAttackRelease("C#3", 0.41), () => true)');
    routine.tick(2);
    assert.deepEqual(actual, routine.events);
});

test('all nine patterns, both voices: semitone steps, both turnarounds, no extra pattern notes', async () => {
    const scales = Object.keys(player().run('SCALES'));
    assert.equal(scales.length, 9);
    for (const scale of scales) for (const voice of ['male','female']) {
        const p = player({scale,voice});
        const roots = Array.from(p.ctx.getKeys(), k => k.midi);
        const path = [...roots, ...roots.slice(0,-1).reverse(), roots[1]];
        const offsets = Array.from(p.ctx.curScale().notes);
        await p.ctx.startEx();
        for (let i=1; i<path.length; i++) {
            const from = path[i-1], to = path[i];
            assert.equal(Math.abs(from-to), 1);
            p.tick(offsets.length - 1);
            assert.deepEqual(p.events.slice(-offsets.length).map(e => e.note), offsets.map(n => tone(from+n)));
            assert.deepEqual(p.tick(), triad(from));
            assert.deepEqual(p.tick(), triad(to));
            assert.deepEqual(p.tick(), [tone(to)]);
        }
    }
});

test('exercise speed sets the chord interval at 30, 115 and 200 BPM, sustain keeps its duration', async () => {
    for (const bpm of [30,115,200]) {
        const p = player({scale:'1358s', bpm});
        await p.ctx.startEx();
        p.tick(p.length);
        assert.equal(p.events[3].duration, 2);
        assert.equal(Math.round(p.events[4].at - p.events[3].at), 2300);
        const t = p.events.at(-1).at, beat = Math.round(60000/bpm);
        p.tick();
        assert.equal(Math.round(p.events.at(-1).at - t), beat);
        p.tick();
        assert.equal(Math.round(p.events.at(-1).at - t), beat*3);
    }
});

test('one-key repeat has no chords, switching back to auto moves from the same starting key', async () => {
    const p = player({key:2,mode:'loop'});
    await p.ctx.startEx();
    assert.deepEqual(p.tick(p.length), []);
    assert.deepEqual(p.tick(), ['D3']);
    assert.equal(p.events.at(-1).at, 3800);
    p.ctx.setProgMode('auto');
    assert.deepEqual(p.tick(p.length), triad(50));
    assert.deepEqual(p.tick(), triad(51));
    p.ctx.setProgMode('loop');
    assert.deepEqual(p.tick(), ['Eb3']);
    assert.deepEqual(p.tick(p.length), []);
    assert.deepEqual(p.tick(), ['Eb3']);
});

test('selecting repeat during the first chord stays on the audible key', async () => {
    const p = player();
    await p.ctx.startEx();
    p.tick(p.length);
    p.ctx.setProgMode('loop');
    assert.deepEqual(p.tick(), ['C3']);
    assert.equal(p.run('curKeyIdx'), 0);
    assert.equal(p.timers.size, 1);
});

test('pausing after either chord cancels pending audio and resumes with one playback chain', async () => {
    for (const phase of [0,1]) {
        const p = player();
        await p.ctx.startEx();
        p.tick(p.length+phase);
        p.ctx.stopEx();
        assert.equal(p.timers.size, 0);
        const count = p.events.length;
        await p.ctx.startEx();
        if (phase === 0) {
            assert.deepEqual(p.events.slice(count).map(e => e.note), triad(48));
            assert.deepEqual(p.tick(), triad(49));
            assert.deepEqual(p.tick(), ['C#3']);
        } else assert.deepEqual(p.events.slice(count).map(e => e.note), ['C#3']);
        assert.deepEqual(p.tick(), ['F3']);
        assert.equal(p.timers.size, 1);
    }
});

test('manual key, scale, voice, reset and tab changes cancel either scheduled transition step', async () => {
    for (const phase of [0,1]) for (const action of ['key','scale','voice','reset','tab']) {
        const p = player();
        await p.ctx.startEx();
        p.tick(p.length+phase);
        const n = p.events.length;
        if (action === 'key') p.ctx.selKey(4);
        if (action === 'scale') p.ctx.setScaleType('desc');
        if (action === 'voice') p.ctx.setVoice('female');
        if (action === 'reset') p.ctx.resetToStart();
        if (action === 'tab') p.ctx.switchTab('routine');
        const expected = {key:['E3','Ab3'],scale:['C5','G4'],voice:['F3','A3']}[action];
        assert.equal(p.timers.size, expected ? 1 : 0);
        assert.deepEqual(p.events.slice(n).map(e => e.note), expected ? [expected[0]] : []);
        if (expected) assert.deepEqual(p.tick(), [expected[1]]);
    }
});

test('a paused descending pattern can change to a shorter range without stale key indexes', async () => {
    const p = player({scale:'desc', key:20});
    await p.ctx.startEx();
    assert.deepEqual(p.tick(p.length), triad(52));
    p.ctx.stopEx();
    p.ctx.setScaleType('1.5oct');
    await p.ctx.startEx();
    assert.deepEqual(p.tick(p.ctx.curScale().notes.length), triad(48));
    assert.deepEqual(p.tick(), triad(49));
});
