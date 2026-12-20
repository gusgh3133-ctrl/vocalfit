// node scripts/check-recording.mjs (이전 버전 비교: VF_APP_JS=/path/to/app.js)
// 실제 앱 버튼과 문서 이벤트를 함께 실행한다. 녹음 장치·음원·네트워크는 쓰지 않는다.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Script } from 'node:vm';
import { JSDOM, VirtualConsole } from 'jsdom';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const html = read('../../index.html').replace(/<!-- vf-app-loader:[\s\S]*?<!-- \/vf-app-loader -->/, '');
const appJS = process.env.VF_APP_JS ? readFileSync(process.env.VF_APP_JS, 'utf8') : read('../src/app.js');
const turn = () => new Promise(resolve => setImmediate(resolve));

async function fixture(t, { guide = false, ticks, sessionAPI = true, appEvents = {} } = {}) {
    const errors = [];
    const virtualConsole = new VirtualConsole().on('jsdomError', e => errors.push(e.message));
    const dom = new JSDOM(html, {
        url: 'https://preview.invalid/', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole,
    });
    const w = dom.window, d = w.document;
    t.after(() => { w.close(); assert.deepEqual(errors, []); });
    const find = selector => d.querySelector(selector);
    w.Capacitor = {
        isNativePlatform: () => true, getPlatform: () => 'ios',
        Plugins: { App: { addListener(name, fn) { appEvents[name] = fn; } } },
    };
    Object.defineProperty(w.navigator, 'userAgent', { value: 'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15' });
    w.localStorage.setItem('vf.introDone', '1');
    if (!guide) w.localStorage.setItem('vf.micIntro', '1');
    w.scrollTo = w.HTMLElement.prototype.scrollTo = () => {};
    w.matchMedia = () => ({ matches: false, addEventListener() {} });
    if (ticks) {
        const interval = w.setInterval.bind(w);
        w.setInterval = (fn, ms, ...args) => {
            if (ms === 2000) ticks.push(() => fn(...args));
            return interval(fn, ms, ...args);
        };
    }
    w.Tone = { start: async () => {} };
    w.AudioContext = class {
        state = 'running';
        createMediaStreamSource() { return { connect() {} }; }
        createAnalyser() { return { getFloatTimeDomainData: buf => buf.fill(0.1) }; }
        async close() { this.state = 'closed'; }
    };
    const urls = new Map(), played = [];
    let serial = 0;
    w.URL.createObjectURL = blob => {
        const url = 'blob:https://preview.invalid/' + (++serial);
        urls.set(url, blob);
        return url;
    };
    w.URL.revokeObjectURL = url => urls.delete(url);
    w.HTMLMediaElement.prototype.play = async function () { if (!this.loop) played.push(this.src); };
    w.HTMLMediaElement.prototype.pause = () => {};

    const requests = [], recorders = [], modes = [];
    const session = {
        get type() { return modes.at(-1) || 'auto'; },
        set type(v) { modes.push(v); },
    };
    if (sessionAPI) w.navigator.audioSession = session;
    w.navigator.mediaDevices = {
        getUserMedia: constraints => new Promise((resolve, reject) => {
            const track = Object.assign(new w.EventTarget(), {
                kind: 'audio', readyState: 'live', enabled: true, muted: false,
                stop() { this.readyState = 'ended'; },
            });
            const stream = {
                getTracks: () => [track], getAudioTracks: () => [track],
                get active() { return track.readyState === 'live'; },
            };
            requests.push({ constraints, track, grant: () => resolve(stream),
                deny(name) { track.stop(); reject(new w.DOMException('mic unavailable', name)); } });
        }),
    };
    const faults = { start: false, bytes: 'test' };
    w.MediaRecorder = class extends w.EventTarget {
        static isTypeSupported(type) { return /^(audio\/mp4|audio\/webm)/.test(type); }
        constructor(stream, opts) {
            super();
            this.stream = stream;
            this.mimeType = opts?.mimeType || 'audio/mp4';
            this.state = 'inactive';
            recorders.push(this);
        }
        start() {
            if (faults.start) throw new w.DOMException('start failed', 'NotSupportedError');
            this.state = 'recording';
            queueMicrotask(() => this.emit('start'));
        }
        emit(type, props) {
            const e = Object.assign(new w.Event(type), props);
            this.dispatchEvent(e);
            this['on' + type]?.(e);
        }
        // 오류가 난 뒤에도 마지막 조각과 stop 이벤트가 올 수 있다.
        end(error) {
            this.state = 'inactive';
            queueMicrotask(() => {
                if (error) this.emit('error', { error });
                this.emit('dataavailable', { data: new w.Blob([faults.bytes], { type: this.mimeType }) });
                this.emit('stop');
            });
        }
        stop() {
            assert.equal(this.state, 'recording');
            this.end();
        }
    };

    // 전역 const VF를 원본과 같은 렉시컬 환경에서 읽도록 각 스크립트를 같은 VM에서 실행한다.
    const run = (code, filename) => new Script(code, { filename }).runInContext(dom.getInternalVMContext());
    for (const script of d.querySelectorAll('script:not([src])')) run(script.textContent, 'index.html');
    run(read('../src/piano88.js'), 'piano88.js');
    run(appJS, 'app.js');
    await turn();
    assert.ok(find('#today-section.active'), '앱 초기화 ' + errors.join(' / '));
    find('.vf-tab[data-tab="pitch"]').click();
    d.querySelectorAll('.vf-seg-btn')[1].click();
    assert.ok(find('#record-section.active'));
    assert.equal(requests.length, 0, '화면 이동만으로는 마이크를 요청하지 않음');

    const button = find('[data-slot="before"] .vf-rec-btn');
    const other = find('[data-slot="after"] .vf-rec-btn');
    const play = find('[data-slot="before"] .vf-play-btn');
    const touch = () => {
        for (const type of ['touchstart', 'touchend']) button.dispatchEvent(new w.Event(type, { bubbles: true }));
    };
    const hide = hidden => {
        Object.defineProperty(d, 'hidden', { value: hidden, configurable: true });
        d.dispatchEvent(new w.Event('visibilitychange'));
    };
    async function start() {
        const n = requests.length;
        button.click();
        await turn();
        assert.equal(requests.length, n + 1);
        requests[n].grant();
        await turn();
        assert.equal(recorders.at(-1)?.state, 'recording');
        assert.ok(button.closest('.vf-take').classList.contains('is-rec'));
        assert.ok(other.disabled && play.disabled);
    }
    function idle() {
        assert.ok(requests.every(r => r.track.readyState === 'ended'), '마이크 해제');
        assert.ok(!button.disabled && !other.disabled, '다시 녹음할 수 있음');
        assert.equal(find('.vf-take.is-rec, .vf-take.metering'), null);
        if (sessionAPI) assert.equal(session.type, 'playback');
    }
    return { w, find, session, modes, requests, recorders, faults, urls, played,
        button, other, play, touch, hide, start, idle };
}

test('마이크 안내를 수락하고 녹음, 정지, 듣기', async t => {
    const f = await fixture(t, { guide: true });
    f.button.click();
    await turn();
    assert.equal(f.requests.length, 0);
    f.find('.vf-sheet [data-act="ok"]').click();
    await turn();
    assert.equal(f.requests.length, 1);
    assert.ok(f.requests[0].constraints.audio);
    f.requests[0].grant();
    await turn();
    assert.equal(f.recorders[0].state, 'recording');
    assert.equal(f.session.type, 'play-and-record');
    f.touch();
    assert.equal(f.session.type, 'play-and-record', '녹음 중 터치해도 재생 전용으로 바뀌지 않음');
    f.button.click();
    await turn();
    f.idle();
    assert.ok(!f.play.disabled);
    f.play.click();
    await turn();
    assert.equal(f.urls.get(f.played.at(-1))?.size, 4);
});

test('마이크 안내를 이미 본 경우, 시작 클릭이 document까지 전달돼도 녹음 모드 유지', async t => {
    const f = await fixture(t);
    f.button.click();
    await turn();
    assert.equal(f.requests.length, 1);
    const i = f.modes.indexOf('play-and-record');
    assert.ok(i >= 0);
    assert.ok(!f.modes.slice(i).includes('playback'), f.modes.join(' → '));
    f.requests[0].grant();
    await turn();
    assert.equal(f.recorders[0].state, 'recording');
    f.touch();
    assert.equal(f.session.type, 'play-and-record');
    f.button.click();
    await turn();
    f.idle();
});

test('첫 안내 수락 뒤 마이크 응답이 늦어도 2초 주기 점검이 녹음 모드를 해제하지 않음', async t => {
    const ticks = [];
    const f = await fixture(t, { guide: true, ticks });
    f.button.click();
    await turn();
    f.find('.vf-sheet [data-act="ok"]').click();
    await turn();
    assert.equal(f.session.type, 'play-and-record');
    assert.ok(ticks.length);
    for (const tick of ticks) tick();
    assert.equal(f.session.type, 'play-and-record');
    f.requests[0].grant();
    await turn();
    assert.equal(f.recorders[0].state, 'recording');
    f.button.click();
    await turn();
    f.idle();
});

async function retryMic(f, reason) {
    f.button.click();
    await turn();
    assert.equal(f.requests.length, 1);
    assert.equal(typeof f.requests[0].constraints.audio, 'object');
    f.requests[0].deny(reason);
    await turn();
    assert.equal(f.requests.length, 2, reason + ' 이후 기본 입력으로 한 번만 재시도');
    assert.equal(f.requests[1].constraints.audio, true);
    assert.equal(f.recorders.length, 0);
}

for (const reason of ['OverconstrainedError', 'NotReadableError', 'AbortError']) {
    test(reason + ' 이후 기본 마이크로 녹음 성공', async t => {
        const f = await fixture(t);
        await retryMic(f, reason);
        f.requests[1].grant();
        await turn();
        assert.equal(f.recorders[0].state, 'recording');
        assert.equal(f.session.type, 'play-and-record');
        f.button.click();
        await turn();
        f.idle();
        assert.ok(!f.play.disabled);
    });
}

test('기본 마이크도 실패하면 안내 후 사용자가 다시 시작할 수 있음', async t => {
    const f = await fixture(t);
    await retryMic(f, 'NotReadableError');
    f.requests[1].deny('NotReadableError');
    await turn();
    assert.equal(f.requests.length, 2);
    assert.equal(f.recorders.length, 0);
    assert.match(f.find('.vf-toast.show')?.textContent || '', /NotReadableError/);
    f.idle();
    await f.start();
    f.button.click();
    await turn();
    f.idle();
});

test('권한 거부 시 안내하고 재요청하지 않음', async t => {
    const f = await fixture(t);
    f.button.click();
    await turn();
    f.requests[0].deny('NotAllowedError');
    await turn();
    assert.ok(f.find('.vf-sheet'));
    assert.equal(f.requests.length, 1);
    assert.equal(f.recorders.length, 0);
    f.idle();
});

test('첫 안내에서 나중에 선택 시 마이크 요청도 녹음도 없음', async t => {
    const f = await fixture(t, { guide: true });
    f.button.click();
    await turn();
    f.find('.vf-sheet-later').click();
    await turn();
    assert.equal(f.requests.length, 0);
    assert.equal(f.recorders.length, 0);
    f.idle();
});

test('마이크 첫 안내 중 앱을 나갔다 돌아오면 이전 요청은 취소됨', async t => {
    const f = await fixture(t, { guide: true });
    f.button.click();
    await turn();
    assert.ok(f.find('.vf-sheet'));
    f.hide(true);
    f.hide(false);
    f.find('.vf-sheet [data-act="ok"]')?.click();
    await turn();
    assert.equal(f.requests.length, 0);
    assert.equal(f.recorders.length, 0);
    f.idle();
});

test('이미 종료된 마이크 트랙으로 녹음을 시작하지 않음', async t => {
    const f = await fixture(t);
    f.button.click();
    await turn();
    f.requests[0].track.stop();
    f.requests[0].grant();
    await turn();
    assert.equal(f.recorders.length, 0);
    assert.ok(f.play.disabled);
    f.idle();
});

test('녹음기 생성 후 start()가 예외를 던져도 정리 후 재시도 가능', async t => {
    const f = await fixture(t);
    f.faults.start = true;
    f.button.click();
    await turn();
    f.requests[0].grant();
    await turn();
    assert.ok(f.recorders.length > 0);
    assert.ok(f.play.disabled);
    f.idle();
    f.faults.start = false;
    await f.start();
    f.button.click();
    await turn();
    f.idle();
    assert.ok(!f.play.disabled);
});

for (const [name, empty] of [['비어 있는 녹음', true], ['녹음기 오류 후 도착한 일부 데이터', false]]) {
    test(name + '에도 기존 녹음 유지', async t => {
        const f = await fixture(t);
        await f.start();
        f.button.click();
        await turn();
        f.play.click();
        await turn();
        const first = f.played.at(-1);
        assert.ok(f.urls.has(first));
        await f.start();
        if (empty) {
            f.faults.bytes = '';
            f.button.click();
        } else f.recorders.at(-1).end(new f.w.DOMException('capture failed', 'UnknownError'));
        await turn();
        assert.ok(f.urls.has(first));
        assert.ok(!f.play.disabled);
        f.play.click();
        await turn();
        assert.deepEqual(f.played, [first, first]);
        f.idle();
    });
}

test('마이크 응답 전 두 칸을 연속으로 눌러도 요청과 녹음은 한 번', async t => {
    const f = await fixture(t);
    f.button.click();
    f.button.click();
    f.other.click();
    await turn();
    assert.equal(f.requests.length, 1);
    f.requests[0].grant();
    await turn();
    assert.equal(f.recorders.length, 1);
    assert.equal(f.recorders[0].state, 'recording');
    f.button.click();
    await turn();
    f.idle();
});

test('음정 엔진과 audioSession API가 없어도 비교 녹음과 재생은 독립적으로 실행', async t => {
    const f = await fixture(t, { sessionAPI: false });
    delete f.w.Tone;
    await f.start();
    f.touch();
    f.button.click();
    await turn();
    f.idle();
    f.play.click();
    await turn();
    assert.equal(f.urls.get(f.played.at(-1))?.size, 4);
});

test('화면 켜기 기능에서 예외가 나도 획득한 마이크로 녹음', async t => {
    const f = await fixture(t);
    f.w.acquireWakeLock = () => { throw new Error('wake lock unavailable'); };
    await f.start();
    f.button.click();
    await turn();
    f.idle();
    assert.ok(!f.play.disabled);
});

test('두 칸 모두 녹음한 뒤 30초 넘게 앱을 벗어나도 미리보기 자동 갱신 없이 재생 가능', async t => {
    const appEvents = {};
    const f = await fixture(t, { appEvents });
    await f.start();
    f.button.click();
    await turn();
    f.other.click();
    await turn();
    f.requests[1].grant();
    await turn();
    f.other.click();
    await turn();
    f.idle();
    assert.ok(!f.find('.vf-ab-btn').disabled);
    f.hide(true);
    appEvents.appStateChange({ isActive: false });
    const later = f.w.Date.now() + 31000;
    f.w.Date.now = () => later;
    f.hide(false);
    // jsdom은 location.reload 호출을 jsdomError로 보고한다. fixture 종료 시 오류 목록을 검사한다.
    appEvents.appStateChange({ isActive: true });
    f.play.click();
    await turn();
    f.find('[data-slot="after"] .vf-play-btn').click();
    await turn();
    assert.equal(new Set(f.played).size, 2);
    for (const url of f.played) assert.equal(f.urls.get(url)?.size, 4);
});

test('앱이 숨겨진 뒤 마이크 요청이 실패해도 재요청하지 않음', async t => {
    const f = await fixture(t);
    f.button.click();
    await turn();
    f.hide(true);
    f.hide(false);
    f.requests[0].deny('NotReadableError');
    await turn();
    assert.equal(f.requests.length, 1);
    assert.equal(f.recorders.length, 0);
    f.idle();
});

for (const [name, leave, back] of [
    ['탭 이동', f => f.find('.vf-tab[data-tab="today"]').click(), f => f.find('.vf-tab[data-tab="pitch"]').click()],
    ['백그라운드 전환', f => f.hide(true), f => f.hide(false)],
]) {
    test(name + ' 이후 늦게 받은 마이크는 녹음하지 않고 해제', async t => {
        const f = await fixture(t);
        f.button.click();
        await turn();
        leave(f);
        back(f);
        f.requests[0].grant();
        await turn();
        assert.equal(f.recorders.length, 0);
        f.idle();
        await f.start();
        leave(f);
        await turn();
        f.idle();
    });
}
