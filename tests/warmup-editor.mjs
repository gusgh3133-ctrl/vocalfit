// node --test tests/warmup-editor.mjs — no DOM package, network or real store.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createContext, runInContext } from 'node:vm';
import { cleanPron } from '../api/_pron.js';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const [html, admin, api] = await Promise.all(['index.html', 'routine-admin.js', 'api/routines.js'].map(read));
function part(a, b) {
    const start = html.indexOf(a), end = html.indexOf(b, start);
    assert.ok(start >= 0 && end > start);
    return html.slice(start, end);
}
const playback = part('const NOTE_EN ', 'let scaleType =') +
    part('const WARMUP_STEPS =', 'const PRACTICE_NOTES =');
const noop = () => {};
const step = i => ({ name: '항목 ' + i, syllable: 'Woo', scaleType: '5tone', desc: '연습 ' + i });
const list = n => ({ title: '연습용', steps: Array.from({length: n}, (_, i) => step(i + 1)) });

// Use the real POST handler, replacing only its imports with in-memory dependencies.
function mockStore(seed = {}) {
    const db = { routines: structuredClone(seed), writes: 0 };
    const server = createContext({
        cleanPron, isAdmin: () => true, sleep: noop,
        readBody: req => Buffer.from(req.body),
        getJSON: () => ({ routines: structuredClone(db.routines) }),
        putJSON: (_, value) => { db.writes++; db.routines = structuredClone(value.routines); },
        send: (_, status, data) => ({ ok: status === 200, status, json: async () => structuredClone(data) }),
    });
    const handler = runInContext(api.replace(/^import .*;$/gm, '')
        .replace('export default async function handler', 'async function handler') + '\nhandler', server);
    db.request = async (path, req) => {
        if (path === '/api/practice') return { status: 200 };
        assert.equal(path, '/api/routines');
        const { action } = JSON.parse(req.body);
        if (action === 'save' && db.wait) await db.wait;
        if (db.fail === action) throw Error('모의 연결 실패');
        if (db.invalid === action) return { ok: true, status: 200, json: async () => ({}) };
        return handler(req, {});
    };
    return db;
}

async function ui(db = mockStore(), coach = true, autoLoad = true) {
    const elements = new Map(), timers = new Set(), notes = [], controls = [];
    const window = new EventTarget();
    const element = id => {
        if (!elements.has(id)) elements.set(id, {
            style: {}, classList: { add: noop, remove: noop, toggle: noop },
            setAttribute: noop, scrollIntoView: noop, after: noop, remove: noop,
            parentElement: { querySelector: () => null }, querySelector: () => null,
            parentNode: { insertBefore: noop },
        });
        return elements.get(id);
    };
    for (const id of ['wu','wu2','hv','lv']) {
        const name = element(id + '-name'), badge = element(id + '-badge');
        name.textContent = id;
        badge.textContent = '자동 재생';
        const body = element(id + '-body');
        body.parentElement.querySelector = () => ({ querySelector: s => s === '.vf-row-name' ? name : badge });
        body.querySelector = () => element(id + '-bar');
    }
    // Collect the real buttons/inputs rendered by renderEditor; bindAll wires each event.
    const editor = element('ra-editor');
    Object.defineProperty(editor, 'innerHTML', {
        get() { return this.markup; },
        set(markup) {
            this.markup = markup;
            controls.length = 0;
            for (const [tag, key, value] of markup.matchAll(/<(?:button|textarea|input|select)\b[^>]*?\bdata-(ra(?:-[a-z]+)?)="([^"]*)"[^>]*>/g)) {
                const attr = key.replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
                controls.push({ key, value, dataset: { [attr]: value, v: tag.match(/data-v="([^"]*)"/)?.[1] },
                    disabled: /\sdisabled\b/.test(tag), focus: noop, classList: { toggle: noop } });
            }
        },
    });
    editor.querySelectorAll = () => controls;
    const all = sel => controls.filter(c => sel === '[data-' + c.key + ']');
    const context = createContext({
        window, document: {
            getElementById: element,
            querySelectorAll: all, querySelector: () => null, createElement: () => ({ remove: noop }),
        },
        sessionStorage: { getItem: () => coach ? Symbol() : null },
        confirm: () => true, fetch: db.request,
        navigator: {}, vfToneStart: noop, ensurePianoReady: noop,
        setTimeout(fn, delay) { if (delay !== 4000) timers.add(fn); return fn; },
        clearTimeout(fn) { timers.delete(fn); },
        midiToTone: n => n, piano: { triggerAttackRelease: n => notes.push(n), releaseAll: noop },
    });
    const run = code => runInContext(code, context);
    run(part('let _wakeLock =', '// 페이지 다시 보일 때') + playback +
        '\nroutineGuide = routineVisUpdate = () => {};');
    // Instrument this test instance only; no test hooks in the web page.
    run(admin.replace('    load();', '    window.editor = { S, openEditor, act, load };'));
    const { S, openEditor, act, load } = window.editor;
    if (autoLoad) await load();
    function control(value, key = 'ra') {
        const c = controls.find(x => x.key === key && x.value === String(value));
        assert.ok(c, 'Missing ' + key + ' ' + value);
        return c;
    }
    function click(value, key) {
        const c = control(value, key);
        assert.equal(c.disabled, false);
        c.onclick({ stopPropagation: noop });
    }
    function input(field, value) {
        const c = control(field, 'ra-f');
        c.value = value;
        c.oninput();
    }
    function finish(id) {
        const order = [];
        let budget = 20000;
        while (timers.size && --budget) {
            const info = element(id + '-bar-info').textContent;
            const position = info?.match(/^(\d+\/\d+) ·/u)?.[1];
            if (position && order.at(-1) !== position) order.push(position);
            const [fn] = timers;
            timers.delete(fn); fn();
        }
        assert.ok(budget > 0, 'Playback must terminate');
        return order;
    }
    return { S, open: openEditor, act, run, db, context, editor, control, click, input,
        finish, notes, element, load, tiles: () => all('[data-ra-sel]').length };
}

test('10 to 8: cancel deletion, delete by index, reorder, edit, save, reload and play the saved order', async () => {
    const initial = list(10);
    initial.steps[4].start = { male: 52, female: 56 };
    initial.steps[4].pron = { mode: 'custom', read: '우', feel: 'soft' };
    const db = mockStore({ wu2: initial, wu: list(3), hv: list(2) });
    const f = await ui(db);
    f.open('wu2');
    assert.equal(f.tiles(), 10);
    f.click(3, 'ra-sel');
    f.context.confirm = () => false;
    f.click('delete');
    assert.equal(f.tiles(), 10);
    f.context.confirm = () => true;
    f.click('delete');
    assert.equal(f.S.draft.steps[f.S.sel].name, '항목 5');
    f.click('up');
    assert.equal(f.S.sel, 2);
    f.input('name', '편집한 5번');
    f.input('desc', '테스트 설명');
    f.click(8, 'ra-sel');
    f.click('delete');
    assert.equal(f.S.sel, 7);
    assert.equal(f.control('down').disabled, true);
    assert.equal(db.writes, 0);
    assert.equal(f.run('WARMUP2_STEPS.length'), 10);
    await f.act('save');
    assert.equal(db.writes, 1);
    assert.equal(f.S.editing, null);
    assert.deepEqual(db.routines.wu, list(3));
    assert.deepEqual(db.routines.hv, list(2));
    const expected = ['항목 1','항목 2','편집한 5번','항목 3','항목 6','항목 7','항목 8','항목 9'];
    assert.deepEqual(db.routines.wu2.steps.map(s => s.name), expected);
    assert.deepEqual(db.routines.wu2.steps[2].start, initial.steps[4].start);
    assert.deepEqual(db.routines.wu2.steps[2].pron, initial.steps[4].pron);
    assert.equal(db.routines.wu2.steps[2].desc, '테스트 설명');
    assert.equal(f.element('wu2-badge').textContent, '자동 재생 · 8단계');
    f.open('wu2');
    assert.equal(f.tiles(), 8);
    assert.equal(f.S.sel, 0);
    f.click('cancel');
    const student = await ui(db, false);
    student.open('wu2');
    assert.equal(student.S.editing, null);
    assert.deepEqual(Array.from(student.run('WARMUP2_STEPS'), s => s.name), expected);
    assert.equal((student.element('wu2-step-list').innerHTML.match(/onclick="wu2JumpToStep/g) || []).length, 8);
    await student.run('wu2Start()');
    assert.equal(student.element('wu2-bar-prev').disabled, true);
    student.run('wu2NextStep(); wu2NextStep()');
    assert.equal(student.notes.at(-1), 52);
    student.run('wu2PrevStep(); wu2PrevStep()');
    assert.deepEqual(student.finish('wu2'), expected.map((_, i) => (i + 1) + '/8'));
    assert.match(student.element('wu2-status').textContent, /완료/);
    assert.equal(db.writes, 1);
});

for (const [id, count] of [['wu',8],['wu2',10]]) {
    test(id + ': deleting the first item, cancelling and restoring defaults', async () => {
        const f = await ui(mockStore({ [id]: list(3) }));
        f.open(id);
        f.click('delete');
        assert.equal(f.S.sel, 0);
        assert.equal(f.S.draft.steps[0].name, '항목 2');
        f.click('cancel');
        f.open(id);
        assert.equal(f.tiles(), 3);
        f.click('defaults');
        assert.equal(f.tiles(), count);
        assert.equal(f.db.writes, 0);
        await f.act('save');
        assert.equal(f.db.routines[id], undefined);
        f.open(id);
        assert.equal(f.tiles(), count);
    });
    test(id + ': one remaining item cannot be removed; navigation and playback end correctly', async () => {
        const f = await ui();
        f.open(id);
        assert.equal(f.tiles(), count);
        while (f.tiles() > 1) f.click('delete');
        for (const action of ['up','down','delete']) assert.equal(f.control(action).disabled, true);
        await f.act('delete');
        assert.equal(f.S.draft.steps.length, 1);
        await f.act('save');
        assert.equal(f.db.routines[id].steps.length, 1);
        const next = await ui(f.db);
        next.open(id);
        assert.equal(next.tiles(), 1);
        next.click('cancel');
        await next.run(id + 'JumpToStep(1)');
        assert.equal(next.notes.length, 0);
        await next.run(id + 'Start()');
        assert.equal(next.element(id + '-bar-prev').disabled, true);
        assert.equal(next.element(id + '-bar-next').disabled, true);
        next.run(id + 'NextStep(); ' + id + 'PrevStep()');
        assert.deepEqual(next.finish(id), ['1/1']);
        assert.ok(next.notes.length > 0);
        assert.equal(next.run(id + 'Active'), false);
        assert.match(next.element(id + '-status').textContent, /완료/);
    });
    test(id + ': shorter reload stops obsolete playback and resets step index', async () => {
        const f = await ui(mockStore({ [id]: list(3) }));
        await f.run(id + 'JumpToStep(2)');
        f.db.routines[id] = list(1);
        await f.load();
        assert.equal(f.run(id + 'Active'), false);
        assert.equal(f.run(id + 'StepIdx'), 0);
        const before = f.notes.length;
        f.finish(id);
        assert.equal(f.notes.length, before);
        await f.run(id + 'Start()');
        assert.deepEqual(f.finish(id), ['1/1']);
    });
    test(id + ': editing cancels an outstanding piano start even after closing', async () => {
        const f = await ui();
        let resume;
        f.context.ensurePianoReady = () => new Promise(resolve => { resume = resolve; });
        const pending = f.run(id + 'JumpToStep(' + (count-1) + ')');
        await new Promise(resolve => setImmediate(resolve));
        f.open(id);
        f.click('delete');
        await f.act('save');
        resume();
        await pending;
        assert.equal(f.run(id + 'Active'), false);
        assert.equal(f.notes.length, 0);
    });
}

test('failed and incomplete saves preserve the draft and the old list, retry saves once', async () => {
    const f = await ui(mockStore({wu2:list(4)}));
    f.open('wu2'); f.click('delete');
    f.db.fail = 'save';
    await f.act('save');
    assert.equal(f.S.busy, false);
    assert.equal(f.tiles(), 3);
    assert.equal(f.run('WARMUP2_STEPS.length'), 4);
    f.db.fail = null; f.db.invalid = 'save';
    await f.act('save');
    assert.equal(f.S.editing, 'wu2');
    assert.equal(f.tiles(), 3);
    assert.equal(f.db.writes, 0);
    f.db.invalid = null;
    let unblock;
    f.db.wait = new Promise(resolve => { unblock = resolve; });
    const saving = f.act('save');
    assert.equal(f.control('delete').disabled, true);
    f.open('wu');
    for (const op of ['delete','up','defaults','cancel','save']) await f.act(op);
    assert.equal(f.S.editing, 'wu2');
    assert.equal(f.S.draft.steps.length, 3);
    unblock(); await saving;
    assert.equal(f.db.writes, 1);
    assert.equal(f.run('WARMUP2_STEPS.length'), 3);
});

test('failed initial read cannot overwrite a previously saved routine', async () => {
    const db = mockStore({wu2:list(2)});
    db.fail = 'get';
    const f = await ui(db);
    await f.open('wu2');
    assert.equal(f.S.editing, null);
    db.fail = null;
    await f.open('wu2');
    f.open('wu2');
    assert.equal(f.tiles(), 2);
    assert.equal(db.writes, 0);
});

test('malformed or empty steps use defaults without writing; empty save is rejected on both sides', async () => {
    for (const steps of [[], [null], [{name:'형식 오류'}], undefined]) {
        const f = await ui(mockStore({wu2: {steps}}));
        assert.equal(f.run('WARMUP2_STEPS.length'), 10);
        f.open('wu2');
        assert.equal(f.tiles(), 10);
        f.S.draft.steps = [];
        await f.act('save');
        assert.equal(f.db.writes, 0);
        const result = await f.db.request('/api/routines', {method:'POST',body:JSON.stringify({
            action:'save', config:{wu2:list(0)}
        })});
        assert.equal(result.status, 400);
        assert.equal(f.db.writes, 0);
    }
});

test('non-warmup editors have no delete control or action', async () => {
    const f = await ui();
    for (const id of ['hv','lv']) {
        f.open(id);
        assert.doesNotMatch(f.editor.innerHTML, /data-ra="delete"/);
        const count = f.tiles();
        await f.act('delete');
        assert.equal(f.S.draft.steps.length, count);
    }
});

test('an unchanged initial load never stops a warmup or opens a premature draft', async () => {
    for (const id of ['wu', 'wu2']) {
        for (const fail of [null, 'get']) {
            const f = await ui(mockStore(), true, false);
            f.db.fail = fail;
            await f.run(id + 'Start()');
            const loading = f.load();
            f.open(id);
            assert.equal(f.S.editing, null);
            await loading;
            assert.equal(f.run(id + 'Active'), true);
            assert.ok(f.finish(id).length >= 8);
            assert.equal(f.db.writes, 0);
        }
    }
});

test('a late screen lock after editing cannot replace the new playback lock', async () => {
    const f = await ui(mockStore({ wu2: list(2) }));
    const requests = [], released = [];
    f.context.navigator.wakeLock = {request: () => new Promise(resolve => requests.push(resolve))};
    const lock = n => ({ addEventListener: noop, release: () => released.push(n) });
    await f.run('wu2Start()');
    f.open('wu2');
    f.click('delete');
    await f.act('save');
    await f.run('wu2Start()');
    requests[1](lock(2));
    requests[0](lock(1));
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(released, [1]);
    assert.deepEqual(f.finish('wu2'), ['1/1']);
    assert.deepEqual(released, [1, 2]);
});

test('a shorter legacy sequence still supports voice notes, moving down and dirty draft protection', async () => {
    const f = await ui(mockStore({wu2: list(4)}));
    f.open('wu2');
    f.click(1, 'ra-sel');
    f.click('delete');
    f.click('down');
    assert.equal(f.S.sel, 2);
    assert.equal(f.S.draft.steps[2].name, '항목 3');
    f.click('1358', 'ra-scale');
    f.click('Mum', 'ra-syl');
    const note = f.editor.querySelectorAll().find(c => c.dataset.raNote === 'female' && c.dataset.v === '56');
    note.onclick();
    f.context.confirm = () => false;
    f.open('wu');
    assert.equal(f.S.editing, 'wu2');
    assert.equal(f.tiles(), 3);
    await f.act('save');
    const saved = f.db.routines.wu2.steps[2];
    assert.equal(saved.start.female, 56);
    assert.equal(saved.scaleType, '1358');
    assert.equal(saved.syllable, 'Mum');
    await f.run("wu2SetVoice('female'); wu2JumpToStep(2)");
    assert.equal(f.notes[0], 56);
    assert.deepEqual(f.finish('wu2'), ['3/3']);
});
