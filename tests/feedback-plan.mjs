// node --test tests/feedback-plan.mjs
// Render the real client templates into small form doubles. Only synthetic in-memory posts are reachable.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createContext, runInContext } from 'node:vm';
import { cleanPron } from '../api/_pron.js';

const read = f => readFile(new URL('../' + f, import.meta.url), 'utf8');
const client = await read('practice.js');
const api = (await read('api/practice.js')).replace(/^import .*;$/gm, '').replace('export default ', '');
assert.doesNotMatch(api, /\bimport\b/);
const noop = () => {};
const decode = s => s.replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>').replaceAll('&amp;', '&');
const slot = (i, data = {}) => ({
    scale: 'custom', scaleCustom: '패턴 ' + i, low: '', top: '', bpm: null, reps: '',
    vowel: '발음 ' + i, pron: {mode: 'custom', read: '읽기' + i, feel: 'soft'}, note: '메모 ' + i, ...data,
});

function slotForm(html) {
    const row = {
        dataset: {slot: html.match(/^\d+/)[0]}, fields: {}, extras: {}, buttons: {}, label: {}, warn: {},
        querySelector(q) {
            if (q === '.pf-range-value') return this.label;
            if (q === '.pf-warn') return this.warn;
            return this.fields[q.match(/data-f="(\w+)"/)[1]];
        },
        querySelectorAll(q) {
            if (q === '[data-f]') return Object.values(this.fields);
            if (q === '[data-pfx]') return Object.values(this.extras);
            if (q === '[data-pf="low"], [data-pf="top"]') return this.notes;
            return [];
        },
    };
    for (const [,f,value] of html.matchAll(/<input [^>]*data-f="(\w+)"[^>]*value="([^"]*)"/g)) {
        row.fields[f] = {dataset: {f}, value: decode(value)};
    }
    row.fields.note = {dataset: {f: 'note'}, value: decode(html.match(/data-f="note"[^>]*>(.*?)<\/textarea>/s)[1])};
    if (html.includes('data-pfx="read"')) {
        row.extras.read = {dataset: {pfx:'read'}, value: decode(html.match(/data-pfx="read"[^>]*value="([^"]*)"/)[1])};
        row.extras.feel = {dataset: {pfx:'feel'}, value: html.match(/<option value="([^"]*)" selected/)[1]};
    }
    for (const [,copyPrev] of html.matchAll(/<button type="button"[^>]+data-copy-prev="(\w+)"/g)) {
        row.buttons[copyPrev] = {dataset: {copyPrev}, isConnected:true, closest: () => row, nextElementSibling:{}};
    }
    row.notes = Array.from(html.matchAll(/data-pf="(low|top)" data-v="([^"]*)"/g), ([,pf,v]) => {
        const note = {dataset: {pf,v}, closest: () => row, setAttribute(k, val) { this[k] = val; }};
        note.classList = {toggle: (k, on) => { note[k] = on; }};
        return note;
    });
    return row;
}

function formDocument() {
    const section = {
        rows: [], coach: [], save: {},
        set innerHTML(html) {
            for (const b of this.querySelectorAll('.pr-slot.edit [data-copy-prev]')) b.isConnected = false;
            this.html = html;
            this.rows = html.split('<div class="pr-slot edit" data-slot="').slice(1).map(slotForm);
            this.coach = Array.from(html.matchAll(/data-c="(\w+)"[^>]*>(.*?)<\/textarea>/gs),
                ([,c,v]) => ({dataset:{c}, value:decode(v)}));
            this.actions = Array.from(html.matchAll(/data-act="([^"]+)"/g), ([,act]) => ({dataset:{act}}));
            this.save = this.actions.find(b => b.dataset.act === 'save-plan');
        },
        querySelector(q) {
            if (q === '[data-act=save-plan]') return this.save;
            return this.rows[q.match(/data-slot="(\d+)"/)?.[1]];
        },
        querySelectorAll(q) {
            if (q === '[data-act]') return this.actions;
            if (q === '.pr-slot.edit [data-copy-prev]') return this.rows.flatMap(r => Object.values(r.buttons));
            if (q === '.pr-slot.edit [data-pf]') return this.rows.flatMap(r => r.notes);
            if (q === '.pr-slot.edit [data-f], [data-c]') return this.rows.flatMap(r => Object.values(r.fields)).concat(this.coach);
            if (q === '.pr-slot.edit [data-pfx]') return this.rows.flatMap(r => Object.values(r.extras));
            return [];
        },
    };
    return {
        section, getElementById: id => id === 'practice-section' ? section : null,
        querySelectorAll: q => q === '#practice-section .pr-slot.edit' ? section.rows :
            q === '#practice-section [data-c]' ? section.coach : [],
    };
}

function fixture(admin = true, plan = [slot(1, {bpm:80, reps:'세 번', low:'C#3', top:'D5'}), slot(2)]) {
    const db = {admin, writes:0, calls:[], prompts:[], post: {
        id:'fixture', title:'가상 플랜', nickname:'합성', createdAt:1, seenAt:2, plannedAt:3,
        plan, coachGood:'코치 의견', voices:[{kind:'rec', key:'clip', type:'audio/wav', name:'clip.wav', size:12, uploadedAt:1}],
    }};
    const handler = runInContext(api + '\nhandler', createContext({
        appCors: () => false, cleanPron, validId: id => id === 'fixture', postKey: id => id, sleep: noop,
        isAdmin: () => db.admin, role: () => db.admin ? 'admin' : 'author',
        readBody: req => Buffer.from(req.body), getJSON: () => structuredClone(db.post),
        putJSON: (_,p) => { db.writes++; db.post = structuredClone(p); },
        send: (_,status,data) => ({ok:status === 200, status, json:async () => structuredClone(data)}),
    }));
    const document = formDocument();
    const window = Object.assign(new EventTarget(), {scrollY:0, scrollTo:noop, vfPron: {
        SYLLABLES:['Woo'], CONS_NOTE:{}, CONS_GROUPS:[], VOWELS:[], ENDS:[], FEEL_SHORT:{},
        FEELS:[['','기본'],['soft','평음'],['tense','경음']],
    }});
    const exercise = {};
    const context = createContext({
        SCALE_DATA:{demo:{name:'가상 패턴', summary:'합성'}}, isPlaying:false, resetToStart:noop, closeScaleSheet:noop,
        switchTab: tab => exercise.tab = tab, setScaleType: scale => exercise.scale = scale,
        updateBPM: bpm => exercise.bpm = bpm, getKeys: () => [{midi:48}, {midi:50}], selKey: i => exercise.keyIndex = i,
        window, document, Event, setTimeout:noop, confirm: msg => { db.prompts.push(msg); return !!db.allow; },
        sessionStorage: {
            getItem: k => k === 'vfPracticeAdmin' && db.admin ? Symbol() : null,
            setItem:noop, removeItem: k => { if (k === 'vfPracticeAdmin') db.admin = false; },
        },
        localStorage:{getItem: () => '{"fixture":true}', setItem:noop},
        fetch: async (path,req) => {
            const {action} = JSON.parse(req.body);
            db.calls.push(action);
            assert.equal(path, '/api/practice');
            assert.ok(['open','savePlan'].includes(action));
            if (db.fail) throw Error('가상 저장 실패');
            return handler(req, {});
        },
    });
    runInContext(client.slice(0, client.lastIndexOf('})();')) +
        'window.app = { S, render, act, openPost, collectPlan };})();', context);
    const {S, render, act, openPost, collectPlan} = window.app;
    const ui = document.section;
    const open = async () => {
        await openPost('fixture', db.admin ? Symbol() : true);
        assert.equal(S.view, 'post');
        assert.equal(S.role, db.admin ? 'admin' : 'author');
    };
    return {S, db, ui, open, render, act, exercise, plan: () => structuredClone(collectPlan()),
        copy: (number,group) => ui.rows[number-1].buttons[group].onclick()};
}

test('home follows login and logout, keeps management, user cards and direct destinations intact', async () => {
    const {db, ui, S, render, act} = fixture(false);
    S.posts = [{id:'fixture', nickname:'합성', createdAt:1, newComment:true}];
    const tiles = () => Array.from(ui.html.matchAll(/class="pr-tile [^"]*" data-act="(\w+)"/g), m => m[1]);
    const regular = ['write','mine'];   // '내 글 찾기' 칸은 앱처럼 뺐어요 (화면 자체는 남음)
    await act('home');
    assert.deepEqual(tiles(), regular);
    assert.ok(ui.html.includes('data-open="fixture"') && !ui.html.includes('pr-tips') && !ui.html.includes('녹음 잘하는 법'));
    db.admin = true;
    render();
    assert.deepEqual(tiles(), ['manage','accounts']);
    assert.ok(ui.html.includes('요청 관리') && ui.html.includes('새 소식 1개'));
    assert.ok(!/피드백 신청|내 피드백|내 글 찾기|녹음 잘하는 법|data-open="fixture"/.test(ui.html));
    await ui.actions.find(b => b.dataset.act === 'manage').onclick();
    assert.equal(S.view, 'list');
    assert.ok(ui.html.includes('data-open="fixture"'));
    await act('write');
    assert.ok(ui.html.includes('id="pr-file"') && !ui.html.includes('직접 녹음'));
    await act('home');
    await act('admin-out');
    assert.equal(db.admin, false);
    assert.deepEqual(tiles(), regular);
    await act('find');
    assert.ok(ui.html.includes('내 글 찾기'));
    assert.deepEqual(db.calls, []);
});

test('copy controls only on coach slots 2–5, blocked when stale, busy, signed out or out of bounds', async () => {
    const student = fixture(false);
    await student.open();
    assert.ok(!student.ui.html.includes('data-copy-prev') && !student.ui.save);
    assert.ok(student.ui.html.includes('세 번'));
    const {ui, S, db, open, render, copy, plan} = fixture();
    await open();
    assert.deepEqual(ui.rows.map(r => Object.keys(r.buttons)), [[], ...Array(4).fill(['range','pace'])]);
    for (let n = 1; n < 5; n++) {
        for (const label of ['음역','속도·횟수·세트']) assert.ok(ui.html.includes(n + '번 ' + label + ' 복사 → ' + (n+1) + '번'));
    }
    const before = plan(), btn = ui.rows[1].buttons.pace;
    for (const pos of ['0','5','-1','1.5']) { ui.rows[1].dataset.slot = pos; btn.onclick(); }
    ui.rows[1].dataset.slot = '1';
    btn.dataset.copyPrev = 'constructor'; btn.onclick(); btn.dataset.copyPrev = 'pace';
    S.role = 'author'; copy(2,'pace'); S.role = 'admin';
    db.admin = false; copy(2,'range'); db.admin = true;
    S.busy = true; copy(2,'pace'); render();
    assert.equal((ui.html.match(/data-copy-prev="\w+" disabled/g) || []).length, 8);
    S.busy = false; render(); btn.onclick();
    assert.deepEqual(plan(), before);
    assert.equal(S.dirty, false);
    assert.deepEqual(db.calls, ['open']);
});

test('copies live values in separate groups, preserves unrelated drafts and attachments, edits independently', async () => {
    const {ui, S, db, open, copy, plan} = fixture();
    await open();
    const original = structuredClone(db.post);
    const [a,b] = ui.rows;
    const pending = S.pending = [{name:'local.mp4'}];
    S.cmtDraft = '질문 초안';
    ui.coach[0].value = '코치 초안';
    b.extras.read.value = '변경'; b.extras.feel.value = 'tense';
    b.fields.note.value = '메모 초안'; a.fields.bpm.value = '95';
    const expected = plan();
    copy(2,'pace');
    Object.assign(expected[1], {bpm:'95', reps:'세 번'});
    assert.deepEqual(plan(), expected);
    assert.ok(S.dirty && ui.save.textContent.includes('저장 안 된 변경'));
    copy(2,'range');
    Object.assign(expected[1], {low:'C#3',top:'D5'});
    assert.deepEqual(plan(), expected);
    assert.deepEqual(structuredClone(S.planDraft), expected);
    assert.equal(S.coachDraft.coachGood, '코치 초안');
    assert.equal(S.pending, pending);
    assert.equal(S.cmtDraft, '질문 초안');
    assert.equal(b.label.textContent, '시작 키 C#3 → 탑 노트 D5');
    assert.equal(b.warn.hidden, true);
    assert.deepEqual(b.notes.filter(n => n.on && n['aria-pressed'] === 'true').map(n => n.dataset.v), ['C#3','D5']);
    b.fields.bpm.value = '125'; b.fields.bpm.oninput();
    a.fields.reps.value = '한 번'; a.fields.reps.oninput();
    b.notes.find(n => n.dataset.pf === 'low' && n.dataset.v === 'A3').onclick({preventDefault:noop});
    assert.deepEqual(plan().slice(0,2), [
        {...expected[0],reps:'한 번'}, {...expected[1],bpm:'125',low:'A3'},
    ]);
    assert.deepEqual(S.post, original);
    assert.deepEqual(db.post, original);
    assert.deepEqual(db.calls, ['open']);
    assert.deepEqual(db.prompts, []);
});

test('cancel is atomic even with one blank field, confirm changes only the chosen pair', async () => {
    const {ui, S, db, open, copy, plan} = fixture(true, [
        slot(1,{low:'C5', top:'D4', bpm:200, reps:'세 번'}), slot(2,{low:'C3',top:'F4',reps:'두 번'}),
    ]);
    await open();
    const before = plan();
    copy(2,'pace'); copy(2,'range');
    assert.equal(db.prompts.length, 2);
    assert.match(db.prompts[0], /횟수·세트/);
    assert.match(db.prompts[1], /시작 키, 탑 노트/);
    assert.deepEqual(plan(), before);
    assert.equal(S.dirty, false);
    assert.equal(S.planDraft, null);
    db.allow = true;
    copy(2,'pace'); copy(2,'range');
    Object.assign(before[1], {low:'C5', top:'D4', bpm:'200', reps:'세 번'});
    assert.deepEqual(plan(), before);
    assert.equal(ui.rows[1].warn.hidden, false);
    copy(2,'range'); copy(2,'pace');
    assert.equal(db.prompts.length, 4);
    assert.match(ui.rows[1].buttons.range.nextElementSibling.textContent, /같은 값/);
    assert.deepEqual(db.calls, ['open']);
});

test('blank and invalid sources do not clear fields, slot 5 reads only slot 4 and handles partial copies', async () => {
    const {ui, db, S, open, copy, plan} = fixture(true, [
        slot(1),slot(2),slot(3,{bpm:95}),slot(4),slot(5,{top:'A4',reps:'다섯 번'}),
    ]);
    await open();
    const prev = ui.rows[3].fields, before = plan()[4];
    copy(5,'pace'); copy(5,'range');
    assert.match(ui.rows[4].buttons.pace.nextElementSibling.textContent, /복사할 값이 없어요/);
    prev.reps.value = '한 번';
    for (const v of ['29','201','100.5','1e2']) {
        prev.bpm.value = v; copy(5,'pace');
        assert.match(ui.rows[4].buttons.pace.nextElementSibling.textContent, /30~200/);
    }
    prev.bpm.value = ''; prev.bpm.validity = {badInput:true}; copy(5,'pace');
    prev.low.value = 'D3'; prev.top.value = 'unknown'; copy(5,'range');
    assert.equal(S.dirty, false);
    assert.deepEqual(plan()[4], before);
    prev.bpm.validity.badInput = false;
    prev.bpm.value = '30'; prev.reps.value = '   '; prev.top.value = '';
    copy(5,'pace'); copy(5,'range');
    assert.deepEqual(plan()[4], {...before,bpm:'30',low:'D3'});
    assert.deepEqual(db.prompts, []);
    assert.deepEqual(db.calls, ['open']);
});

test('explicit save and reopen preserve 5-slot schema, custom and combo pronunciation, legacy media and coach text', async () => {
    const {ui, db, S, open, copy, plan} = fixture(true, [
        slot(1,{low:'C2', top:'C6', bpm:90, reps:'3세트'}), slot(2),
        slot(3,{pron:{mode:'combo', c:'M', v:'ah', end:'n', read:'만', feel:'soft'}}),
        slot(4,{pron:{mode:'preset'}, vowel:'Woo'}),slot(5),
    ]);
    await open();
    const old = structuredClone(db.post);
    for (let n = 2; n <= 5; n++) { copy(n,'range'); copy(n,'pace'); }
    const before = plan();
    assert.deepEqual(db.calls, ['open']);
    assert.equal(db.writes, 0);
    await ui.save.onclick();
    assert.equal(S.dirty, false);
    assert.equal(S.planDraft, null);
    assert.equal(db.writes, 1);
    assert.deepEqual(db.post.plan, old.plan.map(s => ({...s,low:'C2',top:'C6',bpm:90,reps:'3세트'})));
    assert.equal(db.post.coachGood, old.coachGood);
    assert.deepEqual(db.post.voices, old.voices);
    await open();
    assert.deepEqual(plan(), before);
    db.admin = false;
    await open();
    assert.ok(!ui.html.includes('data-copy-prev') && ui.html.includes('3세트'));
    assert.deepEqual(db.calls, ['open','savePlan','open','open']);
    assert.equal(db.writes, 1);
});

test('an older plan without pron keeps its own pattern, vowel and note when reopened for practice', async () => {
    const legacy = {scale:'demo', scaleCustom:'기존 패턴', vowel:'냠', note:'기존 메모'};
    const {ui, db, open, act, copy, exercise} = fixture(true, [
        slot(1,{scale:'riff', low:'D3', top:'D5', bpm:88, reps:'두 번'}), legacy,
    ]);
    await open();
    copy(2,'pace'); copy(2,'range');
    assert.deepEqual(db.post.plan[1], legacy);
    await ui.save.onclick();
    const saved = db.post.plan[1];
    for (const [key,value] of Object.entries(legacy)) assert.equal(saved[key], value);
    db.admin = false;
    await open();
    assert.ok(ui.html.includes('data-act="go-practice" data-slot="1"'));
    await act('go-practice', {dataset:{slot:'1'}});
    assert.deepEqual(exercise, {tab:'exercise', scale:'demo', bpm:88, keyIndex:1});
    assert.deepEqual(db.calls, ['open','savePlan','open']);
    assert.equal(db.writes, 1);
});

test('failed save preserves draft for retry, canceling an overwrite does not discard earlier edits', async () => {
    const {ui, db, S, open, copy, plan} = fixture();
    await open();
    copy(2,'range');
    ui.rows[1].fields.bpm.value = '150'; ui.rows[1].fields.bpm.oninput();
    const draft = plan();
    copy(2,'pace');
    assert.deepEqual(structuredClone(S.planDraft), draft);
    db.fail = true;
    await ui.save.onclick();
    assert.equal(db.writes, 0);
    assert.ok(S.dirty && !S.busy);
    assert.equal(S.msg, '가상 저장 실패');
    assert.deepEqual(plan(), draft);
    db.fail = false;
    await ui.save.onclick();
    assert.equal(db.writes, 1);
    assert.equal(db.post.plan[1].bpm, 150);
    await open();
    assert.deepEqual(plan(), draft);
});
