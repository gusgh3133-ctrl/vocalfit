/*
 * 보컬핏 앱 · 88건반 음정 화면
 *
 * - 위: 88건반 전체를 가는 띠로 보여주고, 아래 확대 건반이 보고 있는 범위를 네모로 표시
 * - 아래: 약 2옥타브(가로 화면은 3~4옥타브)를 크게 보여주고, 부르는 음을 따라 자동으로 이동
 * - 손가락으로 밀어서 옮기고, 두 손가락으로 벌리거나 오므려 확대·축소
 * - 건반을 누르면 그 음이 피아노로 울림 (마이크 필요 없음). 누른 음은 목표 음으로 표시
 *
 * 음정 정보는 index.html의 detectPitch()가 보내는 'vf:pitch' 이벤트로 받는다.
 */
(function () {
    'use strict';

    const LOW = 21;   // A0
    const HIGH = 108; // C8
    const BLACK = new Set([1, 3, 6, 8, 10]);
    const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
    const NAMES_KO = ['도', '도#', '레', '레#', '미', '파', '파#', '솔', '솔#', '라', '라#', '시'];

    const isBlack = m => BLACK.has(((m % 12) + 12) % 12);
    const noteName = m => NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
    const noteKo = m => NAMES_KO[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);

    // 흰 건반 번호 (A0 = 0 … C8 = 51)
    const whiteIndex = {};
    let WHITE_COUNT = 0;
    for (let m = LOW; m <= HIGH; m++) if (!isBlack(m)) whiteIndex[m] = WHITE_COUNT++;
    // 검은 건반은 바로 아래 흰 건반의 오른쪽 경계에 걸침
    const leftEdgeInWhites = m => isBlack(m) ? whiteIndex[m - 1] + 1 : whiteIndex[m];

    const state = {
        root: null, wrap: null, keysEl: null, strip: null, stripWin: null, stripMark: null,
        targetChip: null, keyEls: {}, stripKeyEls: {},
        visibleWhites: 15, kw: 24,
        current: null, cents: 0, target: null,
        userScrollUntil: 0, pinch: null, raf: 0, viewCenter: 60,
    };

    function cls(el, name, on) { if (el) el.classList.toggle(name, !!on); }

    function build(container) {
        const root = document.createElement('div');
        root.className = 'card vf-p88';
        root.id = 'vf-p88';
        root.innerHTML = `
            <div class="vf-p88-head">
                <div class="card-label" style="margin:0">88건반</div>
                <div class="vf-p88-target" hidden>
                    <span class="vf-p88-target-txt"></span>
                    <button type="button" class="vf-p88-target-x" aria-label="목표 음 지우기">✕</button>
                </div>
                <div class="vf-p88-zoom" role="group" aria-label="건반 크기">
                    <button type="button" data-zoom="out" aria-label="건반 축소">−</button>
                    <button type="button" data-zoom="in" aria-label="건반 확대">+</button>
                </div>
            </div>
            <div class="vf-p88-strip" role="slider" aria-label="88건반 전체, 눌러서 보는 위치 옮기기">
                <div class="vf-p88-strip-keys"></div>
                <div class="vf-p88-strip-win"></div>
                <div class="vf-p88-strip-mark" hidden></div>
            </div>
            <div class="vf-p88-wrap">
                <div class="vf-p88-keys"></div>
            </div>
            <div class="vf-p88-foot">건반을 누르면 소리가 나요 · 위쪽 띠로 이동 · − / + 로 크기 조절</div>`;
        container.appendChild(root);

        state.root = root;
        state.wrap = root.querySelector('.vf-p88-wrap');
        state.keysEl = root.querySelector('.vf-p88-keys');
        state.strip = root.querySelector('.vf-p88-strip');
        state.stripWin = root.querySelector('.vf-p88-strip-win');
        state.stripMark = root.querySelector('.vf-p88-strip-mark');
        state.targetChip = root.querySelector('.vf-p88-target');

        // 띠 (전체 88건반)
        const sk = root.querySelector('.vf-p88-strip-keys');
        for (let m = LOW; m <= HIGH; m++) {
            const k = document.createElement('div');
            k.className = isBlack(m) ? 'sk sk-b' : 'sk sk-w';
            const left = isBlack(m) ? (leftEdgeInWhites(m) - 0.3) : leftEdgeInWhites(m);
            k.style.left = (left / WHITE_COUNT * 100) + '%';
            k.style.width = ((isBlack(m) ? 0.6 : 1) / WHITE_COUNT * 100) + '%';
            sk.appendChild(k);
            state.stripKeyEls[m] = k;
        }

        // 확대 건반
        for (let m = LOW; m <= HIGH; m++) {
            const k = document.createElement('button');
            k.type = 'button';
            k.className = isBlack(m) ? 'pk pk-b' : 'pk pk-w';
            k.dataset.midi = m;
            k.setAttribute('aria-label', noteName(m) + ' ' + noteKo(m));
            if (!isBlack(m) && m % 12 === 0) {
                const lb = document.createElement('span');
                lb.className = 'pk-oct';
                lb.textContent = noteName(m);
                k.appendChild(lb);
            }
            const nm = document.createElement('span');
            nm.className = 'pk-name';
            nm.textContent = noteName(m);
            k.appendChild(nm);
            state.keysEl.appendChild(k);
            state.keyEls[m] = k;
        }

        bindEvents();
        layout();
        centerOn(60, false); // 처음에는 C4 근처
    }

    function layout() {
        if (!state.wrap) return;
        const w = state.wrap.clientWidth || 340;
        const landscape = window.innerWidth > window.innerHeight && window.innerWidth >= 560;
        if (!state._userZoom) state.visibleWhites = landscape ? 25 : 15;
        state.kw = Math.max(14, w / state.visibleWhites);
        const kw = state.kw, bw = kw * 0.62;
        state.keysEl.style.width = (WHITE_COUNT * kw) + 'px';
        for (let m = LOW; m <= HIGH; m++) {
            const k = state.keyEls[m];
            if (isBlack(m)) {
                k.style.left = (leftEdgeInWhites(m) * kw - bw / 2) + 'px';
                k.style.width = bw + 'px';
            } else {
                k.style.left = (whiteIndex[m] * kw) + 'px';
                k.style.width = kw + 'px';
            }
        }
        state.root.classList.toggle('vf-p88-narrow', kw < 22);
        state.root.querySelector('[data-zoom="in"]').disabled = state.visibleWhites <= 7;
        state.root.querySelector('[data-zoom="out"]').disabled = state.visibleWhites >= Math.min(36, w / 14);
        updateStripWindow();
    }

    function keyCenterPx(m) {
        return (leftEdgeInWhites(m) + (isBlack(m) ? 0 : 0.5)) * state.kw;
    }

    function centerOn(m, smooth) {
        const x = keyCenterPx(m) - state.wrap.clientWidth / 2;
        state.wrap.scrollTo({ left: Math.max(0, x), behavior: smooth ? 'smooth' : 'auto' });
    }

    function updateStripWindow() {
        if (!state.wrap) return;
        const total = WHITE_COUNT * state.kw;
        const l = state.wrap.scrollLeft / total * 100;
        const wd = state.wrap.clientWidth / total * 100;
        state.stripWin.style.left = Math.max(0, l) + '%';
        state.stripWin.style.width = Math.min(100, wd) + '%';
    }

    function playMidi(m) {
        try {
            const H = window.Capacitor && Capacitor.registerPlugin && Capacitor.isNativePlatform && Capacitor.isNativePlatform()
                ? Capacitor.registerPlugin('Haptics') : null;
            if (H) H.impact({ style: 'LIGHT' }).catch(() => {});
        } catch (e) {}
        (async () => {
            try {
                if (typeof vfToneStart === 'function') await vfToneStart();
                if (typeof ensurePianoReady === 'function') await ensurePianoReady();
                // eslint-disable-next-line no-undef
                if (typeof piano !== 'undefined' && piano) piano.triggerAttackRelease(noteName(m), 1.4);
            } catch (e) { console.warn('[88] play failed', e); }
        })();
    }

    function setTarget(m) {
        if (state.target != null) cls(state.keyEls[state.target], 'is-target', false);
        if (state.target != null) cls(state.stripKeyEls[state.target], 'is-target', false);
        state.target = m;
        if (m == null) { state.targetChip.hidden = true; return; }
        cls(state.keyEls[m], 'is-target', true);
        cls(state.stripKeyEls[m], 'is-target', true);
        state.targetChip.hidden = false;
        state.targetChip.querySelector('.vf-p88-target-txt').textContent = '목표 ' + noteName(m) + ' (' + noteKo(m) + ')';
    }

    function bindEvents() {
        state.keysEl.addEventListener('click', e => {
            const k = e.target.closest('.pk');
            if (!k) return;
            const m = +k.dataset.midi;
            k.classList.add('is-pressed');
            setTimeout(() => k.classList.remove('is-pressed'), 180);
            setTarget(state.target === m ? null : m);
            playMidi(m);
        });
        state.targetChip.querySelector('.vf-p88-target-x').addEventListener('click', () => setTarget(null));

        state.wrap.addEventListener('scroll', () => {
            if (state.raf) return;
            state.raf = requestAnimationFrame(() => {
                state.raf = 0;
                updateStripWindow();
                if (state.wrap.clientWidth > 0) state.viewCenter = centerMidi();
            });
        }, { passive: true });
        // 손으로 옮기는 동안과 직후 3초는 자동 이동을 멈춤
        const hold = () => { state.userScrollUntil = Date.now() + 3000; };
        state.root.querySelectorAll('[data-zoom]').forEach(button => {
            button.addEventListener('click', () => {
                const width = state.wrap.clientWidth || 340;
                const center = (state.wrap.scrollLeft + width / 2) / state.kw;
                const visible = width / state.kw;
                const next = visible * (button.dataset.zoom === 'in' ? 0.8 : 1.25);
                state.visibleWhites = Math.max(7, Math.min(36, width / 14, next));
                state._userZoom = true;
                layout();
                state.wrap.scrollLeft = Math.max(0, center * state.kw - width / 2);
                updateStripWindow();
                hold();
            });
        });
        state.wrap.addEventListener('touchstart', hold, { passive: true });
        state.wrap.addEventListener('wheel', hold, { passive: true });
        state.wrap.addEventListener('mousedown', hold);

        // 두 손가락 확대·축소
        state.wrap.addEventListener('touchstart', e => {
            if (e.touches.length === 2) {
                const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
                const rect = state.wrap.getBoundingClientRect();
                const cx = (e.touches[0].clientX + e.touches[1].clientX) / 2 - rect.left;
                state.pinch = { d, vw: state.visibleWhites, anchorWhite: (state.wrap.scrollLeft + cx) / state.kw, cx };
            }
        }, { passive: true });
        state.wrap.addEventListener('touchmove', e => {
            if (!state.pinch || e.touches.length !== 2) return;
            e.preventDefault();
            const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
            const vw = Math.max(7, Math.min(36, state.pinch.vw * state.pinch.d / Math.max(1, d)));
            state._userZoom = true;
            state.visibleWhites = vw;
            layout();
            state.wrap.scrollLeft = state.pinch.anchorWhite * state.kw - state.pinch.cx;
            hold();
        }, { passive: false });
        state.wrap.addEventListener('touchend', e => { if (e.touches.length < 2) state.pinch = null; }, { passive: true });

        // 띠를 누르거나 끌면 그 위치로 이동
        const stripJump = clientX => {
            const r = state.strip.getBoundingClientRect();
            const frac = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
            const x = frac * WHITE_COUNT * state.kw - state.wrap.clientWidth / 2;
            state.wrap.scrollLeft = Math.max(0, x);
            hold();
        };
        let dragging = false;
        state.strip.addEventListener('pointerdown', e => { dragging = true; stripJump(e.clientX); try { state.strip.setPointerCapture(e.pointerId); } catch (_) {} });
        state.strip.addEventListener('pointermove', e => { if (dragging) stripJump(e.clientX); });
        const end = () => { dragging = false; };
        state.strip.addEventListener('pointerup', end);
        state.strip.addEventListener('pointercancel', end);

        let rt = 0;
        window.addEventListener('resize', () => {
            clearTimeout(rt);
            rt = setTimeout(() => {
                const keep = state.current != null ? state.current : (state.viewCenter || 60);
                layout();
                centerOn(keep, false);
            }, 120);
        });

        window.addEventListener('vf:pitch', e => onPitch(e.detail));
    }

    function centerMidi() {
        const whitePos = (state.wrap.scrollLeft + state.wrap.clientWidth / 2) / state.kw;
        let best = 60, bd = 1e9;
        for (let m = LOW; m <= HIGH; m++) {
            if (isBlack(m)) continue;
            const d = Math.abs(whiteIndex[m] + 0.5 - whitePos);
            if (d < bd) { bd = d; best = m; }
        }
        return best;
    }

    function tone(c) {
        const a = Math.abs(c);
        return a <= 10 ? 'in-tune' : a <= 25 ? 'near' : 'off';
    }

    function onPitch(info) {
        if (!state.root) return;
        const prev = state.current;
        if (prev != null) {
            const k = state.keyEls[prev], s = state.stripKeyEls[prev];
            if (k) k.classList.remove('is-live', 'in-tune', 'near', 'off');
            if (s) s.classList.remove('is-live');
        }
        if (!info || !Number.isInteger(info.midi) || info.midi < LOW || info.midi > HIGH) {
            state.current = null;
            state.stripMark.hidden = true;
            return;
        }
        const m = info.midi;
        state.current = m;
        const k = state.keyEls[m];
        k.classList.add('is-live', tone(info.cents));
        state.stripKeyEls[m].classList.add('is-live');
        state.stripMark.hidden = false;
        state.stripMark.style.left = ((leftEdgeInWhites(m) + (isBlack(m) ? 0 : 0.5)) / WHITE_COUNT * 100) + '%';

        // 부르는 음이 화면 가운데 60% 밖으로 나가면 따라감
        if (Date.now() > state.userScrollUntil) {
            const x = keyCenterPx(m) - state.wrap.scrollLeft;
            const w = state.wrap.clientWidth;
            if (x < w * 0.2 || x > w * 0.8) centerOn(m, true);
        }
    }

    function mount(container) {
        if (state.root || !container) return;
        build(container);
    }

    // 음정 화면이 처음 보일 때 크기를 다시 잼 (숨겨진 상태에서는 너비가 0)
    function refresh() {
        if (!state.root) return;
        const keep = state.current != null ? state.current
            : state.target != null ? state.target : (state.viewCenter || 60);
        layout();
        centerOn(keep, false);
    }

    window.VFPiano88 = { mount, refresh, setTarget, _state: state, noteName };
})();
