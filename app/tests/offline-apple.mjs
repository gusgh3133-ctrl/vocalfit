// Local JSDOM checks on built Apple assets. Use a synthesizer stub with no microphone or network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const { JSDOM } = await import(process.env.VF_JSDOM_MODULE ? pathToFileURL(process.env.VF_JSDOM_MODULE).href : 'jsdom');
const resource = path => readFile(new URL('../www/app/'+path, import.meta.url),'utf8');
const app = await resource('app.js'), keys = await resource('piano88.js');
const policy = (await readFile(new URL('../src/privacy.html', import.meta.url),'utf8')).trim();

function device(t, width = 768, height = 1024) {
    const dom = new JSDOM('<main></main>',{url:'https://fixture.invalid/',runScripts:'outside-only'});
    t.after(()=>dom.window.close());
    const w = dom.window;
    Object.assign(w, {innerWidth:width, innerHeight:height});
    w.HTMLElement.prototype.scrollTo = function(o){ this.scrollLeft=o.left; };
    Object.defineProperty(w.HTMLElement.prototype,'clientWidth',{get(){return w.innerWidth - 64;}});
    const requests = [], notes = [];
    w.fetch = () => { requests.push('network'); throw Error('Network forbidden'); };
    w.piano = {triggerAttackRelease(name){ notes.push(name); }};
    return {w,doc:w.document,requests,notes};
}

test('packaged app exposes the full local notice and support address offline', t => {
    const {w,doc,requests} = device(t);
    const at = app.lastIndexOf("    if (document.readyState === 'loading')");
    assert.ok(at > 0 && !app.includes('__VF_LOCAL_PRIVACY__') && !app.includes('__APP_VERSION__'));
    w.eval(app.slice(0,at)+"document.body.append(buildMore(),buildAbout());})();");
    const summary=doc.querySelector('.vf-privacy summary');
    summary.click();
    assert.ok(summary.parentElement.open);
    const reference = new JSDOM(policy);
    t.after(()=>reference.window.close());
    assert.equal(doc.querySelector('.vf-policy-body').textContent,reference.window.document.body.textContent);
    assert.ok(doc.querySelector('.vf-policy a[href="mailto:vocalfit@naver.com"]'));
    assert.equal(doc.querySelectorAll('.vf-policy form,.vf-policy iframe,.vf-policy script').length,0);
    assert.deepEqual(requests,[]);
});

for(const [width,height] of [[375,667],[768,1024],[1024,768],[1180,820]]) {
    test('piano zoom, playback, target and live highlight at simulated '+width+'x'+height, t => {
        const {w,doc,requests,notes}=device(t,width,height);
        const main=doc.querySelector('main');
        w.eval(keys);
        const kb=w.VFPiano88;
        kb.mount(main);kb.mount(main);
        assert.equal(doc.querySelectorAll('.pk').length,88);
        const s=kb._state, wrap=s.wrap, select=q=>doc.querySelector(q);
        const center=()=>(wrap.scrollLeft+wrap.clientWidth/2)/s.kw;
        const start=center(), size=s.kw;
        const zoomIn=select('[data-zoom="in"]'),zoomOut=select('[data-zoom="out"]');
        zoomIn.click();
        assert.ok(s.kw>size && Math.abs(center()-start)<.001);
        s.keyEls[61].click();
        assert.deepEqual(notes,['C#4']);
        const pitch=midi=>w.dispatchEvent(new w.CustomEvent('vf:pitch',{detail:{midi,cents:0}}));
        pitch(69);
        assert.ok(s.keyEls[69].classList.contains('is-live'));
        for(let n=0;n<16;n++)zoomIn.click();
        assert.ok(zoomIn.disabled && s.visibleWhites===7);
        for(let n=0;n<24;n++)zoomOut.click();
        assert.ok(zoomOut.disabled && s.visibleWhites<=36 && s.kw>=14);
        assert.equal(s.target,61);
        assert.ok(s.keyEls[69].classList.contains('is-live'));
        pitch(NaN);
        assert.equal(s.current,null);
        select('.vf-p88-target-x').click();
        assert.equal(s.target,null);
        assert.deepEqual(requests,[]);
    });
}
