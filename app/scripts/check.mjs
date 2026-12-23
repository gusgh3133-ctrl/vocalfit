// 앱 화면 점검: www/index.html을 가상 브라우저(jsdom)에서 열어 탭·화면·88건반이 제대로 붙는지 확인.
// 실제 소리와 마이크는 확인하지 못함 (휴대폰에서 직접 시험해야 함).
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const www = path.join(appDir, 'www');
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? '  ✓ ' : '  ✗ ') + msg); if (!cond) failed++; };

// 1) 문법 검사: 앱 전용 스크립트와 index.html 안의 스크립트
const html = fs.readFileSync(path.join(www, 'index.html'), 'utf8');
const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
for (const [name, src] of [
    ['app/app.js', fs.readFileSync(path.join(www, 'app/app.js'), 'utf8')],
    ['app/piano88.js', fs.readFileSync(path.join(www, 'app/piano88.js'), 'utf8')],
    ...inline.map((s, i) => [`index.html 스크립트 ${i + 1}`, s]),
]) {
    try { new vm.Script(src, { filename: name }); ok(true, '문법: ' + name); }
    catch (e) { ok(false, '문법: ' + name + ' → ' + e.message); }
}

// 2) 파일 확인
ok(fs.existsSync(path.join(www, 'vendor/Tone.js')), 'Tone.js 앱 안에 있음');
ok(fs.readdirSync(path.join(www, 'assets/grand-piano')).filter(f => f.endsWith('.mp3')).length === 30, '그랜드 피아노 샘플 30개');
for (const f of ['vf-plus.js', 'first-warmup.js', 'pitch-piano.js']) ok(fs.existsSync(path.join(www, f)), '웹앱 파일 들어감: ' + f);
for (const f of ['practice.js', 'routine-admin.js']) ok(!fs.existsSync(path.join(www, f)) && !html.includes(f), '서버가 필요한 웹 기능은 앱에서 뺌: ' + f);
ok(!/https:\/\/(cdnjs|tonejs\.github\.io|fonts\.googleapis)/.test(html), '외부 서버 의존 없음');

// 3) 가상 브라우저에서 화면 구성 확인
const errors = [];
const vc = new VirtualConsole();
vc.on('jsdomError', e => errors.push(e.message));
const dom = new JSDOM(html, {
    url: 'https://localhost/',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    virtualConsole: vc,
});
const w = dom.window;
// jsdom에 없는 기능 흉내
w.scrollTo = () => {};
w.HTMLElement.prototype.scrollTo = function (o) { if (o && typeof o.left === 'number') this.scrollLeft = o.left; };
Object.defineProperty(w.HTMLElement.prototype, 'clientWidth', { get() { return this.classList && this.classList.contains('vf-p88-wrap') ? 360 : 0; } });
w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
class FakeNode { connect() { return this; } disconnect() {} }
w.AudioContext = w.webkitAudioContext = class extends FakeNode {
    constructor() { super(); this.state = 'suspended'; this.sampleRate = 48000; this.currentTime = 0; this.destination = new FakeNode(); }
    resume() { return Promise.resolve(); } createGain() { return Object.assign(new FakeNode(), { gain: { value: 1 } }); }
    createBuffer() { return {}; } createBufferSource() { return Object.assign(new FakeNode(), { start() {} }); }
};

let gumCalls = 0;
Object.defineProperty(w.navigator, 'mediaDevices', { value: { getUserMedia: () => { gumCalls++; return Promise.reject(new Error('no mic')); } } });

// Tone.js는 실제 오디오가 필요해서 빼고, 가짜 Tone 객체를 넣음
const toneStub = 'window.Tone = new Proxy({}, { get: () => function(){ return new Proxy({}, { get: () => () => {} }); } });';
const scripts = [toneStub, ...inline,
    fs.readFileSync(path.join(www, 'app/piano88.js'), 'utf8'),
    fs.readFileSync(path.join(www, 'app/app.js'), 'utf8')];
for (const s of scripts) {
    try { w.eval(s); } catch (e) { errors.push(e.message); }
}
w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
await new Promise(r => setTimeout(r, 300));

const d = w.document;
ok(errors.length === 0, '실행 오류 없음' + (errors.length ? ' → ' + errors.slice(0, 3).join(' | ') : ''));
const tabs = [...d.querySelectorAll('.vf-tabbar .vf-tab')].map(b => b.textContent.trim());
ok(tabs.join(',') === '오늘,루틴,연습,음정,더보기', '하단 탭 5개: ' + tabs.join(' · '));
ok(d.getElementById('today-section').classList.contains('active'), '첫 화면은 오늘');
ok(d.querySelectorAll('#today-section .vf-tut-list li').length === 5 && d.querySelector('.vf-tut-n').textContent === '0/5', '오늘: 처음 5단계 체크리스트 0/5');
ok(!!d.querySelector('#today-section .vf-cond') && !d.querySelector('#routine-section .vf-cond') && !!d.querySelector('#routine-section .vf-cond-mini'), '목 상태 고르기는 오늘 화면, 루틴에는 한 줄 요약');
ok(!d.querySelector('.vf-tut-list li.now .vf-tut-go'), '1단계는 바로 위 목 상태를 누르라고만 안내 (버튼 없음)');
d.querySelector('#today-section [data-cond="okay"]').click();
ok(d.querySelector('.vf-tut-n').textContent === '1/5' && d.querySelector('.vf-tut-list li.now .vf-tut-go').dataset.go === 'routine', '목 상태 고르면 1단계 체크, 다음은 루틴');
ok(d.querySelector('#routine-section .vf-rec-on') && /보통/.test(d.querySelector('.vf-cond-mini').textContent), '고른 목 상태가 루틴 추천에 반영');
d.querySelector('.vf-tut-list li.now .vf-tut-go').click();
ok(d.getElementById('routine-section').classList.contains('active') && d.getElementById('wu-body').classList.contains('open'), '따라 하기 → 루틴 화면, 워밍업 1 펼침');
for (const id of ['routine', 'exercise', 'riff', 'pitch', 'record', 'spectrogram', 'more'])
    ok(d.querySelector(`#${id}-section > .vf-guide p`)?.textContent.length > 10, '화면 안내 한 줄: ' + id);
w.switchTab('game');
ok(d.getElementById('routine-section').classList.contains('active') && !d.querySelector('#game-section.active'), '미니게임으로 가는 길은 루틴으로 돌림');
ok(/#game-section\s*\{\s*display:\s*none/.test(fs.readFileSync(path.join(www, 'app/app.css'), 'utf8')), '미니게임 화면 숨김');
ok(d.getElementById('routine-section').classList.contains('active'), '없는 화면은 루틴으로');

const clickTab = id => d.querySelector(`.vf-tab[data-tab="${id}"]`).click();
clickTab('practice');
ok(d.getElementById('exercise-section').classList.contains('active'), '연습 탭 → 발성 연습');
const seg = () => [...d.querySelectorAll('.vf-seg .vf-seg-btn')];
ok(seg().map(b => b.textContent).join(',') === '발성 연습,리프', '연습 탭 위쪽 전환: 발성 연습 / 리프');
seg()[1].click();
ok(d.getElementById('riff-section').classList.contains('active'), '리프로 전환');
ok(d.querySelector('.vf-riff-lv .active')?.dataset.lv === '1', '리프는 처음에 입문만');
clickTab('pitch');
ok(d.getElementById('pitch-section').classList.contains('active'), '음정 탭 → 음정 체크');
ok(seg().map(b => b.textContent).join(',') === '음정 체크,녹음 비교', '음정 탭 순서: 음정 체크 / 녹음 비교 (심화 분석은 웹처럼 숨김)');
seg()[1].click();
ok(d.getElementById('record-section').classList.contains('active'), '음정 탭 → 녹음 비교');
clickTab('practice');
ok(d.getElementById('riff-section').classList.contains('active'), '연습 탭으로 돌아오면 마지막에 본 리프');
clickTab('pitch'); seg()[0].click();

const keys = d.querySelectorAll('.vf-p88-keys .pk');
ok(keys.length === 88, '88건반: 건반 ' + keys.length + '개');
ok(d.querySelectorAll('.vf-p88-keys .pk-w').length === 52, '흰 건반 52개');
ok(d.querySelectorAll('.vf-p88-strip .sk').length === 88, '위쪽 전체 띠 88개');
const p88 = d.getElementById('vf-p88');
ok(p88 && d.getElementById('note-big').closest('.card').compareDocumentPosition(p88) & w.Node.DOCUMENT_POSITION_FOLLOWING, '건반은 음이름·센트 아래');

w.dispatchEvent(new w.CustomEvent('vf:pitch', { detail: { midi: 69, cents: 4, freq: 440 } }));
const a4 = d.querySelector('.pk[data-midi="69"]');
ok(a4.classList.contains('is-live') && a4.classList.contains('in-tune'), 'A4(440Hz, +4센트) 초록으로 표시');
w.dispatchEvent(new w.CustomEvent('vf:pitch', { detail: { midi: 70, cents: -30, freq: 455 } }));
ok(!a4.classList.contains('is-live') && d.querySelector('.pk[data-midi="70"]').classList.contains('off'), 'A#4 -30센트 빨강, 이전 음 해제');
const wrap = d.querySelector('.vf-p88-wrap');
w.dispatchEvent(new w.CustomEvent('vf:pitch', { detail: { midi: 84, cents: 0, freq: 1046 } }));
ok(wrap.scrollLeft > 0, '높은 음(C6)을 따라 건반이 옮겨감 (scrollLeft ' + Math.round(wrap.scrollLeft) + ')');
w.dispatchEvent(new w.CustomEvent('vf:pitch', { detail: null }));
ok(!d.querySelector('.pk.is-live'), '소리가 멈추면 표시 해제');
d.querySelector('.pk[data-midi="60"]').click();
ok(d.querySelector('.pk[data-midi="60"]').classList.contains('is-target') && !d.querySelector('.vf-p88-target').hidden, 'C4 누르면 목표 음 표시');

clickTab('more');
ok(d.getElementById('more-section').classList.contains('active'), '더보기 목록');
const items = [...d.querySelectorAll('#more-section .vf-li b')].map(b => b.textContent);
ok(items.join(',') === '연습 기록,레슨 과제,셀프 평가 ↗,코치 피드백 신청,코노대결 ↗,참고사항,용어 풀이,스튜디오,설정,앱 정보', '더보기 항목: ' + items.join(' · '));
ok(/vocalfitpro\.com\/\?tab=practice/.test(d.querySelector('#more-section a.vf-li:not(.voice-check-link):not(.vf-kono-link)')?.getAttribute('href') || ''), '코치 피드백 신청은 웹 개인 피드백으로');
ok(/vocalfitpro\.com\/\?tab=kono/.test(d.querySelector('#more-section a.vf-kono-link')?.getAttribute('href') || ''), '코노대결은 웹 코노대결로');
d.querySelector('#more-section [data-go="studio"]').click();
ok(d.getElementById('studio-section').classList.contains('active') && d.querySelector('.vf-appbar').classList.contains('has-back'), '스튜디오 화면 + 뒤로 버튼');
d.querySelector('.vf-back').click();
ok(d.getElementById('more-section').classList.contains('active'), '뒤로 → 더보기');
ok(d.getElementById('studio-section').textContent.includes('인증'), 'ViP "인증" 문구 그대로');
d.querySelector('#more-section [data-go="about"]').click();
ok(d.getElementById('about-section').textContent.includes('Salamander') && d.getElementById('about-section').textContent.includes('CC BY 3.0'), '앱 정보에 피아노 소리 출처');

ok(!!d.querySelector('.vf-intro') && d.querySelectorAll('.vf-intro-step').length === 4, '처음 실행하면 안내 4장');
const next = d.querySelector('.vf-intro-next');
d.querySelector('.vf-intro [data-voice="female"]').click();
next.click(); next.click(); next.click(); next.click();
ok(!d.querySelector('.vf-intro'), '안내 4장 넘기면 닫힘');
ok(w.localStorage.getItem('vf.voice') === 'female' && w.localStorage.getItem('vf.introDone') === '1', '목소리 선택과 안내 완료를 기기에 저장');
ok(!d.querySelector('.vf-tab[data-tab="game"]'), '게임 탭 없음');

ok(gumCalls === 0, '마이크는 시작 버튼 없이는 요청하지 않음 (요청 ' + gumCalls + '번)');

// 4) 미리보기 모드 로더 (홈페이지 index.html 안): 홈페이지에서는 아무 일도 안 하고, 앱에서만 앱 화면 파일을 불러옴
ok(!html.includes('vf-app-loader'), '앱 안의 버전에는 미리보기 로더 없음');
const rawHtml = fs.readFileSync(path.join(appDir, '..', 'index.html'), 'utf8');
const loader = (rawHtml.match(/<!-- vf-app-loader:[\s\S]*?<script>([\s\S]*?)<\/script>/) || [])[1];
ok(!!loader, '홈페이지 index.html에 미리보기 로더 있음');
const runLoader = native => {
    const dm = new JSDOM(rawHtml.replace(/<script[\s\S]*?<\/script>/g, ''), { url: 'https://deploy-preview-2--spectacular-boba-97863e.netlify.app/', runScripts: 'outside-only' });
    if (native !== undefined) dm.window.Capacitor = { isNativePlatform: () => native };
    dm.window.eval(loader);
    const dd = dm.window.document;
    return {
        cls: dd.documentElement.className,
        css: [...dd.querySelectorAll('link[href^="app/"]')].map(l => l.getAttribute('href')),
        js: [...dd.querySelectorAll('script[src^="app/"]')].map(x => x.getAttribute('src')),
        vp: dd.querySelector('meta[name="viewport"]').content,
    };
};
const web = runLoader(undefined), webCap = runLoader(false), live = runLoader(true);
ok(!web.cls.includes('vf-app') && !web.js.length && !web.css.length, '홈페이지(일반 브라우저)에서는 아무것도 안 바뀜');
ok(!webCap.js.length, '앱이 아닌 환경에서는 불러오지 않음');
ok(live.cls.includes('vf-app') && live.css.join() === 'app/src/app.css' && live.js.join() === 'app/src/piano88.js,app/src/app.js', '앱 미리보기 모드에서는 앱 화면 파일을 순서대로 불러옴');
ok(live.vp.includes('viewport-fit=cover'), '미리보기 모드에서도 화면 끝까지 사용');
for (const f of ['app/src/app.css', 'app/src/piano88.js', 'app/src/app.js'])
    ok(fs.existsSync(path.join(appDir, '..', f)), '미리보기가 불러올 파일 있음: ' + f);
console.log(failed ? `\n✗ ${failed}개 실패` : '\n모두 통과');
process.exit(failed ? 1 : 0);
