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
const categoryError = 'AudioSession category is not compatible with audio capture.';

async function fixture(t, {
    guide = false, ticks, sessionAPI = true, appEvents = {}, sessionConflict, freshDevices = false, readOnly = false,
} = {}) {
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
        getUserMedia(constraints) {
            const track = Object.assign(new w.EventTarget(), {
                kind: 'audio', readyState: 'live', enabled: true, muted: false,
                stop() { this.readyState = 'ended'; },
            });
            const stream = {
                getTracks: () => [track], getAudioTracks: () => [track],
                get active() { return track.readyState === 'live'; },
            };
            // WebKit은 JS의 type 값이 아니라 내부 categoryOverride를 검사한다.
            // 첫 요청에서만 직전 playback이 남은 상황을 주입한다. 기기에서의 발생 여부는 별도 확인한다.
            const effectiveType = sessionConflict && session.type === 'play-and-record' ? 'playback' : session.type;
            const request = { constraints, track, mode: session.type, effectiveType };
            requests.push(request);
            if (sessionConflict && !['auto', 'play-and-record'].includes(effectiveType)) {
                track.stop();
                const error = new w.DOMException(categoryError, 'InvalidStateError');
                if (sessionConflict === 'sync') throw error;
                return new Promise((_, reject) => queueMicrotask(() => reject(error)));
            }
            return new Promise((resolve, reject) => {
                request.grant = () => resolve(stream);
                request.deny = (name, message = 'mic unavailable') => {
                    track.stop();
                    reject(new w.DOMException(message, name));
                };
            });
        },
    };
    // 전역 객체에 덧붙인 함수가 유지되지 않는 조건을 모의한다. 실제 iOS 동작을 가정하지 않는다.
    if (freshDevices) {
        const devices = w.navigator.mediaDevices;
        Object.defineProperty(w.navigator, 'mediaDevices', { get: () => ({ ...devices }) });
    }
    if (readOnly) Object.freeze(w.navigator.mediaDevices);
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
            if (faults.start) throw new w.DOMException('start failed', faults.start);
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

// 마이크 모드를 바꾸고 재요청하는 짧은 타이머(최대 50ms)가 끝날 때까지 기다린다.
async function settleMic() {
    await turn();
    await new Promise(resolve => setTimeout(resolve, 75));
}

for (const [label, sessionConflict] of [['동기 예외', 'sync'], ['비동기 거절', 'async']]) {
    test('오디오 세션 충돌 ' + label + ' 후 같은 입력 조건으로 auto에서 한 번만 재시도', async t => {
        const ticks = [];
        const f = await fixture(t, { sessionConflict, ticks });
        f.button.click();
        await settleMic();
        assert.deepEqual(f.requests.map(r => r.mode), ['play-and-record', 'auto']);
        assert.deepEqual(f.requests.map(r => r.effectiveType), ['playback', 'auto']);
        assert.equal(typeof f.requests[0].constraints.audio, 'object');
        assert.deepEqual(f.requests[1].constraints, f.requests[0].constraints);
        assert.equal(f.recorders.length, 0);
        f.button.click();
        f.other.click();
        f.touch();
        for (const tick of ticks) tick();
        assert.equal(f.session.type, 'auto');
        f.requests[1].grant();
        await turn();
        assert.equal(f.recorders.length, 1);
        assert.equal(f.recorders[0].state, 'recording');
        f.touch();
        for (const tick of ticks) tick();
        assert.equal(f.session.type, 'auto');
        f.button.click();
        await turn();
        assert.equal(f.requests.length, 2);
        assert.ok(!f.play.disabled);
        f.idle();
    });
}

test('마이크 객체가 달라져도 녹음용 모드로 요청하고 충돌 시 한 번만 복구', async t => {
    const f = await fixture(t, { freshDevices: true, sessionConflict: 'async' });
    f.button.click();
    await settleMic();
    const message = f.find('[data-slot="before"] .vf-meter-msg').textContent;
    assert.deepEqual(f.requests.map(r => r.mode), ['play-and-record', 'auto'], message);
    assert.equal(message, '');
    f.requests[1].grant();
    await turn();
    assert.equal(f.recorders[0].state, 'recording');
    f.button.click();
    await turn();
    f.play.click();
    await turn();
    assert.equal(f.urls.get(f.played.at(-1))?.size, 4);
    f.idle();
});

test('마이크 객체가 달라져도 안내를 건너뛰지 않고 나중에를 누르면 요청하지 않음', async t => {
    const f = await fixture(t, { guide: true, freshDevices: true });
    f.button.click();
    await turn();
    assert.equal(f.requests.length, 0);
    f.find('.vf-sheet-later').click();
    await turn();
    assert.equal(f.requests.length, 0);
    f.idle();
});

test('전역 마이크 함수가 읽기 전용이어도 녹음 비교는 안내, 녹음, 정지 가능', async t => {
    const f = await fixture(t, { guide: true, readOnly: true });
    f.button.click();
    await turn();
    assert.equal(f.requests.length, 0);
    f.find('.vf-sheet [data-act="ok"]').click();
    await turn();
    assert.equal(f.requests.length, 1);
    assert.equal(f.requests[0].mode, 'play-and-record');
    f.requests[0].grant();
    await turn();
    assert.equal(f.recorders[0].state, 'recording');
    f.button.click();
    await turn();
    f.idle();
});

for (const change of ['입력 조건 복제', '예외 재생성']) {
    test('녹음은 초기화 후 추가된 전역 함수(' + change + ')에 의존하지 않고 기기 오류에서 복구', async t => {
        const f = await fixture(t, { sessionConflict: 'sync' });
        const md = f.w.navigator.mediaDevices;
        const original = md.getUserMedia.bind(md);
        let calls = 0;
        md.getUserMedia = async c => {
            calls++;
            if (change === '입력 조건 복제') return original({ ...c });
            try { return await original(c); }
            catch (e) { throw new f.w.DOMException(e.message, e.name); }
        };
        f.button.click();
        await settleMic();
        assert.deepEqual(f.requests.map(r => r.mode), ['play-and-record', 'auto'],
            f.find('[data-slot="before"] .vf-meter-msg').textContent);
        assert.equal(calls, 0);
        f.requests[1].grant();
        await turn();
        assert.equal(f.recorders[0].state, 'recording');
        f.button.click();
        await turn();
        f.idle();
    });
}

test('세션 상태 조회 실패가 실제 기기 오류를 덮지 않으며 불확실할 때 추가 요청을 하지 않음', async t => {
    const f = await fixture(t);
    Object.defineProperty(f.session, 'state', {
        get() { throw new f.w.DOMException('state unavailable', 'InvalidStateError'); },
    });
    f.button.click();
    await turn();
    f.requests[0].deny('InvalidStateError', categoryError);
    await settleMic();
    assert.equal(f.requests.length, 1);
    const detail = f.find('[data-slot="before"] .vf-meter-msg').textContent;
    assert.match(detail, /InvalidStateError · 오디오 모드 · 기기 요청 1회/);
    assert.doesNotMatch(detail, /미러링|요청 준비/);
    f.idle();
});

test('첫 안내 표시 중 발생한 예외를 기기 오류로 분류하거나 미러링으로 단정하지 않음', async t => {
    const f = await fixture(t, { guide: true });
    const body = f.w.document.body;
    const append = body.appendChild.bind(body);
    body.appendChild = node => {
        if (node.classList?.contains('vf-sheet')) throw new f.w.DOMException('sheet failed', 'InvalidStateError');
        return append(node);
    };
    f.button.click();
    await settleMic();
    assert.equal(f.requests.length, 0);
    const detail = f.find('[data-slot="before"] .vf-meter-msg').textContent;
    assert.match(detail, /InvalidStateError · 마이크 안내/);
    assert.doesNotMatch(detail, /미러링|기기 요청/);
    f.idle();
});

test('음정용 일반 마이크도 첫 안내를 거치며 녹음 비교와 사용 여부를 공유', async t => {
    const f = await fixture(t, { guide: true });
    const first = f.w.navigator.mediaDevices.getUserMedia({ audio: true });
    await turn();
    assert.equal(f.requests.length, 0);
    f.find('.vf-sheet [data-act="ok"]').click();
    await turn();
    assert.equal(f.requests[0].mode, 'play-and-record');
    f.requests[0].grant();
    const stream = await first;
    stream.getTracks().forEach(t => t.stop());
    await f.start();
    assert.equal(f.find('.vf-sheet'), null);
    f.button.click();
    await turn();
    f.idle();
});

test('문서가 활성 상태가 아니라는 InvalidStateError는 자동 재요청하지 않음', async t => {
    const f = await fixture(t);
    f.button.click();
    await turn();
    f.requests[0].deny('InvalidStateError', 'Document is not fully active');
    await settleMic();
    assert.equal(f.requests.length, 1);
    assert.equal(f.recorders.length, 0);
    const msg = f.find('[data-slot="before"] .vf-meter-msg').textContent;
    assert.match(msg, /문서 비활성 · 기기 요청 1회/);
    assert.doesNotMatch(msg, /미러링/);
    f.idle();
});

test('미리보기 버전과 두 번째 칸에 표시되는 세션 오류의 원인을 구분', async t => {
    const f = await fixture(t);
    assert.match(f.find('#record-section .vf-rec-note').textContent, /녹음 미리보기 v4/);
    f.other.click();
    await turn();
    f.requests[0].deny('InvalidStateError', categoryError);
    await settleMic();
    assert.equal(f.requests.length, 2);
    f.requests[1].deny('InvalidStateError', categoryError);
    await settleMic();
    assert.equal(f.requests.length, 2);
    const msg = f.find('[data-slot="after"] .vf-meter-msg').textContent;
    assert.match(msg, /InvalidStateError · 오디오 모드 · 기기 요청 2회/);
    assert.doesNotMatch(msg, /미러링/);
    assert.equal(f.find('[data-slot="before"] .vf-meter-msg').textContent, '');
    f.idle();
});

for (const mode of ['미지원', '중단', '변경 거부']) {
    test('오디오 세션 ' + mode + ' 상태에서 InvalidStateError를 반복 요청하지 않음', async t => {
        const f = await fixture(t, { sessionAPI: mode !== '미지원' });
        if (mode === '중단') f.session.state = 'interrupted';
        if (mode === '변경 거부') {
            Object.defineProperty(f.session, 'type', {
                get() { return f.modes.at(-1); },
                set(v) { if (v === 'auto') throw new Error('unavailable'); f.modes.push(v); },
            });
        }
        f.button.click();
        await turn();
        f.requests[0].deny('InvalidStateError', categoryError);
        await settleMic();
        assert.equal(f.requests.length, 1);
        assert.equal(f.recorders.length, 0);
        assert.match(f.find('.vf-toast.show').textContent, /InvalidStateError/);
        f.idle();
    });
}

test('기본 입력 재시도가 InvalidStateError여도 세 번째 요청을 보내지 않음', async t => {
    const f = await fixture(t);
    await retryMic(f, 'NotReadableError');
    f.requests[1].deny('InvalidStateError', categoryError);
    await settleMic();
    assert.equal(f.requests.length, 2);
    assert.equal(f.recorders.length, 0);
    f.idle();
});

test('시스템 권한 창으로 잠시 비활성화된 뒤 허용한 경우 재요청 없이 시작', async t => {
    const appEvents = {};
    const f = await fixture(t, { appEvents, sessionConflict: 'async' });
    f.button.click();
    await settleMic();
    assert.equal(f.requests.length, 2);
    appEvents.appStateChange({ isActive: false });
    appEvents.appStateChange({ isActive: true });
    f.requests[1].grant();
    await turn();
    assert.equal(f.recorders[0]?.state, 'recording');
    f.button.click();
    await turn();
    f.idle();
});

test('문서가 보이더라도 앱이 백그라운드로 전환되면 늦은 스트림은 해제하고 자동 시작하지 않음', async t => {
    const appEvents = {};
    const f = await fixture(t, { appEvents });
    f.button.click();
    await turn();
    appEvents.appStateChange({ isActive: false });
    appEvents.pause();
    f.button.click();
    appEvents.appStateChange({ isActive: true });
    f.requests[0].grant();
    await turn();
    assert.equal(f.requests.length, 1);
    assert.equal(f.recorders.length, 0);
    f.idle();
});

test('두 번의 InvalidStateError 후 원인 미확인 표시, 기존 녹음 유지, 직접 재시도 가능', async t => {
    const f = await fixture(t);
    await f.start();
    f.button.click();
    await turn();
    f.play.click();
    await turn();
    const first = f.played.at(-1);
    assert.ok(f.urls.has(first));
    f.button.click();
    await turn();
    f.requests[1].deny('InvalidStateError', '');
    await settleMic();
    assert.equal(f.requests.length, 3);
    assert.equal(f.requests[2].mode, 'auto');
    f.requests[2].deny('InvalidStateError', '');
    await settleMic();
    assert.equal(f.requests.length, 3, '두 번째 실패 뒤 세 번째 요청 없음');
    assert.equal(f.recorders.length, 1, '실패한 재녹음에서는 녹음기 생성 안 함');
    assert.match(f.find('.vf-toast.show')?.textContent || '', /InvalidStateError/);
    const message = f.find('[data-slot="before"] .vf-meter-msg')?.textContent || '';
    assert.match(message, /InvalidStateError/);
    assert.doesNotMatch(message, /미러링|요청 준비/);
    assert.match(message, /상태 미확인 · 기기 요청 2회/);
    f.idle();
    f.play.click();
    await turn();
    assert.deepEqual(f.played, [first, first]);
    assert.ok(f.urls.has(first));
    await f.start();
    assert.doesNotMatch(f.find('[data-slot="before"] .vf-meter-msg').textContent, /InvalidStateError/);
    f.button.click();
    await turn();
    assert.ok(!f.play.disabled);
    f.idle();
});

test('auto 재시도 중 마이크를 거부하면 권한 안내만 표시하고 추가로 요청하지 않음', async t => {
    const f = await fixture(t, { sessionConflict: 'async' });
    f.button.click();
    await settleMic();
    assert.equal(f.requests.length, 2);
    f.requests[1].deny('NotAllowedError');
    await settleMic();
    assert.ok(f.find('.vf-sheet'));
    assert.equal(f.find('.vf-toast.show'), null);
    assert.equal(f.requests.length, 2);
    assert.equal(f.recorders.length, 0);
    f.idle();
});

for (const [label, leave, back] of [
    ['탭 이동', f => f.find('.vf-tab[data-tab="today"]').click(), f => f.find('.vf-tab[data-tab="pitch"]').click()],
    ['백그라운드 전환', f => f.hide(true), f => f.hide(false)],
    ['페이지 이탈', f => f.w.dispatchEvent(new f.w.Event('pagehide')), f => f.w.dispatchEvent(new f.w.Event('pageshow'))],
]) {
    test('세션 충돌 후 재시도 대기 중 ' + label + ' 후 복귀해도 자동으로 녹음하지 않음', async t => {
        const f = await fixture(t);
        f.button.click();
        await turn();
        // 재시도 타이머가 등록된 직후, 콜백이 실행되기 전에 화면을 벗어났다가 돌아온다.
        const schedule = f.w.setTimeout.bind(f.w);
        let left = false;
        f.w.setTimeout = (fn, ms = 0, ...args) => {
            if (ms <= 50 && !left) {
                f.w.setTimeout = schedule;
                queueMicrotask(() => { leave(f); back(f); left = true; });
            }
            return schedule(fn, ms, ...args);
        };
        f.requests[0].deny('InvalidStateError', categoryError);
        await settleMic();
        assert.ok(left, '재시도 전에 화면을 전환할 기회가 있어야 함');
        assert.equal(f.requests.length, 1);
        assert.equal(f.recorders.length, 0);
        f.idle();
    });
}

test('auto 재시도에서 늦게 받은 마이크는 화면 이탈 후 바로 해제', async t => {
    const f = await fixture(t, { sessionConflict: 'async' });
    f.button.click();
    await settleMic();
    assert.equal(f.requests.length, 2);
    f.hide(true);
    f.hide(false);
    f.requests[1].grant();
    await settleMic();
    assert.equal(f.requests.length, 2);
    assert.equal(f.recorders.length, 0);
    f.idle();
});

test('MediaRecorder.start()의 InvalidStateError는 마이크 재요청 없이 정리', async t => {
    const f = await fixture(t);
    f.faults.start = 'InvalidStateError';
    f.button.click();
    await turn();
    f.requests[0].grant();
    await settleMic();
    assert.equal(f.requests.length, 1);
    assert.equal(f.recorders.length, 1);
    assert.ok(f.play.disabled);
    f.idle();
});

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
    f.faults.start = 'NotSupportedError';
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

// 음량계만 가상 시간으로 진행한다. 녹음 버튼과 녹음기·재생 경로는 위와 같다.
async function meterFixture(t) {
    const f = await fixture(t);
    const { w } = f;
    const frames = new Map();
    let id = 0, now = w.performance.now(), phase = 0, input, ctx;
    w.requestAnimationFrame = fn => { frames.set(++id, fn); return id; };
    w.cancelAnimationFrame = key => frames.delete(key);
    w.AudioContext = class {
        constructor() { ctx = this; this.state = 'running'; this.currentTime = 0; }
        createMediaStreamSource(stream) {
            this.sourceStream = stream;
            return { connect() {}, disconnect() {} };
        }
        createAnalyser() {
            return { disconnect() {}, getFloatTimeDomainData(buf) {
                if (input === 'error') throw new Error('meter unavailable');
                if (input === 'zero') return buf.fill(0);
                if (input === 'flat') return buf.fill(0.0002);
                if (input === 'invalid') return buf.fill(NaN);
                // 입력값은 사인파의 RMS dBFS. frozen은 같은 파형만 반복한다.
                const fixed = input === 'frozen';
                const scale = Math.SQRT2 * 10 ** ((fixed ? -70 : input) / 20);
                if (!fixed) phase += 0.37;
                for (let i = 0; i < buf.length; i++) buf[i] = scale * Math.sin(2 * Math.PI * i / 100 + phase);
            } };
        }
        async close() { this.state = 'closed'; }
    };
    function feed(value, ms, advance = true) {
        input = value;
        for (let i = 0; i < ms; i += 100) {
            now += 100;
            if (advance) ctx.currentTime += 0.1;
            const tick = [...frames.values()];
            frames.clear();
            for (const fn of tick) fn(now);
        }
    }
    await f.start();
    assert.equal(ctx.sourceStream, f.recorders[0].stream);
    const card = f.button.closest('.vf-take');
    const msg = card.querySelector('.vf-meter-msg'), bar = card.querySelector('.vf-meter i');
    function noWarning() {
        assert.equal(msg.textContent, '');
        assert.ok(!card.dataset.level);
    }
    return { ...f, card, msg, bar, feed, noWarning, frames, ctx, track: f.requests[0].track };
}

for (const value of ['zero', 'flat', 'frozen', 'invalid']) {
    test('음량계 측정 불가(' + value + ')를 작은 목소리로 판단하지 않고 정상 입력 때 복구', async t => {
        const f = await meterFixture(t);
        f.feed(value, 5500);
        f.noWarning();
        assert.ok(f.card.classList.contains('metering'), '입력이 없어도 막대 자리를 유지');
        assert.equal(parseFloat(f.bar.style.width), 0);
        f.feed(-20, 400);
        assert.ok(f.card.classList.contains('metering') && parseFloat(f.bar.style.width) > 40);
        f.noWarning();
        assert.equal(f.recorders[0].state, 'recording');
        f.button.click();
        await turn();
        f.play.click();
        await turn();
        assert.equal(f.urls.get(f.played.at(-1))?.size, 4);
        f.idle();
    });
}

for (const state of ['suspended', 'interrupted', 'clock', 'muted', 'disabled']) {
    test('음량계 중단(' + state + ') 전후의 작은 입력을 이어서 누적하지 않음', async t => {
        const f = await meterFixture(t);
        f.feed(-70, 2200);
        if (state === 'muted') f.track.muted = true;
        else if (state === 'disabled') f.track.enabled = false;
        else if (state !== 'clock') f.ctx.state = state;
        f.feed(-70, 5000, state !== 'clock');
        f.noWarning();
        f.ctx.state = 'running';
        f.track.muted = false;
        f.track.enabled = true;
        f.feed(-70, 2200);
        f.noWarning();
        f.feed(-70, 2200);
        assert.equal(f.card.dataset.level, 'quiet');
        f.button.click();
        await turn();
        f.idle();
    });
}

test('작은 발성과 정상 발성 뒤의 긴 쉼에서 거리 안내가 나오지 않음', async t => {
    const f = await meterFixture(t);
    f.feed(-53, 5000);
    f.noWarning();
    assert.ok(parseFloat(f.bar.style.width) > 5);
    f.feed(-25, 1000);
    f.feed(-72, 6000);
    f.noWarning();
    f.feed(-3, 100);
    assert.equal(f.card.dataset.level, 'loud');
    f.feed(-23, 1500);
    f.noWarning();
    f.button.click();
    await turn();
    f.idle();
});

test('지속적으로 매우 작은 유효 신호만 중립적으로 한 번 안내하고 회복 시 지움', async t => {
    const f = await meterFixture(t);
    f.feed(-70, 3800);
    f.noWarning();
    f.feed(-70, 600);
    assert.equal(f.card.dataset.level, 'quiet');
    assert.match(f.msg.textContent, /듣기/);
    assert.doesNotMatch(f.msg.textContent, /가까이|안 들려|크게 내/);
    const displayed = f.msg.firstChild;
    f.feed(-70, 1000);
    assert.equal(f.msg.firstChild, displayed, '같은 문구로 aria-live를 매 프레임 갱신하지 않음');
    f.feed(-35, 100);
    f.noWarning();
    f.button.click();
    await turn();
    f.idle();
});

test('음량계 읽기 오류가 나도 녹음·듣기가 유지되고 다음 칸은 새로 측정', async t => {
    const f = await meterFixture(t);
    f.feed(-20, 500);
    const late = [...f.frames.values()].at(-1);
    f.feed('error', 100);
    assert.equal(f.recorders[0].state, 'recording');
    assert.equal(f.ctx.state, 'closed');
    assert.equal(f.track.readyState, 'live');
    assert.ok(!f.card.classList.contains('metering'));
    f.button.click();
    await turn();
    f.play.click();
    await turn();
    const saved = f.played.at(-1);
    f.other.click();
    await turn();
    f.requests[1].grant();
    await turn();
    f.feed(-70, 4600);
    late(99999);
    f.noWarning();
    assert.equal(f.other.closest('.vf-take').dataset.level, 'quiet');
    assert.equal(f.frames.size, 1);
    f.other.click();
    await turn();
    assert.equal(f.frames.size, 0);
    assert.equal(f.requests.length, 2);
    // 웹앱의 무음 WAV도 URL이 생기므로 두 칸의 듣기 버튼이 재생하는 파일을 직접 확인한다.
    f.find('[data-slot="after"] .vf-play-btn').click();
    await turn();
    const second = f.played.at(-1);
    assert.notEqual(second, saved);
    for (const url of [saved, second]) {
        assert.equal(f.urls.get(url)?.type, 'audio/mp4');
        assert.equal(f.urls.get(url)?.size, 4);
    }
    f.play.click();
    await turn();
    assert.equal(f.played.at(-1), saved);
    f.idle();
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
