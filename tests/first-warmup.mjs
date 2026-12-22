import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const { JSDOM } = await import(process.env.VF_JSDOM_MODULE ? pathToFileURL(process.env.VF_JSDOM_MODULE).href : 'jsdom');
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const code = await readFile(new URL('../first-warmup.js', import.meta.url), 'utf8');
function ui() {
    const dom = new JSDOM(html, {url:'https://example.test', runScripts:'outside-only'});
    const w = dom.window, d = w.document;
    let started = 0, refuse = false;
    const [audio, other] = d.querySelectorAll('#vf-first-warmup audio');
    for (const player of [audio, other]) {
        let paused = true;
        Object.defineProperty(player,'paused',{get:()=>paused});
        player.play = async () => { if (refuse) throw Error('simulated browser rejection'); started++; paused = false; };
        player.pause = () => { paused = true; };
    }
    w.toggleAccordion = id => d.getElementById(id+'-body').classList.toggle('open');
    w.eval(code);
    return {w,d,audio,other,otherButton:d.querySelector('[data-fw-play=d4]'),play:d.querySelector('[data-fw-play]'),more:d.querySelector('[data-fw-more]'),
        status:d.querySelector('[data-fw-status]'), starts:()=>started, refuse:()=>refuse=true};
}
test('listen, stop, finish and replay without creating an exercise record', async () => {
    const {w,audio,play,status,starts}=ui();
    assert.equal(starts(),0);
    play.click(); assert.equal(starts(),1); assert.equal(play.textContent,'정지');
    play.click(); assert.equal(audio.paused,true); assert.match(status.textContent,/멈췄어요/);
    play.click(); audio.dispatchEvent(new w.Event('ended'));
    assert.equal(play.textContent,'남성 G3 듣기'); assert.match(status.textContent,/‘우’로 편하게/);
    play.click(); assert.equal(starts(),3); assert.equal(w.localStorage.length,0);
    w.close();
});
test('opening the full warm-up stops the example and opens without autoplay', () => {
    const {w,d,audio,play,more,starts}=ui();
    play.click(); more.click();
    assert.equal(audio.paused,true);
    assert.ok(d.getElementById('wu-body').classList.contains('open'));
    assert.equal(d.activeElement.id,'wu-play-btn');
    more.click();
    assert.ok(d.getElementById('wu-body').classList.contains('open'));
    assert.equal(starts(),1);
    w.close();
});
test('block overlapping practice and recover from rejected audio', async () => {
    const {w,d,play,status,starts,refuse,audio}=ui();
    w.eval('var wuActive=true, wu2Active=false, hvActive=false, lvActive=false;');
    play.click(); assert.equal(starts(),0); assert.match(status.textContent,/재생 중/);
    w.wuActive=false;
    play.click(); assert.equal(audio.paused,false);
    d.getElementById('wu-play-btn').click(); assert.equal(audio.paused,true);
    refuse(); play.click();
    await new Promise(setImmediate);
    assert.match(status.textContent,/재생하지 못했어요/);
    assert.equal(play.textContent,'남성 G3 듣기');
    w.close();
});

test('switching range stops the first audio and plays the other without overlap', () => {
    const {w,audio,other,play,otherButton,starts,status} = ui();
    assert.match(audio.getAttribute('src'), /g3\.mp3$/);
    assert.match(other.getAttribute('src'), /d4\.mp3$/);
    play.click(); otherButton.click();
    assert.equal(starts(),2);
    assert.equal(audio.paused,true);
    assert.equal(other.paused,false);
    assert.equal(play.textContent,'남성 G3 듣기');
    audio.dispatchEvent(new w.Event('ended'));
    assert.equal(other.paused,false);
    other.dispatchEvent(new w.Event('ended'));
    assert.equal(other.paused,true);
    assert.match(status.textContent,/‘우’로 편하게/);
    w.close();
});
