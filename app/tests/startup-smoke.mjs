// Run after building www. No real network, OS storage, audio or native bridge.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';
const { JSDOM, ResourceLoader, VirtualConsole } = await import(
    process.env.VF_JSDOM_MODULE ? pathToFileURL(process.env.VF_JSDOM_MODULE).href : 'jsdom'
);
// Phone, iPad portrait and iPad landscape / Mac window widths.
const builds = [{width:390,native:true},{width:820,native:true},{width:1180,native:true}];
for (const {width,native} of builds) test((native ? 'bundled iOS '+width : 'web '+width)+' boots, finishes onboarding and navigates all tabs offline', async t => {
    const asset = path => readFile(new URL((native ? '../www/' : '../../student-release/student-web/') + path, import.meta.url));
    const base = native ? 'capacitor://localhost/' : 'https://student-test.invalid/';
    const files = new Map(), prefs = new Map(), denied = [], errors = [];
    for (const path of ['app/app.css','app/app.js','app/piano88.js','app/drums.js']) files.set(base + path, await asset(path));
    // Same-folder web files the bundled page links to (vf-plus, first-warmup, pitch-piano ...),
    // plus the coach feedback and kono screens taken from the web (app/web/).
    const page = (await asset('index.html')).toString();
    for (const [, path] of page.matchAll(/<(?:script|link)[^>]+(?:src|href)="([^"#?:]+\.(?:js|css))"/g))
        if ((path.startsWith('app/web/') || !path.startsWith('app/')) && path !== 'vendor/Tone.js') files.set(base + path, await asset(path));
    // Replace the audio library at its original position in the parser sequence.
    files.set(base + 'vendor/Tone.js', Buffer.from('window.Tone = {start: async () => {}};'));
    class LocalOnly extends ResourceLoader {
        fetch(url) {
            if (files.has(url)) return Promise.resolve(files.get(url));
            denied.push('external resource');
            return null;
        }
    }
    function block() { denied.push('network or device access'); throw new Error('Blocked in smoke test'); }
    const vc = new VirtualConsole();
    vc.on('jsdomError', e => errors.push(e.type || 'jsdomError'));
    vc.on('error', (msg,e) => errors.push(['app error',e?.name,e?.stack?.split('\n')[1]]));
    let splashHidden = false;
    const plugins = {
        Preferences: {
            get: async ({key}) => ({value: prefs.get(key) ?? null}),
            set: async ({key,value}) => { prefs.set(key,value); }
        },
        SplashScreen: {hide: async () => { splashHidden = true; }},
        LocalNotifications: {addListener() {}, cancel: async () => {}, requestPermissions: block, schedule: block},
        Browser: {open:block}, Haptics: {impact: async () => {}}
    };
    const dom = new JSDOM(await asset('index.html'), {
        url:base, virtualConsole:vc, pretendToBeVisual:true, resources:new LocalOnly(), runScripts:'dangerously',
        beforeParse(w) {
            if (native) w.Capacitor = {isNativePlatform:() => true, getPlatform:() => 'ios', registerPlugin:k => plugins[k]};
            Object.assign(w, {innerWidth:width,innerHeight:850});
            for (const key of ['fetch','XMLHttpRequest','WebSocket','EventSource','open','Worker','RTCPeerConnection']) w[key] = block;
            w.navigator.sendBeacon = block;
            w.navigator.mediaDevices = {getUserMedia:block};
            for (const name of ['localStorage','sessionStorage']) {
                const mem = new Map();
                Object.defineProperty(w, name, {value:{
                    getItem:k => mem.get(k) ?? null, setItem:(k,v) => mem.set(k,String(v)),
                    removeItem:k => mem.delete(k), clear:() => mem.clear(), get length() { return mem.size; }
                }});
            }
            w.scrollTo = w.HTMLElement.prototype.scrollTo = w.HTMLElement.prototype.scrollIntoView = () => {};
            w.HTMLMediaElement.prototype.play = async () => {};
            w.HTMLMediaElement.prototype.pause = w.HTMLMediaElement.prototype.load = () => {};
            w.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, {get:() => () => {}});
            w.AudioContext = w.webkitAudioContext = class {state = 'running'; async resume() {}};
        }
    });
    t.after(() => dom.window.close());
    const doc = dom.window.document;
    const one = s => doc.querySelector(s);
    const all = s => Array.from(doc.querySelectorAll(s));
    const click = s => { assert.ok(one(s), s); one(s).click(); };
    const screen = id => assert.deepEqual(all('.section.active').map(el => el.id), [id + '-section']);
    const tab = (id, page = id) => {
        click('.vf-tab[data-tab="' + id + '"]');
        assert.equal(one('.vf-tab[aria-selected=true]').dataset.tab,id);
        screen(page);
    };
    for (let i = 0; i < 100 && !(native ? splashHidden : one('.vf-intro')); i++) await wait(25);
    assert.deepEqual(errors, []);
    assert.ok((!native || splashHidden) && !one('.vf-crash'));
    if (!native) {
        assert.equal(all('.vf-student, input[type=password], #vf-set-haptic, #vf-set-remind, #vf-reload').length,0);
        assert.match(one('#about-section').textContent,/이 브라우저에만/);
        assert.ok(one('link[rel=manifest]'));
        assert.ok(one('meta[http-equiv="Content-Security-Policy"]'));
    }
    assert.deepEqual(all('.vf-tab').map(b => b.dataset.tab), ['today','routine','practice','pitch','inst','more']);
    screen('today');
    for (let i = 0; i < 4; i++) {
        assert.equal(one('.vf-intro-step:not([hidden])').dataset.step,String(i));
        click('.vf-intro-next');
    }
    assert.equal(one('.vf-intro'), null);
    assert.equal(native ? prefs.get('introDone') : dom.window.localStorage.getItem('vf.introDone'),'1');
    tab('routine');
    tab('practice','exercise');
    click('.vf-seg-btn:not(.active)');
    screen('riff');
    await wait(100);
    tab('pitch');
    assert.equal(all('#pitch-section .pk').length,88);
    assert.deepEqual(all('.vf-seg-btn').map(b => b.textContent),['음정 체크','녹음 비교']);
    click('.vf-seg-btn:not(.active)');
    screen('record');
    tab('inst','piano');
    assert.equal(all('#piano-section .pk').length,88);
    assert.deepEqual(all('.vf-seg-btn').map(b => b.textContent),['피아노','드럼']);
    click('.vf-seg-btn:not(.active)');
    screen('drum');
    assert.equal(all('#drum-section .vf-dr-list .vf-chip').length,9);
    tab('pitch','record');
    click('.vf-seg-btn:not(.active)');
    screen('pitch');
    assert.equal(all('#pitch-section .pk').length,88);
    tab('more');
    assert.ok(!one('#more-section .voice-check-link') && one('#more-section [data-go="practice"]'));
    click('#more-section [data-go="settings"]');
    screen('settings');
    click('.vf-back');
    screen('more');
    tab('today');
    await wait(100);
    assert.deepEqual(errors, []);
    assert.deepEqual(denied, []);
});
