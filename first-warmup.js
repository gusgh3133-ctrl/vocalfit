// © 2026 보컬핏 스튜디오. Applies to this original practice card.
(() => {
    const card = document.getElementById('vf-first-warmup');
    if (!card) return;
    const buttons = [...card.querySelectorAll('[data-fw-play]')];
    const more = card.querySelector('[data-fw-more]');
    const status = card.querySelector('[data-fw-status]');
    const initial = '높거나 낮게 느껴지면 더 편한 예시를 들어보세요.';
    let playing = null;
    let generation = 0;
    status.textContent = initial;
    const reset = (message = initial) => {
        generation++;
        const item = playing;
        playing = null;
        if (item) {
            item.audio.pause();
            try { item.audio.currentTime = 0; } catch {}
            item.button.textContent = item.label;
            item.button.setAttribute('aria-label', item.ariaLabel);
        }
        status.textContent = message;
    };
    const failed = () => reset('소리를 재생하지 못했어요. 다시 누르거나 전체 루틴을 열어 주세요.');
    for (const button of buttons) {
        const key = button.dataset.fwPlay;
        const audio = card.querySelector(`[data-fw-audio="${key}"]`);
        const item = { button, audio, label: button.textContent, ariaLabel: button.getAttribute('aria-label') };
        button.addEventListener('click', async () => {
            if (playing === item) { reset('멈췄어요. 처음부터 다시 들을 수 있어요.'); return; }
            if ((typeof wuActive !== 'undefined' && (wuActive || wu2Active || hvActive || lvActive)) ||
                (typeof isPlaying !== 'undefined' && isPlaying) ||
                (typeof riffActive !== 'undefined' && riffActive)) {
                status.textContent = '재생 중인 연습을 멈춘 뒤 들어보세요.';
                return;
            }
            if (playing) reset();
            const ticket = ++generation;
            playing = item;
            button.textContent = '정지';
            button.setAttribute('aria-label', `${item.label.replace(' 듣기', '')} 재생 정지`);
            status.textContent = '피아노 소리를 먼저 들어보세요.';
            try { audio.currentTime = 0; await audio.play(); }
            catch { if (ticket === generation) failed(); }
        });
        audio.addEventListener('error', () => { if (playing === item) failed(); });
        audio.addEventListener('ended', () => {
            if (playing === item) reset('이제 같은 음을 ‘우’로 편하게 길게 내보세요.');
        });
    }
    more.addEventListener('click', () => {
        if (playing) reset();
        const body = document.getElementById('wu-body');
        const header = document.getElementById('wu-arrow')?.closest('.accordion-header');
        if (!body || !header) return;
        if (!body.classList.contains('open') && typeof toggleAccordion === 'function') toggleAccordion('wu');
        const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        header.scrollIntoView?.({ behavior: reduced ? 'auto' : 'smooth', block:'start' });
        const start = document.getElementById('wu-play-btn');
        if (start) start.focus({preventScroll:true});
    });
    // Leaving for another control stops the example. It never calls the regular
    // training player, requests a microphone, or writes a practice record.
    document.addEventListener('click', event => {
        if (playing && !card.contains(event.target) && event.target.closest?.('button,a,[onclick]')) reset();
    }, true);
    document.addEventListener('visibilitychange', () => { if (document.hidden && playing) reset(); });
    window.addEventListener('pagehide', () => { if (playing) reset(); });
})();
