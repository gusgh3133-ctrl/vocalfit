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
ok(!fs.existsSync(path.join(www, 'routine-admin.js')) && !html.includes('routine-admin.js'), '루틴 편집(웹 전용)은 앱에서 뺌');
ok(!fs.existsSync(path.join(www, 'practice.js')) && !html.includes('"practice.js"'), '이 브랜치의 예전 피드백 파일은 빼고');
const SERVER = 'https://www.vocalfitpro.com';
const webJs = {};
for (const f of ['pron.js', 'practice.js', 'kono.js', 'harmony.js', 'harmony.css', 'vendor/blob-client.js', 'practice.css', 'kono.css']) {
    const p = path.join(www, 'app/web', f);
    ok(fs.existsSync(p), '코치 피드백·코노대결 화면 파일 들어감: app/web/' + f);
    if (f.endsWith('.js')) webJs[f] = fs.readFileSync(p, 'utf8');
}
ok(webJs['practice.js'].includes(`'${SERVER}/api/practice'`) && webJs['practice.js'].includes(`handleUploadUrl: '${SERVER}/api/upload'`)
    && webJs['kono.js'].includes(`'${SERVER}/api/kono'`) && !/['"`]\/(?:api|vendor)\//.test(webJs['practice.js'] + webJs['kono.js']), '피드백·코노대결은 운영 서버 주소로 (웹과 같은 계정·기록)');
ok(html.includes('id="kono-section"'), '코노대결 화면 자리');
ok(webJs['kono.js'].includes('cancel-upload') && webJs['kono.js'].includes('올릴 준비 중') && !webJs['kono.js'].includes('자리 맡는'), '코노대결 올리기: 준비 문구, 진행 막대, 취소');
ok(!webJs['practice.js'].includes("tile('find'"), '피드백: 내 글 찾기 없음');
ok(!webJs['practice.js'].includes('한 번 신청하면 받는 것') && !webJs['practice.js'].includes('pr-class-box'), '피드백: 한 번 신청하면 받는 것 상자 없음');
ok(webJs['practice.js'].includes('const showNames = !!adminPw();') && webJs['practice.js'].includes('${showNames && p.realName'), '피드백 목록: 실제 이름은 코치 관리 화면에서만');
ok(webJs['practice.js'].includes('abortSignal: upAbort.signal') && webJs['practice.js'].includes('data-m="cancel"'), '코치 피드백 올리기: 진행 막대, 취소');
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
class FakeNode { connect(n) { return n || this; } disconnect() {} }
let drumHits = 0;
const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} });
w.AudioContext = w.webkitAudioContext = class extends FakeNode {
    constructor() { super(); this.state = 'suspended'; this.sampleRate = 48000; this.currentTime = 0; this.destination = new FakeNode(); }
    resume() { this.state = 'running'; return Promise.resolve(); } createGain() { return Object.assign(new FakeNode(), { gain: param() }); }
    createBuffer(ch, len) { const d = new Float32Array(len || 1); return { getChannelData: () => d }; }
    createBufferSource() { drumHits++; return Object.assign(new FakeNode(), { start() {}, stop() {} }); }
    createOscillator() { drumHits++; return Object.assign(new FakeNode(), { type: '', frequency: param(), start() {}, stop() {} }); }
    createBiquadFilter() { return Object.assign(new FakeNode(), { type: '', frequency: param(), Q: param() }); }
};

let gumCalls = 0;
Object.defineProperty(w.navigator, 'mediaDevices', { value: { getUserMedia: () => { gumCalls++; return Promise.reject(new Error('no mic')); } } });

// 서버 흉내: 계정 로그인, 피드백 목록, 코노대결 목록 (실제 인터넷 없음)
const calls = [];
const reply = (status, j) => Promise.resolve({ ok: status === 200, status, json: async () => j });
w.fetch = (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : {};
    calls.push({ url: String(url), body });
    if (url === SERVER + '/api/account' && body.action === 'login') return reply(200, { token: 'tok_' + 'x'.repeat(30), user: { id: 'tester', nick: '테스터', name: '홍길동', type: 'student', typeLabel: '보컬핏 수강생', isAdmin: false } });
    if (url === SERVER + '/api/account' && body.action === 'lessonList') return reply(200, { lessons: [{ lid: 'a1', date: '2026-12-24', text: '워밍업 2 느리게 매일\n고음에서 턱 힘 빼기', at: 1 }] });
    if (url === SERVER + '/api/account' && body.action === 'adminList') return reply(200, { users: [{ id: 'mina', nick: '고음요정', name: '김민아', type: 'student', typeLabel: '보컬핏 수강생' }, { id: 'other', nick: '비수', name: '박비수', type: 'guest', typeLabel: '비수강생 · 취미' }] });
    if (url === SERVER + '/api/account' && body.action === 'adminLessonList') return reply(200, { lessons: [] });
    if (url === SERVER + '/api/account' && body.action === 'adminSetType') return reply(200, { user: { id: body.id, nick: '고음요정', name: '김민아', type: body.type, typeLabel: body.type === 'student' ? '보컬핏 수강생' : '비수강생' } });
    if (url === SERVER + '/api/account' && body.action === 'adminReset') return reply(200, { tempPassword: '1234' });
    if (url === SERVER + '/api/account' && body.action === 'adminDelete') return reply(200, { ok: true, posts: 0 });
    if (url === SERVER + '/api/account' && body.action === 'adminLessonSave') return reply(200, { lessons: [{ lid: 'n1', date: body.date, text: body.text, at: 2 }] });
    if (url === SERVER + '/api/account') return reply(200, { ok: true });
    if (url === SERVER + '/api/practice') return reply(200, { admin: false, posts: [] });
    if (url === SERVER + '/api/kono') return reply(200, { ready: true, period: { q: '2026Q4', year: 2026, qn: 4, month: '202612' }, limits: { maxBytes: 157286400, maxSec: 90 }, top: [], entries: [], myHearts: [], myMonthEntry: null, prev: { q: '2026Q3', top: [] }, admin: false });
    return reply(404, { error: 'not found' });
};
// Tone.js는 실제 오디오가 필요해서 빼고, 가짜 Tone 객체를 넣음
const toneStub = 'window.Tone = new Proxy({}, { get: () => function(){ return new Proxy({}, { get: () => () => {} }); } });';
const scripts = [toneStub, ...inline,
    webJs['pron.js'], webJs['practice.js'], webJs['kono.js'], fs.readFileSync(path.join(www, 'app/web/harmony.js'), 'utf8'),
    fs.readFileSync(path.join(www, 'app/piano88.js'), 'utf8'),
    fs.readFileSync(path.join(www, 'app/drums.js'), 'utf8'),
    fs.readFileSync(path.join(www, 'app/app.js'), 'utf8')];
for (const s of scripts) {
    try { w.eval(s); } catch (e) { errors.push(e.message); }
}
w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
await new Promise(r => setTimeout(r, 300));

const d = w.document;
ok(errors.length === 0, '실행 오류 없음' + (errors.length ? ' → ' + errors.slice(0, 3).join(' | ') : ''));
const tabs = [...d.querySelectorAll('.vf-tabbar .vf-tab')].map(b => b.textContent.trim());
ok(tabs.join(',') === '오늘,연습,악기,더보기', '하단 탭 4개: ' + tabs.join(' · '));
ok(d.getElementById('today-section').classList.contains('active'), '첫 화면은 오늘');
const todayKids = [...d.querySelector('#today-section').children].map(c => c.className.split(' ')[0]);
ok(todayKids.indexOf('vf-cond-slot') < todayKids.indexOf('vf-myfb') && todayKids.indexOf('vf-myfb') < todayKids.indexOf('vf-day') && !d.querySelector('#today-section .vf-quick'), '오늘: 목 상태 → 나의 피드백 → 오늘 연습 (워밍업 버튼 줄은 뺌)');
ok(/로그인하면/.test(d.querySelector('#today-section .vf-myfb').textContent), '오늘: 로그인 전 나의 피드백 안내');
ok(!d.querySelector('#today-section .vf-tut') && !d.getElementById('vf-first-warmup'), '처음 5단계와 첫 발성 연습 칸은 앱에서 뺌');
ok(!!d.querySelector('#today-section .vf-cond') && !d.querySelector('#routine-section .vf-cond') && !!d.querySelector('#routine-section .vf-cond-mini'), '목 상태 고르기는 오늘 화면, 루틴에는 한 줄 요약');
ok(d.querySelector('#today-section .vf-cond-note').textContent === '오늘 목 상태를 고르면 매일 캘린더에 체크해둬요.', '목 상태 안내 문구');
d.querySelector('#today-section [data-cond="okay"]').click();
ok(d.querySelector('#routine-section .vf-rec-on') && /보통/.test(d.querySelector('.vf-cond-mini').textContent), '고른 목 상태가 루틴 추천에 반영');
ok(d.querySelector('#today-section .vf-cond').classList.contains('is-folded') && d.querySelector('.vf-cond-fold-v').textContent === '보통', '목 상태를 고르면 한 줄로 접힘');
ok(!/보컬 루틴/.test([...d.querySelectorAll('#routine-section > .card .card-label')].map(x => x.textContent).join(' ')), '루틴: 보컬 루틴 소개 카드 없음');
ok(d.querySelectorAll('#routine-section .vf-rset').length === 4 && d.querySelector('#wu-body .vf-rset-panel[data-p="voice"] #wu-voice-toggle') && d.querySelector('#wu-body .vf-rset-panel[data-p="key"] #wu-range-picker'), '루틴: 목소리·키 설정이 버튼 안 접힌 칸으로');
ok(d.querySelector('#wu-body .vf-rset-btn[data-p="voice"] b').textContent === '남성' && /C3/.test(d.querySelector('#wu-body .vf-rset-btn[data-p="key"] b').textContent), '루틴: 설정 버튼에 지금 값');
ok(d.querySelector('#routine-section .vf-rset-info') && d.querySelector('#cooldown-body .vf-rset-info'), '루틴: 설명 버튼');
ok(/목적에 따라 다르게/.test(d.querySelector('#exercise-section .vf-label-note')?.textContent || ''), '발성 연습: 스케일 선택 안내');
d.querySelector('#today-section .vf-cond-open').click();
ok(!d.querySelector('#today-section .vf-cond').classList.contains('is-folded'), '바꾸기 → 다시 펼침');
w.switchTab('history');
ok(d.querySelector('#history-section .vf-cal-day.today .vf-cal-cond[data-c="okay"]'), '연습 기록 캘린더에 오늘 목 상태 점');
ok(!d.querySelector('#history-section .vf-hist-range, #history-section .vf-hist-min') && /목 컨디션 지수/.test(d.getElementById('history-section').textContent) && d.querySelector('#history-section .vf-ci-col.today .vf-ci-bar[data-c="okay"]'), '연습 기록: 음역·연습 시간 대신 목 컨디션 지수와 2주 추이');
ok(!d.body.innerHTML.includes('웜다운'), '웜다운 → 쿨다운');
const nums = [...d.querySelectorAll('#today-section .vf-day-nums span')].map(x => x.textContent);
ok(nums.join(',') === '연속 연습,목 컨디션 지수' && /60/.test(d.querySelector('#today-section .vf-ci b').textContent), '오늘 연습: 연속 연습 + 목 컨디션 지수 (보통 하루 → 60점)');
ok(!d.querySelector('#routine-section > .vf-guide, #exercise-section > .vf-guide'), '루틴·발성 연습 맨 위 안내 박스 없음');
ok(!d.querySelector('#riff-section > .vf-guide, #record-section > .vf-guide'), '리프·녹음 맨 위 안내 박스 없음');
for (const id of ['more'])
    ok(d.querySelector(`#${id}-section > .vf-guide p`)?.textContent.length > 10, '화면 안내 한 줄: ' + id);
w.switchTab('game');
ok(d.getElementById('routine-section').classList.contains('active') && !d.querySelector('#game-section.active'), '미니게임으로 가는 길은 루틴으로 돌림');
ok(/#game-section\s*\{\s*display:\s*none/.test(fs.readFileSync(path.join(www, 'app/app.css'), 'utf8')), '미니게임 화면 숨김');
ok(d.getElementById('routine-section').classList.contains('active'), '없는 화면은 루틴으로');

const clickTab = id => d.querySelector(`.vf-tab[data-tab="${id}"]`).click();
clickTab('practice');
ok(d.getElementById('exercise-section').classList.contains('active'), '연습 탭 → 발성 연습');
const seg = () => [...d.querySelectorAll('.vf-seg .vf-seg-btn')];
ok(seg().map(b => b.textContent).join(',') === '발성 연습,리프,화음 연습,녹음', '연습 탭 위쪽 전환: 발성 연습 / 리프 / 화음 연습 / 녹음');
seg()[1].click();
ok(d.getElementById('riff-section').classList.contains('active'), '리프로 전환');
ok(d.querySelector('.vf-riff-lv .active')?.dataset.lv === '1', '리프는 처음에 입문만');
ok(![...d.querySelectorAll('.vf-riff-lv [data-lv]')].some(b => b.dataset.lv === '5') && !/최상급/.test(d.querySelector('.vf-riff-lv').textContent), '리프: 최상급 단계 없음');
ok([...d.querySelectorAll('.vf-riff-lv [data-lv]')].pop()?.dataset.lv === 'fav' && d.querySelector('.vf-riff-lv .vf-riff-fav').textContent === '★' && !d.querySelector('.vf-riff-resume'), '리프: 즐겨찾기는 별만 맨 끝, 이어서 하기 없음');
ok(d.querySelectorAll('#record-section .vf-send-btn').length === 2 && typeof w.vfPracticeAttach === 'function', '녹음: 코치 피드백 받기 버튼 + 글쓰기에 붙이기');
{ const tb = d.querySelector('#vf-set-theme [data-theme="pink"]'); ok(!!tb, '설정: 앱 색상 4가지');
  if (tb) { tb.click(); ok(d.documentElement.dataset.theme === 'pink', '앱 색상: 핑크로 바뀜'); d.querySelector('#vf-set-theme [data-theme="navy"]').click(); ok(!d.documentElement.dataset.theme, '앱 색상: 기본 남색으로 돌아옴'); } }
ok(d.getElementById('riff-play-btn')?.parentElement?.contains(d.getElementById('riff-key-display')), '리프: 재생 버튼이 키 줄에');
ok(!d.getElementById('riff-orn-row'), '리프: 장식 줄 없음');
ok(d.querySelector('#exercise-section .vf-key-panel #key-grid') && d.querySelector('#exercise-section .vf-key-fold b').textContent.length > 0, '발성 연습: 시작 음은 버튼으로 접힘');
ok(d.querySelector('#exercise-section .vf-scale-panel .scale-selector') && d.querySelector('#exercise-section .vf-scale-panel .vf-label-note') && d.querySelector('#exercise-section .vf-scale-fold b').textContent.length > 0, '발성 연습: 스케일도 버튼으로 접힘, 안내 문구는 안에');
ok(d.querySelectorAll('#vf-exkb .vf-exkb-w').length >= 14 && d.querySelectorAll('#vf-exkb .in').length > 0, '발성 연습: 피아노 그림(2옥타브, 스케일 음 표시)');
seg()[2].click();
await new Promise(r => setTimeout(r, 30));
ok(d.getElementById('harmony-section').classList.contains('active') && d.getElementById('harmony-section').textContent.includes('3도'), '화음 연습 화면 (웹 화음 연습을 앱 안에)');
// 악기 탭: 피아노(88건반을 음정 화면과 같이 씀) · 드럼
clickTab('inst');
ok(d.getElementById('piano-section').classList.contains('active') && d.querySelectorAll('#piano-section .pk').length === 88, '악기 탭 → 피아노 (88건반)');
ok(seg().map(b => b.textContent).join(',') === '피아노,드럼', '악기 탭 위쪽 전환: 피아노 / 드럼');
seg()[1].click();
const drum = d.getElementById('drum-section');
const drumNames = [...drum.querySelectorAll('.vf-dr-list .vf-chip')].map(b => b.textContent).join(',');
ok(drum.classList.contains('active') && drumNames === '4비트,8비트,16비트,락,발라드,디스코,셔플,스윙,왈츠', '드럼 리듬: ' + drumNames);
drum.querySelector('[data-dr="swing"]').click();
ok(drum.querySelector('.vf-dr-bpm b').textContent === '120' && drum.querySelectorAll('.vf-dr-dot').length === 4, '스윙 고르면 기본 빠르기 120, 4박');
drum.querySelector('[data-bpm="5"]').click();
ok(drum.querySelector('.vf-dr-bpm b').textContent === '125', '+5로 빠르기 올림');
drum.querySelector('[data-dr="waltz"]').click();
ok(drum.querySelectorAll('.vf-dr-dot').length === 3, '왈츠는 3박');
const hitsBefore = drumHits;
drum.querySelector('.vf-dr-play').click();
for (let i = 0; i < 80 && !(w.VFDrums.isPlaying() && drumHits > hitsBefore); i++) await new Promise(r => setTimeout(r, 50));
ok(w.VFDrums.isPlaying() && drumHits > hitsBefore, '재생하면 드럼 소리를 예약');
clickTab('practice');
ok(!w.VFDrums.isPlaying(), '다른 화면으로 가면 드럼 멈춤');
seg()[3].click();
ok(d.getElementById('record-section').classList.contains('active') && d.querySelector('.vf-tab.active').dataset.tab === 'practice', '연습 › 녹음 (녹음 비교, 음정 체크는 뺌)');
seg()[2].click();
w.switchTab('pitch');
ok(!d.getElementById('pitch-section').classList.contains('active'), '음정 체크 화면으로는 가지 않음');
clickTab('today');
ok(seg().map(b => b.textContent).join(',') === '오늘,루틴', '오늘 탭 위쪽 전환: 오늘 / 루틴');
seg()[1].click();
ok(d.getElementById('routine-section').classList.contains('active') && d.querySelector('.vf-tab.active').dataset.tab === 'today', '루틴은 오늘 탭 안에');
clickTab('practice');
ok(d.getElementById('harmony-section').classList.contains('active'), '연습 탭으로 돌아오면 마지막에 본 화음 연습');
clickTab('inst');

const keys = d.querySelectorAll('.vf-p88-keys .pk');
ok(keys.length === 88, '88건반: 건반 ' + keys.length + '개');
ok(d.querySelectorAll('.vf-p88-keys .pk-w').length === 52, '흰 건반 52개');
ok(d.querySelectorAll('.vf-p88-strip .sk').length === 88, '위쪽 전체 띠 88개');
const p88 = d.getElementById('vf-p88');
ok(p88 && p88.closest('#piano-section'), '88건반은 악기 › 피아노에');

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
const items = [...d.querySelectorAll('#more-section .vf-tiles .vf-tile b')].map(b => b.textContent);
ok(items.join(',') === '연습 기록,레슨 과제,코치 피드백,코노대결,설정,앱 정보', '더보기 네모 칸: ' + items.join(' · '));
ok(!d.body.textContent.includes('웹에서 열려요') && !d.querySelector('a[href*="tab=practice"], a[href*="tab=kono"]'), '피드백·코노대결이 웹으로 나가지 않음');
// 로그인 전: 앱 안 화면에 로그인 안내, 서버로 아무것도 안 보냄
d.querySelector('#more-section [data-go="practice"]').click();
await new Promise(r => setTimeout(r, 80));
ok(d.getElementById('practice-section').classList.contains('active') && d.querySelector('.vf-title').textContent === '코치 피드백', '코치 피드백은 앱 안 화면으로');
ok(!!d.querySelector('#practice-section .vf-gate-login') && !calls.some(c => c.url.endsWith('/api/practice')), '로그인 전: 로그인 안내만 (서버 요청 없음)');
d.querySelector('.vf-back').click();
d.querySelector('#more-section [data-go="kono"]').click();
await new Promise(r => setTimeout(r, 80));
ok(d.getElementById('kono-section').classList.contains('active') && !!d.querySelector('#kono-section .vf-gate-login'), '코노대결도 앱 안 화면 + 로그인 안내');
w.switchTab('lesson');
await new Promise(r => setTimeout(r, 40));
ok(!!d.querySelector('#vf-cl-card .vf-cl-login') && !calls.some(c => c.body.action === 'lessonList'), '레슨 과제: 로그인 전에는 코치 과제 대신 로그인 안내 (서버 요청 없음)');
w.switchTab('kono');
// 로그인 → 같은 화면이 서버 목록으로 바뀜, 요청에 로그인 토큰
d.querySelector('#kono-section .vf-gate-login').click();
await new Promise(r => setTimeout(r, 120));
ok(d.getElementById('settings-section').classList.contains('active'), '로그인하러 가기 → 설정의 계정 칸');
d.getElementById('vf-acct-id').value = 'tester'; d.getElementById('vf-acct-pw').value = 'pw1234';
d.getElementById('vf-acct-go').click();
await new Promise(r => setTimeout(r, 150));
d.querySelector('.vf-back').click();
d.querySelector('#more-section [data-go="practice"]').click();
await new Promise(r => setTimeout(r, 250));
const pc = calls.filter(c => c.url === SERVER + '/api/practice');
ok(pc.length > 0 && pc.every(c => c.body.token && c.body.token.startsWith('tok_')), '로그인 후: 피드백 목록을 서버에서 (계정 토큰 포함)');
ok(!d.querySelector('#practice-section .vf-gate-login') && d.querySelector('#practice-section').textContent.trim().length > 20, '로그인 후: 피드백 화면이 앱 안에 그려짐');
const payWords = /결제|이용권|네이버|가격|원\b/;
ok(!payWords.test(d.getElementById('practice-section').textContent), '앱 안 피드백 화면에 결제·이용권·가격 안내 없음');
const writeTile = d.querySelector('#practice-section [data-act="write"]');
if (writeTile) writeTile.click();
await new Promise(r => setTimeout(r, 60));
const ps = d.getElementById('practice-section');
ok(!!writeTile && !!ps.querySelector('#pr-file') && ps.textContent.includes('테스터') && !payWords.test(ps.textContent), '신청서: 계정 닉네임이 채워지고 파일 올리기 칸, 결제 안내 없음');
d.querySelector('.vf-back').click();
d.querySelector('#more-section [data-go="kono"]').click();
await new Promise(r => setTimeout(r, 250));
const kc = calls.filter(c => c.url === SERVER + '/api/kono');
ok(kc.length > 0 && kc.every(c => c.body.token && c.body.token.startsWith('tok_')), '로그인 후: 코노대결 목록을 서버에서 (계정 토큰 포함)');
ok(!d.querySelector('#kono-section .vf-gate-login') && d.querySelector('#kono-section').textContent.trim().length > 20 && !payWords.test(d.getElementById('kono-section').textContent), '로그인 후: 코노대결 화면이 앱 안에 그려짐 (결제 안내 없음)');
// 레슨 과제: 학생은 코치가 적어 준 과제를 날짜와 함께 봄
d.querySelector('.vf-back').click();
d.querySelector('#more-section [data-go="lesson"]').click();
await new Promise(r => setTimeout(r, 120));
const lc = calls.filter(c => c.body.action === 'lessonList');
ok(lc.length > 0 && lc.every(c => c.body.token && c.body.token.startsWith('tok_') && !c.body.id), '레슨 과제: 로그인 토큰으로 내 과제만 요청');
ok(/2026년 12월 24일/.test(d.querySelector('#vf-cl-card .vf-cl-date')?.textContent || '') && /턱 힘 빼기/.test(d.querySelector('#vf-cl-card .vf-cl-text')?.textContent || ''), '레슨 과제: 날짜와 과제 내용이 보임');
// 코치: 계정 정보(앱 안) → 학생 누르기 → 과제 저장
w.vfAccount.openCoach();
await new Promise(r => setTimeout(r, 80));
const users = [...d.querySelectorAll('.vf-csheet .vf-coach-user')];
ok(users.length === 2 && calls.some(c => c.body.action === 'adminList' && c.body.token), '계정 정보: 앱 안에서 학생 목록 (웹으로 나가지 않음)');
users[0].click();
await new Promise(r => setTimeout(r, 80));
ok(calls.some(c => c.body.action === 'adminLessonList' && c.body.id === 'mina') && !!d.querySelector('.vf-csheet .vf-coach-text'), '학생 누르면 레슨 과제 쓰는 칸');
d.querySelector('.vf-csheet .vf-coach-text').value = '립트릴 3분';
d.querySelector('.vf-csheet .vf-coach-date').value = '2026-12-23';
d.querySelector('.vf-csheet .vf-coach-save').click();
await new Promise(r => setTimeout(r, 80));
const sv = calls.filter(c => c.body.action === 'adminLessonSave').pop();
ok(sv && sv.body.id === 'mina' && sv.body.text === '립트릴 3분' && sv.body.date === '2026-12-23' && /립트릴/.test(d.querySelector('.vf-csheet .vf-cl-list').textContent), '과제 저장: 학생 아이디·날짜·내용을 서버로, 저장한 과제가 목록에');
// 계정 관리도 앱 안에서: 구분 바꾸기·초기화·삭제(아이디를 적어야 삭제 버튼이 눌림)
w.confirm = () => true;
d.querySelector('.vf-csheet .vf-coach-type').click();
await new Promise(r => setTimeout(r, 60));
ok(calls.some(c => c.body.action === 'adminSetType' && c.body.id === 'mina' && c.body.type === 'guest') && /보컬핏 수강생으로 바꾸기/.test(d.querySelector('.vf-csheet .vf-coach-type').textContent), '계정 관리: 수강생 → 비수강생 바꾸기');
d.querySelector('.vf-csheet .vf-coach-reset').click();
await new Promise(r => setTimeout(r, 60));
ok(calls.some(c => c.body.action === 'adminReset' && c.body.id === 'mina') && /1234/.test(d.querySelector('.vf-csheet .vf-coach-amsg').textContent), '계정 관리: 비밀번호 1234로 초기화');
d.querySelector('.vf-csheet .vf-coach-delopen').click();
const delGo = d.querySelector('.vf-csheet .vf-coach-delgo'), delId = d.querySelector('.vf-csheet .vf-coach-delid');
ok(delGo.disabled, '계정 삭제: 아이디를 적기 전에는 삭제 버튼이 안 눌림');
delId.value = 'minx'; delId.dispatchEvent(new w.Event('input'));
ok(delGo.disabled, '계정 삭제: 아이디가 다르면 안 눌림');
delId.value = 'mina'; delId.dispatchEvent(new w.Event('input'));
ok(!delGo.disabled, '계정 삭제: 아이디를 그대로 적으면 눌림');
delGo.click();
await new Promise(r => setTimeout(r, 60));
ok(calls.some(c => c.body.action === 'adminDelete' && c.body.id === 'mina') && d.querySelectorAll('.vf-csheet .vf-coach-user').length === 1, '계정 삭제 → 목록으로, 지운 계정 빠짐');
d.querySelector('.vf-csheet .vf-coach-user').click();
await new Promise(r => setTimeout(r, 60));
d.querySelector('.vf-coach-back').click();
ok(d.querySelectorAll('.vf-csheet .vf-coach-user').length === 1, '뒤로 → 학생 목록');
d.querySelector('.vf-csheet .vf-sheet-x').click();
ok(!d.querySelector('.vf-csheet'), '닫기');
ok(errors.length === 0, '피드백·코노대결 화면 오류 없음' + (errors.length ? ' → ' + errors.slice(0, 3).join(' | ') : ''));
d.querySelector('.vf-back').click();
d.querySelector('#more-section [data-go="history"]').click();
ok(d.getElementById('history-section').classList.contains('active') && d.querySelector('.vf-appbar').classList.contains('has-back'), '연습 기록 화면 + 뒤로 버튼');
d.querySelector('.vf-back').click();
ok(d.getElementById('more-section').classList.contains('active'), '뒤로 → 더보기');
// 앱에서 뺀 화면: 셀프 평가(외부 목소리 체크·코치 찾기), 참고사항, 스튜디오, 용어 풀이
ok(!d.querySelector('#more-section .voice-check-link') && !d.querySelector('#more-section [data-go="notes"], #more-section [data-go="studio"], #more-section [data-go="glossary"], #more-section [data-go="selfcheck"]'), '더보기에 셀프 평가·참고사항·스튜디오·용어 풀이 없음');
for (const t of ['notes', 'studio', 'selfcheck', 'glossary']) { w.switchTab(t); }
ok(d.getElementById('routine-section').classList.contains('active'), '뺀 화면으로 가려 하면 루틴으로');
clickTab('more');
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
