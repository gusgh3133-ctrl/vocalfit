// node --test tests/feedback-files.mjs
// Real client and handler logic, in-memory fixtures only. No browser, network or Blob SDK.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { File, Blob } from 'node:buffer';
import { createContext, runInContext } from 'node:vm';
import { cleanPron } from '../api/_pron.js';

const read = name => readFile(new URL('../' + name, import.meta.url), 'utf8');
const [client, practice, upload, css, html] = await Promise.all([
    'practice.js', 'api/practice.js', 'api/upload.js', 'practice.css', 'index.html',
].map(read));
const noop = () => {};
const id = 'synthetic';
const example = (name, type) => new File([new Uint8Array([1, 2, 3])], name, { type });
const oldMedia = [
    { kind: 'rec', type: 'audio/webm', name: 'old.webm' },
    { kind: 'file', type: 'video/mp4', name: 'video.mp4' },
    { type: 'audio/mp4', name: 'legacy.m4a' },
    { kind: 'coach', type: 'audio/mpeg', name: 'coach.mp3' },
    { kind: 'coach', type: 'video/quicktime', name: 'coach.mov' },
].map((v, i) => ({ ...v, key: 'item' + i, size: 123, uploadedAt: 1000 + i }));

// Replace only dependencies, never import the live store or request upload credentials.
function handler(source, mocks) {
    const code = source.replace(/^import .*;$/gm, '').replace('export default ', '').replaceAll('export const ', 'const ');
    assert.doesNotMatch(code, /\bimport\b/);
    return runInContext(code + '\nhandler', createContext(mocks));
}

function fixture(role = 'author', voices = []) {
    const store = {
        post: { id, title: '가상 연습', nickname: '가상', createdAt: 1000, seenAt: 1000, voices: structuredClone(voices) },
        objects: new Map(), actions: [], sends: [], writes: 0,
    };
    const mocks = {
        appCors: () => false, cleanPron, validId: value => value === id, newId: () => id, postKey: key => key,
        role: () => role, sleep: noop, hashPw: noop, crypto: { randomBytes: () => new Uint8Array() },
        readBody: req => Buffer.from(req.body),
        send: (_, status, data) => ({ status, ok: status === 200, json: async () => structuredClone(data) }),
        getJSON: () => structuredClone(store.post),
        putJSON: (_, post) => { store.post = structuredClone(post); store.writes++; },
        headKey: key => store.objects.get(key),
        signedUrl: key => 'memory:' + key,
        handleUpload: ({body, onBeforeGenerateToken}) => onBeforeGenerateToken(body.path, body.payload),
    };
    const feedback = handler(practice, mocks), policy = handler(upload, mocks);
    const memoryClient = {
        async upload(path, file, options) {
            if (store.fail) throw Error('simulated failure');
            assert.equal(options.access, 'private');
            assert.equal(options.handleUploadUrl, '/api/upload');
            const payload = options.clientPayload;
            const response = await policy({ method: 'POST', body: JSON.stringify({path, payload}) }, {});
            assert.ok(response.ok);
            const rules = await response.json();
            assert.ok(file.size <= rules.maximumSizeInBytes);
            assert.ok(rules.allowedContentTypes.includes(options.contentType.split('/')[0] + '/*'));
            assert.equal(file.type, options.contentType);
            const pathname = path + '-' + store.objects.size;
            store.objects.set(pathname, { type: file.type, size: file.size });
            store.sends.push(JSON.parse(payload).kind);
            options.onUploadProgress({ percentage: 100 });
            return { pathname };
        },
    };
    const window = new EventTarget(), revoked = [], players = new Map();
    const input = {}, section = {querySelectorAll: () => []}, msg = {style: {}};
    const box = {
        buttons: [], querySelectorAll: () => box.buttons,
        set innerHTML(markup) {
            box.markup = markup;
            box.buttons = Array.from(markup.matchAll(/data-m="([^"]+)"(?: data-i="(\d+)")?/g),
                ([,m,i]) => ({ dataset: { m, i } }));
        },
    };
    const document = {
        getElementById(key) {
            if (key.startsWith('pr-player-')) {
                if (!players.has(key)) players.set(key, { querySelector() { return this.media; } });
                return players.get(key);
            }
            return ({'pr-file':input, 'pr-media':box, 'pr-media-msg':msg, 'practice-section':section})[key] || null;
        },
        querySelector: () => null,
    };
    const storage = { getItem: () => null, setItem: noop, removeItem: noop };
    let sequence = 0;
    const ctx = createContext({
        window, document, Blob, Event, AbortController, localStorage: storage, sessionStorage: storage, memoryClient,
        setTimeout: noop, confirm: () => false,
        URL: { createObjectURL: () => 'memory:preview' + (++sequence), revokeObjectURL: url => revoked.push(url) },
        fetch: async (path, req) => {
            assert.equal(path, '/api/practice');
            const {action} = JSON.parse(req.body);
            assert.ok(['open','create','addVoice','voiceUrl'].includes(action));
            store.actions.push(action);
            return feedback(req, {});
        },
    });
    const source = client.replace('let blobClient = null;', 'let blobClient = memoryClient;');
    assert.ok(source.includes('let blobClient = memoryClient;'));
    runInContext(source.slice(0, source.lastIndexOf('})();')) +
        'window.app = { S, act, renderMedia, playVoice, openPost };})();', ctx);
    const app = window.app;
    function select(...files) {
        app.renderMedia();
        input.files = files;
        input.onchange();
        assert.equal(input.value, '');
    }
    async function click(name) {
        const button = box.buttons.find(b => b.dataset.m === name);
        assert.ok(button);
        await button.onclick();
    }
    return { ...app, store, window, box, section, revoked, players, select, click, open: () => app.openPost(id) };
}

test('the feedback UI has no recorder, permission request, capture hint, duration or stale error', async () => {
    assert.doesNotMatch(client, /MediaRecorder|mediaDevices|getUserMedia|navigator\.permissions|recStart|recStop|rec-start|rec-stop|S\.rec\b|MAX_REC_SEC|녹음하기|녹음 중|마이크|바로 녹음|녹음을 먼저 멈춰/);
    assert.doesNotMatch(css, /pr-rec\b|prBlink|pr-mini-solid/);
    assert.doesNotMatch(html, /바로 녹음하거나/);
    for (const view of ['write','author','admin']) {
        const f = fixture(view);
        if (view === 'write') await f.act('write'); else await f.open();
        const markup = f.section.innerHTML;
        assert.equal((markup.match(/type="file"/g) || []).length, 1);
        assert.match(markup, /accept="audio\/\*,video\/\*,[^"]+" multiple/);
        assert.doesNotMatch(markup, /\bcapture\b|data-m="rec|pr-rec\b|녹음하기/);
        assert.match(markup, /파일·동영상 선택/);
    }
});

test('select multiple files, preview both media types and remove a pending file without storing anything', async () => {
    const f = fixture();
    await f.act('write');
    f.select(example('clip.m4a',''), example('video.mov','video/quicktime'));
    assert.match(f.box.markup, /<audio [^>]*controls/);
    assert.match(f.box.markup, /<video [^>]*controls playsinline/);
    assert.equal(f.S.pending[0].type, 'audio/mp4');
    await f.click('remove');
    assert.equal(f.S.pending.length, 1);
    assert.deepEqual(f.revoked, ['memory:preview1']);
    assert.equal(f.store.writes, 0);
    assert.equal(f.store.objects.size, 0);
});

test('submit with audio and video, reopen and preserve the private upload contract', async () => {
    const f = fixture();
    await f.act('write');
    const dummy = String(Date.now());
    f.S.draft = {realName:'가상 이름', nick:'가상', title:'연습', coach:'kei', consent:true, pw:dummy, pw2:dummy};
    f.select(example('audio.m4a',''),example('clip.mp4','video/mp4'));
    await f.act('submit');
    assert.deepEqual(f.store.actions, ['create','addVoice','addVoice','open']);
    assert.deepEqual(f.store.sends, ['student','student']);
    assert.deepEqual(f.store.post.voices.map(v => [v.kind, v.type]), [['file','audio/mp4'],['file','video/mp4']]);
    assert.equal(f.S.view, 'post');
    assert.equal(f.S.pending.length, 0);
    assert.equal(f.revoked.length, 2);
    assert.match(f.section.innerHTML, /clip\.mp4/);
});

for (const role of ['author','admin']) {
    test(role + ': attach to existing post without altering prior media or crossing roles', async () => {
        const f = fixture(role, oldMedia);
        await f.open();
        f.select(example('take.wav','audio/wav'),example('take.mov',''));
        await f.click('send');
        const expected = role === 'admin' ? 'coach' : 'file';
        assert.deepEqual(f.store.sends, Array(2).fill(role === 'admin' ? 'coach' : 'student'));
        assert.deepEqual(f.store.post.voices.slice(0,5), oldMedia);
        assert.deepEqual(f.store.post.voices.slice(5).map(v => [v.kind, v.type]),
            [[expected, 'audio/wav'], [expected, 'video/quicktime']]);
        assert.equal(f.S.pending.length, 0);
        assert.equal(f.S.busy, false);
        await f.open();
        assert.equal(f.S.post.voices.length, 7);
    });

    test(role + ': old recorded, uploaded, untagged and coach files open and replay without writes', async () => {
        const f = fixture(role, oldMedia);
        await f.open();
        for (const v of oldMedia) {
            assert.ok(f.section.innerHTML.includes(v.name));
            const btn = {};
            await f.playVoice(v.key, btn);
            const player = f.players.get('pr-player-' + v.key);
            assert.ok(player.innerHTML.includes('src="memory:' + v.key + '"'));
            assert.match(player.innerHTML, v.type.startsWith('video/') ?
                /<video [^>]*controls playsinline autoplay/ : /<audio [^>]*controls autoplay/);
            let count = 0;
            player.media = { play: async () => { count++; } };
            await f.playVoice(v.key, btn);
            assert.equal(count, 1);
        }
        assert.equal(f.store.actions.filter(a => a === 'voiceUrl').length, oldMedia.length);
        assert.equal(f.store.writes, 0);
        assert.deepEqual(f.store.post.voices, oldMedia);
    });
}

test('file type, size and per-role limits include legacy recordings', async () => {
    const f = fixture('author', oldMedia);
    await f.open();
    f.select(example('note.txt','text/plain'));
    assert.match(f.S.msg, /동영상/);
    f.select({name:'big.mp4', type:'video/mp4', size:200*1024*1024 + 1});
    assert.match(f.S.msg, /200MB/);
    assert.equal(f.S.pending.length, 0);
    f.select(...Array(3).fill(example('audio.wav','audio/wav')));
    assert.equal(f.S.pending.length, 2);
    assert.match(f.S.msg, /5개/);
    assert.match(f.box.markup, /id="pr-file"[^>]*disabled/);
    await f.click('remove');
    assert.doesNotMatch(f.box.markup, /id="pr-file"[^>]*disabled/);
    assert.equal(f.store.writes, 0);
});

test('failed upload leaves the file intact for retry; cancel navigation preserves it', async () => {
    const f = fixture('author', oldMedia);
    await f.open();
    f.select(example('retry.mp3','audio/mpeg'));
    f.store.fail = true;
    await f.click('send');
    assert.equal(f.S.busy, false);
    assert.equal(f.store.writes, 0);
    assert.match(f.S.msg, /다시 시도/);
    await f.act('back');
    assert.equal(f.S.view, 'post');
    assert.equal(f.S.pending.length, 1);
    assert.deepEqual(f.revoked, []);
    f.store.fail = false;
    await f.click('send');
    assert.equal(f.S.pending.length, 0);
    assert.equal(f.store.writes, 1);
    assert.equal(f.revoked.length, 1);
    assert.deepEqual(f.store.post.voices.slice(0,5), oldMedia);
});
