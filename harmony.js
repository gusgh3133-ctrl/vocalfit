/* ════════════════════════════════════════════════════════════════
   🎶 화음 연습 — 듣고 따라 부르며 화음 감 익히기
   · 흐름: 기본 멜로디 → 화음 멜로디 → 다시 기본 멜로디(학생이 화음을 부름)
   · 단계: 3도 위 → 3도 아래 → 6도 아래 → 5도 위 → 옥타브
   · 화음 음은 고른 키 안의 음(장조 음계)으로 만든다. 반음 수를 고정하지 않는다.
   · 음정 판정은 하지 않는다(폰·노트북 마이크로는 정확하지 않음).
   · 녹음은 메모리에만 두고, 저장하거나 밖으로 보내지 않는다.
   · 피아노 소리는 웹앱의 공용 피아노(piano, ensurePianoReady)를 그대로 쓴다.
   ════════════════════════════════════════════════════════════════ */
(function () {
    'use strict';

    // ── 음악 데이터 (순수 함수) ──
    const MAJOR = [0, 2, 4, 5, 7, 9, 11];
    const KO = ['도', '도♯', '레', '미♭', '미', '파', '파♯', '솔', '라♭', '라', '시♭', '시'];
    const EN = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
    const KEY_LABEL = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];

    const STAGES = [
        { id: '3up', n: 1, name: '3도 위', steps: 2, desc: '멜로디보다 두 계단 위 음을 불러요. 화음을 넣을 때 가장 먼저 쓰는 소리예요.' },
        { id: '3down', n: 2, name: '3도 아래', steps: -2, desc: '멜로디보다 두 계단 아래 음을 불러요. 3도 위와 짝으로 많이 써요.' },
        { id: '6down', n: 3, name: '6도 아래', steps: -5, desc: '3도 위 화음을 한 옥타브 내린 소리예요. 3도와 함께 가장 많이 써요.' },
        { id: '5up', n: 4, name: '5도 위', steps: 4, desc: '3도·6도보다 비어 있게 들려요. 화음이 여러 겹일 때 주로 써요.' },
        { id: 'oct', n: 5, name: '옥타브', octave: true, desc: '피아노가 다른 성별 음역에서 멜로디를 치고, 나는 같은 멜로디를 내 음역에서 불러요.' },
    ];

    // 음계 번호(0 = 으뜸음)와 박 수. 동요 두 곡은 오래된 민요 가락이다.
    const PATTERNS = [
        { id: 'long', name: '긴 음 계단', lv: '입문', notes: [[0, 2], [1, 2], [2, 2], [1, 2], [0, 4]] },
        { id: 'scale', name: '도레미 오르내리기', lv: '입문', notes: [[0, 1], [1, 1], [2, 1], [3, 1], [4, 2], [3, 1], [2, 1], [1, 1], [0, 3]] },
        { id: 'arp', name: '도미솔 오르내리기', lv: '초급', notes: [[0, 1], [2, 1], [4, 2], [2, 1], [0, 3]] },
        { id: 'plane', name: '떴다 떴다 비행기', lv: '초급', notes: [[2, 1], [1, 1], [0, 1], [1, 1], [2, 1], [2, 1], [2, 2], [1, 1], [1, 1], [1, 2], [2, 1], [4, 1], [4, 2]] },
        { id: 'star', name: '반짝반짝 작은 별', lv: '중급', notes: [[0, 1], [0, 1], [4, 1], [4, 1], [5, 1], [5, 1], [4, 2], [3, 1], [3, 1], [2, 1], [2, 1], [1, 1], [1, 1], [0, 2]] },
    ];

    const CENTER = { male: 55, female: 64 }; // 내가 부르는 줄의 가운데 음 (G3 / E4)
    const SPEEDS = [['느리게', 66], ['보통', 84], ['빠르게', 100]];

    const mod = (a, b) => ((a % b) + b) % b;
    function degMidi(tonic, deg) {
        return tonic + 12 * Math.floor(deg / 7) + MAJOR[mod(deg, 7)];
    }
    // 고른 키·단계·음역으로 들려줄 멜로디와 내가 부를 화음을 만든다.
    function build(keyPc, stageId, patternId, voice) {
        const st = STAGES.find(s => s.id === stageId) || STAGES[0];
        const pt = PATTERNS.find(p => p.id === patternId) || PATTERNS[0];
        const center = CENTER[voice] || CENTER.male;
        const sungDeg = pt.notes.map(([d]) => (st.octave ? d : d + st.steps));
        let best = null;
        for (let o = 1; o <= 6; o++) {
            const tonic = keyPc + 12 * o;
            const sung = sungDeg.map(d => degMidi(tonic, d));
            const mean = sung.reduce((a, b) => a + b, 0) / sung.length;
            const diff = Math.abs(mean - center);
            if (!best || diff < best.diff) best = { tonic, sung, diff };
        }
        const shift = st.octave ? (voice === 'female' ? -12 : 12) : 0;
        const melody = pt.notes.map(([d, b]) => ({ midi: degMidi(best.tonic, d) + shift, beats: b }));
        const harmony = pt.notes.map(([, b], i) => ({ midi: best.sung[i], beats: b }));
        return { stage: st, pattern: pt, melody, harmony };
    }
    const noteKo = m => KO[mod(m, 12)];
    const noteEn = m => EN[mod(m, 12)] + (Math.floor(m / 12) - 1);

    const api = { MAJOR, STAGES, PATTERNS, CENTER, build, degMidi, noteKo, noteEn };
    if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
    window.vfHarmony = api;
    if (typeof document === 'undefined') return;

    // ── 화면 ──
    const LS = 'vf.harmony';
    const S = Object.assign({ stage: '3up', pattern: 'long', voice: 'male', key: 0, bpm: 84, hint: false, reps: 1 }, (() => {
        try { return JSON.parse(localStorage.getItem(LS) || '{}'); } catch (e) { return {}; }
    })());
    const save = () => { try { localStorage.setItem(LS, JSON.stringify({ stage: S.stage, pattern: S.pattern, voice: S.voice, key: S.key, bpm: S.bpm, hint: S.hint, reps: S.reps })); } catch (e) {} };
    let cur = build(S.key, S.stage, S.pattern, S.voice);
    let run = null;      // 재생 중: { timers: [], token }
    let take = null;     // 녹음: { url, offset } offset = 녹음 시작부터 멜로디 시작까지(ms)
    let rec = null;      // 녹음 중
    let audio = null;    // 녹음 재생
    let token = 0;

    const $ = sel => document.querySelector('#harmony-section ' + sel);
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

    function rowHtml(kind, notes) {
        return notes.map((n, i) => `<span class="hm-note" data-row="${kind}" data-i="${i}" style="flex-grow:${n.beats}"><b>${noteKo(n.midi)}</b><small>${noteEn(n.midi)}</small></span>`).join('');
    }
    let hmOpen = null;   // [앱] 펼친 칸: 'stage' | 'pattern' | null
    function render() {
        const sec = document.getElementById('harmony-section');
        if (!sec) return;
        cur = build(S.key, S.stage, S.pattern, S.voice);
        const st = cur.stage;
        const melodyLabel = st.octave ? '기본 멜로디 (피아노, 다른 음역)' : '기본 멜로디';
        const sungLabel = st.octave ? '내가 부를 멜로디' : '내가 부를 화음';
        // 사용법 버튼(vf-plus) 같은 다른 요소는 두고, 화음 화면 몸통만 다시 그린다.
        let body = sec.querySelector(':scope > .hm-body');
        if (!body) { body = document.createElement('div'); body.className = 'hm-body'; sec.appendChild(body); }
        body.innerHTML = `
        <div class="card hm-hero">
            <div class="card-label">화음 연습</div>
            <p class="hm-lead">기본 멜로디를 듣고, 화음 멜로디를 듣고, <strong>기본 멜로디가 다시 나올 때 화음을 불러 보세요.</strong></p>
            <ol class="hm-flow"><li><span>1</span>기본 멜로디 듣기</li><li><span>2</span>화음 듣기</li><li><span>3</span>멜로디에 맞춰 화음 부르기</li></ol>
        </div>

        <div class="card hm-folds">
            <!-- [앱] 단계·멜로디는 버튼 하나로 접고, 누르면 펼쳐서 고르면 다시 접힘 -->
            <div class="vf-rset-row">
                <button type="button" class="vf-rset-btn${hmOpen === 'stage' ? ' open' : ''}" data-fold="stage" aria-expanded="${hmOpen === 'stage'}"><span>단계</span><b>${st.n}단계 ${esc(st.name)}</b></button>
                <button type="button" class="vf-rset-btn${hmOpen === 'pattern' ? ' open' : ''}" data-fold="pattern" aria-expanded="${hmOpen === 'pattern'}"><span>멜로디</span><b>${esc((PATTERNS.find(p => p.id === S.pattern) || PATTERNS[0]).name)}</b></button>
            </div>
            <div class="vf-rset-panel${hmOpen === 'stage' ? ' open' : ''}">
                <div class="hm-chips hm-stages" role="radiogroup" aria-label="화음 단계">
                    ${STAGES.map(s => `<button type="button" class="hm-chip${s.id === S.stage ? ' active' : ''}" role="radio" aria-checked="${s.id === S.stage}" data-stage="${s.id}"><small>${s.n}단계</small>${s.name}</button>`).join('')}
                </div>
                <p class="hm-desc">${esc(st.desc)}</p>
            </div>
            <div class="vf-rset-panel${hmOpen === 'pattern' ? ' open' : ''}">
                <div class="hm-chips hm-patterns" role="radiogroup" aria-label="멜로디">
                    ${PATTERNS.map(p => `<button type="button" class="hm-chip${p.id === S.pattern ? ' active' : ''}" role="radio" aria-checked="${p.id === S.pattern}" data-pattern="${p.id}">${p.name}<small>${p.lv}</small></button>`).join('')}
                </div>
            </div>
        </div>

        <div class="card">
            <div class="hm-set">
                <div class="hm-set-row"><span>음역</span>
                    <div class="voice-toggle hm-voice">
                        <button type="button" class="vtoggle${S.voice === 'male' ? ' active' : ''}" data-voice="male">남성</button>
                        <button type="button" class="vtoggle${S.voice === 'female' ? ' active' : ''}" data-voice="female">여성</button>
                    </div>
                </div>
                <div class="hm-set-row"><span>키</span>
                    <div class="hm-key">
                        <button type="button" class="hm-step" data-key="-1" aria-label="키 내리기">−</button>
                        <b>${KEY_LABEL[S.key]} 장조</b>
                        <button type="button" class="hm-step" data-key="1" aria-label="키 올리기">+</button>
                    </div>
                </div>
                <div class="hm-set-row"><span>빠르기</span>
                    <div class="hm-chips hm-mini">${SPEEDS.map(([t, v]) => `<button type="button" class="hm-chip${v === S.bpm ? ' active' : ''}" data-bpm="${v}">${t}</button>`).join('')}</div>
                </div>
                <div class="hm-set-row"><span>부르기</span>
                    <div class="hm-chips hm-mini">${[1, 2, 3].map(v => `<button type="button" class="hm-chip${v === S.reps ? ' active' : ''}" data-reps="${v}">${v}번</button>`).join('')}</div>
                </div>
                <label class="hm-hint"><input type="checkbox" ${S.hint ? 'checked' : ''}><span>부를 때 화음을 작게 같이 들려주기 <small>처음일 때 도움이 돼요</small></span></label>
            </div>
        </div>

        <div class="card hm-score">
            <div class="hm-row-label">${melodyLabel}</div>
            <div class="hm-row" data-kind="m">${rowHtml('m', cur.melody)}</div>
            <div class="hm-row-label hm-sung">${sungLabel}</div>
            <div class="hm-row hm-row-sung" data-kind="h">${rowHtml('h', cur.harmony)}</div>
            <div class="hm-status" aria-live="polite">시작을 누르면 1 → 2 → 3 순서로 이어져요.</div>
            <button type="button" class="btn btn-green hm-go">연습 시작</button>
            <div class="hm-solo">
                <button type="button" class="btn btn-outline" data-solo="m">기본만 듣기</button>
                <button type="button" class="btn btn-outline" data-solo="h">화음만 듣기</button>
                <button type="button" class="btn btn-outline" data-solo="both">같이 듣기</button>
            </div>
        </div>

        <div class="card hm-rec">
            <div class="card-label">내 화음 녹음해서 들어 보기</div>
            <p class="hm-desc">기본 멜로디에 맞춰 화음을 부르는 동안 녹음해요. 그다음 정답 화음과 같이 들으며 어디가 어긋났는지 귀로 확인해 보세요.</p>
            <button type="button" class="btn btn-outline vf-rec-btn hm-rec-btn">녹음하며 부르기</button>
            <div class="hm-rec-play">
                <button type="button" class="btn btn-outline" data-play="mine" disabled>내 녹음 듣기</button>
                <button type="button" class="btn btn-outline" data-play="with" disabled>정답 화음과 같이 듣기</button>
            </div>
            <p class="hm-foot">이어폰을 끼고 녹음하면 내 목소리만 또렷하게 남아요. 녹음은 이 화면을 떠나면 지워지고, 저장하거나 밖으로 보내지 않아요.</p>
        </div>`;
        bind(body);
        syncRec();
    }

    function bind(sec) {
        const pick = (attr, key, conv = v => v) => sec.querySelectorAll(`[data-${attr}]`).forEach(b => b.addEventListener('click', () => {
            if (rec) rec.discard = true;
            stopAll(); S[key] = conv(b.dataset[attr]); hmOpen = null; dropTake(); save(); render();
        }));
        sec.querySelectorAll('[data-fold]').forEach(b => b.addEventListener('click', () => {   // [앱]
            hmOpen = hmOpen === b.dataset.fold ? null : b.dataset.fold; render();
        }));
        pick('stage', 'stage');
        pick('pattern', 'pattern');
        pick('voice', 'voice');
        pick('bpm', 'bpm', Number);
        pick('reps', 'reps', Number);
        sec.querySelectorAll('[data-key]').forEach(b => b.addEventListener('click', () => {
            if (rec) rec.discard = true;
            stopAll(); S.key = mod(S.key + Number(b.dataset.key), 12); dropTake(); save(); render();
        }));
        sec.querySelector('.hm-hint input').addEventListener('change', e => { S.hint = e.target.checked; save(); });
        sec.querySelector('.hm-go').addEventListener('click', () => (run ? stopAll() : startLesson()));
        sec.querySelectorAll('[data-solo]').forEach(b => b.addEventListener('click', () => solo(b.dataset.solo)));
        sec.querySelector('.hm-rec-btn').addEventListener('click', () => (rec ? stopAll() : startRec()));
        sec.querySelectorAll('[data-play]').forEach(b => b.addEventListener('click', () => playTake(b.dataset.play === 'with')));
    }

    // ── 소리 ──
    async function ready() {
        if (typeof vfToneStart === 'function') await vfToneStart();   // 첫 await: iOS 소리 잠금 해제
        if (typeof ensurePianoReady === 'function') await ensurePianoReady();
        return typeof piano !== 'undefined' && piano;
    }
    const beatMs = () => 60000 / S.bpm;
    function hit(midi, beats, vel) {
        try { piano.triggerAttackRelease(midiToTone(midi), Math.max(0.25, beats * beatMs() / 1000 * 0.92), undefined, vel); } catch (e) {}
    }
    function later(ms, fn) { if (run) run.timers.push(setTimeout(fn, ms)); }
    function status(t) { const s = $('.hm-status'); if (s) s.textContent = t; }
    function mark(kind, i) {
        document.querySelectorAll('#harmony-section .hm-note.on').forEach(n => { if (!kind || n.dataset.row === kind || i < 0) n.classList.remove('on'); });
        if (kind && i >= 0) { const n = document.querySelector(`#harmony-section .hm-note[data-row="${kind}"][data-i="${i}"]`); if (n) n.classList.add('on'); }
    }
    function setPhase(p) {
        const sec = document.getElementById('harmony-section');
        if (sec) sec.dataset.phase = p || '';
    }
    // 한 줄(또는 두 줄)을 at(ms)부터 예약하고, 끝나는 시각(ms)을 돌려준다.
    function line(at, lines, marks) {
        let t = at, total = 0;
        const base = lines[0].notes;
        base.forEach((n, i) => {
            const start = t;
            later(start, () => {
                lines.forEach(l => hit(l.notes[i].midi, l.notes[i].beats, l.vel));
                marks.forEach(k => mark(k, i));
            });
            t += n.beats * beatMs();
        });
        total = t;
        later(total, () => marks.forEach(k => mark(k, -1)));
        return total;
    }
    function begin() {
        stopAll();
        run = { timers: [], token: ++token };
        const go = $('.hm-go'); if (go) { go.textContent = '멈추기'; go.classList.replace('btn-green', 'btn-red'); }
    }
    function finish(msg) {
        if (!run) return;
        run.timers.forEach(clearTimeout);
        run = null;
        mark(null, -1); setPhase('');
        const go = $('.hm-go'); if (go) { go.textContent = '연습 시작'; go.classList.replace('btn-red', 'btn-green'); }
        if (msg) status(msg);
    }
    async function startLesson() {
        begin();
        const my = run.token;
        status('피아노를 준비하고 있어요…');
        if (!(await ready()) || !run || run.token !== my) return;
        const b = beatMs();
        const M = { notes: cur.melody, vel: 0.9 }, H = { notes: cur.harmony, vel: 0.9 }, Hs = { notes: cur.harmony, vel: 0.28 };
        let t = 200;
        later(t, () => { setPhase('1'); status('1 · 기본 멜로디를 잘 들어 보세요'); });
        t = line(t, [M], ['m']) + b * 1.5;
        later(t, () => { setPhase('2'); status(cur.stage.octave ? '2 · 내가 부를 멜로디를 들어 보세요' : '2 · 이번엔 화음을 들어 보세요'); });
        t = line(t, [H], ['h']) + b * 2;
        for (let r = 0; r < S.reps; r++) {
            const tag = S.reps > 1 ? ` (${r + 1}/${S.reps})` : '';
            later(t - b * 2, () => { setPhase('ready'); status(`3 · 준비… 기본 멜로디가 나오면 ${cur.stage.octave ? '내 음역으로' : '화음을'} 불러요${tag}`); });
            later(t, () => { setPhase('3'); status(`3 · 지금 ${cur.stage.octave ? '불러 보세요' : '화음을 불러 보세요'}${tag}`); });
            t = line(t, S.hint ? [M, Hs] : [M], ['m', 'h']) + b * 2;
        }
        later(t - b * 1.5, () => finish('잘했어요. 어려웠다면 빠르기를 느리게 하거나 화음 작게 같이 듣기를 켜 보세요.'));
    }
    async function solo(kind) {
        begin();
        const my = run.token;
        if (!(await ready()) || !run || run.token !== my) return;
        const M = { notes: cur.melody, vel: 0.9 }, H = { notes: cur.harmony, vel: 0.9 };
        const lines = kind === 'm' ? [M] : kind === 'h' ? [H] : [M, H];
        const marks = kind === 'm' ? ['m'] : kind === 'h' ? ['h'] : ['m', 'h'];
        status(kind === 'both' ? '두 줄을 같이 들려줘요' : kind === 'm' ? '기본 멜로디' : (cur.stage.octave ? '내가 부를 멜로디' : '화음 멜로디'));
        const end = line(150, lines, marks);
        later(end + 300, () => finish('시작을 누르면 1 → 2 → 3 순서로 이어져요.'));
    }

    // ── 녹음 ──
    function pickMime() {
        if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return '';
        return ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(t => MediaRecorder.isTypeSupported(t)) || '';
    }
    function dropTake() {
        if (take) { try { URL.revokeObjectURL(take.url); } catch (e) {} }
        take = null;
    }
    function syncRec() {
        const b = $('.hm-rec-btn');
        if (b) { b.textContent = rec ? '녹음 멈추기' : take ? '다시 녹음하기' : '녹음하며 부르기'; b.classList.toggle('btn-red', !!rec); b.classList.toggle('btn-outline', !rec); }
        document.querySelectorAll('#harmony-section [data-play]').forEach(p => { p.disabled = !take || !!rec; });
    }
    async function startRec() {
        if (!navigator.mediaDevices || !window.MediaRecorder) { alert('이 기기에서는 녹음을 쓸 수 없어요.'); return; }
        begin();
        const my = run.token;
        if (!(await ready()) || !run || run.token !== my) return;
        let stream;
        try {
            if (navigator.audioSession) { try { navigator.audioSession.type = 'play-and-record'; } catch (e) {} }
            stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
        } catch (e) {
            finish('마이크를 쓸 수 없어요. 브라우저나 기기 설정에서 마이크 권한을 확인해 주세요.');
            restoreSession();
            return;
        }
        if (!run || run.token !== my) { stream.getTracks().forEach(t => t.stop()); restoreSession(); return; }
        const mime = pickMime();
        const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
        const chunks = [];
        recorder.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
        rec = { recorder, stream, startedAt: 0, melodyAt: 0 };
        recorder.onstart = () => { if (rec) rec.startedAt = performance.now(); };
        recorder.onstop = () => {
            stream.getTracks().forEach(t => t.stop());
            restoreSession();
            const r = rec; rec = null;
            if (chunks.length && r && !r.discard) {
                dropTake();
                const blob = new Blob(chunks, { type: recorder.mimeType || mime || 'audio/mp4' });
                take = { url: URL.createObjectURL(blob), offset: Math.max(0, (r.melodyAt || r.startedAt) - (r.startedAt || r.melodyAt)) };
            }
            syncRec();
        };
        recorder.start();
        syncRec();
        const b = beatMs();
        let t = 300;
        later(t, () => { setPhase('ready'); status('녹음 중 · 준비… 둘, 하나'); });
        t += b * 2;
        later(t, () => { if (rec) rec.melodyAt = performance.now(); setPhase('3'); status(`녹음 중 · ${cur.stage.octave ? '멜로디를' : '화음을'} 불러 보세요`); });
        t = line(t, [{ notes: cur.melody, vel: 0.9 }], ['m', 'h']);
        later(t + 700, () => { stopRecorder(); finish('녹음했어요. 정답 화음과 같이 들어 보세요.'); });
    }
    function restoreSession() {
        if (navigator.audioSession) { try { navigator.audioSession.type = 'playback'; } catch (e) {} }
    }
    function stopRecorder() {
        if (!rec) return;
        try { if (rec.recorder.state !== 'inactive') rec.recorder.stop(); else { rec.stream.getTracks().forEach(t => t.stop()); rec = null; restoreSession(); } }
        catch (e) { rec.stream.getTracks().forEach(t => t.stop()); rec = null; restoreSession(); }
    }
    async function playTake(withHarmony) {
        if (!take) return;
        begin();
        const my = run.token;
        if (withHarmony && (!(await ready()) || !run || run.token !== my)) return;
        audio = new Audio(take.url);
        audio.playsInline = true;
        status(withHarmony ? '내 녹음 + 정답 화음' : '내 녹음');
        audio.addEventListener('ended', () => { if (run && run.token === my) later(400, () => finish('다시 녹음하거나 단계를 바꿔 보세요.')); });
        audio.addEventListener('playing', () => {
            if (!withHarmony || !run || run.token !== my || run.started) return;
            run.started = true;
            const wait = Math.max(0, take.offset - audio.currentTime * 1000);
            setPhase('3');
            line(wait, [{ notes: cur.harmony, vel: 0.75 }], ['h']);
        }, { once: false });
        try { await audio.play(); } catch (e) { finish('녹음을 재생할 수 없어요.'); }
    }

    function stopAll() {
        const busy = !!(run || rec || audio);
        if (rec) stopRecorder();
        if (audio) { try { audio.pause(); } catch (e) {} audio = null; }
        if (run) finish('시작을 누르면 1 → 2 → 3 순서로 이어져요.');
        try { if (busy && typeof piano !== 'undefined' && piano) piano.releaseAll(); } catch (e) {}
        syncRec();
    }

    // 화면을 떠나면 소리를 멈추고 녹음도 지운다.
    window.harmonyStop = () => { if (rec) rec.discard = true; stopAll(); dropTake(); syncRec(); };
    window.harmonyInit = () => { if (!document.querySelector('#harmony-section .hm-hero')) render(); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render); else render();
})();
