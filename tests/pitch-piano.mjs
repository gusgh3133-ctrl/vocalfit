// Pure local pitch harness. Only static pitch markup and the indicated page functions are loaded.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createContext, runInContext, Script } from 'node:vm';
import { pathToFileURL } from 'node:url';
const read = file => readFile(new URL('../' + file, import.meta.url),'utf8');
const [html, pianoJS, css] = await Promise.all(['index.html','pitch-piano.js','pitch-piano.css'].map(read));
const section = (s,e) => {
    const i = html.indexOf(s), j = html.indexOf(e,i);
    assert.ok(i >= 0 && j > i, s);
    return html.slice(i,j);
};
const markup = section('<section id="pitch-section"', '</section>') + '</section>';
const player = new Script(
    section('const NOTE_EN ', 'const SCALES =') +
    section('function midiToTone(', 'function buildProgSequence(') +
    section('function stopMic()', 'function getRangeHint()') +
    section('const PRACTICE_NOTES =', 'async function ensurePianoReady()') +
    section('async function startPitchCheck(', "document.addEventListener('DOMContentLoaded'") +
    pianoJS + '\nrenderNoteGrid()'
);
test('keyboard mounted without bindings to mic permissions, persistence or network', () => {
    assert.ok(markup.includes('id="pitch-piano"') && markup.includes('id="pc-note-grid"'));
    assert.ok(html.includes('src="pitch-piano.js"') && html.includes('href="pitch-piano.css"'));
    assert.match(html,/vfPitchPiano\?\.setActive\(tab === 'pitch'\)/);
    assert.doesNotMatch(pianoJS, /\b(getUserMedia|vfGetMic|startMic|startPitchCheck|localStorage|sessionStorage|fetch)\b|vf:pitch/);
    assert.match(css, /overflow-x: auto/);
    assert.match(css, /min-width: 1080px/);
});

const modulePath = process.env.VF_JSDOM_MODULE;
const {JSDOM} = await import(modulePath ? pathToFileURL(modulePath).href : 'jsdom').catch(error => {
    if (modulePath || error.code !== 'ERR_MODULE_NOT_FOUND') throw error;
    return {};
});
const domTest = (name, fn) => test(name, {skip: !JSDOM && 'requires local jsdom'}, fn);
const flush = () => new Promise(resolve => setImmediate(resolve));
function fixture() {
    const {window} = new JSDOM(markup);
    const document = window.document;
    const $ = sel => document.querySelector(sel);
    const key = midi => document.querySelectorAll('.pp-key')[midi - 33];
    const tones = [], releases = [], mic = [], timers = new Map();
    const source = {
        fftSize: 2048, hz:440,
        getFloatTimeDomainData(buf) {
            for (let i = 0; i < buf.length; i++) buf[i] = .5 * Math.sin(2*Math.PI*this.hz*i/44100);
        },
        disconnect() {},
    };
    const timer = (fn,ms) => {timers.set(fn,ms); return fn;};
    const clear = fn => timers.delete(fn);
    const ctx = createContext({
        document, currentTab:'pitch', pianoReady:true, isMicOn:false, audioCtx:{sampleRate:44100},
        analyser:source, noteHistory:[], lastHistNote:'', lastHistTime:0, pitchTimer:null,
        setTimeout:timer, clearTimeout:clear, setInterval:timer, clearInterval:clear,
        VF:{ctx:{sampleRate:44100}}, vfGetMic: async () => {mic.push(true); return {analyser:source};},
        vfReleaseMic: () => {}, vfToneStart: async () => {}, ensurePianoReady: async () => true,
        piano:{
            triggerAttack: note => tones.push(note),
            triggerRelease: note => releases.push(note),
            releaseAll: () => releases.push('all'),
        },
    });
    player.runInContext(ctx);
    const run = code => runInContext(code,ctx);
    const tick = ms => {
        const pair = [...timers].find(([,duration]) => duration===ms);
        assert.ok(pair, 'missing ' + ms + ' ms timer');
        pair[0]();
    };
    return {ctx, window, document, $, key, tones, releases, mic, source, run, tick};
}

domTest('the full detected range is reachable with white and black keys and a single tab stop', () => {
    const {window,document,$,key} = fixture();
    const buttons = [...document.querySelectorAll('button.pp-key')];
    assert.equal($('#pitch-piano').hidden, false);
    assert.equal(buttons.length, 57);
    assert.equal(buttons.filter(b => b.classList.contains('pp-black')).length, 23);
    assert.equal(buttons.filter(b => !b.tabIndex).length, 1);
    assert.equal(key(60).textContent, 'C4');
    assert.equal(key(60).style.getPropertyValue('--slot'), '16');
    assert.equal(key(61).style.getPropertyValue('--slot'), '17');
    assert.equal(key(62).style.getPropertyValue('--slot'), '17');
    assert.equal(document.querySelectorAll('.pc-note-cell').length, 30);
    key(60).dispatchEvent(new window.KeyboardEvent('keydown', {key:'ArrowRight'}));
    assert.equal(document.activeElement, key(61));
    key(61).dispatchEvent(new window.KeyboardEvent('keydown', {key:'End'}));
    assert.equal(document.activeElement, key(89));
});

domTest('narrow keyboard centers an off-screen voice and cancels a sounding key when hidden', async () => {
    const {ctx,window,document,$,key,releases} = fixture();
    const viewport = $('.pp-scroll');
    Object.defineProperties(viewport,{scrollWidth:{value:1292}, clientWidth:{value:320}});
    viewport.getBoundingClientRect = () => ({left:0, right:320});
    key(69).getBoundingClientRect = () => ({left:800, right:838});
    ctx.vfPitchPiano.showInput(69);
    assert.equal(viewport.scrollLeft,659);
    ctx.vfPitchPiano.showInput(69);
    assert.equal(viewport.scrollLeft,659);
    key(69).click(); await flush();
    Object.defineProperty(document,'hidden',{value:true});
    document.dispatchEvent(new window.Event('visibilitychange'));
    assert.deepEqual(releases,['A4']);
    assert.equal($('.pp-played'),null);
});

domTest('key clicks play without a mic, handle sharps and release just the selected note', async () => {
    const {ctx, key, tones, releases, mic, run, $, tick} = fixture();
    key(60).click(); await flush();
    assert.deepEqual(tones,['C4']);
    assert.equal($('.pp-played'),key(60));
    key(63).click(); await flush();
    assert.deepEqual(tones,['C4','Eb4']);
    assert.equal($('#pp-output').textContent,'D#4');
    assert.deepEqual(releases,['C4']);
    tick(900);
    assert.deepEqual(releases,['C4','Eb4']);
    assert.equal($('.pp-played'),null);
    assert.equal(run('pcsState'),'idle');
    assert.deepEqual(mic,[]);
    assert.equal(ctx.isMicOn,false);
});

domTest('synthetic voice, matching selected key, silence and stop stay independent', async () => {
    const {ctx, key, source, $, document} = fixture();
    ctx.isMicOn = true;
    ctx.detectPitch();
    assert.equal($('#note-big').textContent,'A4');
    assert.equal($('.pp-heard'),key(69));
    key(69).click(); await flush();
    assert.equal($('.pp-heard.pp-played'),key(69));
    source.hz = 277.18;
    ctx.detectPitch();
    assert.equal($('#pp-input').textContent,'C#4');
    assert.equal($('.pp-heard'),key(61));
    assert.equal(document.querySelectorAll('.pp-heard').length,1);
    source.hz = 0;
    ctx.detectPitch();
    assert.equal($('.pp-heard'),null);
    assert.equal($('.pp-played'),key(69));
    source.hz = 220;
    ctx.detectPitch();
    assert.equal($('.pp-heard'),key(57));
    ctx.stopMic();
    assert.equal($('.pp-heard'),null);
});

domTest('only the latest pending key plays, leaving the tab cancels it and audio failures can be retried', async () => {
    const {ctx,key,tones,releases,$} = fixture();
    const pending = [];
    ctx.ensurePianoReady = () => new Promise(resolve => pending.push(resolve));
    key(48).click(); await flush();
    key(55).click(); await flush();
    pending.pop()(); await flush();
    pending.pop()(); await flush();
    assert.deepEqual(tones,['G3']);
    key(60).click(); await flush();
    assert.deepEqual(releases,['G3']);
    ctx.currentTab='routine'; ctx.vfPitchPiano.setActive(false);
    ctx.currentTab='pitch'; ctx.vfPitchPiano.setActive(true);
    pending.pop()(); await flush();
    assert.deepEqual(tones,['G3']);
    ctx.ensurePianoReady = async () => {throw Error('synthetic');};
    key(63).click(); await flush();
    assert.match($('#pp-status').textContent,/다시/);
    ctx.ensurePianoReady = async () => true;
    key(65).click(); await flush();
    assert.deepEqual(tones,['G3','F4']);
    assert.equal($('#pp-status').textContent,'');
});

domTest('the separate three-second check blocks interfering clicks and preserves measurement', async () => {
    const {ctx,key,tones,mic,$,run,tick} = fixture();
    key(48).click(); await flush();
    await ctx.startPitchCheck(69);
    assert.equal(run('pcsState'),'playing');
    assert.equal($('.pp-played'),null);
    key(50).click(); await flush();
    assert.deepEqual(tones,['C3','A4']);
    tick(1000); tick(1000);
    assert.deepEqual(mic,[]);
    tick(1000); await flush();
    assert.equal(run('pcsState'),'recording');
    assert.deepEqual(mic,[true]);
    key(60).click(); await flush();
    assert.deepEqual(tones,['C3','A4']);
    tick(80);
    assert.equal($('.pp-heard'),key(69));
    assert.equal(run('pcsSamples.length'),1);
    ctx.resetPCS();
    assert.equal($('.pp-heard'),null);
    key(50).click(); await flush();
    assert.deepEqual(tones,['C3','A4','D3']);
});
