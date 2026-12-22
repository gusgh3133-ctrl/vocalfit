// Local DOM only; do not fetch the external destination or run page startup.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const { JSDOM } = await import(process.env.VF_JSDOM_MODULE ? pathToFileURL(process.env.VF_JSDOM_MODULE).href : 'jsdom');
const read = f => readFile(new URL('../' + f,import.meta.url),'utf8');
const [html, css, client] = await Promise.all(['index.html','practice.css','practice.js'].map(read));
const assessment = 'https://vocalfit-check.scentedclock512.chatgpt.site/?mode=voice';
test('desktop and mobile categories open the voice assessment, exclude analysis and retain correct tab highlights', t => {
    const dom = new JSDOM(html,{url:'https://local.invalid/',runScripts:'outside-only'});
    t.after(() => dom.window.close());
    const {window:w} = dom, d = w.document;
    const links = d.querySelectorAll('#desk-tabs a.voice-check-link, #mob-more-sheet a.voice-check-link');
    assert.equal(links.length,2);
    for (const a of links) {
        assert.equal(a.href,assessment);
        assert.equal(a.target,'_blank');
        assert.ok(a.relList.contains('noopener'));
        assert.equal(a.getAttribute('onclick')?.includes('switchTab') ?? false,false);
    }
    assert.equal(d.querySelectorAll('button[onclick*="spectrogram"],button[onclick*="selfcheck"]').length,0);
    assert.ok(d.getElementById('spectrogram-section'));
    for (const tab of ['record','history']) {
        const el = d.createElement('button');
        el.className = 'tab';
        el.dataset.vfTab = tab;
        d.querySelector('#desk-tabs [data-screen="pitch"]').after(el);
    }
    Object.assign(w,{currentTab:'routine',wuActive:false,wu2Active:false,hvActive:false,lvActive:false,
        isPlaying:false,riffActive:false,specRunning:false,isMicOn:false,warmupPending:new Map(), riffInit: () => {}, setTimeout: () => {}});
    w.eval(html.slice(html.indexOf('function switchTab('),html.indexOf('// Booking modal')));
    for (const b of d.querySelectorAll('#desk-tabs button.tab')) {
        const id = b.dataset.screen || b.dataset.vfTab;
        assert.ok(id);
        if (!d.getElementById(id+'-section')) {
            const el = d.createElement('div'); el.className='section'; el.id=id+'-section'; d.body.append(el);
        }
        w.switchTab(id);
        assert.equal(d.querySelector('#desk-tabs .tab.active'), b);
        assert.equal(d.querySelectorAll('#desk-tabs .tab.active').length, 1);
    }
    w.toggleMobMore();
    assert.ok(d.querySelector('#mob-more-sheet').classList.contains('open'));
    w.eval(links[1].getAttribute('onclick'));
    assert.ok(!d.querySelector('#mob-more-sheet').classList.contains('open'));
});

test('feedback shortcuts are compact with two columns by default and four on desktop, management stays full width', t => {
    // jsdom's top-level viewport is 1024px wide, so render inside a phone-width iframe to test the default layout.
    const dom = new JSDOM('<iframe width="390" height="844"></iframe>',
        {url:'https://local.invalid/',runScripts:'outside-only'});
    t.after(() => dom.window.close());
    const w = dom.window.document.querySelector('iframe').contentWindow, d = w.document;
    d.open(); d.write('<style>'+css+'</style><section id="practice-section"></section>'); d.close();
    assert.equal(w.innerWidth, 390);
    w.fetch = () => { throw Error('Unexpected request'); };
    let coach = false;
    Object.defineProperty(w,'sessionStorage',{value:{getItem:() => coach ? Symbol() : null}});
    w.eval(client.slice(0,client.lastIndexOf('})();')) + 'window.home = () => {S.view="home";render();};})();');
    w.home();
    const tiles = d.querySelectorAll('.pr-tile');
    assert.deepEqual(Array.from(tiles,b => b.dataset.act), ['write','mine','find']);
    for (const tile of tiles) {
        const style = w.getComputedStyle(tile);
        assert.equal(style.display,'grid');
        assert.ok(!style.aspectRatio || style.aspectRatio === 'auto');
        assert.equal(style.minHeight,'76px');
    }
    assert.match(w.getComputedStyle(d.querySelector('.pr-tiles')).gridTemplateColumns,/repeat\(2,/);
    const media = Array.from(d.styleSheets[0].cssRules).find(rule => rule.conditionText === '(min-width: 768px)' && rule.cssText.includes('.pr-tiles'));
    assert.ok(media?.cssText.includes('repeat(4,'));
    coach = true;
    w.home();
    assert.deepEqual(Array.from(d.querySelectorAll('.pr-tile'),b => b.dataset.act),['manage']);
    assert.equal(w.getComputedStyle(d.querySelector('.pr-tile.admin')).gridColumn,'1 / -1');
});
