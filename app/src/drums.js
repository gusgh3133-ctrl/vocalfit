/*
 * 보컬핏 앱 · 악기 › 드럼
 *
 * - 리듬별 반주(4비트, 8비트, 16비트, 락, 발라드, 디스코, 셔플, 스윙, 왈츠)를 템포에 맞춰 반복 재생
 * - 소리는 녹음 파일 없이 기기에서 바로 만든다 (인터넷 없이 동작): 킥·스네어·하이햇·라이드
 * - 웹앱과 같은 오디오(VF.ctx, vfEnsureCtx)를 써서 피아노·연습 소리와 충돌하지 않게 한다
 *
 * 패턴 표기: 한 마디를 칸으로 나눈 글자열. x = 세게, o = 보통, g = 아주 약하게, . = 쉼
 *   sub 4 = 한 박을 16분음표 4칸으로, sub 3 = 한 박을 셋잇단 3칸으로(셔플·스윙)
 */
(function () {
    'use strict';

    const PATTERNS = [
        { id: '4beat', name: '4비트', sub: 4, beats: 4, bpm: 80, desc: '한 박에 한 번씩. 박자를 처음 익힐 때 좋아요.',
          k: 'x.......x.......', s: '....x.......x...', h: 'x...o...x...o...' },
        { id: '8beat', name: '8비트', sub: 4, beats: 4, bpm: 90, desc: '가요·팝에서 가장 많이 쓰는 기본 리듬이에요.',
          k: 'x.......x.x.....', s: '....x.......x...', h: 'x.o.x.o.x.o.x.o.' },
        { id: '16beat', name: '16비트', sub: 4, beats: 4, bpm: 88, desc: '하이햇이 잘게 쪼개져요. R&B·댄스곡의 리듬 감을 익혀요.',
          k: 'x.....x...x..x..', s: '....x.......x...', h: 'xoooxoooxoooxooo' },
        { id: 'rock', name: '락', sub: 4, beats: 4, bpm: 112, desc: '킥이 힘 있게 들어가는 락 리듬이에요.',
          k: 'x.x.....x.x.....', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', c: 'x...............' },
        { id: 'ballad', name: '발라드', sub: 4, beats: 4, bpm: 68, desc: '느린 발라드 곡을 연습할 때 써요.',
          k: 'x.......x..x....', s: '....x.......x...', h: 'o.g.o.g.o.g.o.g.' },
        { id: 'disco', name: '디스코', sub: 4, beats: 4, bpm: 116, desc: '킥이 매 박 들어가고 하이햇이 열려요. 신나는 곡에 좋아요.',
          k: 'x...x...x...x...', s: '....x.......x...', h: 'o...o...o...o...', oh: '..x...x...x...x.' },
        { id: 'shuffle', name: '셔플', sub: 3, beats: 4, bpm: 96, desc: '"쿵-따 쿵-따" 하고 튀는 셋잇단 리듬이에요.',
          k: 'x.....x.....', s: '...x.....x..', h: 'x.ox.ox.ox.o' },
        { id: 'swing', name: '스윙', sub: 3, beats: 4, bpm: 120, desc: '재즈 스윙. 2·4박에 하이햇 페달이 들어가요.',
          k: 'g..g..g..g..', r: 'x..o.ox..o.o', hp: '...x.....x..' },
        { id: 'waltz', name: '왈츠', sub: 4, beats: 3, bpm: 96, desc: '3박자 곡(쿵-짝-짝)을 연습할 때 써요.',
          k: 'x...........', s: '....o...o...', h: 'x...o...o...' },
    ];
    const VEL = { x: 1, o: 0.62, g: 0.28 };
    const MIN_BPM = 40, MAX_BPM = 220;

    let ctx = null, out = null, noise = null;
    let playing = false, timer = 0, step = 0, nextTime = 0;
    let cur = PATTERNS[1], bpm = cur.bpm, volume = 0.8;
    const uiTimers = new Set();
    let root = null;

    async function audio() {
        // 웹앱 공용 오디오를 먼저 깨우고(아이폰 무음 스위치 처리 포함) 같은 오디오를 씀. 오래 걸리면 따로 만듦.
        try { if (typeof vfEnsureCtx === 'function') await Promise.race([vfEnsureCtx(), new Promise(r => setTimeout(r, 1500))]); } catch (e) {}
        const usable = c => c && typeof c.createGain === 'function' && typeof c.createOscillator === 'function';
        let c = null;
        try { if (typeof VF !== 'undefined' && usable(VF.ctx)) c = VF.ctx; } catch (e) {}
        try { if (!c && window.Tone && Tone.getContext && usable(Tone.getContext().rawContext)) c = Tone.getContext().rawContext; } catch (e) {}
        if (c && c !== ctx) { ctx = c; out = null; noise = null; }
        if (!usable(ctx)) { ctx = new (window.AudioContext || window.webkitAudioContext)(); out = null; noise = null; }
        try { if (ctx.state !== 'running') await ctx.resume(); } catch (e) {}
        if (!out) { out = ctx.createGain(); out.gain.value = volume; out.connect(ctx.destination); }
        if (!noise) {
            noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 1), ctx.sampleRate);
            const d = noise.getChannelData(0);
            for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        }
        return ctx;
    }

    // ── 소리 만들기 ──
    function env(g, t, peak, dur) {
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    }
    function noiseHit(t, v, { type = 'highpass', freq = 7000, q = 0.7, dur = 0.05, gain = 0.5 }) {
        const src = ctx.createBufferSource(); src.buffer = noise;
        const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
        const g = ctx.createGain(); env(g, t, gain * v, dur);
        src.connect(f).connect(g).connect(out);
        src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
    }
    function kick(t, v) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(150, t);
        o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
        env(g, t, 1.0 * v, 0.38);
        o.connect(g).connect(out); o.start(t); o.stop(t + 0.42);
    }
    function snare(t, v) {
        noiseHit(t, v, { type: 'highpass', freq: 1200, dur: 0.18, gain: 0.55 });
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'triangle'; o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(140, t + 0.08);
        env(g, t, 0.45 * v, 0.1);
        o.connect(g).connect(out); o.start(t); o.stop(t + 0.12);
    }
    const SOUNDS = {
        k: kick,
        s: snare,
        h: (t, v) => noiseHit(t, v, { type: 'highpass', freq: 8000, dur: 0.045, gain: 0.32 }),
        oh: (t, v) => noiseHit(t, v, { type: 'highpass', freq: 7000, dur: 0.28, gain: 0.3 }),
        hp: (t, v) => noiseHit(t, v, { type: 'bandpass', freq: 9000, q: 1.2, dur: 0.06, gain: 0.35 }),
        r: (t, v) => noiseHit(t, v, { type: 'bandpass', freq: 6500, q: 3, dur: 0.4, gain: 0.45 }),
        c: (t, v) => noiseHit(t, v, { type: 'highpass', freq: 4500, dur: 1.1, gain: 0.35 }),
    };
    const TRACKS = Object.keys(SOUNDS);

    // ── 박자 맞춰 미리 예약 (화면이 바빠도 소리가 밀리지 않게) ──
    const stepDur = () => 60 / bpm / cur.sub;
    const stepsPerBar = () => cur.sub * cur.beats;
    function schedule() {
        while (nextTime < ctx.currentTime + 0.12) {
            const i = step % stepsPerBar();
            for (const tr of TRACKS) {
                const ch = cur[tr] && cur[tr][i];
                if (ch && VEL[ch]) SOUNDS[tr](nextTime, VEL[ch]);
            }
            if (i % cur.sub === 0) markBeat(i / cur.sub, nextTime);
            nextTime += stepDur();
            step++;
        }
    }
    function markBeat(beat, at) {
        const delay = Math.max(0, (at - ctx.currentTime) * 1000);
        const id = setTimeout(() => {
            uiTimers.delete(id);
            if (!root || !playing) return;
            root.querySelectorAll('.vf-dr-dot').forEach((d, n) => d.classList.toggle('on', n === beat));
        }, delay);
        uiTimers.add(id);
    }

    // 누른 순간(기다리기 전에) 소리 잠금을 푼다: 아이폰은 터치 직후에만 오디오를 깨울 수 있음.
    // 드럼 화면에서는 마이크를 쓰지 않으니 무음 스위치와 상관없이 나오는 재생 모드로.
    function unlockNow() {
        try { if (typeof vfUnmuteIOS === 'function') vfUnmuteIOS(); } catch (e) {}
        try {
            const micOn = typeof VF !== 'undefined' && VF.micStream && VF.micStream.active;
            if (navigator.audioSession && !micOn && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback';
        } catch (e) {}
        let c = null;
        try { c = (typeof VF !== 'undefined' && VF.ctx) || ctx; } catch (e) { c = ctx; }
        if (!c) return;
        try {
            if (c.state !== 'running') c.resume().catch(() => {});
            const b = c.createBuffer(1, 1, c.sampleRate), src = c.createBufferSource();
            src.buffer = b; src.connect(c.destination); src.start(0);
        } catch (e) {}
    }
    async function start() {
        if (playing) return;
        unlockNow();
        try { await audio(); } catch (e) { console.warn('[드럼] 소리 준비 실패', e); return; }
        if (ctx.state !== 'running') {
            console.warn('[드럼] 오디오 상태', ctx.state);
            try { if (typeof vfToast === 'function') vfToast('소리를 켜지 못했어요. 시작을 한 번 더 눌러 주세요.', 4000); } catch (e) {}
        }
        playing = true;
        step = 0;
        nextTime = ctx.currentTime + 0.08;
        schedule();
        timer = setInterval(schedule, 25);
        render();
    }
    function stop() {
        if (!playing) return;
        playing = false;
        clearInterval(timer); timer = 0;
        uiTimers.forEach(clearTimeout); uiTimers.clear();
        render();
    }
    function setBpm(v) {
        bpm = Math.max(MIN_BPM, Math.min(MAX_BPM, Math.round(v)));
        if (!root) return;
        root.querySelector('.vf-dr-bpm b').textContent = bpm;
        const sl = root.querySelector('.vf-dr-slider');
        if (sl && +sl.value !== bpm) sl.value = bpm;
    }
    function setPattern(id) {
        const p = PATTERNS.find(x => x.id === id);
        if (!p) return;
        const wasPlaying = playing;
        if (wasPlaying) stop();
        cur = p; setBpm(p.bpm);
        render();
        if (wasPlaying) start();
    }
    // 탭 템포: 박에 맞춰 네 번쯤 누르면 그 빠르기로
    let taps = [];
    function tap() {
        const now = performance.now();
        taps = taps.filter(t => now - t < 2500);
        taps.push(now);
        if (taps.length >= 2) {
            const gaps = taps.slice(1).map((t, i) => t - taps[i]);
            setBpm(60000 / (gaps.reduce((a, b) => a + b, 0) / gaps.length));
        }
    }

    function render() {
        if (!root) return;
        root.querySelector('.vf-dr-list').innerHTML = PATTERNS.map(p =>
            `<button type="button" class="vf-chip${p.id === cur.id ? ' active' : ''}" data-dr="${p.id}" aria-pressed="${p.id === cur.id}">${p.name}</button>`).join('');
        root.querySelector('.vf-dr-desc').textContent = cur.desc + (cur.beats === 3 ? ' (3박자)' : '');
        root.querySelector('.vf-dr-dots').innerHTML = Array.from({ length: cur.beats }, (_, i) => `<i class="vf-dr-dot${i === 0 ? ' one' : ''}"></i>`).join('');
        const play = root.querySelector('.vf-dr-play');
        play.textContent = playing ? '■ 멈추기' : '▶ 재생';
        play.classList.toggle('is-on', playing);
        play.setAttribute('aria-pressed', playing);
        setBpm(bpm);
    }

    function mount(container) {
        if (root || !container) return;
        root = document.createElement('div');
        root.className = 'vf-drums';
        root.innerHTML = `
            <div class="card">
                <div class="card-label">리듬</div>
                <div class="vf-dr-list"></div>
                <p class="vf-p vf-dr-desc"></p>
            </div>
            <div class="card">
                <div class="card-label">빠르기</div>
                <div class="vf-dr-bpm" aria-live="polite"><b>${bpm}</b> BPM</div>
                <div class="vf-dr-tempo">
                    <button type="button" class="btn btn-ghost" data-bpm="-5" aria-label="5 느리게">−5</button>
                    <input type="range" class="vf-dr-slider" min="${MIN_BPM}" max="${MAX_BPM}" value="${bpm}" aria-label="빠르기 BPM">
                    <button type="button" class="btn btn-ghost" data-bpm="5" aria-label="5 빠르게">+5</button>
                </div>
                <button type="button" class="btn btn-ghost vf-dr-tap">탭해서 빠르기 맞추기</button>
                <div class="vf-dr-vol"><span>소리 크기</span><input type="range" class="vf-dr-volume" min="0" max="100" value="${Math.round(volume * 100)}" aria-label="드럼 소리 크기"></div>
            </div>
            <div class="vf-dr-dots" aria-hidden="true"></div>
            <button type="button" class="btn btn-purple vf-dr-play">▶ 재생</button>
            <p class="vf-p vf-dr-note">드럼 소리는 기기에서 바로 만들어서 인터넷 없이도 나와요. 다른 화면으로 가면 멈춰요.</p>`;
        container.appendChild(root);
        root.addEventListener('click', e => {
            const b = e.target.closest('button');
            if (!b) return;
            if (b.dataset.dr) setPattern(b.dataset.dr);
            else if (b.dataset.bpm) setBpm(bpm + Number(b.dataset.bpm));
            else if (b.classList.contains('vf-dr-tap')) tap();
            else if (b.classList.contains('vf-dr-play')) (playing ? stop() : start());
        });
        root.querySelector('.vf-dr-slider').addEventListener('input', e => setBpm(+e.target.value));
        root.querySelector('.vf-dr-volume').addEventListener('input', e => {
            volume = +e.target.value / 100;
            if (out) out.gain.value = volume;
        });
        document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
        render();
    }

    window.VFDrums = { mount, stop, isPlaying: () => playing, PATTERNS, _state: () => ({ cur: cur.id, bpm, playing }) };
})();
