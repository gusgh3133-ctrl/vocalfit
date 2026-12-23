/*
 * 보컬핏 웹 추가 기능 (vf-plus)
 *
 * 앱(PR 2번)에서 먼저 만든 디자인·기능 가운데 웹에도 맞는 것을 웹앱(index.html)에 붙인다.
 *  - 루틴 번호 목록, 오늘의 연습 기록, 오늘 목 상태별 추천, 화면별 사용법
 *  - 내 음역 기록, 녹음 비교(연습 전·후), 연습 기록 화면
 * 마이크 처리·음정 판정·재생·루틴 진행 코드는 웹앱 그대로이고, 글자·표시만 더한다.
 * 앱(Capacitor)에서는 앱 전용 파일(app/src)이 같은 일을 하므로 여기서는 아무것도 하지 않는다.
 */
(function () {
    'use strict';
    const root = document.documentElement;
    const C = window.Capacitor;
    if (root.classList.contains('vf-app') || (C && C.isNativePlatform && C.isNativePlatform())) return;
    root.classList.add('vf-web');

    // 기기(브라우저) 저장
    const store = {
        async get(key) { try { return localStorage.getItem('vf.' + key); } catch (e) { return null; } },
        async set(key, value) { try { localStorage.setItem('vf.' + key, String(value)); } catch (e) {} },
    };
    const tap = () => {};
    function el(html) {
        const t = document.createElement('template');
        t.innerHTML = html.trim();
        return t.content.firstElementChild;
    }

    const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    const ICON = {
        routine: svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>'),
        practice: svg('<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M8 4v10M12 4v10M16 4v10M6.5 14h3M10.5 14h3M14.5 14h3"/>'),
        pitch: svg('<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8"/>'),
        more: svg('<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>'),
        selfcheck: svg('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>'),
        notes: svg('<rect x="5" y="4" width="14" height="17" rx="1.5"/><path d="M9 2h6v4H9zM8.5 11h7M8.5 15h5"/>'),
        studio: svg('<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>'),
        changelog: svg('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0"/>'),
        settings: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
        record: svg('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.2" fill="currentColor"/>'),
        about: svg('<circle cx="12" cy="12" r="9"/><path d="M12 16v-5M12 8h.01"/>'),
        history: svg('<rect x="3.5" y="5" width="17" height="15" rx="1.5"/><path d="M3.5 10h17M8 3v4M16 3v4M8 14h2M12 14h2M16 14h.01M8 17h2"/>'),
        back: svg('<path d="M15 18l-6-6 6-6"/>'),
        wave: svg('<path d="M3 10v4M6.5 7v10M10 4v16M13.5 8v8M17 6v12M20.5 10v4"/>'),
        chevron: svg('<path d="M9 18l6-6-6-6"/>'),
        check: svg('<path d="M5 12.5l4.2 4.2L19 7"/>'),
        help: svg('<circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.2-2.4 3.6M12 17h.01"/>'),
        close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
    };

    // ───────────────────────── 녹음 비교 (연습 전·후) ─────────────────────────
    // 녹음은 이 앱이 켜져 있는 동안 메모리에만 두고, 파일로 저장하거나 밖으로 보내지 않는다.
    const REC_MAX = 30;
    const takes = { before: null, after: null };
    let rec = null; // { slot, recorder, stream, chunks, timer, started }
    function pickMime() {
        if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return '';
        return ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(t => MediaRecorder.isTypeSupported(t)) || '';
    }
    function fmt(sec) { return `0:${String(Math.min(REC_MAX, Math.ceil(sec))).padStart(2, '0')}`; }
    function buildRecord() {
        const slot = (id, n, label, hint) => `
            <div class="vf-take" data-slot="${id}">
                <div class="vf-take-head"><span class="vf-num">${n}</span><b>${label}</b><span class="vf-take-time">녹음 없음</span></div>
                <p class="vf-take-hint">${hint}</p>
                <div class="vf-meter" aria-hidden="true"><i></i></div>
                <p class="vf-meter-msg" aria-live="polite"></p>
                <div class="vf-take-btns">
                    <button type="button" class="btn btn-outline vf-rec-btn">녹음</button>
                    <button type="button" class="btn btn-outline vf-play-btn" disabled>듣기</button>
                </div>
            </div>`;
        const s = el(`<section id="record-section" class="section">
            <div class="card vf-hero vf-rec-hero">
                <div class="card-label"><span class="vf-kicker">${ICON.wave}<span>BEFORE &amp; AFTER</span></span></div>
                <div>연습 전과 후, 같은 소절을 녹음해서 <strong>달라진 소리</strong>를 직접 들어 보세요.</div>
            </div>
            <div class="vf-rows vf-takes">
                ${slot('before', '01', '연습 전', '편하게 부를 수 있는 한 소절을 정해 녹음해요.')}
                ${slot('after', '02', '연습 후', '루틴이나 발성 연습을 마치고 같은 소절을 다시 녹음해요.')}
            </div>
            <button type="button" class="btn btn-green vf-ab-btn" disabled>전·후 이어 듣기</button>
            <p class="vf-rec-note">녹음은 앱을 닫으면 지워져요. 기기에 저장하거나 밖으로 보내지 않아요. 최대 ${REC_MAX}초.</p>
        </section>`);
        s.querySelectorAll('.vf-take').forEach(t => {
            const id = t.dataset.slot;
            t.querySelector('.vf-rec-btn').addEventListener('click', () => { tap(); rec && rec.slot === id ? stopRecording() : startRecording(id); });
            t.querySelector('.vf-play-btn').addEventListener('click', () => { tap(); playTakes([id]); });
        });
        s.querySelector('.vf-ab-btn').addEventListener('click', () => { tap(); playTakes(['before', 'after']); });
        return s;
    }
    function renderTakes() {
        document.querySelectorAll('#record-section .vf-take').forEach(t => {
            const id = t.dataset.slot, take = takes[id], on = rec && rec.slot === id;
            const rb = t.querySelector('.vf-rec-btn');
            rb.textContent = on ? '녹음 멈추기' : take ? '다시 녹음' : '녹음';
            rb.classList.toggle('btn-red', !!on);
            rb.classList.toggle('btn-outline', !on);
            rb.disabled = !!rec && !on;
            t.querySelector('.vf-play-btn').disabled = !take || !!rec;
            t.querySelector('.vf-take-time').textContent = on ? `녹음 중 ${fmt((Date.now() - rec.started) / 1000)}` : take ? fmt(take.sec) : '녹음 없음';
            t.classList.toggle('is-rec', !!on);
        });
        const ab = document.querySelector('#record-section .vf-ab-btn');
        if (ab) ab.disabled = !(takes.before && takes.after) || !!rec;
    }
    async function startRecording(slot) {
        if (rec) return;
        if (!navigator.mediaDevices || !window.MediaRecorder) { alert('이 기기에서는 녹음을 쓸 수 없어요.'); return; }
        let stream;
        try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
        catch (e) { alert('마이크를 쓸 수 없어요. 기기 설정에서 보컬핏의 마이크 권한을 확인해 주세요.'); return; }
        const mime = pickMime();
        const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
        const chunks = [];
        recorder.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
        const started = Date.now();
        rec = { slot, recorder, stream, chunks, started };
        recorder.onstop = () => {
            stopMeter();
            stream.getTracks().forEach(t => t.stop());
            if (chunks.length) {
                if (takes[slot]) URL.revokeObjectURL(takes[slot].url);
                const blob = new Blob(chunks, { type: recorder.mimeType || mime || 'audio/mp4' });
                takes[slot] = { url: URL.createObjectURL(blob), sec: Math.min(REC_MAX, (Date.now() - started) / 1000) };
            }
            if (rec && rec.recorder === recorder) { clearInterval(rec.timer); rec = null; }
            renderTakes();
        };
        recorder.start();
        startMeter(stream, slot);
        rec.timer = setInterval(() => {
            if (!rec) return;
            if ((Date.now() - rec.started) / 1000 >= REC_MAX) stopRecording(); else renderTakes();
        }, 250);
        renderTakes();
    }
    // 녹음 중 소리 크기 막대: 너무 크면(찢어짐) 조금 떨어지라고, 계속 작으면 가까이 오라고 알려 준다.
    let meter = null;
    function startMeter(stream, slot) {
        stopMeter();
        const card = document.querySelector(`#record-section .vf-take[data-slot="${slot}"]`);
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!card || !AC) return;
        try {
            const ctx = new AC();
            if (ctx.state === 'suspended') ctx.resume().catch(() => {});
            const an = ctx.createAnalyser();
            an.fftSize = 1024;
            ctx.createMediaStreamSource(stream).connect(an);
            const buf = new Float32Array(an.fftSize);
            const bar = card.querySelector('.vf-meter i'), msg = card.querySelector('.vf-meter-msg');
            let loud = 0, quiet = 0, last = performance.now();
            card.classList.add('metering');
            const loop = now => {
                if (!meter) return;
                const dt = Math.min(0.2, (now - last) / 1000); last = now;
                an.getFloatTimeDomainData(buf);
                let peak = 0, sum = 0;
                for (let i = 0; i < buf.length; i++) { const v = Math.abs(buf[i]); if (v > peak) peak = v; sum += v * v; }
                const rms = Math.sqrt(sum / buf.length);
                const db = 20 * Math.log10(Math.max(rms, 1e-5));
                bar.style.width = `${Math.max(2, Math.min(100, (db + 60) / 60 * 100))}%`;
                loud = peak > 0.97 ? 1.2 : Math.max(0, loud - dt);
                quiet = db < -48 ? quiet + dt : 0;
                const state = loud > 0 ? 'loud' : quiet > 2.5 ? 'quiet' : '';
                card.dataset.level = state;
                msg.textContent = state === 'loud' ? '소리가 너무 커서 찢어질 수 있어요. 휴대폰을 조금 멀리 두세요.'
                    : state === 'quiet' ? '소리가 잘 안 들려요. 휴대폰을 입 가까이 두세요.' : '';
                meter.raf = requestAnimationFrame(loop);
            };
            meter = { ctx, card, raf: requestAnimationFrame(loop) };
        } catch (e) { stopMeter(); }
    }
    function stopMeter() {
        if (!meter) return;
        cancelAnimationFrame(meter.raf);
        const { ctx, card } = meter;
        meter = null;
        card.classList.remove('metering');
        card.dataset.level = '';
        card.querySelector('.vf-meter i').style.width = '0';
        card.querySelector('.vf-meter-msg').textContent = '';
        try { ctx.close(); } catch (e) {}
    }
    function stopRecording() {
        stopMeter();
        if (!rec || rec.stopping) return;
        rec.stopping = true;
        clearInterval(rec.timer);
        try { if (rec.recorder.state !== 'inactive') rec.recorder.stop(); else { rec.stream.getTracks().forEach(t => t.stop()); rec = null; renderTakes(); } }
        catch (e) { rec.stream.getTracks().forEach(t => t.stop()); rec = null; renderTakes(); }
    }
    let player = null;
    function playTakes(ids) {
        if (player) { player.pause(); player = null; }
        const list = ids.map(id => takes[id]).filter(Boolean);
        const next = () => {
            const t = list.shift();
            if (!t) { player = null; return; }
            player = new Audio(t.url);
            player.onended = () => setTimeout(next, 600);
            player.play().catch(() => { player = null; });
        };
        next();
    }

    // ───────────────────────── 홈페이지식 목록 ─────────────────────────
    // 앞머리 이모지를 걷어내고 (글자만 바꾸며 버튼·동작은 그대로), 루틴 목록을 홈페이지의
    // "01  평소처럼 불러봅니다  +" 같은 번호 목록으로 묶는다.
    const LEAD_EMOJI = /^[\s\u200d\ufe0f\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{23E9}-\u{23FA}\u{25A0}-\u{25FF}]+/u;
    function stripLead(node) {
        const t = node && [...node.childNodes].find(n => n.nodeType === 3 && n.textContent.trim());
        if (t) t.textContent = t.textContent.replace(LEAD_EMOJI, '');
    }
    function cleanLabels() {
        document.querySelectorAll('.card-label, .routine-badge, .routine-bpm-card > div:first-child').forEach(stripLead);
    }
    // 버튼 글자는 웹앱 코드가 재생·정지 때마다 다시 쓰므로, 바뀔 때마다 앞 이모지를 걷어낸다.
    // (아이콘은 CSS로 그림) 글자 노드만 고치고 버튼 동작은 건드리지 않는다.
    const BTN_SEL = 'button.btn, button.vtoggle, button.ttoggle';
    function cleanButton(b) {
        const t = [...b.childNodes].find(n => n.nodeType === 3 && n.textContent.trim());
        if (!t) return;
        const v = t.textContent.replace(LEAD_EMOJI, '');
        // 아이콘만 있는 버튼(⏮ ⏭ 등)은 그대로 둔다
        if (v.trim() && v !== t.textContent) t.textContent = v;
    }
    function watchButtons() {
        document.querySelectorAll(BTN_SEL).forEach(cleanButton);
        new MutationObserver(list => {
            const seen = new Set();
            for (const m of list) {
                const node = m.target.nodeType === 3 ? m.target.parentElement : m.target;
                const b = node && node.closest && node.closest(BTN_SEL);
                if (b && !seen.has(b)) { seen.add(b); cleanButton(b); }
            }
        }).observe(document.body, { subtree: true, childList: true, characterData: true });
    }

    function routineRows() {
        const sec = document.getElementById('routine-section');
        const items = sec ? [...sec.querySelectorAll(':scope > .accordion-item')] : [];
        if (!items.length) return;
        const head = el(`<div class="vf-sec-head">
            <span class="vf-kicker">${ICON.wave}<span>STEP BY STEP</span></span>
            <h2 class="vf-sec-title">오늘의 루틴</h2>
        </div>`);
        const list = el('<div class="vf-rows"></div>');
        items[0].before(head);
        head.after(list);
        items.forEach((item, i) => {
            list.appendChild(item);
            const header = item.querySelector('.accordion-header');
            const title = item.querySelector('.accordion-title');
            if (!header || !title) return;
            const t = [...title.childNodes].find(n => n.nodeType === 3 && n.textContent.trim());
            let name = t ? t.textContent.replace(LEAD_EMOJI, '').trim() : '';
            name = name.replace(/^\d+\.\s*/, '');
            const meta = document.createElement('span');
            meta.className = 'vf-row-meta';
            [...title.children].forEach(c => {
                if (!c.classList.contains('routine-badge')) { c.removeAttribute('style'); c.classList.add('vf-row-hint'); }
                stripLead(c);
                meta.appendChild(c);
            });
            if (t) t.remove();
            title.innerHTML = '';
            title.appendChild(el(`<span class="vf-row-name"></span>`)).textContent = name;
            if (meta.childNodes.length) title.appendChild(meta);
            header.insertBefore(el(`<span class="vf-num">${String(i + 1).padStart(2, '0')}</span>`), header.firstChild);
        });
    }


    // ───────────────────────── 화면별 사용법 ─────────────────────────
    // 앱 바의 ? 버튼. 홈페이지의 01·02·03 단계 목록 형식으로 짧게.
    const HELP = {
        routine: { title: '보컬 루틴 쓰는 법', steps: [
            ['빠르기와 소리 고르기', '빠르기는 느리게·보통·빠르게, 피아노 소리는 작게·보통·크게 중에서 골라요. 모든 루틴에 같이 적용돼요.'],
            ['루틴 펼치기', '번호 줄을 누르면 펼쳐져요. 남성·여성을 고르고 스케일의 최저·최고 시작 키를 정해요. 실제로 부르는 음은 이 범위를 벗어날 수 있어요.'],
            ['재생하고 따라 부르기', '재생을 누르면 피아노가 음을 들려주고, 지금 불러야 할 음이 아래 건반에 표시돼요.'],
        ], tip: '처음이면 워밍업 1부터 시작하세요. 목이 피곤한 날은 웜다운만 해도 좋아요.' },
        exercise: { title: '발성 연습 쓰는 법', steps: [
            ['음역대 고르기', '남성·여성 중 내 음역에 가까운 쪽을 골라요.'],
            ['스케일 고르기', '연습할 스케일을 누르고, 시작 음을 정해요.'],
            ['시작하기', '시작을 누르면 키가 자동으로 바뀌며 이어져요. 한 키만 반복하고 싶으면 키 자동 진행에서 바꿔요.'],
        ], tip: '소리가 흔들리면 더 세게가 아니라 더 가볍게 불러 보세요.' },
        riff: { title: '리프 연습 쓰는 법', steps: [
            ['음역 고르기', '남성·여성을 골라요.'],
            ['패턴 듣기', '패턴 옆 재생 버튼을 누르면 드럼 루프 위에서 패턴이 반복돼요.'],
            ['구간 나눠 하기', '빠른 곳은 구간 번호를 눌러 그 덩어리만 반복해요.'],
            ['속도 올리기', '느린 속도로 정확한 음을 먼저 잡고, 익숙해지면 빠르게 올려요.'],
            ['장식 더하기', '패턴이 익숙해지면 턴·스쿱 같은 장식을 하나씩 켜 봐요.'],
        ], tip: '입문 배지가 붙은 패턴부터, 도착음이 박에 딱 맞는지 들으며 시작하세요.' },
        harmony: { title: '화음 연습 쓰는 법', steps: [
            ['단계와 멜로디 고르기', '3도 위부터 시작해요. 익숙해지면 3도 아래, 6도 아래, 5도 위, 옥타브 순서로 넘어가요. 멜로디는 긴 음 계단처럼 쉬운 것부터 골라요.'],
            ['듣기', '연습 시작을 누르면 기본 멜로디, 화음 멜로디가 차례로 나와요. 아래 줄에 내가 부를 음이 보여요.'],
            ['부르기', '기본 멜로디가 다시 나오면 화음 줄의 음을 불러요. 어려우면 화음을 작게 같이 들려주기를 켜요.'],
            ['녹음해서 들어 보기', '녹음하며 부르기로 내 소리를 녹음하고, 정답 화음과 같이 들으며 어긋난 곳을 귀로 찾아요.'],
        ], tip: '처음엔 느리게, 긴 음 계단으로 시작하세요. 멜로디에 끌려가지 않고 내 음을 지키는 게 목표예요.' },
        pitch: { title: '음정 체크 쓰는 법', steps: [
            ['마이크 시작', '마이크 시작을 누르고 한 음을 길게 내 보세요. 음 이름과 차이(센트)가 나와요.'],
            ['기준 음과 비교', '음 이름 칸을 누르면 피아노가 3초 들려주고, 이어서 내 소리를 재요.'],
            ['내 음역 보기', '한 음을 0.4초 넘게 안정적으로 내면 아래 내 음역 기록에 가장 낮은 음과 높은 음이 쌓여요.'],
        ], tip: '비브라토가 있으면 표시가 조금씩 흔들리는 게 자연스러워요. 흔들림의 가운데가 맞는지 보세요.' },
        record: { title: '녹음 비교 쓰는 법', steps: [
            ['연습 전 녹음', '같은 소절을 정해 연습 전에 한 번 녹음해요. 최대 30초예요.'],
            ['연습하기', '루틴이나 발성 연습을 해요.'],
            ['연습 후 녹음, 비교', '같은 소절을 다시 녹음하고 둘을 번갈아 들어 보세요.'],
        ], tip: '녹음은 앱을 닫으면 지워져요. 어디에도 저장하거나 보내지 않아요.' },
        spectrogram: { title: '분석 화면 보는 법', steps: [
            ['마이크 시작', '마이크 시작을 누르면 목소리를 실시간으로 그려요.'],
            ['밝기와 높이 읽기', '오른쪽으로 시간이 흐르고, 밝을수록 강한 소리, 위쪽일수록 높은 소리예요.'],
            ['기준선과 비교', '가로 점선은 C 음(C3·C4·C5·C6)이에요. 내 소리가 어느 음역에 있는지 비교해 보세요.'],
        ] },
    };
    function showHelp(screen) {
        const h = HELP[screen];
        if (!h) return;
        const old = document.querySelector('.vf-sheet');
        if (old) old.remove();
        const ov = el(`<div class="vf-sheet" role="dialog" aria-modal="true" aria-label="${h.title}">
            <div class="vf-sheet-card">
                <div class="vf-sheet-top">
                    <span class="vf-kicker">${ICON.wave}<span>HOW TO</span></span>
                    <button type="button" class="vf-sheet-x" aria-label="닫기">${ICON.close}</button>
                </div>
                <h2>${h.title}</h2>
                <ol class="vf-steps">${h.steps.map(([t, d], i) => `<li><span class="vf-steps-n">${String(i + 1).padStart(2, '0')}</span><div><b>${t}</b><p>${d}</p></div></li>`).join('')}</ol>
                ${h.tip ? `<p class="vf-sheet-tip">${h.tip}</p>` : ''}
            </div>
        </div>`);
        const close = () => ov.remove();
        ov.addEventListener('click', e => { if (e.target === ov) close(); });
        ov.querySelector('.vf-sheet-x').addEventListener('click', () => { tap(); close(); });
        document.body.appendChild(ov);
    }


    // ───────────────────────── 내 음역 기록 ─────────────────────────
    // 음정 체크에서 같은 음을 0.4초 넘게 안정적으로 낸 것만 세어, 가장 낮은 음과 높은 음을 기기에 저장.
    // 마이크 처리·음정 판정은 웹앱 그대로이고, 웹앱이 보내는 vf:pitch 알림만 듣는다.
    const NOTE_EN = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
    const NOTE_KO = ['도', '도#', '레', '레#', '미', '파', '파#', '솔', '솔#', '라', '라#', '시'];
    const noteName = m => NOTE_EN[m % 12] + (Math.floor(m / 12) - 1);
    const noteKo = m => NOTE_KO[m % 12];
    let range = null, rangeCard = null;
    function spanText(lo, hi) {
        const n = hi - lo, o = Math.floor(n / 12), r = n % 12;
        if (!n) return '한 음';
        return (o ? `${o}옥타브` : '') + (o && r ? ' ' : '') + (r ? `${r}음` : '');
    }
    function renderRange() {
        if (!rangeCard) return;
        const body = rangeCard.querySelector('.vf-range-body');
        if (!range) {
            body.innerHTML = `<p class="vf-p">마이크 시작을 누르고 편한 낮은 음과 높은 음을 길게 내 보세요. 0.4초 넘게 안정적으로 낸 음만 기록돼요.</p>`;
            return;
        }
        const LO = 36, HI = 84; // C2 ~ C6
        const pct = m => Math.max(0, Math.min(100, (m - LO) / (HI - LO) * 100));
        body.innerHTML = `
            <div class="vf-range-nums">
                <div><small>가장 낮은 음</small><b>${noteName(range.lo)}</b><span>${noteKo(range.lo)}</span></div>
                <div><small>가장 높은 음</small><b>${noteName(range.hi)}</b><span>${noteKo(range.hi)}</span></div>
                <div><small>음역 폭</small><b class="vf-range-span">${spanText(range.lo, range.hi)}</b></div>
            </div>
            <div class="vf-range-bar" aria-hidden="true">
                <i style="left:${pct(range.lo)}%;width:${Math.max(1.5, pct(range.hi) - pct(range.lo))}%"></i>
                <span style="left:0">C2</span><span style="left:25%">C3</span><span style="left:50%">C4</span><span style="left:75%">C5</span><span style="left:100%">C6</span>
            </div>`;
    }
    async function setupRange() {
        const piano = document.getElementById('vf-p88');
        const anchor = piano ? piano.parentElement : document.querySelectorAll('#pitch-section > .card')[1];
        if (!anchor) return;
        try { range = JSON.parse(await store.get('vocalRange') || 'null'); } catch (e) { range = null; }
        rangeCard = el(`<div class="card vf-range">
            <div class="vf-range-head">
                <div class="card-label">내 음역 기록</div>
                <button type="button" class="vf-text-btn" hidden>다시 재기</button>
            </div>
            <div class="vf-range-body"></div>
        </div>`);
        anchor.after(rangeCard);
        const reset = rangeCard.querySelector('.vf-text-btn');
        reset.hidden = !range;
        reset.addEventListener('click', () => { tap(); range = null; store.set('vocalRange', 'null'); reset.hidden = true; renderRange(); });
        renderRange();
        let held = null, since = 0;
        window.addEventListener('vf:pitch', e => {
            const d = e.detail;
            if (!d || typeof d.midi !== 'number' || Math.abs(d.cents) > 35) { held = null; return; }
            const now = performance.now();
            if (d.midi !== held) { held = d.midi; since = now; return; }
            if (now - since < 400) return;
            if (range && d.midi >= range.lo && d.midi <= range.hi) return;
            range = range ? { lo: Math.min(range.lo, d.midi), hi: Math.max(range.hi, d.midi) } : { lo: d.midi, hi: d.midi };
            store.set('vocalRange', JSON.stringify(range));
            reset.hidden = false;
            renderRange();
        });
    }


    // ───────────────────────── 오늘의 연습 기록 ─────────────────────────
    // 루틴을 재생하면(재생 버튼이 정지로 바뀌는 순간) 오늘 한 것으로 기록한다. 웜다운은 펼치면 기록.
    // 기기 안에만 저장 (최근 90일), 밖으로 보내지 않는다.
    const ROUTINE_IDS = ['wu', 'wu2', 'hv', 'lv', 'cooldown'];
    let practiceLog = {};
    const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    async function loadLog() {
        try { practiceLog = JSON.parse(await store.get('practiceLog') || '{}') || {}; } catch (e) { practiceLog = {}; }
    }
    function saveLog() {
        const keys = Object.keys(practiceLog).sort();
        while (keys.length > 90) delete practiceLog[keys.shift()];
        store.set('practiceLog', JSON.stringify(practiceLog));
    }
    function markPracticed(id) {
        store.set('lastRoutine', id);
        renderResume(id);
        const k = dayKey();
        const today = practiceLog[k] || (practiceLog[k] = []);
        if (today.includes(id)) return;
        today.push(id);
        saveLog();
        renderPractice();
    }
    function streakDays() {
        let n = 0;
        const d = new Date();
        if (!(practiceLog[dayKey(d)] || []).length) d.setDate(d.getDate() - 1); // 오늘 아직이면 어제부터 셈
        while ((practiceLog[dayKey(d)] || []).length) { n++; d.setDate(d.getDate() - 1); }
        return n;
    }
    function renderPractice() {
        const today = practiceLog[dayKey()] || [];
        ROUTINE_IDS.forEach(id => {
            const header = document.querySelector(`#${id}-arrow`)?.closest('.accordion-header');
            if (!header) return;
            let mark = header.querySelector('.vf-done');
            if (!mark) { mark = el(`<span class="vf-done" title="오늘 연습함">${ICON.check}</span>`); header.querySelector('.accordion-arrow').before(mark); }
            mark.classList.toggle('on', today.includes(id));
        });
        const sum = document.querySelector('.vf-today');
        if (sum) {
            const done = ROUTINE_IDS.filter(id => today.includes(id)).length;
            const streak = streakDays();
            const mins = typeof minutesOf === 'function' ? minutesOf() : 0;
            sum.innerHTML = `<b>오늘 ${done}/${ROUTINE_IDS.length}</b>${mins ? `<span class="vf-today-min">${mins}분</span>` : ''}${streak ? `<span>연속 ${streak}일째</span>` : ''}`;
        }
    }
    function trackPractice() {
        ['wu', 'wu2', 'hv', 'lv'].forEach(id => {
            const btn = document.getElementById(id + '-play-btn');
            if (!btn) return;
            new MutationObserver(() => { if (btn.classList.contains('btn-red')) markPracticed(id); })
                .observe(btn, { attributes: true, attributeFilter: ['class'] });
        });
        const cool = document.getElementById('cooldown-body');
        if (cool) new MutationObserver(() => { if (cool.classList.contains('open')) markPracticed('cooldown'); })
            .observe(cool, { attributes: true, attributeFilter: ['class'] });
        const head = document.querySelector('.vf-sec-head');
        if (head) head.appendChild(el('<div class="vf-today" aria-live="polite"></div>'));
        renderPractice();
    }

    // ───────────────────────── 오늘 연습 시간 ─────────────────────────
    // 루틴·발성 연습·리프가 재생 중(버튼이 '정지' 상태)인 시간만 5초 단위로 더한다. 기기 안에만 저장.
    const PLAY_IDS = ['wu-play-btn', 'wu2-play-btn', 'hv-play-btn', 'lv-play-btn', 'play-btn', 'riff-play-btn'];
    let practiceTime = {};
    const minutesOf = d => Math.floor((practiceTime[dayKey(d)] || 0) / 60);
    async function setupPracticeTime() {
        try { practiceTime = JSON.parse(await store.get('practiceTime') || '{}') || {}; } catch (e) { practiceTime = {}; }
        let last = Date.now(), unsaved = 0;
        setInterval(() => {
            const now = Date.now(), dt = Math.min(10, (now - last) / 1000);
            last = now;
            const playing = PLAY_IDS.some(id => document.getElementById(id)?.classList.contains('btn-red'));
            if (!playing) return;
            const k = dayKey();
            practiceTime[k] = (practiceTime[k] || 0) + dt;
            if ((unsaved += dt) >= 30) {
                unsaved = 0;
                const keys = Object.keys(practiceTime).sort();
                while (keys.length > 90) delete practiceTime[keys.shift()];
                store.set('practiceTime', JSON.stringify(practiceTime));
            }
            renderPractice();
        }, 5000);
        document.addEventListener('visibilitychange', () => { if (document.hidden && unsaved > 0) { unsaved = 0; store.set('practiceTime', JSON.stringify(practiceTime)); } });
    }

    // ───────────────────────── 이어서 하기 ─────────────────────────
    // 루틴 화면 위쪽에 마지막으로 한 루틴을 보여 주고, 누르면 그 루틴을 펼쳐 바로 보이게 한다.
    function renderResume(id) {
        const head = document.querySelector('#routine-section .vf-sec-head');
        if (!head || !ROUTINE_NAMES[id]) return;
        let box = document.querySelector('.vf-resume');
        if (!box) {
            box = el(`<button type="button" class="vf-resume"><span class="vf-resume-k">이어서 하기</span><b></b><span class="vf-resume-go">${ICON.chevron}</span></button>`);
            head.before(box);
            box.addEventListener('click', () => {
                tap();
                const rid = box.dataset.id;
                const body = document.getElementById(rid + '-body');
                if (body && !body.classList.contains('open') && typeof window.toggleAccordion === 'function') window.toggleAccordion(rid);
                const item = document.getElementById(rid + '-arrow')?.closest('.accordion-item');
                if (item) { const y = item.getBoundingClientRect().top + window.scrollY - 140; window.scrollTo({ top: y, behavior: 'smooth' }); }
            });
        }
        box.dataset.id = id;
        box.querySelector('b').textContent = ROUTINE_NAMES[id];
    }

    // ───────────────────────── 연습 기록 화면 ─────────────────────────
    const ROUTINE_NAMES = { wu: '워밍업 1', wu2: '워밍업 2', hv: '무거운 목소리', lv: '가벼운 목소리', cooldown: '웜다운' };
    const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'];
    function renderHistory() {
        const sec = document.getElementById('history-section');
        if (!sec) return;
        const days = [];
        for (let i = 13; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); days.push(d); }
        const cnt = d => (practiceLog[dayKey(d)] || []).length;
        const week = days.slice(7).filter(d => cnt(d) > 0).length;
        const streak = streakDays();
        const recent = days.slice().reverse().filter(d => cnt(d) > 0 || minutesOf(d) > 0 || condLog[dayKey(d)]).slice(0, 7);
        const tired = days.slice(7).filter(d => condLog[dayKey(d)] === 'tired').length;
        const condTag = d => { const c = condLog[dayKey(d)]; return c && CONDITIONS[c] ? ` <em class="vf-hist-cond vf-cond-${c}" title="그날 목 상태">${CONDITIONS[c].label}</em>` : ''; };
        const weekMin = days.slice(7).reduce((a, d) => a + minutesOf(d), 0);
        sec.innerHTML = `
            <div class="vf-hist-nums">
                <div><small>최근 7일 중</small><b>${week}<i>일</i></b><span>연습한 날</span></div>
                <div><small>연속</small><b>${streak}<i>일</i></b><span>${weekMin ? `최근 7일 ${weekMin}분` : streak ? '이어서 연습 중' : '오늘부터 시작'}</span></div>
                <div><small>내 음역</small><b class="vf-hist-range">${range ? `${noteName(range.lo)}–${noteName(range.hi)}` : '–'}</b><span>${range ? spanText(range.lo, range.hi) : '음정 체크에서 기록'}</span></div>
            </div>
            <div class="vf-sec-head"><span class="vf-kicker">${ICON.wave}<span>LAST 14 DAYS</span></span><h2 class="vf-sec-title">최근 2주</h2></div>
            <div class="vf-cal" role="img" aria-label="최근 2주 연습한 날">
                ${days.map(d => `<div class="vf-cal-day${dayKey(d) === dayKey() ? ' today' : ''}" data-n="${Math.min(cnt(d), 5)}"><small>${WEEKDAY[d.getDay()]}</small><b>${d.getDate()}</b></div>`).join('')}
            </div>
            <p class="vf-rec-note">칸이 진할수록 그날 한 루틴이 많아요. 색 표시는 그날 고른 목 상태예요.</p>
            ${tired >= 3 ? `<p class="vf-hist-warn">최근 7일 중 ${tired}일을 '피곤함'으로 골랐어요. 쉬는 날을 넣고, 쉰 목소리가 2주 넘게 이어지면 진료를 받아 보세요.</p>` : ''}
            <div class="vf-rows vf-hist-list">
                ${recent.length ? recent.map(d => `<div class="vf-hist-row"><span class="vf-hist-date">${d.getMonth() + 1}.${d.getDate()} ${WEEKDAY[d.getDay()]}</span><span>${(practiceLog[dayKey(d)] || []).map(id => ROUTINE_NAMES[id] || id).join(' · ') || (minutesOf(d) ? '발성·리프 연습' : '연습 안 함')}${minutesOf(d) ? ` <em class="vf-hist-min">${minutesOf(d)}분</em>` : ''}${condTag(d)}</span></div>`).join('')
                    : '<p class="vf-p" style="padding:16px 2px">아직 기록이 없어요. 루틴을 재생하면 여기에 쌓여요.</p>'}
            </div>
            <button type="button" class="vf-text-btn vf-hist-clear">연습 기록 지우기</button>`;
        sec.querySelector('.vf-hist-clear').addEventListener('click', () => {
            if (!confirm('연습 기록을 모두 지울까요? 음역 기록은 그대로 남아요.')) return;
            practiceLog = {}; saveLog(); practiceTime = {}; store.set('practiceTime', '{}'); condLog = {}; store.set('condLog', '{}'); renderPractice(); renderHistory();
        });
    }

    // ───────────────────────── 오늘 목 상태에 맞춘 추천 ─────────────────────────
    // 고른 상태에 따라 루틴 줄에 '추천'을 표시하고 나머지는 흐리게 (누르는 건 모두 그대로 가능).
    const CONDITIONS = {
        good:  { label: '좋음',   rec: ['wu', 'wu2', 'hv', 'lv', 'cooldown'], note: '워밍업 두 가지로 몸을 풀고, 목적에 맞게 무거운 목소리나 가벼운 목소리를 한 뒤 웜다운으로 마무리해요.' },
        okay:  { label: '보통',   rec: ['wu', 'wu2', 'cooldown'],             note: '워밍업 1, 2로 천천히 풀고 웜다운으로 마무리해요. 소리가 편하면 하나를 더 해도 좋아요.' },
        tired: { label: '피곤함', rec: ['wu', 'cooldown'],                    note: '워밍업 1을 가볍게 하고 웜다운으로 쉬어 가요. 아프거나 쉰 목소리가 계속되면 연습을 쉬세요.' },
    };
    let condition = null;
    let condLog = {};
    function renderCondition() {
        const box = document.querySelector('.vf-cond');
        if (!box) return;
        box.querySelectorAll('[data-cond]').forEach(b => b.classList.toggle('active', b.dataset.cond === condition));
        const c = CONDITIONS[condition];
        box.querySelector('.vf-cond-note').textContent = c ? c.note : '오늘 목 상태를 고르면 해 볼 루틴을 표시해 드려요.';
        ROUTINE_IDS.forEach(id => {
            const item = document.getElementById(id + '-arrow')?.closest('.accordion-item');
            if (!item) return;
            const on = !!c && c.rec.includes(id);
            item.classList.toggle('vf-rec-on', on);
            item.classList.toggle('vf-rec-off', !!c && !on);
        });
    }
    async function setupCondition() {
        const list = document.querySelector('#routine-section .vf-rows');
        if (!list) return;
        try { const saved = JSON.parse(await store.get('condition') || 'null'); if (saved && saved.day === dayKey()) condition = saved.c; } catch (e) {}
        try { condLog = JSON.parse(await store.get('condLog') || '{}') || {}; } catch (e) { condLog = {}; }
        const box = el(`<div class="vf-cond">
            <div class="vf-cond-q">오늘 목 상태는 어때요?</div>
            <div class="vf-cond-btns" role="radiogroup">
                ${Object.entries(CONDITIONS).map(([k, v]) => `<button type="button" class="vf-chip" role="radio" data-cond="${k}">${v.label}</button>`).join('')}
            </div>
            <p class="vf-cond-note"></p>
        </div>`);
        list.before(box);
        box.querySelectorAll('[data-cond]').forEach(b => b.addEventListener('click', () => {
            tap();
            condition = condition === b.dataset.cond ? null : b.dataset.cond;
            store.set('condition', JSON.stringify({ day: dayKey(), c: condition }));
            if (condition) condLog[dayKey()] = condition; else delete condLog[dayKey()];
            store.set('condLog', JSON.stringify(condLog));
            renderCondition();
        }));
        renderCondition();
    }

    // 루틴 소개 카드를 홈페이지 첫 화면 문구처럼 (카드 대신 큰 글씨)
    function routineHero() {
        const card = document.querySelector('#routine-section > .card:not(.routine-bpm-card):not(.accordion-item)');
        const label = card && card.querySelector('.card-label');
        if (!label) return;
        card.classList.add('vf-hero');
        label.innerHTML = `<span class="vf-kicker">${ICON.wave}<span>DAILY ROUTINE</span></span>`;
    }

    // 스튜디오 첫 카드: 홈페이지 첫 화면처럼 왼쪽 정렬 큰 제목 + 파형 라벨
    function studioHero() {
        const logo = document.querySelector('#studio-section .studio-hero .sh-logo');
        if (!logo) return;
        logo.classList.add('vf-kicker');
        logo.innerHTML = `${ICON.wave}<span>${logo.textContent.trim()}</span>`;
        logo.closest('.card').classList.add('vf-studio-hero');
    }


    // ───────────────────────── 빠르기·볼륨 간단 설정 ─────────────────────────
    // 슬라이더 두 개 대신 '느리게·보통·빠르게', '작게·보통·크게'를 한 번에 고르게 한다.
    // 고르면 웹앱의 setRoutineBpm / setPianoVolume을 그대로 부르고, 세밀한 조절은 '직접 조절'에 그대로 둔다.
    const SPEEDS = [['느리게', 70], ['보통', 90], ['빠르게', 110]];
    const VOLUMES = [['작게', 14], ['보통', 20], ['크게', 26]];
    function simplifyPlayback() {
        const cards = [...document.querySelectorAll('#routine-section > .routine-bpm-card')];
        if (cards.length < 2 || typeof window.setRoutineBpm !== 'function' || typeof window.setPianoVolume !== 'function') return;
        const row = (key, label, opts) => `<div class="vf-ps-row" data-ps="${key}">
                <span class="vf-ps-label">${label}</span>
                <div class="vf-ps-chips" role="radiogroup" aria-label="${label}">${opts.map(([t, v]) => `<button type="button" class="vf-chip" role="radio" data-v="${v}">${t}</button>`).join('')}</div>
            </div>`;
        const box = el(`<div class="card vf-ps">
            ${row('bpm', '빠르기', SPEEDS)}
            ${row('vol', '피아노 소리', VOLUMES)}
            <button type="button" class="vf-text-btn vf-ps-more" aria-expanded="false">직접 조절</button>
        </div>`);
        cards[0].before(box);
        cards.forEach(c => c.classList.add('vf-ps-fine'));
        const read = {
            bpm: () => parseInt(document.getElementById('routine-bpm-slider')?.value || '90', 10),
            vol: () => parseInt(document.getElementById('piano-vol-slider')?.value || '20', 10),
        };
        const sync = () => box.querySelectorAll('.vf-ps-row').forEach(r => {
            const cur = read[r.dataset.ps]();
            r.querySelectorAll('.vf-chip').forEach(b => { const on = +b.dataset.v === cur; b.classList.toggle('active', on); b.setAttribute('aria-checked', on); });
        });
        box.querySelectorAll('.vf-ps-row').forEach(r => r.querySelectorAll('.vf-chip').forEach(b => b.addEventListener('click', () => {
            tap();
            if (r.dataset.ps === 'bpm') window.setRoutineBpm(+b.dataset.v); else window.setPianoVolume(+b.dataset.v);
            sync();
        })));
        const more = box.querySelector('.vf-ps-more');
        more.addEventListener('click', () => {
            const open = more.getAttribute('aria-expanded') !== 'true';
            more.setAttribute('aria-expanded', open);
            more.textContent = open ? '직접 조절 닫기' : '직접 조절';
            cards.forEach(c => c.classList.toggle('open', open));
        });
        ['routine-bpm-display', 'piano-vol-display'].forEach(id => {
            const d = document.getElementById(id);
            if (d) new MutationObserver(sync).observe(d, { childList: true, characterData: true, subtree: true });
        });
        sync();
    }

    // ───────────────────────── 웹 화면 연결 ─────────────────────────
    // 녹음 비교, 연습 기록 화면을 웹 메뉴(위쪽 탭, 모바일 메뉴)에 붙인다.
    const EXTRA = [
        ['record', '녹음 비교', 'pitch', ICON.record],
        ['history', '연습 기록', null, ICON.history],
    ];
    function addSections() {
        const sections = document.querySelectorAll('.section');
        const last = sections[sections.length - 1];
        const hist = el('<section id="history-section" class="section"></section>');
        last.after(hist);
        last.after(buildRecord());
        const desk = document.getElementById('desk-tabs');
        const sheet = document.getElementById('mob-more-sheet');
        EXTRA.forEach(([id, label, after, icon]) => {
            if (desk) {
                const b = el(`<button class="tab" data-vf-tab="${id}">${icon.replace('<svg ', '<svg class="nav-ic" ')}${label}</button>`);
                b.addEventListener('click', () => window.switchTab(id));
                const ref = after && [...desk.querySelectorAll('.tab')].find(t => (t.getAttribute('onclick') || '').includes(`'${after}'`));
                if (ref) ref.after(b); else desk.appendChild(b);
            }
            if (sheet) {
                const m = el(`<button class="mob-more-item" data-vf-tab="${id}">${icon.replace('<svg ', '<svg class="nav-ic" ')}${label}</button>`);
                m.addEventListener('click', () => { window.switchTab(id); if (window.closeMobMore) closeMobMore(); });
                const head = sheet.querySelector('.mob-more-header');
                if (head) head.after(m); else sheet.appendChild(m);
            }
        });
        // 위로 올린 순서를 맞춤 (연습 기록이 맨 위)
        if (sheet) { const h = sheet.querySelector('.mob-more-header'); const r = sheet.querySelector('[data-vf-tab="history"]'); if (h && r) h.after(r); }
    }
    function wrapSwitchTab() {
        const orig = window.switchTab;
        if (typeof orig !== 'function') return;
        window.switchTab = function (tab) {
            if (tab !== 'record') stopRecording();
            orig(tab);
            const extra = EXTRA.some(([id]) => id === tab);
            document.querySelectorAll('#desk-tabs [data-vf-tab]').forEach(b => b.classList.toggle('active', b.dataset.vfTab === tab));
            if (extra) document.querySelectorAll('#desk-tabs .tab:not([data-vf-tab])').forEach(b => b.classList.remove('active'));
            const moreBtn = document.querySelector('.mob-tab[data-tab="more"]');
            if (moreBtn && extra) moreBtn.classList.add('active');
            if (tab === 'history') renderHistory();
        };
    }

    // 화면 맨 위의 '사용법' 버튼 (웹에는 앱 바가 없어서 화면 안에 둔다)
    function addHelpButtons() {
        Object.keys(HELP).forEach(id => {
            const sec = document.getElementById(id + '-section');
            if (!sec) return;
            const row = el(`<div class="vf-help-row"><button type="button" class="vf-help-link">${ICON.help}<span>사용법</span></button></div>`);
            row.querySelector('button').addEventListener('click', () => showHelp(id));
            sec.insertBefore(row, sec.firstChild);
        });
    }

    // ───────────────────────── 리프 난이도 고르기 ─────────────────────────
    const RIFF_LEVELS = [['all', '전체'], ['1', '입문'], ['2', '초급'], ['3', '중급'], ['4', '상급'], ['5', '최상급']];
    let riffLevel = 'all';
    function applyRiffFilter() {
        const box = document.getElementById('riff-cards-container');
        if (!box) return;
        let shown = 0;
        box.querySelectorAll('.riff-card').forEach(c => {
            const m = (c.querySelector('.riff-level-badge') || {}).className || '';
            const lv = (m.match(/riff-level-(\d)/) || [])[1];
            const on = riffLevel === 'all' || lv === riffLevel;
            c.style.display = on ? '' : 'none';
            if (on) shown++;
        });
        document.querySelectorAll('.vf-riff-lv button').forEach(b => {
            const on = b.dataset.lv === riffLevel;
            b.classList.toggle('active', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        const cnt = document.querySelector('.vf-riff-count');
        if (cnt) cnt.textContent = `${shown}개`;
    }
    async function setupRiffFilter() {
        const box = document.getElementById('riff-cards-container');
        if (!box || document.querySelector('.vf-riff-lv')) return;
        const bar = el(`<div class="vf-riff-bar"><div class="vf-riff-head"><span>난이도</span><span class="vf-riff-count"></span></div>
            <div class="vf-riff-lv" role="group" aria-label="리프 난이도">${RIFF_LEVELS.map(([k, t]) =>
                `<button type="button" data-lv="${k}">${t}</button>`).join('')}</div></div>`);
        box.parentNode.insertBefore(bar, box);
        bar.addEventListener('click', e => {
            const b = e.target.closest('button[data-lv]');
            if (!b) return;
            tap();
            riffLevel = b.dataset.lv;
            store.set('riffLevel', riffLevel);
            applyRiffFilter();
        });
        const saved = await store.get('riffLevel');
        if (saved && RIFF_LEVELS.some(([k]) => k === saved)) riffLevel = saved;
        if (typeof window.riffRenderList === 'function' && !window.riffRenderList.vfWrapped) {
            const orig = window.riffRenderList;
            window.riffRenderList = function () { const r = orig.apply(this, arguments); applyRiffFilter(); return r; };
            window.riffRenderList.vfWrapped = true;
        }
        applyRiffFilter();
    }

    // ───────────────────────── 셀프 평가 정리 ─────────────────────────
    // 여섯 타입으로 바로 가는 목록을 위에 두고, 아직 없는 영상 칸은 한 줄로 줄인다.
    function selfcheckPolish() {
        const sec = document.getElementById('selfcheck-section');
        if (!sec || sec.querySelector('.vf-vt-index')) return;
        const cards = [...sec.querySelectorAll('.vtype-card')];
        if (!cards.length) return;
        cards.forEach((c, i) => { if (!c.id) c.id = 'vf-vt-' + (i + 1); });
        const idx = el(`<div class="card vf-vt-index">
            <div class="vf-vt-q">어떤 타입에 가까운지 골라 읽어 보세요</div>
            <div class="vf-vt-list">${cards.map((c, i) => `<button type="button" data-to="${c.id}" class="vf-vt-go ${[...c.classList].find(k => k.startsWith('vt-')) || ''}"><span>${String(i + 1).padStart(2, '0')}</span>${(c.querySelector('.vt-ko') || {}).textContent || ''}</button>`).join('')}</div>
        </div>`);
        const intro = sec.querySelector('.card');
        if (intro) intro.after(idx); else sec.prepend(idx);
        idx.addEventListener('click', e => {
            const b = e.target.closest('[data-to]');
            if (!b) return;
            tap();
            const t = document.getElementById(b.dataset.to);
            if (!t) return;
            const top = t.getBoundingClientRect().top + window.scrollY - ((document.querySelector('.vf-appbar') || document.querySelector('.mob-nav') || {}).offsetHeight || 0) - 12;
            window.scrollTo({ top, behavior: 'smooth' });
        });
        sec.querySelectorAll('.yt-slot').forEach(y => {
            if (!y.querySelector('a') && /준비 중/.test(y.textContent)) {
                y.classList.add('vf-yt-soon');
                y.innerHTML = '<span>관련 영상은 준비 중이에요</span>';
            }
        });
    }

    // ───────────────────────── 참고사항 정리 ─────────────────────────
    // 카드마다 번호를 달고, 카드의 핵심 문장(강조색 문장)을 눈에 띄는 한 줄로 따로 보여 준다.
    function notesPolish() {
        const sec = document.getElementById('notes-section');
        if (!sec || sec.classList.contains('vf-notes')) return;
        sec.classList.add('vf-notes');
        sec.querySelectorAll(':scope > .card').forEach((card, i) => {
            const label = card.querySelector('.card-label');
            if (label && !label.querySelector('.vf-note-n')) label.insertAdjacentHTML('afterbegin', `<span class="vf-note-n">${String(i + 1).padStart(2, '0')}</span>`);
            card.querySelectorAll('strong[style*="purple"]').forEach(st => {
                // 문장 끝에 홀로 있는 강조 문장만 한 줄 상자로, 문장 중간이면 밑줄 강조만 한다.
                let n = st.nextSibling;
                while (n && n.nodeType === 3 && !n.textContent.trim()) n = n.nextSibling;
                st.classList.add(n && !(n.nodeType === 1 && n.tagName === 'BR') ? 'vf-key-inline' : 'vf-key-line');
            });
        });
    }

    // ───────────────────────── 분석 화면 설명 정리 ─────────────────────────
    // 가운데 칸에 이름표를 달고, '·'로 이어 붙인 설명을 한 줄씩 나눈다. (흰 바탕에서 안 보이던 '가로 점선' 글자도 함께 고침)
    function specPolish() {
        const wrap = document.getElementById('spec-note-wrap');
        if (!wrap || wrap.querySelector('.vf-sn-label')) return;
        wrap.insertAdjacentHTML('beforeend', '<div class="si-label vf-sn-label">지금 내는 음</div>');
        const legend = wrap.closest('.spec-info-row')?.nextElementSibling;
        if (legend && /감지 주파수/.test(legend.textContent)) {
            legend.className = 'vf-legend';
            legend.removeAttribute('style');
            legend.innerHTML = `<div><b>감지 주파수</b><span>지금 가장 강하게 들리는 음의 진동수</span></div>
                <div><b>지금 내는 음</b><span>내가 내는 음 이름과 정확도(센트)</span></div>
                <div><b>음량 레벨</b><span>마이크에 들어오는 소리 크기</span></div>`;
        }
        const wf = document.getElementById('spec-waterfall-wrap');
        const note = wf && wf.previousElementSibling;
        if (note && /가로 점선/.test(note.textContent)) {
            note.className = 'vf-legend vf-legend-short';
            note.removeAttribute('style');
            note.innerHTML = `<div><b>가로</b><span>오른쪽으로 시간이 흘러요</span></div>
                <div><b>세로</b><span>아래는 낮은 음, 위는 높은 음</span></div>
                <div><b>색</b><span>밝을수록 강한 소리</span></div>
                <div><b>점선</b><span>C3·C4·C5·C6 기준음. 내 목소리가 어디쯤인지 비교해 보세요.</span></div>`;
        }
    }

    // ───────────────────────── 시작 ─────────────────────────
    let started = false;
    async function start() {
        if (started || !document.getElementById('routine-section')) return;
        started = true;
        cleanLabels();
        routineRows();
        watchButtons();
        routineHero();
        simplifyPlayback();
        studioHero();
        selfcheckPolish();
        notesPolish();
        specPolish();
        await setupRiffFilter();
        await loadLog();
        await setupPracticeTime();
        trackPractice();
        await setupCondition();
        { const last = await store.get('lastRoutine'); if (last) renderResume(last); }
        await setupRange();
        addSections();
        wrapSwitchTab();
        addHelpButtons();
        openTabFromLink();
    }
    // 주소에 ?tab=practice 처럼 탭 이름이 있으면 그 탭을 바로 연다 (앱의 '코치에게 봐달라고 하기' 버튼용)
    function openTabFromLink() {
        let tab = null;
        try { tab = new URLSearchParams(location.search).get('tab'); } catch (e) {}
        if (!tab || !/^[a-z]+$/.test(tab) || !document.getElementById(tab + '-section')) return;
        setTimeout(() => { if (typeof window.switchTab === 'function') window.switchTab(tab); }, 0);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
