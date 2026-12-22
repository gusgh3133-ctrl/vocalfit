// The web keyboard only reflects existing pitch samples. Auditioning a key never starts a mic session.
(() => {
    'use strict';
    const panel = document.getElementById('pitch-piano');
    if (!panel) return;
    const viewport = panel.querySelector('.pp-scroll');
    const board = panel.querySelector('.pp-keys');
    const input = panel.querySelector('#pp-input');
    const output = panel.querySelector('#pp-output');
    const status = panel.querySelector('#pp-status');
    // A1–F6 covers the full 60–1400 Hz range accepted by detectPitch.
    const low = 33, high = 89;
    const names = midi => NOTE_EN[midi % 12] + (Math.floor(midi / 12) - 1);
    const keys = new Map();
    let whites = 0, cursor = 60, detected = null;
    let version = 0, activeNote = null, timer = null;

    function reveal(midi, center = false) {
        const key = keys.get(midi);
        if (!key || viewport.scrollWidth <= viewport.clientWidth) return;
        const rect = key.getBoundingClientRect(), view = viewport.getBoundingClientRect();
        if (center || rect.left < view.left || rect.right > view.right) {
            viewport.scrollLeft += (rect.left + rect.right - view.left - view.right) / 2;
        }
    }

    function showInput(midi) {
        const next = currentTab === 'pitch' && keys.has(midi) ? midi : null;
        if (detected === next) return;
        keys.get(detected)?.classList.remove('pp-heard');
        detected = next;
        input.textContent = next == null ? '—' : names(next);
        if (next != null) {
            keys.get(next).classList.add('pp-heard');
            reveal(next);
        }
    }

    function cancel() {
        version++;
        clearTimeout(timer);
        if (activeNote != null) {
            keys.get(activeNote).classList.remove('pp-played');
            try { piano.triggerRelease(midiToTone(activeNote)); } catch {}
            activeNote = null;
        }
        status.textContent = '';
        output.textContent = '—';
    }

    const checking = () => pcsState === 'playing' || pcsState === 'recording';
    async function audition(midi) {
        if (currentTab !== 'pitch') return;
        cancel();
        if (checking()) {
            status.textContent = '음정 기준 체크가 끝나면 건반을 눌러 주세요.';
            timer = setTimeout(cancel, 1800);
            return;
        }
        const request = version;
        const current = () => request === version && currentTab === 'pitch' && !checking();
        output.textContent = names(midi);
        if (!pianoReady) status.textContent = '피아노 소리를 준비하고 있어요…';
        try {
            await vfToneStart();
            if (!current()) return;
            await ensurePianoReady();
            if (!current()) return;
            // Use the shared piano, releasing only the note this control started.
            piano.triggerAttack(midiToTone(midi));
            activeNote = midi;
            keys.get(midi).classList.add('pp-played');
            status.textContent = '';
            timer = setTimeout(cancel, 900);
        } catch {
            if (!current()) return;
            cancel();
            status.textContent = '피아노 소리를 재생할 수 없어요. 건반을 다시 눌러 주세요.';
        }
    }

    function moveTo(midi) {
        keys.get(cursor).tabIndex = -1;
        cursor = midi;
        keys.get(cursor).tabIndex = 0;
        reveal(cursor);
    }

    for (let midi = low; midi <= high; midi++) {
        const key = document.createElement('button');
        const note = NOTE_EN[midi % 12], black = note.includes('#');
        key.type = 'button';
        key.className = black ? 'pp-key pp-black' : 'pp-key';
        key.tabIndex = midi === cursor ? 0 : -1;
        key.title = names(midi) + ' · ' + NOTE_KO[midi % 12];
        key.setAttribute('aria-label', key.title + ' 재생');
        key.style.setProperty('--slot', whites);
        if (!black) {
            key.textContent = note === 'C' ? names(midi) : note;
            whites++;
        }
        key.addEventListener('click', () => { moveTo(midi); audition(midi); });
        key.addEventListener('keydown', event => {
            const next = { ArrowLeft:midi - 1, ArrowRight:midi + 1, Home:low, End:high }[event.key];
            if (!Number.isInteger(next)) return;
            event.preventDefault();
            moveTo(Math.max(low, Math.min(high, next)));
            keys.get(cursor).focus({preventScroll:true});
        });
        keys.set(midi, key);
        board.appendChild(key);
    }
    board.style.setProperty('--whites', whites);
    panel.hidden = false;
    function setActive(active) {
        if (!active) { cancel(); showInput(null); return; }
        reveal(detected ?? cursor, true);
    }
    globalThis.vfPitchPiano = { showInput, cancel, setActive };
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) cancel();
    });
    if (currentTab === 'pitch') setActive(true);
})();
