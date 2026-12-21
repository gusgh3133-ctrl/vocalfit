// Offline tests for the real page scripts. Run with node --test tests/web-flow.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createContext, runInContext } from 'node:vm';

const source = name => readFile(new URL('../' + name, import.meta.url), 'utf8');
const [html, practice, routines] = await Promise.all(['index.html', 'practice.js', 'routine-admin.js'].map(source));
const noop = () => {};
function slice(start, end) {
    const i = html.indexOf(start), j = html.indexOf(end, i);
    assert.ok(i >= 0 && j > i);
    return html.slice(i, j);
}

function fixture() {
    const window = new EventTarget(), storage = new Map(), fields = new Map();
    const element = id => {
        if (!fields.has(id)) fields.set(id, {
            style: {}, classList: { toggle: noop, add: noop, remove: noop },
            querySelectorAll: () => [], remove: noop, parentElement: { querySelector: () => null },
        });
        return fields.get(id);
    };
    const context = createContext({
        window, Event, confirm: () => true, clearTimeout: noop, setTimeout: noop,
        sessionStorage: {
            getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v),
            removeItem: k => storage.delete(k),
        },
        document: { getElementById: element, querySelectorAll: () => [] },
        switchTab: tab => { context.currentTab = tab; },
        vfToneStart: noop, ensurePianoReady: noop, acquireWakeLock: noop, releaseWakeLock: noop,
        openScaleSheet: noop, closeScaleSheet: noop, renderScaleDots: noop, renderKeyProgRow: noop,
        renderKeys: noop, getRangeHint: noop, vfToast: message => { context.notice = message; },
        fetch() { throw Error('Use a mock response'); },
    });
    const run = text => runInContext(text, context);
    // Only expose the closure to this in-memory test, never to the served page.
    function expose(script, tail) {
        const end = script.lastIndexOf('})();');
        assert.ok(end >= 0);
        run(script.slice(0, end) + tail + '\n})();');
    }
    expose(practice, 'render = () => {}; window.board = { S, act, openPost, goPractice, setAdminPw };');
    return { context, window, storage, element, run, expose, board: window.board };
}

test('logout clears a coach post, credentials and drafts, and blocks stale saves', async () => {
    const { board, storage, window, context } = fixture();
    let requests = 0, notified = 0;
    window.addEventListener('vf-admin-logout', () => notified++);
    context.fetch = () => { requests++; throw Error('No request expected'); };
    board.setAdminPw(Symbol());
    Object.assign(board.S, { role: 'admin', post: { id: 'fixture' }, view: 'post',
        posts: [{}], others: [{}], planDraft: [{}], dirty: true });
    context.confirm = () => false;
    await board.act('admin-out');
    assert.equal(board.S.role, 'admin');
    context.confirm = () => true;
    await board.act('admin-out');
    assert.equal(notified, 1);
    assert.equal(storage.size, 0);
    assert.equal(board.S.view, 'home');
    assert.equal(board.S.role, null);
    assert.equal(board.S.post, null);
    assert.equal(board.S.posts.length + board.S.others.length, 0);
    assert.equal(board.S.planDraft, null);
    assert.equal(board.S.dirty, false);
    await board.act('save-plan');
    assert.equal(requests, 0);
});

test('a late open response cannot restore an admin post after logout', async () => {
    const { board, storage, context } = fixture();
    let resolveOpen;
    context.fetch = () => new Promise(resolve => { resolveOpen = resolve; });
    board.setAdminPw(Symbol());
    const pending = board.openPost('fixture', Symbol());
    await board.act('admin-out');
    resolveOpen({ ok: true, status: 200, json: async () => ({ role: 'admin', post: {id: 'fixture'} }) });
    await pending;
    assert.equal(board.S.view, 'home');
    assert.equal(board.S.post, null);
    assert.equal(storage.size, 0);
});

test('logging out on either screen clears the other editor', async () => {
    const { board, window, run, expose } = fixture();
    run('const WARMUP_STEPS=[], WARMUP2_STEPS=[], HEAVY_STEPS=[], LIGHT_STEPS=[];');
    expose(routines.replace('    load();', ''), 'renderAdminBars = () => {}; window.editor = { S, act };');
    const editor = window.editor;
    board.S.role = 'admin';
    board.S.post = {};
    await editor.act('admin-out');
    assert.equal(board.S.post, null);
    editor.S.editing = 'wu';
    editor.S.draft = { steps: [] };
    await board.act('admin-out');
    assert.equal(editor.S.editing, null);
    assert.equal(editor.S.draft, null);
});

function exercise() {
    const f = fixture();
    f.run(slice('let voice      =', 'let _wakeLock') +
        slice('const NOTE_EN ', 'let pianoOutput') +
        slice('function selKey(', 'function renderKeyProgRow(') +
        slice('function setScaleType(', 'function renderScaleDots(') +
        slice('let progSequence =', 'function playNextNote(') +
        slice('function stopEx()', 'const WARMUP_STEPS =') +
        'function playNextNote() { window.first = getKeys()[curKeyIdx].label; }');
    return f;
}

test('paused plan D3 at 72 BPM switches to E3 at 180 BPM with a fresh first note', async () => {
    const { board, context, window, element, run } = exercise();
    for (const [scale, low, bpm] of [['1358', 'D3', 72], ['5tone', 'E3', 180]]) {
        board.goPractice({ scale, low, bpm });
        await context.startEx();
        assert.equal(window.first, low);
        assert.equal(run('bpm'), bpm);
        assert.equal(element('bpm-slider').value, bpm);
        context.stopEx();
    }
    assert.match(html, /id="bpm-slider" min="30" max="200"/);
    context.selKey(3);
    await context.startEx();
    assert.equal(window.first, 'D#3');
});

test('unavailable D3 falls back to F3 with a notice, top note stays a goal', async () => {
    const { board, context, window, run } = exercise();
    run("voice = 'female'");
    board.goPractice({ scale: '1358', low: 'D3', top: 'A4', bpm: 72 });
    await context.startEx();
    assert.equal(window.first, 'F3');
    assert.match(context.notice, /D3.*F3/);
    assert.equal(run('getKeys().at(-1).midi + Math.max(...curScale().notes)'), 77);
});
