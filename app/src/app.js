/*
 * 보컬핏 앱 전용 화면 구성 (Capacitor)
 *
 * 웹앱(index.html)은 그대로 두고, 앱으로 빌드할 때만 이 파일이 붙는다.
 *  - 하단 탭 5개: 오늘 · 루틴 · 연습(발성/리프) · 음정(음정/녹음 비교) · 더보기 (미니게임은 뺌)
 *    초보가 배우는 순서대로. '오늘'에 목 상태·바로 워밍업·나의 피드백, 각 화면 맨 위에 '이 화면은 뭐 하는 곳' 한 줄
 *  - 위쪽 앱 바: 화면 이름, 전환 버튼, 더보기 하위 화면의 뒤로 가기
 *  - 더보기, 설정, 앱 정보 화면과 첫 실행 안내 3장
 *  - 아이폰 오디오: 평소에는 재생 전용(무음 모드에서도 소리 남), 마이크를 쓸 때만 녹음 겸용
 *  - 외부 링크는 앱 밖 브라우저로 열기
 */
(function () {
    'use strict';

    // [웹] 같은 파일을 웹(vocalfitpro.com)에서도 써요. 웹에서는 기기 기능(진동·알림·캡처)을 건너뛰고, 계정은 웹 로그인(account.js)을 그대로 써요.
    const ON_DEVICE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
    const APP_VERSION = '__APP_VERSION__'.indexOf('__') === 0 ? (ON_DEVICE ? '(미리보기 모드)' : '웹') : '__APP_VERSION__';
    // 빌드할 때의 커밋 (맥에서 새 코드가 들어갔는지 앱 정보 맨 아래에서 확인)
    const APP_BUILD = '__APP_BUILD__'.indexOf('__') === 0 ? '' : '__APP_BUILD__';
    // 미리보기 모드: 앱이 앱 안의 파일 대신 온라인 주소를 불러오는 경우 (scripts/mode.mjs live)
    const LIVE = ON_DEVICE && /^https?:$/.test(location.protocol) && location.hostname !== 'localhost';
    const C = window.Capacitor;
    const isNative = !!(C && C.isNativePlatform && C.isNativePlatform());
    const platform = C && C.getPlatform ? C.getPlatform() : 'web';
    const plugin = name => {
        if (!isNative) return null;
        try { return C.registerPlugin ? C.registerPlugin(name) : (C.Plugins && C.Plugins[name]); } catch (e) { return null; }
    };
    const Haptics = plugin('Haptics');
    const Browser = plugin('Browser');
    const Prefs = plugin('Preferences');
    const Splash = plugin('SplashScreen');
    const Notif = plugin('LocalNotifications');

    // 미리보기 모드(Netlify 배포 미리보기)에서만: Netlify가 넣는 'Collaborate' 막대를 숨긴 주소로 한 번 다시 연다.
    // 스토어용(앱 안 파일)에서는 LIVE가 아니라서 아무 일도 하지 않는다.
    if (isNative && LIVE && /netlify\.app$/.test(location.hostname)) {
        try {
            const q = new URLSearchParams(location.search);
            if (!q.has('ntl-drawer-state') && !sessionStorage.getItem('vfDrawerHidden')) {
                sessionStorage.setItem('vfDrawerHidden', '1');
                q.set('ntl-drawer-state', 'hidden');
                location.replace(location.pathname + '?' + q.toString() + location.hash);
                return;
            }
        } catch (e) {}
    }

    document.documentElement.classList.add('vf-app', 'vf-' + platform);

    // ───────────────────────── 기기 저장 ─────────────────────────
    const store = {
        async get(key) {
            try {
                if (Prefs) { const r = await Prefs.get({ key }); return r ? r.value : null; }
            } catch (e) {}
            try { return localStorage.getItem('vf.' + key); } catch (e) { return null; }
        },
        async set(key, value) {
            try { if (Prefs) { await Prefs.set({ key, value: String(value) }); return; } } catch (e) {}
            try { localStorage.setItem('vf.' + key, String(value)); } catch (e) {}
        },
    };

    let hapticsOn = true; // 49차: 설정에서 끌 수 있음
    const tap = () => { if (Haptics && hapticsOn) Haptics.impact({ style: 'LIGHT' }).catch(() => {}); };

    // ───────────────────────── 아이콘 ─────────────────────────
    const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    const ICON = {
        today: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4"/>'),
        lesson: svg('<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'),
        glossary: svg('<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5zM4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/><path d="M9 8h7M9 11.5h5"/>'),
        feedback: svg('<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9.5h8M8 12.5h5"/>'),
        routine: svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>'),
        practice: svg('<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M8 4v10M12 4v10M16 4v10M6.5 14h3M10.5 14h3M14.5 14h3"/>'),
        pitch: svg('<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8"/>'),
        inst: svg('<ellipse cx="12" cy="8" rx="8" ry="3"/><path d="M4 8v8c0 1.7 3.6 3 8 3s8-1.3 8-3V8M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3M15 2.5l-3.5 4.5M9 2.5l3.5 4.5"/>'),
        more: svg('<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>'),
        selfcheck: svg('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>'),
        kono: svg('<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 21h7M10 17h4v4h-4z"/>'),
        notes: svg('<rect x="5" y="4" width="14" height="17" rx="1.5"/><path d="M9 2h6v4H9zM8.5 11h7M8.5 15h5"/>'),
        studio: svg('<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>'),
        changelog: svg('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0"/>'),
        settings: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
        about: svg('<circle cx="12" cy="12" r="9"/><path d="M12 16v-5M12 8h.01"/>'),
        history: svg('<rect x="3.5" y="5" width="17" height="15" rx="1.5"/><path d="M3.5 10h17M8 3v4M16 3v4M8 14h2M12 14h2M16 14h.01M8 17h2"/>'),
        back: svg('<path d="M15 18l-6-6 6-6"/>'),
        wave: svg('<path d="M3 10v4M6.5 7v10M10 4v16M13.5 8v8M17 6v12M20.5 10v4"/>'),
        chevron: svg('<path d="M9 18l6-6-6-6"/>'),
        check: svg('<path d="M5 12.5l4.2 4.2L19 7"/>'),
        help: svg('<circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.2-2.4 3.6M12 17h.01"/>'),
        close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
    };

    // ───────────────────────── 화면 지도 ─────────────────────────
    // section: 기존 index.html의 화면 id 앞부분 / tab: 하단 탭 / seg: 위쪽 전환 버튼 묶음
    const SCREENS = {
        // 아래 탭 4개 (케이 요청): 오늘(오늘·루틴) · 연습(발성·리프·화음·녹음) · 악기 · 더보기
        today:       { tab: 'today',    title: '오늘', seg: 'today', kicker: 'TODAY' },
        routine:     { tab: 'today',    title: '오늘', seg: 'today', kicker: 'DAILY ROUTINE' },
        exercise:    { tab: 'practice', title: '연습', seg: 'practice', kicker: 'PRACTICE' },
        riff:        { tab: 'practice', title: '연습', seg: 'practice', kicker: 'PRACTICE' },
        harmony:     { tab: 'practice', title: '연습', seg: 'practice', kicker: 'HARMONY' },
        piano:       { tab: 'inst',     title: '악기', seg: 'inst', kicker: 'PIANO' },
        drum:        { tab: 'inst',     title: '악기', seg: 'inst', kicker: 'DRUMS' },
        // 음정 체크·분석은 앱에서 뺌 (케이 요청). 아래 탭 '녹음'은 녹음 비교 화면 하나
        record:      { tab: 'practice', title: '연습', seg: 'practice', kicker: 'RECORDING' },
        more:        { tab: 'more',     title: '더보기', kicker: 'VOCAL FIT STUDIO' },
        lesson:      { tab: 'more',     title: '레슨 과제', back: true, kicker: 'LESSON NOTE' },
        changelog:   { tab: 'more',     title: '업데이트 공지', back: true, kicker: 'UPDATES' },
        settings:    { tab: 'more',     title: '설정', back: true, kicker: 'SETTINGS' },
        about:       { tab: 'more',     title: '앱 정보', back: true, kicker: 'ABOUT' },
        history:     { tab: 'more',     title: '연습 기록', back: true, kicker: 'PRACTICE LOG' },
        practice:    { tab: 'more',     title: '코치 피드백', back: true, kicker: 'COACH FEEDBACK' },
        kono:        { tab: 'more',     title: '코노대결', back: true, kicker: 'KONO BATTLE' },
    };
    const SEGS = {
        today: [['today', '오늘'], ['routine', '루틴']],
        practice: [['exercise', '발성 연습'], ['riff', '리프'], ['harmony', '화음 연습'], ['record', '녹음']],
        inst: [['piano', '피아노'], ['drum', '드럼']],
    };
    const TABS = [
        ['today', '오늘', 'today'],
        ['practice', '연습', 'exercise'],
        ['inst', '악기', 'piano'],
        ['more', '더보기', 'more'],
    ];
    const lastInTab = { today: 'today', practice: 'exercise', inst: 'piano', more: 'more' };

    let appbar, tabbar, current = 'today';
    let p88Home = null;   // 음정 화면에서 88건반이 있던 자리 (악기 › 피아노로 옮겼다가 돌려놓음)

    function el(html) {
        const t = document.createElement('template');
        t.innerHTML = html.trim();
        return t.content.firstElementChild;
    }

    function buildChrome() {
        const firstSection = document.getElementById('routine-section');
        const host = firstSection.parentNode;

        appbar = el(`
            <header class="vf-appbar">
                <div class="vf-appbar-row">
                    <button type="button" class="vf-back" aria-label="뒤로">${ICON.back}</button>
                    <div class="vf-head">
                        <span class="vf-kicker">${ICON.wave}<span class="vf-kicker-txt">DAILY ROUTINE</span></span>
                        <h1 class="vf-title">보컬 루틴</h1>
                    </div>
                    <button type="button" class="vf-help-btn" aria-label="이 화면 사용법">${ICON.help}</button>
                    <span class="vf-brand" aria-hidden="true">VOCAL FIT</span>
                </div>
                <div class="vf-seg" role="tablist"></div>
            </header>`);
        host.insertBefore(appbar, host.firstChild);
        appbar.querySelector('.vf-back').addEventListener('click', () => { tap(); switchTab('more'); });
        appbar.querySelector('.vf-help-btn').addEventListener('click', () => { tap(); showHelp(current); });

        tabbar = el(`<nav class="vf-tabbar" role="tablist"></nav>`);
        TABS.forEach(([id, label, screen]) => {
            const b = el(`<button type="button" class="vf-tab" role="tab" data-tab="${id}">${ICON[id]}<span>${label}</span></button>`);
            b.addEventListener('click', () => {
                tap();
                const target = lastInTab[id] || screen;
                // 더보기 하위 화면에서 더보기 탭을 다시 누르면 목록으로
                if (id === 'more' && SCREENS[current] && SCREENS[current].tab === 'more') { switchTab('more'); return; }
                switchTab(target);
            });
            tabbar.appendChild(b);
        });
        document.body.appendChild(tabbar);

        host.insertBefore(buildToday(), firstSection);
        host.insertBefore(buildMore(), firstSection);
        host.insertBefore(buildSettings(), firstSection);
        host.insertBefore(buildAbout(), firstSection);
        host.insertBefore(buildRecord(), firstSection);
        host.insertBefore(el('<section id="history-section" class="section"></section>'), firstSection);
        host.insertBefore(buildGlossary(), firstSection);
        host.insertBefore(buildLesson(), firstSection);
        host.insertBefore(buildPiano(), firstSection);
        host.insertBefore(buildDrum(), firstSection);

        // 88건반은 음이름·센트 카드 바로 아래
        const pitchCards = document.querySelectorAll('#pitch-section > .card');
        if (window.VFPiano88 && pitchCards.length >= 2) {
            const holder = document.createElement('div');
            pitchCards[1].after(holder);
            window.VFPiano88.mount(holder);
            p88Home = holder;
        }
    }

    function renderSeg(screen) {
        const segEl = appbar.querySelector('.vf-seg');
        const info = SCREENS[screen] || {};
        if (!info.seg) { segEl.hidden = true; segEl.innerHTML = ''; return; }
        segEl.hidden = false;
        segEl.innerHTML = '';
        segEl.dataset.n = SEGS[info.seg].length;
        SEGS[info.seg].forEach(([id, label]) => {
            const b = el(`<button type="button" role="tab" class="vf-seg-btn${id === screen ? ' active' : ''}">${label}</button>`);
            b.setAttribute('aria-selected', id === screen);
            b.addEventListener('click', () => { if (id !== current) { tap(); switchTab(id); } });
            segEl.appendChild(b);
        });
    }

    function updateChrome(screen) {
        const info = SCREENS[screen] || { tab: 'more', title: '' };
        if (screen !== 'record') stopRecording();
        const prevScreen = current;
        current = screen;
        lastInTab[info.tab] = info.tab === 'more' ? 'more' : screen;
        if (info.seg) lastInTab[info.tab] = screen;
        const titleEl = appbar.querySelector('.vf-title');
        titleEl.textContent = info.title;
        // 47차: 화면이 바뀌면 화면 읽기(VoiceOver·TalkBack)가 새 화면 이름부터 읽게
        if (started && screen !== prevScreen) { titleEl.setAttribute('tabindex', '-1'); try { titleEl.focus({ preventScroll: true }); } catch (e) {} }
        appbar.querySelector('.vf-kicker-txt').textContent = info.kicker || 'VOCAL FIT';
        appbar.classList.toggle('has-back', !!info.back);
        appbar.classList.toggle('has-help', !!HELP[screen]);
        renderSeg(screen);
        tabbar.querySelectorAll('.vf-tab').forEach(b => {
            const on = b.dataset.tab === info.tab;
            b.classList.toggle('active', on);
            b.setAttribute('aria-selected', on);
        });
        window.scrollTo(0, 0);
        // 88건반 하나를 음정 화면과 악기 › 피아노 화면이 같이 써요
        const p88 = document.getElementById('vf-p88');
        if (p88) {
            const slot = screen === 'piano' ? document.getElementById('vf-piano-slot') : (screen === 'pitch' ? p88Home : null);
            if (slot && p88.parentNode !== slot) slot.appendChild(p88);
        }
        if ((screen === 'pitch' || screen === 'piano') && window.VFPiano88) requestAnimationFrame(() => window.VFPiano88.refresh());
        // 화음 연습: 웹 switchTab에 없는 화면이라 여기서 시작·정지
        if (screen === 'harmony' && window.harmonyInit) window.harmonyInit();
        if (prevScreen === 'harmony' && screen !== 'harmony' && window.harmonyStop) window.harmonyStop();
        if (screen !== 'drum' && window.VFDrums) window.VFDrums.stop();
        if (screen === 'history') renderHistory();
        if (screen === 'lesson') loadCoachLessons();
        if (screen === 'today') { renderTutorial(); renderTodaySummary(); renderMyFeedback(); loadMyFeedback(); }
        // 코노대결: 웹의 switchTab에는 없는 화면이라 여기서 시작
        if (screen === 'kono' && window.konoInit) setTimeout(window.konoInit, 30);
    }

    // 기존 switchTab을 감싸서 앱 화면 구성을 함께 갱신
    function wrapSwitchTab() {
        const orig = window.switchTab;
        window.switchTab = function (tab) {
            if (!document.getElementById(tab + '-section') || !SCREENS[tab]) tab = 'routine';
            orig(tab);
            updateChrome(tab);
        };
    }

    // ───────────────────────── 악기: 피아노 · 드럼 ─────────────────────────
    function buildPiano() {
        return el(`<section id="piano-section" class="section">
            <div class="card vf-hero">
                <div class="card-label"><span class="vf-kicker">${ICON.wave}<span>PIANO</span></span></div>
                <div>건반을 누르면 피아노 소리가 나요. <strong>두 손가락으로 벌리거나 오므려</strong> 건반 크기를 바꾸고, 위쪽 띠를 눌러 옥타브를 옮겨요.</div>
            </div>
            <div id="vf-piano-slot"></div>
        </section>`);
    }
    function buildDrum() {
        const s = el(`<section id="drum-section" class="section">
            <div class="card vf-hero">
                <div class="card-label"><span class="vf-kicker">${ICON.wave}<span>DRUMS</span></span></div>
                <div>리듬을 고르고 빠르기를 맞춘 뒤 <strong>재생</strong>을 누르면 드럼이 반복돼요. 박자에 맞춰 노래해 보세요.</div>
            </div>
        </section>`);
        if (window.VFDrums) window.VFDrums.mount(s);
        else s.appendChild(el('<div class="card"><p class="vf-p">드럼은 앱 안 버전에서만 나와요.</p></div>'));
        return s;
    }

    // ───────────────────────── 더보기 / 설정 / 앱 정보 ─────────────────────────
    function bindGo(root) {
        root.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => { tap(); switchTab(b.dataset.go); }));
    }

    // 더보기: 세로 목록 대신 네모 칸 바둑판 (2칸씩, 넓은 화면은 3칸)
    function tile(go, icon, label, sub, extra) {
        return `<button type="button" class="vf-tile${extra ? ' ' + extra : ''}" data-go="${go}">
            <span class="vf-tile-ic">${ICON[icon]}</span>
            <b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</button>`;
    }
    function buildMore() {
        const s = el(`<section id="more-section" class="section">
            <div class="vf-tiles">
                ${tile('history', 'history', '연습 기록', '최근 2주 연습한 날과 음역')}
                ${tile('lesson', 'lesson', '레슨 과제', '코치가 내준 과제 적기')}
                ${tile('practice', 'feedback', '코치 피드백', '내 소리 보내고 피드백 받기')}
                ${tile('kono', 'kono', '코노대결', '영상 올리고 하트로 순위', 'vf-kono-link')}
                ${tile('settings', 'settings', '설정', '목소리, 글자 크기, 알림')}
                ${tile('about', 'about', '앱 정보', '개인정보 안내, 버전')}
            </div>
        </section>`);
        bindGo(s);
        return s;
    }

    function buildSettings() {
        const s = el(`<section id="settings-section" class="section">
            <div class="card">
                <div class="card-label">기본 목소리</div>
                <p class="vf-p">루틴과 발성 연습의 남성·여성 음역 기본값이에요. 각 화면에서 바꿀 수도 있어요.</p>
                <div class="vf-choice" id="vf-set-voice">
                    <button type="button" class="vtoggle" data-voice="male">남성</button>
                    <button type="button" class="vtoggle" data-voice="female">여성</button>
                </div>
            </div>
            <div class="card">
                <div class="card-label">글자 크기</div>
                <p class="vf-p">앱 전체 글자 크기예요. 바로 바뀌어요.</p>
                <div class="vf-choice" id="vf-set-font">
                    <button type="button" class="vtoggle" data-font="normal">보통</button>
                    <button type="button" class="vtoggle" data-font="large">크게</button>
                    <button type="button" class="vtoggle" data-font="xlarge">아주 크게</button>
                </div>
            </div>
            <div class="card">
                <div class="card-label">앱 색상</div>
                <p class="vf-p">버튼과 위쪽 막대 색이 바뀌어요. 바로 바뀌어요.</p>
                <div class="vf-choice vf-choice-4" id="vf-set-theme">
                    ${THEMES.map(([k, t, c]) => `<button type="button" class="vtoggle${(document.documentElement.dataset.theme || 'navy') === k ? ' active' : ''}" data-theme="${k}"><span class="vf-theme-dot" style="background:${c}"></span>${t}</button>`).join('')}
                </div>
            </div>
            ${isNative ? `<div class="card">
                <div class="card-label">누를 때 진동</div>
                <p class="vf-p">버튼을 누를 때 가볍게 진동해요. 레슨 중이거나 조용히 쓰고 싶으면 꺼 두세요.</p>
                <div class="vf-choice" id="vf-set-haptic">
                    <button type="button" class="vtoggle" data-haptic="1">켜기</button>
                    <button type="button" class="vtoggle" data-haptic="0">끄기</button>
                </div>
            </div>
            <div class="card">
                <div class="card-label">매일 연습 알림</div>
                <p class="vf-p">정한 시간에 하루 한 번 연습할 시간이라고 알려 드려요. 처음에는 꺼져 있어요.</p>
                <div class="vf-choice" id="vf-set-remind">
                    <button type="button" class="vtoggle" data-remind="1">켜기</button>
                    <button type="button" class="vtoggle" data-remind="0">끄기</button>
                </div>
                <label class="vf-remind-time">알림 시간 <input type="time" id="vf-remind-time" value="20:00" step="300"></label>
                <p class="vf-p vf-remind-note" aria-live="polite"></p>
            </div>` : ''}
            <div class="card" id="vf-acct-card">
                <div class="card-label">보컬핏 계정</div>
                <div id="vf-acct-body"></div>
            </div>
            <div class="card">
                <div class="card-label">마이크</div>
                <p class="vf-p">마이크는 녹음 비교, 화음 연습 녹음, 코치 피드백 녹음에서 시작 버튼을 누를 때만 써요. 루틴과 발성·리프 연습은 마이크 없이 소리가 나요. 권한은 기기 설정 앱에서 바꿀 수 있어요.</p>
            </div>
            ${LIVE ? `<div class="card">
                <div class="card-label">미리보기 모드</div>
                <p class="vf-p">온라인에 올라간 최신 버전을 불러오고 있어요. 앱을 잠시 닫았다가 다시 열면 새 내용이 보여요.</p>
                <button type="button" class="btn btn-ghost" id="vf-reload">지금 다시 불러오기</button>
            </div>` : ''}
            <div class="card">
                <button type="button" class="btn btn-ghost" id="vf-replay-intro">첫 실행 안내 다시 보기</button>
            </div>
            <div class="card">
                <div class="card-label">기기에 저장된 내용</div>
                <p class="vf-p">연습 기록, 목 상태, 음역 기록, 메모, 즐겨찾기, 고른 설정이 이 기기에만 저장돼요. 모두 지우면 처음 설치한 상태로 돌아가요.</p>
                <button type="button" class="btn btn-ghost vf-wipe">모든 기록과 메모 지우기</button>
            </div>
        </section>`);
        s.querySelectorAll('[data-voice]').forEach(b => b.addEventListener('click', () => {
            tap();
            applyVoice(b.dataset.voice, true);
        }));
        s.querySelector('#vf-replay-intro').addEventListener('click', () => { tap(); showIntro(); });
        s.querySelectorAll('[data-font]').forEach(b => b.addEventListener('click', () => { tap(); applyFont(b.dataset.font, true); }));
        s.querySelectorAll('#vf-set-theme [data-theme]').forEach(b => b.addEventListener('click', () => { tap(); applyTheme(b.dataset.theme, true); }));
        const syncHaptic = () => s.querySelectorAll('[data-haptic]').forEach(b => b.classList.toggle('active', (b.dataset.haptic === '1') === hapticsOn));
        s.querySelectorAll('[data-haptic]').forEach(b => b.addEventListener('click', () => {
            hapticsOn = b.dataset.haptic === '1'; store.set('haptics', hapticsOn ? '1' : '0'); syncHaptic(); tap();
        }));
        store.get('haptics').then(v => { hapticsOn = v !== '0'; syncHaptic(); });
        if (isNative) setupReminderCard(s);
        renderAccount(s);
        // 54차: 기기에 저장한 것을 한 번에 지우기
        s.querySelector('.vf-wipe').addEventListener('click', async () => {
            tap();
            if (!confirm('연습 기록, 목 상태, 음역, 메모, 즐겨찾기, 설정을 모두 지울까요? 되돌릴 수 없어요.')) return;
            const keys = ['practiceLog', 'practiceTime', 'condLog', 'condition', 'tutorial', 'abNotes', 'lessonMemo', 'lessonPast', 'myType', 'streakShown', 'vocalRange', 'rangeStart', 'holdBest', 'riffFavs', 'riffLevel', 'lastRiff', 'prefs', 'weekGoal', 'lastRoutine', 'voice', 'fontSize', 'haptics', 'micIntro', 'introDone', 'remindOn', 'remindTime'];
            await cancelReminder();
            try { if (Prefs && Prefs.clear) await Prefs.clear(); } catch (e) {}
            for (const k of keys) { try { if (Prefs) await Prefs.remove({ key: k }); } catch (e) {} try { localStorage.removeItem('vf.' + k); } catch (e) {} }
            location.reload();
        });
        const reload = s.querySelector('#vf-reload');
        if (reload) reload.addEventListener('click', () => location.reload());
        return s;
    }

    // 웹에 게시된 개인정보처리방침 (로그인 없이 열림, 앱스토어에도 같은 주소). 전문은 앱 안에서도 읽을 수 있다.
    // [웹] 앱은 운영 서버 주소를 붙이고, 웹은 같은 사이트(상대 주소)라 미리보기 주소에서도 그대로 동작해요.
    const SERVER = isNative ? 'https://www.vocalfitpro.com' : '';
    const PRIVACY_URL = SERVER + '/privacy/';
    const LOCAL_POLICY = '__VF_LOCAL_PRIVACY__';
    const CONTACT_EMAIL = 'vocalfit@naver.com';

    // ───────────────────────── 보컬핏 계정 (선택) · 캡처 알림 ─────────────────────────
    // 웹(vocalfitpro.com)에서 가입한 계정으로 로그인. 앱은 로그인 없이도 다 쓸 수 있어요.
    // 로그인한 상태로 아이폰에서 화면을 캡처하면 알림을 띄우고 서버에 기록 (안드로이드는 캡처 자체를 막음)
    const ACCOUNT_API = SERVER + '/api/account';
    const SIGNUP_URL = (SERVER || 'https://www.vocalfitpro.com') + '/?from=app';   // from=app: 웹이 결제·이용권 안내를 숨겨요 (앱스토어 결제 규정)
    const DELETE_DAYS = 7;   // 탈퇴 요청 후 코치가 지우는 기한 (개인정보처리방침 9번과 같게)
    let acct = { token: '', user: null };
    // [웹] 웹 로그인 모듈(account.js)이 먼저 불러져 있으면 그 로그인을 같이 써요 (앱에서는 없음)
    const webAcct = !isNative && window.vfAccount && typeof window.vfAccount.token === 'function' ? window.vfAccount : null;
    const webCoachSheet = webAcct ? webAcct.openCoach : null;   // 매니저 설정·캡처 기록 (웹 계정 창)
    const adminPwOn = () => { try { return !!sessionStorage.getItem('vfPracticeAdmin'); } catch (e) { return false; } };
    const goLogin = () => { tap(); if (webAcct && webAcct.showLogin) { webAcct.showLogin(); return; } window.switchTab('settings'); setTimeout(() => { const i = document.getElementById('vf-acct-id'); if (i) i.focus(); }, 80); };
    let coachLessons = null, coachLessonsErr = '', coachLessonsBusy = false;   // 코치가 적어 준 레슨 과제 (아래 '레슨 과제' 부분)
    async function acctCall(body) {
        const r = await fetch(ACCOUNT_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        let j = {}; try { j = await r.json(); } catch (e) {}
        if (!r.ok) throw Object.assign(new Error(j.error || '연결이 불안정해요. 잠시 후 다시 시도해 주세요.'), { status: r.status, deleted: j.deleted === true });
        return j;
    }
    async function saveAcct(token, user) {
        // [웹] 로그인이 끊기면 웹 로그인 화면으로 (토큰은 account.js가 들고 있어요)
        if (webAcct && !token) { if (acct.token) { acct = { token: '', user: null }; webAcct.expire(); } return; }
        acct = { token: token || '', user: token ? user : null };
        if (!webAcct) {
            await store.set('acctToken', acct.token);
            await store.set('acctUser', acct.user ? JSON.stringify(acct.user) : '');
        }
        acctChanged(!webAcct);
    }
    function acctChanged(notify) {
        renderAccount();
        fb.posts = null; fb.at = 0; fb.open = null; fb.plans = {}; fb.err = '';
        coachLessons = null; if (current === 'lesson') loadCoachLessons();
        if (current === 'today') { renderMyFeedback(); loadMyFeedback(true); }
        // 코치 피드백·코노대결 화면이 새 계정으로 다시 그리게
        if (notify) { try { window.dispatchEvent(new Event('vf-account')); } catch (e) {} }
        if (current === 'practice' || current === 'kono') reinitServerScreen(current);
    }
    // ── 코치 피드백·코노대결 (웹 main의 화면을 앱 안에 넣음, 서버는 웹과 같음) ──
    // 웹의 계정 모듈(window.vfAccount)과 같은 모양으로 앱 로그인 정보를 넘겨줘요.
    if (webAcct) {
        // [웹] 코치 '계정 정보'는 앱과 같은 화면(레슨 과제 쓰기 포함), 비밀번호 바꾸기는 웹 계정 창
        webAcct.openCoach = () => openCoachAccounts();
    } else window.vfAccount = {
        token: () => acct.token,
        user: () => acct.user,
        openMe: () => window.switchTab('settings'),
        // 계정 정보(코치용): 학생 목록 → 학생을 누르면 레슨 과제 쓰기 (앱 안 화면). 초기화·구분 바꾸기 등은 웹에서
        openCoach: () => openCoachAccounts(),
        expire: () => { saveAcct('', null); appToast('로그인이 만료됐어요. 더보기 › 설정에서 다시 로그인해 주세요.'); },
    };
    // 웹처럼 피드백·코노대결 요청에 로그인 토큰을 붙여 보내요 (서버가 계정으로 글쓴이·수강생을 확인)
    (function patchFetch() {
        const ofetch = window.fetch && window.fetch.bind(window);
        if (!ofetch || webAcct) return;   // [웹] account.js가 같은 일을 해요
        window.fetch = function (input, init) {
            try {
                const url = typeof input === 'string' ? input : (input && input.url) || '';
                if ((url === SERVER + '/api/practice' || url === SERVER + '/api/kono') && acct.token && init && typeof init.body === 'string' && init.body[0] === '{') {
                    const b = JSON.parse(init.body);
                    if (b && typeof b === 'object' && !b.token) init = { ...init, body: JSON.stringify({ ...b, token: acct.token }) };
                }
            } catch (e) {}
            return ofetch(input, init);
        };
    })();
    // 로그인 전에는 서버 화면 대신 로그인 안내
    const SERVER_SCREENS = {
        practice: { init: 'practiceInit', title: '코치 피드백', text: '보컬핏 계정으로 로그인하면 내 소리를 올리고 코치의 연습 플랜과 답을 이 앱에서 바로 볼 수 있어요.' },
        kono: { init: 'konoInit', title: '코노대결', text: '코노대결은 보컬핏 수강생 회원 전용이에요. 보컬핏 계정으로 로그인하면 영상을 보고, 하트를 주고, 내 영상도 올릴 수 있어요.' },
    };
    function serverGate(screen) {
        const cfg = SERVER_SCREENS[screen], sec = document.getElementById(screen + '-section');
        if (!sec) return;
        sec.innerHTML = `<div class="card vf-gate">
            <div class="card-label">${cfg.title}</div>
            <p class="vf-p">${cfg.text}</p>
            <button type="button" class="btn btn-purple vf-gate-login">로그인하러 가기</button>
        </div>`;
        sec.querySelector('.vf-gate-login').addEventListener('click', goLogin);
    }
    function wrapServerInit(screen) {
        const name = SERVER_SCREENS[screen].init, orig = window[name];
        if (typeof orig !== 'function' || orig.__vfWrapped) return;
        const w = function () {
            if (!acct.token && !(webAcct && adminPwOn())) return serverGate(screen);   // [웹] 관리자 비밀번호로 들어온 코치는 그대로
            if (navigator.onLine === false) {
                const sec = document.getElementById(screen + '-section');
                if (sec) sec.innerHTML = `<div class="card"><div class="card-label">${SERVER_SCREENS[screen].title}</div><p class="vf-p">인터넷에 연결되어 있지 않아요. 연결된 뒤 다시 열어 주세요. 루틴과 연습은 인터넷 없이도 돼요.</p></div>`;
                return;
            }
            return orig.apply(this, arguments);
        };
        w.__vfWrapped = true;
        window[name] = w;
    }
    function reinitServerScreen(screen) {
        const fn = window[SERVER_SCREENS[screen].init];
        if (typeof fn === 'function') setTimeout(fn, 30);
    }
    async function setupAccount() {
        if (webAcct) {
            // [웹] account.js의 로그인 상태를 따라가요 (확인·만료 처리도 account.js가 해요)
            const pull = () => {
                const t = webAcct.token() || '', u = t ? webAcct.user() : null;
                const changed = t !== acct.token || JSON.stringify(u) !== JSON.stringify(acct.user);
                acct = { token: t, user: u };
                return changed;
            };
            pull(); renderAccount();
            window.addEventListener('vf-account', () => { if (pull()) acctChanged(false); });
            return;
        }
        acct.token = (await store.get('acctToken')) || '';
        try { acct.user = acct.token ? JSON.parse((await store.get('acctUser')) || 'null') : null; } catch (e) { acct.user = null; }
        renderAccount();
        if (acct.token) acctCall({ action: 'me', token: acct.token })
            .then(r => { if (r.user) saveAcct(acct.token, r.user); })
            .catch(e => {
                if (e.status !== 401) return;
                const wasRequested = !!(acct.user && acct.user.deleteRequestedAt);
                saveAcct('', null);
                if (e.deleted) showNotice('계정 삭제가 끝났어요', `${wasRequested ? '요청하신 대로 ' : ''}보컬핏 계정과 올린 피드백 글·녹음을 모두 지웠어요. 이 기기의 연습 기록은 그대로 있어요. 지우려면 더보기 › 설정 › 모든 기록과 메모 지우기를 눌러 주세요.`);
            });
    }
    function renderAccount(root) {
        const box = (root || document).querySelector('#vf-acct-body');
        if (!box) return;
        const u = acct.user;
        if (u) {
            const req = u.deleteRequestedAt;
            box.innerHTML = `<p class="vf-p"><b>${escA(u.nick)}</b> (${escA(u.id)})로 로그인했어요.</p>
                ${webAcct ? `<button type="button" class="btn btn-ghost" id="vf-acct-me">내 계정 정보 · 비밀번호 바꾸기</button>
                ${u.isAdmin ? '<button type="button" class="btn btn-ghost" id="vf-acct-coach">계정 정보 (관리자)</button>' : ''}` : ''}
                <button type="button" class="btn btn-ghost" id="vf-acct-out">로그아웃</button>
                <div class="vf-acct-del">
                    <b>탈퇴 (계정 삭제)</b>
                    ${req ? `<p class="vf-p">${fmtDay(req)}에 탈퇴를 요청했어요. <b>${fmtDay(req + DELETE_DAYS * 86400000)}까지</b> 계정과 올린 피드백 글·녹음을 모두 지우고, 끝나면 이 앱에서 알려 드려요.</p>
                    <button type="button" class="btn btn-ghost" id="vf-acct-del-cancel">탈퇴 요청 취소</button>`
                    : `<p class="vf-p">요청하면 ${DELETE_DAYS}일 안에 계정(아이디·이름·닉네임)과 올린 피드백 글·녹음·영상을 모두 지워요. 되살릴 수 없어요.</p>
                    <button type="button" class="btn btn-ghost vf-danger" id="vf-acct-del">탈퇴 요청</button>`}
                    <p class="vf-p vf-acct-msg" aria-live="polite"></p>
                </div>`;
            const msg = t => { box.querySelector('.vf-acct-msg').textContent = t; };
            const meB = box.querySelector('#vf-acct-me'); if (meB) meB.addEventListener('click', () => { tap(); webAcct.openMe(); });
            const coB = box.querySelector('#vf-acct-coach'); if (coB) coB.addEventListener('click', () => { tap(); openCoachAccounts(); });
            box.querySelector('#vf-acct-out').addEventListener('click', async () => {
                tap();
                if (webAcct) { acct = { token: '', user: null }; if (webAcct.logout) webAcct.logout(); return; }
                try { await acctCall({ action: 'logout', token: acct.token }); } catch (e) {}
                saveAcct('', null); appToast('로그아웃했어요.');
            });
            const sendDel = async cancel => {
                tap(); msg('보내는 중…');
                try {
                    const r = await acctCall({ action: 'deleteRequest', token: acct.token, ...(cancel ? { cancel: true } : {}) });
                    await saveAcct(acct.token, r.user);
                    appToast(cancel ? '탈퇴 요청을 취소했어요.' : `탈퇴를 요청했어요. ${DELETE_DAYS}일 안에 지우고 이 앱에서 알려 드려요.`);
                } catch (e) { if (e.status === 401) { saveAcct('', null); appToast('다시 로그인한 뒤 요청해 주세요.'); } else msg(e.message); }
            };
            const del = box.querySelector('#vf-acct-del');
            if (del) del.addEventListener('click', () => {
                if (!confirm(`보컬핏 계정 탈퇴를 요청할까요?\n\n${DELETE_DAYS}일 안에 계정과 올린 피드백 글·녹음·영상이 모두 지워지고, 되살릴 수 없어요. 이 기기의 연습 기록은 남아요.`)) return;
                sendDel(false);
            });
            const cancel = box.querySelector('#vf-acct-del-cancel');
            if (cancel) cancel.addEventListener('click', () => sendDel(true));
            return;
        }
        if (webAcct) {
            box.innerHTML = adminPwOn() ? '<p class="vf-p">코치 관리자 비밀번호로 들어와 있어요.</p><button type="button" class="btn btn-ghost" id="vf-acct-coach">계정 정보 (관리자)</button>'
                : '<p class="vf-p">보컬핏 계정으로 로그인해 주세요.</p><button type="button" class="btn btn-purple" id="vf-acct-login">로그인</button>';
            const b1 = box.querySelector('#vf-acct-coach'); if (b1) b1.addEventListener('click', () => { tap(); openCoachAccounts(); });
            const b2 = box.querySelector('#vf-acct-login'); if (b2) b2.addEventListener('click', goLogin);
            return;
        }
        box.innerHTML = `<p class="vf-p">로그인하지 않아도 앱은 다 쓸 수 있어요. 보컬핏 웹사이트에서 가입한 계정이 있으면 로그인해 주세요.</p>
            <input class="vf-in" id="vf-acct-id" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="16" placeholder="아이디">
            <input class="vf-in" id="vf-acct-pw" type="password" autocomplete="current-password" maxlength="30" placeholder="비밀번호">
            <p class="vf-p vf-acct-msg" aria-live="polite"></p>
            <button type="button" class="btn btn-purple" id="vf-acct-go">로그인</button>
            <a class="btn btn-ghost" href="${SIGNUP_URL}" target="_blank" rel="noopener">웹사이트에서 가입하기 ↗</a>
            <p class="vf-p vf-acct-hint">탈퇴(계정 삭제)는 로그인한 뒤 이 칸에서 요청할 수 있어요.</p>`;
        const msg = t => { box.querySelector('.vf-acct-msg').textContent = t; };
        box.querySelector('#vf-acct-go').addEventListener('click', async () => {
            tap();
            const id = box.querySelector('#vf-acct-id').value.trim(), pw = box.querySelector('#vf-acct-pw').value;
            if (!id || !pw) return msg('아이디와 비밀번호를 입력해 주세요.');
            msg('확인 중…');
            try {
                const r = await acctCall({ action: 'login', id, password: pw });
                await saveAcct(r.token, r.user);
                appToast(r.mustChange ? '로그인했어요. 웹사이트의 내 계정 정보에서 새 비밀번호로 바꿔 주세요.' : '로그인했어요.');
            } catch (e) { msg(e.message); }
        });
    }
    const fmtDay = t => { const d = new Date(t); return `${d.getMonth() + 1}월 ${d.getDate()}일`; };
    function showNotice(title, text) {
        document.querySelectorAll('.vf-cap-alert.vf-notice').forEach(x => x.remove());
        const m = el(`<div class="vf-cap-alert vf-notice" role="alertdialog" aria-modal="true" aria-labelledby="vf-notice-t">
            <div class="vf-cap-box">
                <div class="vf-cap-t" id="vf-notice-t">${escA(title)}</div>
                <p class="vf-cap-who">${escA(text)}</p>
                <button type="button" class="btn btn-purple vf-cap-ok">확인</button>
            </div></div>`);
        m.querySelector('.vf-cap-ok').addEventListener('click', () => m.remove());
        document.body.appendChild(m);
    }
    const escA = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    // 아이폰: 네이티브가 캡처를 감지하면 'vfScreenshot' 이벤트를 보내요 (SceneDelegate.swift)
    const CAPTURE_LEGAL = '보컬핏 자료를 허락 없이 복제하거나 유포하면 저작권법에 따라 민·형사상 책임을 질 수 있어요.';
    function currentScreen() {
        const s = document.querySelector('.section.active');
        return s ? s.id.replace(/-section$/, '') : '';
    }
    function showCaptureAlert() {
        const u = acct.user;
        document.querySelectorAll('.vf-cap-alert').forEach(x => x.remove());
        const m = el(`<div class="vf-cap-alert" role="alertdialog" aria-modal="true" aria-labelledby="vf-cap-t">
            <div class="vf-cap-box">
                <div class="vf-cap-t" id="vf-cap-t">📸 화면 캡처가 감지됐어요</div>
                <p class="vf-cap-who">${u ? `'${escA(u.id)}'님이 화면을 캡처했습니다.` : '화면을 캡처했습니다.'}</p>
                <p class="vf-cap-law">${CAPTURE_LEGAL}</p>
                <button type="button" class="btn btn-purple vf-cap-ok">확인</button>
            </div></div>`);
        m.querySelector('.vf-cap-ok').addEventListener('click', () => m.remove());
        document.body.appendChild(m);
    }
    function setupCapture() {
        window.addEventListener('vfScreenshot', () => {
            showCaptureAlert();
            if (acct.token) acctCall({ action: 'captureLog', token: acct.token, screen: currentScreen(), platform }).catch(() => {});
        });
    }

    // ───────────────────────── 매일 연습 알림 ─────────────────────────
    // 기기 안에서만 울리는 알림. 서버로 보내는 것 없음. 기본은 꺼짐.
    const REMIND_ID = 1001;
    const REMIND_TEXT = { title: '보컬핏 연습 시간이에요', body: '오늘 목 상태를 고르고 짧은 루틴부터 가볍게 시작해 볼까요?' };
    async function cancelReminder() {
        if (!Notif) return;
        try { await Notif.cancel({ notifications: [{ id: REMIND_ID }] }); } catch (e) {}
    }
    async function scheduleReminder(time, ask) {
        if (!Notif) return 'nosupport';
        try {
            let perm = await Notif.checkPermissions();
            if (perm.display !== 'granted' && ask) perm = await Notif.requestPermissions();
            if (perm.display !== 'granted') return 'denied';
            const [hour, minute] = String(time || '20:00').split(':').map(n => parseInt(n, 10) || 0);
            await cancelReminder();
            await Notif.schedule({ notifications: [{ id: REMIND_ID, ...REMIND_TEXT, schedule: { on: { hour, minute }, allowWhileIdle: true } }] });
            return 'ok';
        } catch (e) { return 'error'; }
    }
    function setupReminderCard(s) {
        const btns = s.querySelectorAll('[data-remind]');
        const timeIn = s.querySelector('#vf-remind-time');
        const note = s.querySelector('.vf-remind-note');
        let on = false;
        const sync = () => {
            btns.forEach(b => b.classList.toggle('active', (b.dataset.remind === '1') === on));
            timeIn.disabled = !on;
            s.querySelector('.vf-remind-time').classList.toggle('off', !on);
            note.textContent = on ? `매일 ${timeLabel(timeIn.value)}에 알려 드려요.` : '';
        };
        const timeLabel = v => { const [h, m] = v.split(':').map(Number); const ap = h < 12 ? '오전' : '오후'; const hh = h % 12 || 12; return `${ap} ${hh}시${m ? ' ' + m + '분' : ''}`; };
        const fail = r => {
            if (r === 'nosupport') appToast('알림은 휴대폰에 설치한 앱에서만 켤 수 있어요.');
            else if (r === 'denied') appToast('알림 권한이 꺼져 있어요. 기기 설정 앱에서 보컬핏 알림을 허용해 주세요.');
            else appToast('알림을 맞추지 못했어요. 잠시 뒤 다시 눌러 주세요.');
        };
        btns.forEach(b => b.addEventListener('click', async () => {
            tap();
            if (b.dataset.remind === '1') {
                const r = await scheduleReminder(timeIn.value, true);
                if (r !== 'ok') { fail(r); on = false; store.set('remindOn', '0'); sync(); return; }
                on = true; store.set('remindOn', '1'); store.set('remindTime', timeIn.value);
            } else {
                on = false; store.set('remindOn', '0'); await cancelReminder();
            }
            sync();
        }));
        timeIn.addEventListener('change', async () => {
            if (!timeIn.value) timeIn.value = '20:00';
            store.set('remindTime', timeIn.value);
            if (on) { const r = await scheduleReminder(timeIn.value, false); if (r !== 'ok') fail(r); }
            sync();
        });
        Promise.all([store.get('remindOn'), store.get('remindTime')]).then(([o, t]) => {
            if (t && /^\d{2}:\d{2}$/.test(t)) timeIn.value = t;
            on = o === '1' && !!Notif;
            sync();
        });
    }
    // 앱을 열 때 켜 둔 알림을 다시 맞춘다 (권한은 다시 묻지 않음). 알림을 누르면 오늘 화면으로.
    function setupReminder() {
        if (!Notif) return;
        Promise.all([store.get('remindOn'), store.get('remindTime')]).then(([o, t]) => { if (o === '1') scheduleReminder(t, false); });
        try { Notif.addListener('localNotificationActionPerformed', () => { try { window.switchTab('today'); } catch (e) {} }); } catch (e) {}
    }

    function buildAbout() {
        const footer = document.querySelector('.app-footer');
        const s = el(`<section id="about-section" class="section">
            <div class="card">
                <div class="card-label">개인정보 안내</div>
                <p class="vf-p">로그인 없이 연습할 수 있어요. 더보기 › 설정에서 보컬핏 계정으로 로그인할 수도 있어요(선택). 로그인하면 같은 곳에서 탈퇴(계정 삭제)를 요청할 수 있어요. 로그인한 상태로 화면을 캡처하면 아이디, 시각, 화면 이름이 기록되고 코치가 볼 수 있어요. 녹음 비교에서 직접 녹음한 소리는 앱을 완전히 종료하면 사라져요. 연습 기록과 메모는 이 기기에만 저장돼요. 더보기 › 설정에서 지울 수 있어요.</p>
            </div>
            <div class="card vf-policy">
                <div class="card-label">개인정보처리방침과 문의</div>
                ${LOCAL_POLICY.indexOf('__') === 0 ? '' : `<details class="vf-privacy"><summary>개인정보처리방침 전문</summary>${LOCAL_POLICY}</details>`}
                <a class="btn btn-ghost" href="${PRIVACY_URL}" rel="noopener noreferrer" target="_blank">개인정보처리방침 웹에서 보기</a>
                <a class="btn btn-ghost" href="mailto:${CONTACT_EMAIL}">문의하기 · ${CONTACT_EMAIL}</a>
            </div>
            <div class="card">
                <div class="card-label">오픈소스와 소리 출처</div>
                <ul class="vf-credits">
                    <li><b>피아노 소리:</b> Salamander Grand Piano V3, Alexander Holm, CC BY 3.0 (creativecommons.org/licenses/by/3.0)</li>
                    <li><b>Tone.js:</b> MIT 라이선스</li>
                    <li><b>Capacitor:</b> MIT 라이선스</li>
                </ul>
            </div>
            <div class="card vf-about-foot"></div>
            <p class="vf-version">Vocal Fit Pro 앱 ${APP_VERSION}${APP_BUILD ? ` · 빌드 ${APP_BUILD}` : ''}</p>
        </section>`);
        if (footer) {
            const clone = footer.cloneNode(true);
            clone.classList.add('vf-footer-clone');
            s.querySelector('.vf-about-foot').appendChild(clone);
        }
        return s;
    }

    // ───────────────────────── 녹음 비교 (연습 전·후) ─────────────────────────
    // 녹음은 이 앱이 켜져 있는 동안 메모리에만 두고, 파일로 저장하거나 밖으로 보내지 않는다.
    const REC_MAX = 30;
    const REC_PREVIEW = 'v4';
    const takes = { before: null, after: null };
    let pageAway = false, nativeActive = true;
    function recordingViewActive() {
        return current === 'record' && nativeActive && !pageAway && !document.hidden;
    }
    // 권한 안내를 기다리는 동안에도 하나의 요청만 소유한다. 화면을 나가면 이 객체를 무효화한다.
    let rec = null;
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
                <button type="button" class="vf-text-btn vf-send-btn" hidden>이 녹음으로 코치 피드백 받기 ›</button>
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
            <p class="vf-rec-note">녹음은 앱을 닫으면 지워져요. 기기에 저장하지 않고, '코치 피드백 받기'로 직접 올린 녹음만 코치에게 가요. 최대 ${REC_MAX}초.${LIVE ? ' · 녹음 미리보기 ' + REC_PREVIEW : ''}</p>
            <div class="card vf-ab-note">
                <div class="card-label">이번에 바꾼 것 하나</div>
                <p class="vf-p">막히는 소절은 한 번에 하나만 바꿔서 녹음해 비교해 보세요. 나아진 방법을 한 줄로 남겨 두면 다음에 바로 써먹을 수 있어요.</p>
                <div class="vf-ab-chips" role="radiogroup" aria-label="바꾼 것">${AB_VARS.map(v => `<button type="button" class="vf-chip" role="radio" data-v="${v}">${v}</button>`).join('')}</div>
                <input type="text" class="vf-input vf-ab-text" maxlength="80" placeholder="예: '아'를 '어'로 바꾸니 덜 조였어요">
                <button type="button" class="btn btn-purple vf-ab-save" disabled>찾은 방법 남기기</button>
                <div class="vf-ab-list"></div>
            </div>
            <div class="card vf-coach">
                <div class="vf-coach-k">COACH FEEDBACK</div>
                <b>코치에게 봐달라고 하기</b>
                <p>위 녹음 아래 '이 녹음으로 코치 피드백 받기'를 누르면 그 녹음이 붙은 채로 글쓰기가 열려요. 코치 피드백 화면에서 바로 녹음하거나 파일을 골라도 돼요.</p>
                <button type="button" class="btn btn-purple vf-coach-btn" data-go="practice">코치 피드백 신청하러 가기</button>
            </div>
        </section>`);
        s.querySelectorAll('.vf-take').forEach(t => {
            const id = t.dataset.slot;
            t.querySelector('.vf-rec-btn').addEventListener('click', () => { tap(); rec && rec.slot === id ? stopRecording() : startRecording(id); });
            t.querySelector('.vf-play-btn').addEventListener('click', () => { tap(); playTakes([id]); });
            t.querySelector('.vf-send-btn').addEventListener('click', () => { tap(); sendTakeToCoach(id); });
        });
        s.querySelector('.vf-ab-btn').addEventListener('click', () => { tap(); playTakes(['before', 'after']); });
        bindGo(s.querySelector('.vf-coach'));
        return s;
    }
    // 녹음 → 코치 피드백 글쓰기에 그 녹음을 붙여서 열기 (올리기는 글을 보낼 때, 기존 진행률·취소 그대로)
    function sendTakeToCoach(id) {
        const take = takes[id];
        if (!take || !take.blob) return;
        if (!acct.token) { appToast('로그인하면 이 녹음을 코치에게 보낼 수 있어요.'); switchTab('practice'); return; }
        const type = (take.blob.type || 'audio/mp4').split(';')[0];
        const ext = /webm/.test(type) ? 'webm' : /ogg/.test(type) ? 'ogg' : /wav/.test(type) ? 'wav' : 'm4a';
        const d = new Date();
        const name = `${id === 'before' ? '연습 전' : '연습 후'} 녹음 ${d.getMonth() + 1}-${d.getDate()} ${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}.${ext}`;
        let file;
        try { file = new File([take.blob], name, { type }); } catch (e) { file = Object.assign(new Blob([take.blob], { type }), { name }); }
        switchTab('practice');
        setTimeout(() => {
            if (typeof window.vfPracticeAttach === 'function') window.vfPracticeAttach(file);
            else appToast('코치 피드백 화면을 열지 못했어요. 다시 눌러 주세요.');
        }, 120);
    }
    function renderTakes() {
        document.querySelectorAll('#record-section .vf-take').forEach(t => {
            const id = t.dataset.slot, take = takes[id], on = rec && rec.slot === id;
            const rb = t.querySelector('.vf-rec-btn');
            const active = !!(on && rec.recorder && !rec.stopping);
            let label = take ? '다시 녹음' : '녹음';
            if (on) label = rec.stopping ? '마치는 중…' : active ? '녹음 멈추기' : '준비 중…';
            rb.textContent = label;
            rb.classList.toggle('btn-red', active);
            rb.classList.toggle('btn-outline', !active);
            rb.disabled = !!rec && !active;
            t.querySelector('.vf-play-btn').disabled = !take || !!rec;
            t.querySelector('.vf-send-btn').hidden = !take || !take.blob || !!rec;
            t.querySelector('.vf-take-time').textContent = active ? `녹음 중 ${fmt((Date.now() - rec.started) / 1000)}` : take ? fmt(take.sec) : '녹음 없음';
            t.classList.toggle('is-rec', active);
        });
        const ab = document.querySelector('#record-section .vf-ab-btn');
        if (ab) ab.disabled = !(takes.before && takes.after) || !!rec;
    }
    const permissionError = e => ['NotAllowedError', 'SecurityError', 'PermissionDeniedError'].includes(e?.name);
    // WebKit은 문서 비활성과 오디오 세션 충돌 모두에 InvalidStateError를 쓴다.
    // 기기가 iPhone이라는 사실만으로는 미러링 여부나 원인을 알 수 없다.
    function micStateReason(e) {
        if (/document.*(?:not fully active|inactive|not active|focus)/i.test(e?.message)) return '문서 비활성';
        if (/audio\s*session.*(?:category|compatible|capture)/i.test(e?.message)) return '오디오 모드';
        return '상태 미확인';
    }
    function canRetryMic(job) {
        return job === rec && recordingViewActive() && !pendingMic && !anyLiveMic();
    }
    function retrySessionType() {
        try {
            const session = navigator.audioSession;
            return session?.state === 'interrupted' ? null : session?.type;
        } catch { return null; }
    }
    async function requestRecordMic(job) {
        const audio = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
        // 녹음은 전역 getUserMedia의 덮어쓰기 여부와 무관하게 안내와 모드 설정을 거친다.
        const ask = input => requestMedia({ audio: input }, job);
        try { return await ask(audio); }
        catch (e) {
            // 기기 입력 요청 자체가 실패한 경우만 한 번 더 시도한다. 두 경로는 중첩하지 않는다.
            if (job.micStage !== '기기 요청' || !canRetryMic(job) || e?.cancelledByUser) throw e;
            if (e?.name === 'InvalidStateError') {
                if (micStateReason(e) === '문서 비활성') throw e;
                const type = retrySessionType();
                // 녹음 조건은 유지하고 명시적 세션 지정만 풀어 WebKit이 모드를 선택하게 한다.
                if (!type || type === 'auto' || !setSession('auto')) throw e;
                job.autoSession = true;
                job.retryPending = true;
                await new Promise(resolve => setTimeout(resolve, 0));
                job.retryPending = false;
                if (!canRetryMic(job) || retrySessionType() !== 'auto') throw e;
                return ask(audio);
            }
            const retryable = ['OverconstrainedError', 'ConstraintNotSatisfiedError', 'NotReadableError',
                'TrackStartError', 'AbortError', 'NotSupportedError', 'TypeError'];
            if (!retryable.includes(e?.name)) throw e;
            console.warn('[VF 앱] 녹음용 마이크 기본 설정으로 한 번 재시도', e.name);
            return ask(true);
        }
    }
    function releaseRecording(job) {
        clearInterval(job.timer);
        if (job.recorder) {
            for (const event of ['onstop', 'onstart', 'onerror', 'ondataavailable']) job.recorder[event] = null;
        }
        if (job.stream) job.stream.getTracks().forEach(t => t.stop());
        if (rec === job) {
            rec = null;
            stopMeter();
            renderTakes();
        }
        restorePlayback();
    }
    function recordingFailed(job, stage, e) {
        if (job !== rec) return;
        releaseRecording(job);
        if (e?.cancelledByUser || document.hidden) return;
        const name = e?.name || 'UnknownError';
        console.warn('[VF 앱] ' + stage + ' 실패', name, e?.message);
        if (stage === '녹음용 마이크' && permissionError(e)) return; // 권한 안내 창에서 처리
        if (stage === '녹음용 마이크' && name === 'InvalidStateError') {
            const reason = job.micStage === '기기 요청' ? micStateReason(e) : job.micStage;
            const hint = reason === '문서 비활성' ? '녹음 화면이 활성화되면 다시 눌러 주세요.'
                : reason === '오디오 모드' ? '오디오 모드가 녹음과 맞지 않아요. 재생을 멈추고 다시 눌러 주세요.'
                : reason === '마이크 안내' ? '마이크 안내를 열지 못했어요. 다시 눌러 주세요.'
                : '마이크를 열지 못했어요. 이 화면에서 잠시 후 다시 눌러 주세요.';
            const count = job.micAttempts ? ' · 기기 요청 ' + job.micAttempts + '회' : '';
            const detail = '(' + name + ' · ' + reason + count + ')';
            document.querySelector(`#record-section [data-slot="${job.slot}"] .vf-meter-msg`).textContent = hint + ' ' + detail;
            appToast('마이크를 열지 못했어요. ' + detail);
            return;
        }
        const msg = stage === '녹음용 마이크' ? '마이크를 열지 못했어요. 잠시 후 다시 눌러 주세요.'
            : '녹음을 완료하지 못했어요. 다시 시도해 주세요.';
        appToast(msg + ' (' + name + ')');
    }
    function finishRecording(job) {
        if (rec !== job) return;
        const { slot, chunks, recorder, started } = job;
        const bytes = chunks.reduce((sum, c) => sum + c.size, 0);
        const sec = Math.min(REC_MAX, (Date.now() - started) / 1000);
        console.log('[VF 앱] 녹음 끝', slot, '조각=' + chunks.length, '크기=' + bytes + 'B', '길이=' + sec.toFixed(1) + '초');
        if (bytes) {
            // 새 URL을 만드는 단계까지 성공한 뒤에만 직전 녹음을 교체한다.
            const previous = takes[slot];
            try {
                const type = recorder.mimeType || chunks[0].type || 'audio/mp4';
                const blob = new Blob(chunks, { type });
                const url = URL.createObjectURL(blob);
                takes[slot] = { url, sec, blob };
            } catch (e) { recordingFailed(job, '녹음 데이터 생성', e); return; }
            if (previous) URL.revokeObjectURL(previous.url);
        } else appToast('녹음된 소리가 없어요. 다시 녹음해 주세요.');
        releaseRecording(job);
        if (takes.before && takes.after) tutDone('record');
    }
    async function startRecording(slot) {
        if (rec || document.hidden || current !== 'record') return;
        if (!recordingViewActive()) { appToast('앱이 활성화되면 녹음을 다시 눌러 주세요.'); return; }
        if (!getDeviceMedia || !window.MediaRecorder) { alert('이 기기에서는 녹음을 쓸 수 없어요.'); return; }
        stopTakePlayback();
        document.querySelector(`#record-section [data-slot="${slot}"] .vf-meter-msg`).textContent = '';
        const job = { slot, chunks: [], micAttempts: 0 };
        rec = job;
        renderTakes();
        try { job.stream = await requestRecordMic(job); }
        catch (e) { recordingFailed(job, '녹음용 마이크', e); return; }
        if (rec !== job || !recordingViewActive()) {
            if (rec === job && !document.hidden) appToast('앱이 활성화되면 녹음을 다시 눌러 주세요.');
            releaseRecording(job);
            return;
        }
        const tracks = job.stream.getAudioTracks();
        if (!tracks.some(t => t.readyState === 'live')) {
            recordingFailed(job, '녹음용 마이크', new DOMException('No live audio track', 'NotReadableError'));
            return;
        }
        try {
            const mime = pickMime();
            const recorder = new MediaRecorder(job.stream, mime ? { mimeType: mime } : undefined);
            job.recorder = recorder;
            recorder.ondataavailable = e => { if (rec === job && e.data?.size) job.chunks.push(e.data); };
            recorder.onerror = e => recordingFailed(job, '녹음 중', e.error || e);
            recorder.onstop = () => finishRecording(job);
            recorder.onstart = () => console.log('[VF 앱] 녹음 시작', slot, '형식=' + (recorder.mimeType || mime || '기본'),
                '마이크=' + tracks.map(t => t.readyState + (t.muted ? '(음소거)' : '')).join(','));
            job.started = Date.now();
            recorder.start();
        } catch (e) { recordingFailed(job, job.recorder ? '녹음 시작' : '녹음기 만들기', e); return; }
        if (rec !== job) return;
        startMeter(job.stream, slot);
        job.timer = setInterval(() => {
            if (rec !== job) return;
            if (Date.now() - job.started >= REC_MAX * 1000) stopRecording(); else renderTakes();
        }, 250);
        renderTakes();
    }
    // 음량계는 녹음과 독립적으로 동작한다. 측정이 멈춰도 녹음 스트림이나 게인은 건드리지 않는다.
    let meter = null;
    function startMeter(stream, slot) {
        stopMeter();
        const card = document.querySelector(`#record-section .vf-take[data-slot="${slot}"]`);
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!card || !AC) return;
        let ctx;
        try {
            ctx = new AC();
            if (ctx.state === 'suspended') ctx.resume().catch(() => {});
            const an = ctx.createAnalyser();
            an.fftSize = 1024;
            const source = ctx.createMediaStreamSource(stream);
            source.connect(an);
            const tracks = stream.getAudioTracks();
            const buf = new Float32Array(an.fftSize);
            const previous = new Float32Array(an.fftSize);
            const bar = card.querySelector('.vf-meter i'), msg = card.querySelector('.vf-meter-msg');
            let lastTime = ctx.currentTime, lastFresh = performance.now();
            let loud = 0, quiet = 0, audible = 0, heard = false;
            card.classList.add('metering');
            const display = (state, width) => {
                bar.style.width = width + '%';
                if (card.dataset.level === state) return;
                card.dataset.level = state;
                msg.textContent = state === 'loud' ? '소리가 너무 커서 찢어질 수 있어요. 휴대폰을 조금 멀리 두세요.'
                    : state === 'quiet' ? '입력 레벨이 낮게 표시돼요. 녹음 후 ‘듣기’로 확인해 보세요.' : '';
            };
            const reset = () => {
                loud = quiet = audible = 0;
                display('', 0);
            };
            const read = now => {
                const time = ctx.currentTime;
                const dt = time - lastTime;
                lastTime = time;
                if (ctx.state !== 'running' || !tracks.some(t => t.readyState === 'live' && t.enabled && !t.muted)) {
                    return reset();
                }
                // 화면이 갱신되어도 오디오 시계나 파형은 멈춰 있을 수 있다.
                if (!(dt > 0) || dt > 0.25) {
                    if (now - lastFresh > 250) reset();
                    return;
                }
                an.getFloatTimeDomainData(buf);
                let peak = 0, sum = 0, varied = false, fresh = false;
                for (let i = 0; i < buf.length; i++) {
                    const v = buf[i];
                    if (v !== buf[0]) varied = true;
                    if (v !== previous[i]) fresh = true;
                    peak = Math.max(peak, Math.abs(v));
                    sum += v * v;
                }
                previous.set(buf);
                if (!varied || !Number.isFinite(sum)) return reset();
                if (!fresh) {
                    if (now - lastFresh > 250) reset();
                    return;
                }
                lastFresh = now;
                const rms = Math.sqrt(sum / buf.length);
                const db = 20 * Math.log10(rms);
                // 첫 유효 발성 뒤의 쉼은 제외한다. 한 번의 클릭음만으로 안내를 끄지 않는다.
                const weak = db < -60 && peak < 0.004;
                audible = weak ? 0 : audible + dt;
                if (audible >= 0.3) heard = true;
                loud = peak > 0.97 ? 1.2 : Math.max(0, loud - dt);
                quiet = weak && !heard ? quiet + dt : 0;
                const state = loud > 0 ? 'loud' : quiet >= 4 ? 'quiet' : '';
                display(state, Math.max(2, Math.min(100, (db + 72) / 72 * 100)));
            };
            const currentMeter = { ctx, card, source, an };
            const loop = now => {
                if (meter !== currentMeter) return;
                try { read(now); }
                catch { stopMeter(); return; }
                currentMeter.raf = requestAnimationFrame(loop);
            };
            currentMeter.raf = requestAnimationFrame(loop);
            meter = currentMeter;
        } catch (e) {
            card.classList.remove('metering');
            try { ctx?.close().catch(() => {}); } catch (_) {}
        }
    }
    function stopMeter() {
        if (!meter) return;
        cancelAnimationFrame(meter.raf);
        const { ctx, card, source, an } = meter;
        meter = null;
        card.classList.remove('metering');
        card.dataset.level = '';
        card.querySelector('.vf-meter i').style.width = '0';
        card.querySelector('.vf-meter-msg').textContent = '';
        try { source.disconnect(); an.disconnect(); } catch (_) {}
        try { ctx.close().catch(() => {}); } catch (e) {}
    }
    function stopRecording() {
        const job = rec;
        if (!job || job.stopping) return;
        if (!job.recorder) { releaseRecording(job); return; }
        job.stopping = true;
        clearInterval(job.timer);
        stopMeter();
        renderTakes();
        // inactive로 바뀐 직후에도 마지막 dataavailable과 stop 이벤트가 도착한다.
        try { if (job.recorder.state !== 'inactive') job.recorder.stop(); }
        catch (e) { recordingFailed(job, '녹음 종료', e); }
    }
    let player = null, nextTakeTimer = 0;
    function stopTakePlayback() {
        clearTimeout(nextTakeTimer);
        if (player) { player.onended = null; player.pause(); player = null; }
    }
    function playTakes(ids) {
        if (rec) return;
        stopTakePlayback();
        const list = ids.map(id => takes[id]).filter(Boolean);
        const next = () => {
            const t = list.shift();
            if (!t) { player = null; return; }
            // 녹음 겸용 모드로 남아 있으면 아이폰이 수화기(작은 스피커)로 재생해서 안 들리는 것처럼 된다
            restorePlayback();
            const audio = player = new Audio(t.url);
            audio.onended = () => { if (player === audio) nextTakeTimer = setTimeout(next, 600); };
            audio.onerror = () => console.warn('[VF 앱] 녹음 재생 오류', audio.error?.code);
            audio.play().then(() => console.log('[VF 앱] 녹음 재생 시작, ' + audioState()))
                .catch(e => {
                    if (player !== audio) return;
                    console.warn('[VF 앱] 녹음 재생 실패', e?.name);
                    appToast('녹음을 재생하지 못했어요. 다시 눌러 주세요.');
                    player = null;
                });
        };
        next();
    }

    // ───────────────────────── 글자 크기 ─────────────────────────
    const FONT_PX = { normal: 17, large: 19, xlarge: 21 };
    function applyFont(v, save) {
        if (!FONT_PX[v]) v = 'normal';
        document.documentElement.style.fontSize = FONT_PX[v] + 'px';
        document.documentElement.dataset.font = v;
        document.querySelectorAll('#vf-set-font [data-font]').forEach(b => b.classList.toggle('active', b.dataset.font === v));
        if (save) store.set('fontSize', v);
        if (window.VFPiano88 && window.VFPiano88.refresh) requestAnimationFrame(() => window.VFPiano88.refresh());
    }

    // ───────────────────────── 앱 색상 ─────────────────────────
    // 강조색만 바꾼다 (app.css의 --accent). 기본은 남색. 기기에 저장.
    const THEMES = [['navy', '남색', '#0f2f57'], ['pink', '핑크', '#b0306a'], ['green', '그린', '#136b4b'], ['purple', '퍼플', '#5b3fa8']];
    function applyTheme(v, save) {
        const t = THEMES.find(x => x[0] === v) || THEMES[0];
        if (t[0] === 'navy') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t[0];
        document.querySelectorAll('#vf-set-theme [data-theme]').forEach(b => b.classList.toggle('active', b.dataset.theme === t[0]));
        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || t[2]);
        if (save) store.set('theme', t[0]);
    }

    // ───────────────────────── 기본 목소리 ─────────────────────────
    const VOICE_SETTERS = ['setVoice', 'wuSetVoice', 'wu2SetVoice', 'hvSetVoice', 'lvSetVoice', 'gmSetVoice', 'riffSetVoice'];
    function applyVoice(v, save) {
        if (v !== 'male' && v !== 'female') return;
        VOICE_SETTERS.forEach(fn => { try { if (typeof window[fn] === 'function') window[fn](v); } catch (e) { console.warn('[app] voice', fn, e); } });
        document.querySelectorAll('#vf-set-voice [data-voice], .vf-intro [data-voice]').forEach(b =>
            b.classList.toggle('active', b.dataset.voice === v));
        if (save) store.set('voice', v);
    }

    // ───────────────────────── 첫 실행 안내 ─────────────────────────
    function showIntro() {
        const old = document.querySelector('.vf-intro');
        if (old) old.remove();
        const ov = el(`<div class="vf-intro" role="dialog" aria-modal="true" aria-label="보컬핏 시작 안내">
            <div class="vf-intro-card">
                <div class="vf-intro-step" data-step="0">
                    <div class="vf-intro-kicker">1 / 4 · 목소리 설정</div>
                    <h2>어떤 음역으로 연습할까요?</h2>
                    <p>모든 화면의 기본값으로 저장돼요. 나중에 더보기 › 설정에서 바꿀 수 있어요.</p>
                    <div class="vf-choice">
                        <button type="button" class="vtoggle" data-voice="male">남성</button>
                        <button type="button" class="vtoggle" data-voice="female">여성</button>
                    </div>
                </div>
                <div class="vf-intro-step" data-step="1" hidden>
                    <div class="vf-intro-kicker">2 / 4 · 연습 전에</div>
                    <h2>편안하게 시작해 보세요</h2>
                    <ul class="vf-intro-list">
                        <li>지금 연습의 목적은 '잘 부르는 것'이 아니라 '안정적인 소리'를 만드는 것입니다.</li>
                        <li>좋은 소리는 힘으로 만드는 게 아닙니다. 소리가 흔들리면 더 세게가 아니라 더 가볍게 접근하세요.</li>
                        <li>안 되는 걸 억지로 하기보다 되는 방식으로 우회하는 것이 더 빠른 길입니다.</li>
                    </ul>
                </div>
                <div class="vf-intro-step" data-step="2" hidden>
                    <div class="vf-intro-kicker">3 / 4 · 마이크</div>
                    <h2>소리만 들을 때는 마이크가 필요 없어요</h2>
                    <p>루틴과 발성·리프 연습은 마이크 없이 재생돼요. 녹음을 시작할 때만 마이크 권한을 물어봐요. 목소리는 기기 안에서만 쓰고, 녹음은 앱을 완전히 종료하면 지워져요.</p>
                </div>
                <div class="vf-intro-step" data-step="3" hidden>
                    <div class="vf-intro-kicker">4 / 4 · 하루 연습</div>
                    <h2>아래 탭 순서대로 따라가면 돼요</h2>
                    <ol class="vf-intro-flow">
                        <li><b>오늘</b><span>목 상태를 고르고 워밍업 시작을 눌러요. 위쪽 '루틴'에 루틴이 모두 있어요.</span></li>
                        <li><b>연습</b><span>발성 연습, 리프, 화음 연습, 그리고 연습 전·후 녹음 비교가 있어요.</span></li>
                        <li><b>악기</b><span>88건반 피아노와 리듬별 드럼이에요.</span></li>
                    </ol>
                </div>
                <div class="vf-intro-dots"><i class="on"></i><i></i><i></i><i></i></div>
                <button type="button" class="btn btn-purple vf-intro-next">다음</button>
                <button type="button" class="vf-text-btn vf-intro-skip">건너뛰기</button>
            </div>
        </div>`);
        document.body.appendChild(ov);
        let step = 0;
        const steps = ov.querySelectorAll('.vf-intro-step');
        const dots = ov.querySelectorAll('.vf-intro-dots i');
        const next = ov.querySelector('.vf-intro-next');
        ov.querySelectorAll('[data-voice]').forEach(b => b.addEventListener('click', () => { tap(); applyVoice(b.dataset.voice, true); }));
        store.get('voice').then(v => { if (v) ov.querySelectorAll('[data-voice]').forEach(b => b.classList.toggle('active', b.dataset.voice === v)); });
        ov.querySelector('.vf-intro-skip').addEventListener('click', () => {
            tap();
            if (!ov.querySelector('[data-voice].active')) applyVoice('male', true);
            ov.remove(); store.set('introDone', '1');
        });
        next.addEventListener('click', () => {
            tap();
            if (step === 0 && !ov.querySelector('[data-voice].active')) applyVoice('male', true);
            step++;
            if (step >= steps.length) { ov.remove(); store.set('introDone', '1'); return; }
            steps.forEach((s, i) => { s.hidden = i !== step; });
            dots.forEach((d, i) => d.classList.toggle('on', i === step));
            if (step === steps.length - 1) { next.textContent = '시작하기'; ov.querySelector('.vf-intro-skip').hidden = true; }
        });
    }

    // ───────────────────────── 외부 링크 ─────────────────────────
    function bindExternalLinks() {
        document.addEventListener('click', e => {
            const a = e.target.closest && e.target.closest('a[href]');
            if (!a) return;
            const href = a.getAttribute('href');
            if (!/^https?:\/\//i.test(href)) return;
            // 46차: 인터넷이 없으면 빈 페이지 대신 짧게 알려 준다 (연습 기능은 인터넷 없이 됨)
            if (navigator.onLine === false) { e.preventDefault(); e.stopPropagation(); appToast('인터넷에 연결되어 있지 않아요. 연결된 뒤 다시 눌러 주세요. 루틴과 연습은 인터넷 없이도 돼요.'); return; }
            if (!isNative || !Browser) return; // 웹 미리보기에서는 브라우저 기본 동작
            e.preventDefault();
            Browser.open({ url: href }).catch(() => { window.open(href, '_blank'); });
        }, true);
    }

    function appToast(msg) {
        let t = document.querySelector('.vf-toast');
        if (!t) { t = el('<div class="vf-toast" role="status" aria-live="polite"></div>'); document.body.appendChild(t); }
        t.textContent = msg;
        t.classList.add('show');
        clearTimeout(appToast.t);
        appToast.t = setTimeout(() => t.classList.remove('show'), 3200);
    }

    // ───────────────────────── 아이폰 오디오 세션 ─────────────────────────
    // 평소: playback (무음 스위치가 켜져 있어도 연습 소리가 남)
    // 마이크 사용 중: play-and-record (기존 vfGetMic가 설정)
    // 무음 스위치를 켠 아이폰에서 웹 오디오가 안 들리는 문제 대비:
    // 브라우저가 audioSession을 지원하면 'playback'으로, 지원하지 않으면 첫 터치 때 소리 없는 오디오를 반복 재생해 미디어 소리 채널을 연다.
    function silentWavUrl() {
        const n = 1600, buf = new ArrayBuffer(44 + n), v = new DataView(buf);
        const w = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
        w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
        v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true);
        for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
        return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
    }
    function audioState() {
        const as = navigator.audioSession;
        const ctx = (typeof VF !== 'undefined' && VF.ctx) || window.Tone?.getContext?.()?.rawContext || window.Tone?.context?.rawContext;
        return `audioSession=${as ? as.type : '지원 안 함'}, ctx=${ctx ? ctx.state : '아직 없음'}, keepAlive=${window.__vfKeepAlive ? (window.__vfKeepAlive.paused ? '멈춤' : '재생 중') : '없음'}`;
    }
    function setupAudioDiag() {
        if (!isNative) return;
        console.log('[VF 앱] 소리 준비: ' + audioState());
        let n = 0;
        document.addEventListener('click', () => { if (n++ < 3) setTimeout(() => console.log('[VF 앱] 탭 뒤 소리 상태: ' + audioState()), 800); }, true);
        if (navigator.audioSession) return;
        const once = () => {
            document.removeEventListener('touchend', once, true);
            document.removeEventListener('click', once, true);
            try {
                const a = new Audio(silentWavUrl());
                a.loop = true; a.setAttribute('playsinline', '');
                a.play().then(() => console.log('[VF 앱] 무음 스위치 대비 오디오 시작')).catch(e => console.warn('[VF 앱] 무음 스위치 대비 오디오 실패', e && e.name));
                window.__vfKeepAlive = a;
            } catch (e) { console.warn('[VF 앱] 무음 스위치 대비 오디오 실패', e && e.name); }
        };
        document.addEventListener('touchend', once, true);
        document.addEventListener('click', once, true);
    }
    let pendingMic = 0;
    const liveStreams = new Set();
    function anyLiveMic() {
        for (const s of liveStreams) {
            if (s.getAudioTracks().some(t => t.readyState === 'live')) return true;
            liveStreams.delete(s);
        }
        return false;
    }
    function micBusy() {
        return !!rec || pendingMic > 0 || anyLiveMic();
    }
    function setSession(type) {
        try {
            const as = navigator.audioSession;
            if (!as) return false;
            if (as.type !== type) as.type = type;
            return as.type === type;
        } catch (e) { console.warn('[VF 앱] 오디오 모드 변경 실패', type, e.name); return false; }
    }
    function restorePlayback() {
        if (!micBusy()) setSession('playback');
    }
    function setupAudioSession() {
        setupAudioDiag();
        restorePlayback();
        // index.html의 문서 전체 터치 처리기는 음정 체크용 스트림만 안다.
        // 앱에서 마이크를 여는 중이거나 쓰고 있으면 재생 전용 전환과 무음 재생을 건너뛴다.
        const unmute = window.vfUnmuteIOS;
        if (typeof unmute === 'function') {
            window.vfUnmuteIOS = function () {
                if (!micBusy()) return unmute.apply(this, arguments);
            };
        }
        const release = window.vfReleaseMic;
        if (typeof release === 'function') {
            window.vfReleaseMic = function () {
                const result = release.apply(this, arguments);
                if (micBusy()) setSession(rec?.autoSession ? 'auto' : 'play-and-record');
                return result;
            };
        }
        // 트랙을 직접 중지하는 기능도 처리한다. 요청 중에는 재생 모드로 돌리지 않는다.
        if (navigator.audioSession) setInterval(restorePlayback, 2000);
        // 터치할 때마다: 멈춰 있던 오디오(배경에 다녀온 뒤 등)를 깨움. 마이크를 쓰는 중에는 건드리지 않음.
        // 피아노를 쓰는 화면에서 처음 누르면 소리를 열고 피아노를 미리 불러옴 (재생 누를 때 기다리지 않게)
        const PIANO_TABS = ['routine', 'exercise', 'riff', 'harmony', 'piano'];
        const wake = () => {
            if (micBusy()) return;
            try {
                if (typeof VF !== 'undefined' && !VF.ctx && typeof window.vfEnsureCtx === 'function' && PIANO_TABS.includes(window.currentTab ?? Function('return currentTab')())) window.vfEnsureCtx();
            } catch (e) {}
            try {
                const c = (typeof VF !== 'undefined' && VF.ctx) || null;
                if (c && c.state !== 'running' && c.state !== 'closed') c.resume().catch(() => {});
            } catch (e) {}
        };
        document.addEventListener('touchend', wake, true);
        document.addEventListener('click', wake, true);
    }

    // ───────────────────────── 웹 전용 안내 정리 ─────────────────────────
    // 앱 안에서는 의미 없는 웹 안내(예: "Safari에서 실행해주세요")를 숨긴다. 웹앱은 그대로.
    function tidyWebNotes() {
        // 루틴 화면의 '첫 발성 연습' 칸은 앱에서 뺌 (케이 요청, 웹은 그대로)
        const fw = document.getElementById('vf-first-warmup');
        if (fw) fw.remove();
        const first = document.querySelector('#routine-section > div:not(.card)');
        if (first && /Safari/.test(first.textContent)) first.classList.add('vf-web-only');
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
        today: { title: '오늘 화면 쓰는 법', steps: [
            ['목 상태 고르기', '매일 목 상태를 고르면 캘린더(더보기 › 연습 기록)에 체크되고, 루틴 화면에 오늘 해 볼 루틴이 표시돼요.'],
            ['바로 워밍업', '워밍업 1이나 2를 누르면 루틴 화면에서 바로 재생돼요.'],
            ['나의 피드백', '코치에게 올린 피드백과 코치가 만들어 준 연습 루틴이 여기에 보여요. 눌러서 바로 따라 해요.'],
        ], tip: '궁금한 점은 더보기 › 코치 피드백으로 코치에게 물어볼 수 있어요.' },
        routine: { title: '보컬 루틴 쓰는 법', steps: [
            ['빠르기와 소리 고르기', '빠르기는 느리게·보통·빠르게, 피아노 소리는 작게·보통·크게 중에서 골라요. 모든 루틴에 같이 적용돼요.'],
            ['루틴 펼치기', '번호 줄을 누르면 펼쳐져요. 남성·여성을 고르고, 필요하면 최저음·최고음을 정해요.'],
            ['재생하고 따라 부르기', '재생을 누르면 피아노가 음을 들려주고, 지금 불러야 할 음이 아래 건반에 표시돼요.'],
        ], tip: '처음이면 워밍업 1부터 시작하세요. 목이 피곤한 날은 쿨다운만 해도 좋아요.' },
        exercise: { title: '발성 연습 쓰는 법', steps: [
            ['음역대 고르기', '남성·여성 중 내 음역에 가까운 쪽을 골라요.'],
            ['스케일 고르기', '연습할 스케일을 누르고, 시작 음을 정해요.'],
            ['시작하기', '시작을 누르면 키가 자동으로 바뀌며 이어져요. 한 키만 반복하고 싶으면 키 자동 진행에서 바꿔요.'],
        ], tip: '소리가 흔들리면 더 세게가 아니라 더 가볍게 불러 보세요.' },
        riff: { title: '리프 연습 쓰는 법', steps: [
            ['음역 고르기', '남성·여성을 골라요.'],
            ['패턴 듣기', '패턴 옆 재생 버튼을 누르면 드럼 루프 위에서 패턴이 반복돼요.'],
            ['속도 올리기', '느린 속도로 정확한 음을 먼저 잡고, 익숙해지면 빠르게 올려요.'],
        ], tip: '입문 배지가 붙은 패턴부터 시작하세요.' },
        record: { title: '녹음 비교 쓰는 법', steps: [
            ['연습 전 녹음', '같은 소절을 정해 연습 전에 한 번 녹음해요. 최대 30초예요.'],
            ['연습하기', '루틴이나 발성 연습을 해요.'],
            ['연습 후 녹음, 비교', '같은 소절을 다시 녹음하고 둘을 번갈아 들어 보세요.'],
        ], tip: '녹음은 앱을 닫으면 지워져요. 녹음 아래 \'코치 피드백 받기\'를 누른 녹음만 코치에게 가요.' },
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
                ${GO[screen] ? `<button type="button" class="btn btn-purple vf-sheet-go">${GO[screen][0]}</button>` : ''}
            </div>
        </div>`);
        const close = () => ov.remove();
        const go = ov.querySelector('.vf-sheet-go');
        if (go) go.addEventListener('click', () => { tap(); close(); GO[screen][1](); });
        ov.addEventListener('click', e => { if (e.target === ov) close(); });
        ov.querySelector('.vf-sheet-x').addEventListener('click', () => { tap(); close(); });
        ov.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
        document.body.appendChild(ov);
        ov.querySelector('h2').setAttribute('tabindex', '-1');
        try { ov.querySelector('h2').focus({ preventScroll: true }); } catch (e) {}
    }

    // ───────────────────────── 내 음역 기록 ─────────────────────────
    // 음정 체크에서 같은 음을 0.4초 넘게 안정적으로 낸 것만 세어, 가장 낮은 음과 높은 음을 기기에 저장.
    // 마이크 처리·음정 판정은 웹앱 그대로이고, 웹앱이 보내는 vf:pitch 알림만 듣는다.
    const NOTE_EN = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
    const NOTE_KO = ['도', '도#', '레', '레#', '미', '파', '파#', '솔', '솔#', '라', '라#', '시'];
    const noteName = m => NOTE_EN[m % 12] + (Math.floor(m / 12) - 1);
    const noteKo = m => NOTE_KO[m % 12];
    let range = null, rangeCard = null, rangeStart = null; // 44차: 첫날 기록을 남겨 두고 얼마나 넓어졌는지 보여 줌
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
            </div>
            <p class="vf-range-grow"></p>`;
        const g = body.querySelector('.vf-range-grow');
        g.textContent = rangeGrowText();
        g.hidden = !g.textContent;
    }
    function rangeGrowText() {
        if (!range || !rangeStart || rangeStart.d === dayKey()) return '';
        const up = Math.max(0, range.hi - rangeStart.hi), down = Math.max(0, rangeStart.lo - range.lo);
        const when = `${+rangeStart.d.slice(5, 7)}월 ${+rangeStart.d.slice(8, 10)}일`;
        if (!up && !down) return `${when} 처음 기록(${noteName(rangeStart.lo)}–${noteName(rangeStart.hi)})과 같아요.`;
        return `${when} 처음 기록보다 ${[up ? `높은 쪽 ${spanText(0, up)}` : '', down ? `낮은 쪽 ${spanText(0, down)}` : ''].filter(Boolean).join(', ')} 넓어졌어요.`;
    }
    async function setupRange() {
        const piano = document.getElementById('vf-p88');
        const anchor = piano ? piano.parentElement : document.querySelectorAll('#pitch-section > .card')[1];
        if (!anchor) return;
        try { range = JSON.parse(await store.get('vocalRange') || 'null'); } catch (e) { range = null; }
        try { rangeStart = JSON.parse(await store.get('rangeStart') || 'null'); } catch (e) { rangeStart = null; }
        if (range && !rangeStart) { rangeStart = { lo: range.lo, hi: range.hi, d: dayKey() }; store.set('rangeStart', JSON.stringify(rangeStart)); }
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
            // 첫날에는 그날 낸 음까지 처음 기록에 넣고, 다음 날부터는 그대로 둔다
            if (!rangeStart || rangeStart.d === dayKey()) { rangeStart = { lo: Math.min(range.lo, rangeStart ? rangeStart.lo : 999), hi: Math.max(range.hi, rangeStart ? rangeStart.hi : 0), d: rangeStart ? rangeStart.d : dayKey() }; store.set('rangeStart', JSON.stringify(rangeStart)); }
            reset.hidden = false;
            renderRange();
        });
    }

    // ───────────────────────── 오늘의 연습 기록 ─────────────────────────
    // 루틴을 재생하면(재생 버튼이 정지로 바뀌는 순간) 오늘 한 것으로 기록한다. 쿨다운은 펼치면 기록.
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
    // 55차: 연속 연습 3·7·14·30·50·100일째에 한 번씩 축하
    const STREAK_MARKS = [3, 7, 14, 30, 50, 100];
    async function celebrateStreak() {
        const n = streakDays();
        if (!STREAK_MARKS.includes(n)) return;
        const key = `${n}:${dayKey()}`;
        if ((await store.get('streakShown')) === key) return;
        store.set('streakShown', key);
        appToast(`연속 ${n}일째 연습했어요! 오늘도 목 상태를 보며 무리하지 않게 해요.`);
    }
    function markPracticed(id) {
        tutDone('routine');
        store.set('lastRoutine', id);
        renderResume(id);
        const k = dayKey();
        const today = practiceLog[k] || (practiceLog[k] = []);
        if (today.includes(id)) return;
        today.push(id);
        saveLog();
        renderPractice();
        celebrateStreak();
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
        renderTodaySummary();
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
        const head = document.querySelector('#routine-section .vf-sec-head');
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
        let box = document.querySelector('.vf-resume:not(.vf-riff-resume)');   // 리프 쪽 버튼과 섞이지 않게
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
    const ROUTINE_NAMES = { wu: '워밍업 1', wu2: '워밍업 2', hv: '무거운 목소리', lv: '가벼운 목소리', cooldown: '쿨다운' };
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
        // 내 음역·연습 시간은 뺌 (케이 요청). 대신 목 컨디션 지수(오늘 화면과 같은 계산: 최근 7일 평균)와 2주 추이
        const ci = condIndex();
        sec.innerHTML = `
            <div class="vf-hist-nums">
                <div><small>최근 7일 중</small><b>${week}<i>일</i></b><span>연습한 날</span></div>
                <div><small>연속</small><b>${streak}<i>일</i></b><span>${streak ? '이어서 연습 중' : '오늘부터 시작'}</span></div>
                <div class="vf-ci${ci ? ' vf-ci-' + ci.level : ''}"><small>목 컨디션 지수</small><b>${ci ? ci.score + '<i>점</i>' : '–'}</b><span>${ci ? `최근 7일 ${ci.days}일 평균` : '목 상태를 고르면 계산'}</span></div>
            </div>
            <div class="vf-ci-trend" role="img" aria-label="최근 2주 목 컨디션">
                <div class="vf-ci-trend-head"><b>목 컨디션 2주</b><small>좋음 100 · 보통 60 · 피곤함 20점</small></div>
                <div class="vf-ci-bars">${days.map(d => { const c = condLog[dayKey(d)], v = COND_SCORE[c]; return `<div class="vf-ci-col${dayKey(d) === dayKey() ? ' today' : ''}"><span class="vf-ci-track"><span class="vf-ci-bar"${v != null ? ` data-c="${c}" style="height:${v}%"` : ''}></span></span><small>${d.getDate()}</small></div>`; }).join('')}</div>
            </div>
            <div class="vf-sec-head"><span class="vf-kicker">${ICON.wave}<span>LAST 14 DAYS</span></span><h2 class="vf-sec-title">최근 2주</h2></div>
            <div class="vf-cal" role="img" aria-label="최근 2주 연습한 날">
                ${days.map(d => { const c = condLog[dayKey(d)]; return `<div class="vf-cal-day${dayKey(d) === dayKey() ? ' today' : ''}" data-n="${Math.min(cnt(d), 5)}"><small>${WEEKDAY[d.getDay()]}</small><b>${d.getDate()}</b>${c && CONDITIONS[c] ? `<i class="vf-cal-cond" data-c="${c}" title="목 상태 ${CONDITIONS[c].label}"></i>` : ''}</div>`; }).join('')}
            </div>
            <p class="vf-rec-note">칸이 진할수록 그날 한 루틴이 많아요. 날짜 아래 점은 그날 고른 목 상태예요 (초록 좋음 · 파랑 보통 · 주황 피곤함).</p>
            ${tired >= 3 ? `<p class="vf-hist-warn">최근 7일 중 ${tired}일을 '피곤함'으로 골랐어요. 쉬는 날을 넣고, 쉰 목소리가 2주 넘게 이어지면 진료를 받아 보세요.</p>` : ''}
            <div class="vf-rows vf-hist-list">
                ${recent.length ? recent.map(d => `<div class="vf-hist-row"><span class="vf-hist-date">${d.getMonth() + 1}.${d.getDate()} ${WEEKDAY[d.getDay()]}</span><span>${(practiceLog[dayKey(d)] || []).map(id => ROUTINE_NAMES[id] || id).join(' · ') || (minutesOf(d) ? '발성·리프 연습' : '연습 안 함')}${condTag(d)}</span></div>`).join('')
                    : '<p class="vf-p" style="padding:16px 2px">아직 기록이 없어요. 루틴을 재생하면 여기에 쌓여요.</p>'}
            </div>
            <button type="button" class="btn btn-purple vf-hist-copy">코치에게 보낼 기록 복사</button>
            <p class="vf-rec-note">최근 2주 연습한 날, 시간, 목 상태, 음역, 레슨 과제를 글로 복사해요. 카카오톡 등에 붙여 넣어 보내면 돼요.</p>
            <button type="button" class="vf-text-btn vf-hist-clear">연습 기록 지우기</button>`;
        sec.querySelector('.vf-hist-copy').addEventListener('click', async () => {
            tap();
            const txt = historyText();
            let done = false;
            try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(txt); done = true; } } catch (e) {}
            if (!done) {
                const ta = document.createElement('textarea'); ta.value = txt; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
                document.body.appendChild(ta); ta.select(); try { done = document.execCommand('copy'); } catch (e) {} ta.remove();
            }
            appToast(done ? '복사했어요. 코치에게 보내는 대화창에 붙여 넣으세요.' : '복사하지 못했어요. 화면을 길게 눌러 직접 복사해 주세요.');
        });
        sec.querySelector('.vf-hist-clear').addEventListener('click', () => {
            if (!confirm('연습 기록을 모두 지울까요? 음역 기록은 그대로 남아요.')) return;
            practiceLog = {}; saveLog(); practiceTime = {}; store.set('practiceTime', '{}'); condLog = {}; store.set('condLog', '{}'); renderPractice(); renderHistory();
        });
    }

    // 50차: 코치에게 보낼 최근 2주 기록을 글로
    function historyText() {
        const lines = ['[보컬핏 연습 기록 · 최근 2주]'];
        for (let i = 13; i >= 0; i--) {
            const d = new Date(); d.setDate(d.getDate() - i);
            const k = dayKey(d), ids = practiceLog[k] || [], m = minutesOf(d), c = condLog[k];
            if (!ids.length && !m && !c) continue;
            const parts = [];
            if (ids.length) parts.push(ids.map(id => ROUTINE_NAMES[id] || id).join(', '));
            else if (m) parts.push('발성·리프 연습');
            if (c && CONDITIONS[c]) parts.push(`목 상태 ${CONDITIONS[c].label}`);
            lines.push(`${d.getMonth() + 1}/${d.getDate()}(${WEEKDAY[d.getDay()]}) ${parts.join(' · ')}`);
        }
        if (lines.length === 1) lines.push('기록 없음');
        { const ci = condIndex(); if (ci) lines.push(`목 컨디션 지수: ${ci.score}점 (최근 7일 중 ${ci.days}일 평균)`); }
        if (myType) lines.push(`셀프 평가에서 고른 타입: ${myType.n}`);
        if (lessonMemo && lessonMemo.t) lines.push(`레슨 과제: ${lessonMemo.t.replace(/\n+/g, ' / ')}`);
        if (abNotes && abNotes.length) lines.push(`최근 찾은 방법: ${abNotes.slice(0, 3).map(n => (n.v ? n.v + ' - ' : '') + n.t).join(' / ')}`);
        return lines.join('\n');
    }

    // 43차: 최근 4주 주별 연습 시간 (월~일 묶음, 이번 주가 맨 오른쪽)
    function weeksChart() {
        const now = new Date(), mon = new Date(now);
        mon.setDate(now.getDate() - ((now.getDay() + 6) % 7));
        const weeks = [3, 2, 1, 0].map(back => {
            const start = new Date(mon); start.setDate(mon.getDate() - back * 7);
            let min = 0, days = 0;
            for (let i = 0; i < 7; i++) { const d = new Date(start); d.setDate(start.getDate() + i); const m = minutesOf(d); min += m; if (m || (practiceLog[dayKey(d)] || []).length) days++; }
            return { start, min, days, cur: back === 0 };
        });
        const max = Math.max(10, ...weeks.map(w => w.min));
        return `<div class="vf-weeks">
            <div class="vf-weeks-h"><b>최근 4주 연습 시간</b><small>재생한 시간만 세요</small></div>
            <div class="vf-weeks-bars">${weeks.map(w => `<div class="vf-weeks-col${w.cur ? ' cur' : ''}">
                <span class="vf-weeks-v">${w.min}분</span>
                <i style="height:${Math.max(4, Math.round(w.min / max * 100))}%"></i>
                <small>${w.cur ? '이번 주' : `${w.start.getMonth() + 1}.${w.start.getDate()}~`}</small>
                <em>${w.days}일</em></div>`).join('')}</div>
        </div>`;
    }

    // ───────────────────────── 오늘 목 상태에 맞춘 추천 ─────────────────────────
    // 고른 상태에 따라 루틴 줄에 '추천'을 표시하고 나머지는 흐리게 (누르는 건 모두 그대로 가능).
    const CONDITIONS = {
        good:  { label: '좋음',   rec: ['wu', 'wu2', 'hv', 'lv', 'cooldown'], note: '워밍업 두 가지로 몸을 풀고, 목적에 맞게 무거운 목소리나 가벼운 목소리를 한 뒤 쿨다운으로 마무리해요.' },
        okay:  { label: '보통',   rec: ['wu', 'wu2', 'cooldown'],             note: '워밍업 1, 2로 천천히 풀고 쿨다운으로 마무리해요. 소리가 편하면 하나를 더 해도 좋아요.' },
        tired: { label: '피곤함', rec: ['wu', 'cooldown'],                    note: '워밍업 1을 가볍게 하고 쿨다운으로 쉬어 가요. 아프거나 쉰 목소리가 계속되면 연습을 쉬세요.' },
    };
    let condition = null;
    let condOpen = false;   // 목 상태를 고른 뒤에도 펼쳐 둘지 ('바꾸기'를 누르면 true)
    let condLog = {};
    function renderCondition() {
        renderCondMini();
        renderTodaySummary();
        const box = document.querySelector('.vf-cond');
        if (!box) return;
        box.querySelectorAll('[data-cond]').forEach(b => { const on = b.dataset.cond === condition; b.classList.toggle('active', on); b.setAttribute('aria-checked', on); });
        const c = CONDITIONS[condition];
        box.classList.toggle('is-folded', !!c && !condOpen);
        box.dataset.c = condition || '';
        box.querySelector('.vf-cond-fold-v').textContent = c ? c.label : '';
        box.querySelector('.vf-cond-note').textContent = c ? c.note : '오늘 목 상태를 고르면 매일 캘린더에 체크해둬요.';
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
        const slot = document.querySelector('#today-section .vf-cond-slot');
        if (!list || !slot) return;
        try { const saved = JSON.parse(await store.get('condition') || 'null'); if (saved && saved.day === dayKey()) condition = saved.c; } catch (e) {}
        try { condLog = JSON.parse(await store.get('condLog') || '{}') || {}; } catch (e) { condLog = {}; }
        if (!tut.cond && Object.keys(condLog).length) tutDone('cond');
        const box = el(`<div class="vf-cond">
            <div class="vf-cond-q">오늘 목 상태는 어때요?</div>
            <div class="vf-cond-btns" role="radiogroup">
                ${Object.entries(CONDITIONS).map(([k, v]) => `<button type="button" class="vf-chip" role="radio" data-cond="${k}">${v.label}</button>`).join('')}
            </div>
            <p class="vf-cond-note"></p>
            <div class="vf-cond-fold"><span>오늘 목 상태 <b class="vf-cond-fold-v"></b></span><button type="button" class="vf-text-btn vf-cond-open">바꾸기</button></div>
        </div>`);
        slot.appendChild(box);
        // 고르고 나면 접어서 한 줄로 (케이 요청). '바꾸기'를 누르면 다시 펼침
        box.querySelector('.vf-cond-open').addEventListener('click', () => { tap(); condOpen = true; renderCondition(); });
        list.before(el(`<div class="vf-cond-mini"><span class="vf-cond-mini-txt"></span><button type="button" class="vf-text-btn vf-cond-mini-go"></button></div>`));
        document.querySelector('.vf-cond-mini-go').addEventListener('click', () => { tap(); condOpen = true; renderCondition(); switchTab('today'); flash(document.querySelector('.vf-cond')); });
        box.querySelectorAll('[data-cond]').forEach(b => b.addEventListener('click', () => {
            tap();
            condition = condition === b.dataset.cond ? null : b.dataset.cond;
            store.set('condition', JSON.stringify({ day: dayKey(), c: condition }));
            if (condition) condLog[dayKey()] = condition; else delete condLog[dayKey()];
            store.set('condLog', JSON.stringify(condLog));
            if (condition) tutDone('cond');
            condOpen = !condition;
            renderCondition();
        }));
        renderCondition();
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

    // 루틴 소개 카드('보컬 루틴')는 앱에서 뺀다 (케이 님 요청)
    function routineHero() {
        document.querySelectorAll('#routine-section > .card:not(.routine-bpm-card):not(.accordion-item)').forEach(card => {
            const label = card.querySelector('.card-label');
            if (label && /보컬 루틴/.test(label.textContent)) card.remove();
        });
    }

    // ───────────────────────── 루틴 설정 한 줄로 ─────────────────────────
    // 루틴마다 [목소리] [키] [빠르기] [피아노 소리] 작은 버튼만 보이고, 누르면 아래로 펼쳐서 바꾼다.
    // 웹앱의 버튼·함수(wuSetVoice, wuToggleRange, setRoutineBpm, setPianoVolume)를 그대로 옮겨 쓰고 동작은 바꾸지 않는다.
    // 루틴 설명과 항목 설명은 기본으로 숨기고 '설명' 버튼으로 연다.
    const SPEED_NAMES = { 70: '느리게', 90: '보통', 110: '빠르게' };
    const VOL_NAMES = { 14: '작게', 20: '보통', 26: '크게' };
    const rsetSyncers = [];
    function routineSettings() {
        const sec = document.getElementById('routine-section');
        if (!sec) return;
        const hasPlay = typeof window.setRoutineBpm === 'function' && typeof window.setPianoVolume === 'function';
        const bpmNow = () => parseInt(document.getElementById('routine-bpm-slider')?.value || '90', 10);
        const volNow = () => parseInt(document.getElementById('piano-vol-slider')?.value || '20', 10);
        const descBtn = body => {
            const b = el(`<button type="button" class="vf-rset-info" aria-expanded="false">설명</button>`);
            b.addEventListener('click', () => {
                tap();
                const on = !body.classList.contains('vf-desc-on');
                body.classList.toggle('vf-desc-on', on);
                b.setAttribute('aria-expanded', on);
                b.textContent = on ? '설명 닫기' : '설명';
            });
            return b;
        };
        let done = 0;
        ['wu', 'wu2', 'hv', 'lv'].forEach(id => {
            const body = document.getElementById(id + '-body');
            const voice = document.getElementById(id + '-voice-toggle');
            const hint = document.getElementById(id + '-range-hint');
            const low = document.getElementById(id + '-low-toggle');
            const picker = document.getElementById(id + '-range-picker');
            const disp = document.getElementById(id + '-range-display');
            if (!body || !voice || !hint || !low || !picker) return;
            const lowRow = low.parentElement;
            const note = lowRow.nextElementSibling && lowRow.nextElementSibling.classList.contains('range-hint') ? lowRow.nextElementSibling : null;
            const desc = body.querySelector(':scope > .accordion-desc');
            const chips = (key, opts) => opts.map(([t, v]) => `<button type="button" class="vf-chip" data-${key}="${v}">${t}</button>`).join('');
            const box = el(`<div class="vf-rset">
                <div class="vf-rset-row">
                    <button type="button" class="vf-rset-btn" data-p="voice" aria-expanded="false"><span>목소리</span><b></b></button>
                    <button type="button" class="vf-rset-btn" data-p="key" aria-expanded="false"><span>키</span><b></b></button>
                    ${hasPlay ? `<button type="button" class="vf-rset-btn" data-p="bpm" aria-expanded="false"><span>빠르기</span><b></b></button>
                    <button type="button" class="vf-rset-btn" data-p="vol" aria-expanded="false"><span>피아노 소리</span><b></b></button>` : ''}
                </div>
                <div class="vf-rset-panel" data-p="voice"></div>
                <div class="vf-rset-panel" data-p="key"><button type="button" class="vf-text-btn vf-rset-close">닫기</button></div>
                ${hasPlay ? `<div class="vf-rset-panel" data-p="bpm">
                    <div class="vf-ps-chips">${chips('bpm', SPEEDS)}</div>
                    <div class="vf-rset-fine"><input type="range" min="50" max="120" step="5" aria-label="빠르기"><span></span></div>
                    <p class="vf-rset-note">모든 루틴에 같이 적용돼요.</p>
                </div>
                <div class="vf-rset-panel" data-p="vol">
                    <div class="vf-ps-chips">${chips('vol', VOLUMES)}</div>
                    <div class="vf-rset-fine"><input type="range" min="0" max="30" step="1" aria-label="피아노 소리"><span></span></div>
                    <p class="vf-rset-note">모든 루틴에 같이 적용돼요.</p>
                </div>` : ''}
            </div>`);
            const head = el('<div class="vf-rset-top"></div>');
            head.appendChild(descBtn(body));
            (desc || voice).before(head);
            if (desc) head.after(desc);
            (desc || head).after(box);
            const panel = p => box.querySelector(`.vf-rset-panel[data-p="${p}"]`);
            panel('voice').appendChild(voice);
            const keyPanel = panel('key');
            const close = keyPanel.querySelector('.vf-rset-close');
            [hint, lowRow, note, disp, picker].forEach(n => { if (n) close.before(n); });
            const btns = [...box.querySelectorAll('.vf-rset-btn')];
            const setOpen = p => {
                btns.forEach(b => { const on = b.dataset.p === p; b.classList.toggle('open', on); b.setAttribute('aria-expanded', on); });
                box.querySelectorAll('.vf-rset-panel').forEach(x => x.classList.toggle('open', x.dataset.p === p));
            };
            btns.forEach(b => b.addEventListener('click', () => { tap(); setOpen(b.classList.contains('open') ? null : b.dataset.p); }));
            close.addEventListener('click', () => { tap(); setOpen(null); });
            // 성별을 고르면 웹앱이 먼저 바꾸고, 그다음 접는다
            voice.addEventListener('click', e => { if (e.target.closest('.vtoggle')) setTimeout(() => setOpen(null), 0); });
            const label = p => box.querySelector(`.vf-rset-btn[data-p="${p}"] b`);
            const sync = () => {
                const v = voice.querySelector('.vtoggle.active');
                label('voice').textContent = v ? v.textContent.replace(/[^가-힣A-Za-z]/g, ' ').trim().split(/\s+/)[0] : '';
                const t = hint.textContent || '';
                const m = t.split(/:\s*/)[1];
                const range = m ? m.split('/')[0].replace(/\s+/g, '') : '';
                label('key').textContent = (/커스텀/.test(t) ? '직접 ' : '') + range;
                if (!hasPlay) return;
                const bpm = bpmNow(), vol = volNow();
                label('bpm').textContent = SPEED_NAMES[bpm] || `${bpm}`;
                label('vol').textContent = VOL_NAMES[vol] || `${vol}`;
                panel('bpm').querySelectorAll('.vf-chip').forEach(c => c.classList.toggle('active', +c.dataset.bpm === bpm));
                panel('vol').querySelectorAll('.vf-chip').forEach(c => c.classList.toggle('active', +c.dataset.vol === vol));
                const fb = panel('bpm').querySelector('input'), fv = panel('vol').querySelector('input');
                if (document.activeElement !== fb) fb.value = bpm;
                if (document.activeElement !== fv) fv.value = vol;
                fb.nextElementSibling.textContent = `${bpm} BPM`;
                fv.nextElementSibling.textContent = `${vol} dB`;
            };
            rsetSyncers.push(sync);
            const syncAll = () => rsetSyncers.forEach(f => f());
            if (hasPlay) {
                panel('bpm').querySelectorAll('.vf-chip').forEach(c => c.addEventListener('click', () => { tap(); window.setRoutineBpm(+c.dataset.bpm); syncAll(); }));
                panel('vol').querySelectorAll('.vf-chip').forEach(c => c.addEventListener('click', () => { tap(); window.setPianoVolume(+c.dataset.vol); syncAll(); }));
                panel('bpm').querySelector('input').addEventListener('input', e => { window.setRoutineBpm(+e.target.value); syncAll(); });
                panel('vol').querySelector('input').addEventListener('input', e => { window.setPianoVolume(+e.target.value); syncAll(); });
            }
            new MutationObserver(sync).observe(voice, { subtree: true, attributes: true, attributeFilter: ['class'] });
            new MutationObserver(sync).observe(hint, { childList: true, characterData: true, subtree: true });
            sync();
            done++;
        });
        // 쿨다운처럼 설정이 없는 루틴도 항목 설명은 '설명' 버튼으로
        const cool = document.getElementById('cooldown-body');
        if (cool && cool.querySelector('.step-desc')) {
            const head = el('<div class="vf-rset-top"></div>');
            head.appendChild(descBtn(cool));
            cool.prepend(head);
        }
        if (!done) return;
        sec.classList.add('vf-rcompact');
        ['routine-bpm-display', 'piano-vol-display'].forEach(id => {
            const d = document.getElementById(id);
            if (d) new MutationObserver(() => rsetSyncers.forEach(f => f())).observe(d, { childList: true, characterData: true, subtree: true });
        });
    }

    // 발성 연습 '시작 음 선택': 평소엔 [시작 음 C3 ▾] 버튼만, 누르면 칸이 펼쳐지고 고르면 다시 접힘
    function keyFold() {
        const grid = document.getElementById('key-grid');
        if (!grid || grid.closest('.vf-rset-panel')) return;
        const btn = el(`<button type="button" class="vf-rset-btn vf-key-fold" data-p="key" aria-expanded="false"><span>시작 음</span><b></b></button>`);
        const panel = el('<div class="vf-rset-panel vf-key-panel"></div>');
        grid.before(btn);
        btn.after(panel);
        panel.appendChild(grid);
        const setOpen = on => { btn.classList.toggle('open', on); btn.setAttribute('aria-expanded', on); panel.classList.toggle('open', on); };
        btn.addEventListener('click', () => { tap(); setOpen(!btn.classList.contains('open')); });
        grid.addEventListener('click', e => { if (e.target.closest('.key-cell')) setTimeout(() => setOpen(false), 0); });
        const sync = () => {
            const c = grid.querySelector('.key-cell.active') || grid.querySelector('.key-cell');
            const d = c && c.querySelector('div');
            btn.querySelector('b').textContent = d ? d.textContent.trim() : '';
        };
        new MutationObserver(sync).observe(grid, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
        sync();
    }

    // 발성 연습 '스케일 선택'도 [스케일 1.5 Octave ▾] 버튼 하나로. 안내 문구는 펼쳤을 때 보이게
    function scaleFold() {
        const sel = document.querySelector('#exercise-section .scale-selector');
        if (!sel || sel.closest('.vf-rset-panel')) return;
        const btn = el(`<button type="button" class="vf-rset-btn vf-key-fold vf-scale-fold" data-p="scale" aria-expanded="false"><span>스케일</span><b></b></button>`);
        const panel = el('<div class="vf-rset-panel vf-key-panel vf-scale-panel"></div>');
        sel.before(btn);
        btn.after(panel);
        const note = sel.closest('.card').querySelector('.vf-label-note');
        if (note) { note.classList.add('vf-label-note-in'); panel.appendChild(note); }
        panel.appendChild(sel);
        const setOpen = on => { btn.classList.toggle('open', on); btn.setAttribute('aria-expanded', on); panel.classList.toggle('open', on); };
        btn.addEventListener('click', () => { tap(); setOpen(!btn.classList.contains('open')); });
        sel.addEventListener('click', e => { if (e.target.closest('.scale-box')) setTimeout(() => setOpen(false), 0); });
        const sync = () => {
            const c = sel.querySelector('.scale-box.active .sb-name');
            btn.querySelector('b').textContent = c ? c.textContent.trim() : '';
        };
        new MutationObserver(sync).observe(sel, { subtree: true, attributes: true, attributeFilter: ['class'] });
        sync();
    }

    // 발성 연습 피아노 그림: 지금 키의 스케일 음은 점으로, 재생 중인 음은 건반에 불이 들어옴 (약 2옥타브)
    function exerciseKeyboard() {
        const playCard = document.getElementById('play-card');
        const noteEl = document.getElementById('play-note');
        if (!playCard || !noteEl || document.getElementById('vf-exkb')) return;
        const gv = expr => { try { return Function('return ' + expr)(); } catch (e) { return undefined; } };
        const BLACKS = new Set([1, 3, 6, 8, 10]);
        const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
        const isB = m => BLACKS.has(((m % 12) + 12) % 12);
        const card = el(`<div class="card vf-exkb" id="vf-exkb"><div class="vf-exkb-keys" aria-hidden="true"></div></div>`);
        playCard.before(card);
        const box = card.querySelector('.vf-exkb-keys');
        let lo = 0, hi = -1, lit = null, sig = '';
        const scaleMidis = () => {
            const sc = gv('curScale()'), keys = gv('getKeys()');
            const idx = gv('isPlaying') ? gv('curKeyIdx') : gv('keyIdx');
            if (!sc || !keys || !keys.length) return [];
            const k = keys[Math.min(idx || 0, keys.length - 1)];
            return k ? sc.notes.map(n => k.midi + n) : [];
        };
        function draw(around) {
            const ms = scaleMidis();
            let a = ms.length ? Math.min(...ms) : 48, b = ms.length ? Math.max(...ms) : 72;
            if (around != null && (around < a || around > b)) { a = Math.min(a, around); b = Math.max(b, around); }
            let start = a - (((a % 12) + 12) % 12);         // 그 옥타브의 C부터
            let end = Math.max(b, start + 23);              // 최소 2옥타브
            while (isB(end + 1) || ((end + 1) % 12 !== 0 && (end - start) < 23)) end++;
            if (isB(end)) end++;
            lo = start; hi = end;
            const whites = [];
            for (let m = lo; m <= hi; m++) if (!isB(m)) whites.push(m);
            const w = 100 / whites.length;
            const set = new Set(ms);
            let html = '';
            whites.forEach((m, i) => {
                html += `<div class="vf-exkb-w${set.has(m) ? ' in' : ''}" data-m="${m}" style="left:${i * w}%;width:${w}%">${m % 12 === 0 ? `<span>${NAMES[0]}${Math.floor(m / 12) - 1}</span>` : ''}</div>`;
            });
            for (let m = lo; m <= hi; m++) if (isB(m)) {
                const i = whites.indexOf(m - 1);
                if (i < 0) continue;
                html += `<div class="vf-exkb-b${set.has(m) ? ' in' : ''}" data-m="${m}" style="left:${(i + 1) * w - w * 0.3}%;width:${w * 0.6}%"></div>`;
            }
            box.innerHTML = html;
            lit = null;
            sig = ms.join(',');
        }
        function light(m) {
            if (m == null || m < lo || m > hi) draw(m);
            box.querySelectorAll('.on').forEach(k => k.classList.remove('on'));
            const k = m != null ? box.querySelector(`[data-m="${m}"]`) : null;
            if (k) k.classList.add('on');
            lit = m;
        }
        const parse = t => {
            const x = /^([A-G]#?)(-?\d)$/.exec((t || '').trim());
            return x ? NAMES.indexOf(x[1]) + (+x[2] + 1) * 12 : null;
        };
        new MutationObserver(() => {
            const m = parse(noteEl.textContent);
            if (m == null) { box.querySelectorAll('.on').forEach(k => k.classList.remove('on')); return; }
            if (scaleMidis().join(',') !== sig) draw(m);
            light(m);
        }).observe(noteEl, { childList: true, characterData: true, subtree: true });
        // 키·스케일을 바꾸면 스케일 점도 다시
        const refresh = () => setTimeout(() => { if (!gv('isPlaying') && scaleMidis().join(',') !== sig) draw(); }, 0);
        ['key-grid', 'exercise-section'].forEach(id => document.getElementById(id)?.addEventListener('click', refresh));
        draw();
    }

    // 발성 연습 '스케일 선택' 옆 안내
    function scaleNote() {
        const label = [...document.querySelectorAll('#exercise-section .card-label')].find(l => l.textContent.trim() === '스케일 선택');
        if (!label || label.querySelector('.vf-label-note')) return;
        label.appendChild(el('<span class="vf-label-note">(기본적인 설명일 뿐, 목적에 따라 다르게 사용될 수도 있습니다.)</span>'));
    }

    // 스튜디오 첫 카드: 홈페이지 첫 화면처럼 왼쪽 정렬 큰 제목 + 파형 라벨
    // ───────────────────────── 리프 난이도 고르기 ─────────────────────────
    const RIFF_LEVELS = [['all', '전체'], ['1', '입문'], ['2', '초급'], ['3', '중급'], ['4', '상급'], ['fav', '★']];   // 즐겨찾기는 별만, 맨 끝 (케이 요청)
    let riffFavs = []; // 51차: 리프 즐겨찾기 (기기 저장)
    const riffIdOf = c => { const m = (c.getAttribute('onclick') || '').match(/riffSelectRiff\((\d+)\)/); return m ? +m[1] : null; };
    function decorateRiffStars(box) {
        box.querySelectorAll('.riff-card').forEach(c => {
            const id = riffIdOf(c);
            if (id == null) return;
            let st = c.querySelector('.vf-riff-star');
            if (!st) {
                st = el(`<button type="button" class="vf-riff-star" aria-label="즐겨찾기"></button>`);
                st.addEventListener('click', e => {
                    e.stopPropagation(); tap();
                    const i = riffFavs.indexOf(id);
                    if (i >= 0) riffFavs.splice(i, 1); else riffFavs.push(id);
                    store.set('riffFavs', JSON.stringify(riffFavs));
                    applyRiffFilter();
                });
                c.querySelector('.riff-go-btn')?.before(st);
            }
            const on = riffFavs.includes(id);
            st.textContent = on ? '★' : '☆';
            st.classList.toggle('on', on);
            st.setAttribute('aria-pressed', on);
            st.setAttribute('aria-label', on ? '즐겨찾기에서 빼기' : '즐겨찾기에 넣기');
        });
    }
    let riffLevel = '1'; // 처음엔 입문만 펼쳐 둔다 (고른 값이 있으면 그 값)
    function applyRiffFilter() {
        const box = document.getElementById('riff-cards-container');
        if (!box) return;
        let shown = 0;
        decorateRiffStars(box);
        box.querySelectorAll('.riff-card').forEach(c => {
            const m = (c.querySelector('.riff-level-badge') || {}).className || '';
            const lv = (m.match(/riff-level-(\d)/) || [])[1];
            const on = riffLevel === 'all' || lv === riffLevel || (riffLevel === 'fav' && riffFavs.includes(riffIdOf(c)));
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
        let empty = document.querySelector('.vf-riff-empty');
        if (riffLevel === 'fav' && !shown) {
            if (!empty) { empty = el('<p class="vf-riff-empty">아직 즐겨찾기한 리프가 없어요. 리프 카드의 ☆를 누르면 여기에 모여요.</p>'); box.before(empty); }
        } else if (empty) empty.remove();
    }
    async function setupRiffFilter() {
        const box = document.getElementById('riff-cards-container');
        if (!box || document.querySelector('.vf-riff-lv')) return;
        const bar = el(`<div class="vf-riff-bar"><div class="vf-riff-head"><span>난이도</span><span class="vf-riff-count"></span></div>
            <div class="vf-riff-lv" role="group" aria-label="리프 난이도">${RIFF_LEVELS.map(([k, t]) =>
                `<button type="button" data-lv="${k}"${k === 'fav' ? ' class="vf-riff-fav" aria-label="즐겨찾기"' : ''}>${t}</button>`).join('')}</div></div>`);
        box.parentNode.insertBefore(bar, box);
        bar.addEventListener('click', e => {
            const b = e.target.closest('button[data-lv]');
            if (!b) return;
            tap();
            riffLevel = b.dataset.lv;
            store.set('riffLevel', riffLevel);
            applyRiffFilter();
        });
        try { riffFavs = JSON.parse(await store.get('riffFavs') || '[]') || []; } catch (e) { riffFavs = []; }
        const saved = await store.get('riffLevel');
        if (saved && RIFF_LEVELS.some(([k]) => k === saved)) riffLevel = saved;
        if (typeof window.riffRenderList === 'function' && !window.riffRenderList.vfWrapped) {
            const orig = window.riffRenderList;
            window.riffRenderList = function () { const r = orig.apply(this, arguments); applyRiffFilter(); return r; };
            window.riffRenderList.vfWrapped = true;
        }
        applyRiffFilter();
        // 리프 '이어서 하기'는 뺌 (케이 요청)
    }
    // 59차: 지난번에 연습한 리프를 목록 위에 '이어서 하기'로
    async function setupRiffResume(bar) {
        const list = (() => { try { return Function('return RIFFS')(); } catch (e) { return null; } })();
        if (!list || typeof window.riffSelectRiff !== 'function') return;
        const btn = el(`<button type="button" class="vf-resume vf-riff-resume" hidden><span class="vf-resume-k">이어서 하기</span><b></b><span class="vf-resume-go">${ICON.chevron}</span></button>`);
        bar.before(btn);
        const show = id => {
            const r = list.find(x => x.id === id);
            btn.hidden = !r;
            if (r) { btn.dataset.id = id; btn.querySelector('b').textContent = r.nameKo; }
        };
        btn.addEventListener('click', () => { tap(); window.riffSelectRiff(+btn.dataset.id); });
        const orig = window.riffSelectRiff;
        if (!orig.vfResume) {
            window.riffSelectRiff = function (id) { const r = orig.apply(this, arguments); store.set('lastRiff', String(id)); show(+id); return r; };
            window.riffSelectRiff.vfResume = true;
        }
        const last = parseInt(await store.get('lastRiff') || '', 10);
        if (!isNaN(last)) show(last);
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
            const top = t.getBoundingClientRect().top + window.scrollY - ((document.querySelector('.vf-appbar') || {}).offsetHeight || 0) - 12;
            window.scrollTo({ top, behavior: 'smooth' });
        });
        setupMyType(sec, cards, idx);
        sec.querySelectorAll('.yt-slot').forEach(y => {
            if (!y.querySelector('a') && /준비 중/.test(y.textContent)) {
                y.classList.add('vf-yt-soon');
                y.innerHTML = '<span>관련 영상은 준비 중이에요</span>';
            }
        });
    }

    // 57차: 셀프 평가에서 고른 '가까운 타입'을 기억해 위쪽과 코치용 기록에 보여 준다 (진단이 아니라 스스로 고른 것)
    let myType = null;
    function setupMyType(sec, cards, idx) {
        const line = el(`<p class="vf-mytype" hidden></p>`);
        idx.querySelector('.vf-vt-q').after(line);
        cards.forEach(c => {
            const name = (c.querySelector('.vt-ko') || {}).textContent || '';
            const b = el(`<button type="button" class="btn btn-ghost vf-mytype-btn"></button>`);
            b.addEventListener('click', () => {
                tap();
                myType = myType && myType.n === name ? null : { n: name, d: dayKey() };
                store.set('myType', JSON.stringify(myType));
                render();
            });
            c.appendChild(b);
        });
        const render = () => {
            line.hidden = !myType;
            if (myType) line.textContent = `내가 고른 타입: ${myType.n} (${+myType.d.slice(5, 7)}월 ${+myType.d.slice(8, 10)}일)`;
            cards.forEach(c => {
                const name = (c.querySelector('.vt-ko') || {}).textContent || '';
                const on = !!myType && myType.n === name;
                const b = c.querySelector('.vf-mytype-btn');
                b.textContent = on ? '✓ 내 소리와 가까운 타입으로 골랐어요' : '내 소리와 가장 가까워요';
                b.classList.toggle('on', on);
                c.classList.toggle('vf-mytype-on', on);
            });
        };
        store.get('myType').then(v => { try { myType = JSON.parse(v || 'null'); } catch (e) { myType = null; } render(); });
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

    function studioHero() {
        const logo = document.querySelector('#studio-section .studio-hero .sh-logo');
        if (!logo) return;
        logo.classList.add('vf-kicker');
        logo.innerHTML = `${ICON.wave}<span>${logo.textContent.trim()}</span>`;
        logo.closest('.card').classList.add('vf-studio-hero');
    }




    // ───────────────────────── 36차: 용어 풀이 ─────────────────────────
    // 앱에 나오는 말 중 초보가 막히는 것만 쉬운 말로. 의료 용어는 쓰지 않는다.
    const GLOSSARY = [
        ['연습 흐름', [
            ['워밍업', '본격적으로 부르기 전에 목과 호흡을 가볍게 푸는 연습이에요.'],
            ['쿨다운', '연습을 마친 뒤 작고 편한 소리로 목을 정리하는 연습이에요. 연습 끝에 3~5분 꼭 넣어 주세요.'],
            ['립트릴 (Lip Trill)', "입술을 가볍게 다물고 숨을 내보내 '부르르' 떨며 소리 내는 연습이에요. 목에 힘을 빼고 숨과 소리를 고르게 잇는 데 좋아요."],
            ['무거운 목소리', '말할 때처럼 단단하고 꽉 찬 쪽의 소리를 연습하는 루틴이에요.'],
            ['가벼운 목소리', '힘을 빼고 가볍게 띄우는 쪽의 소리를 연습하는 루틴이에요.'],
        ]],
        ['음과 음정', [
            ['스케일', '도레미처럼 정해진 순서로 음을 오르내리는 연습 모양이에요.'],
            ['아르페지오 (Arpeggio)', '도·미·솔·도처럼 음을 하나씩 건너뛰며 부르는 모양이에요.'],
            ['옥타브', '같은 이름의 음 사이 거리예요. 낮은 도에서 높은 도까지가 1옥타브예요.'],
            ['반음', '피아노에서 바로 옆 건반(검은 건반 포함)까지의 거리예요.'],
            ['음역', '내가 편하게 낼 수 있는 가장 낮은 음부터 가장 높은 음까지의 범위예요.'],
            ['센트 (cent)', '음이 얼마나 정확한지 나타내는 단위예요. 반음 하나를 100으로 나눠요. 0에 가까울수록 정확해요.'],
            ['C4, A4 같은 이름', '음 이름(C=도, D=레 …)과 높이 번호예요. 피아노 가운데 도가 C4예요.'],
        ]],
        ['소리', [
            ['성구 전환', '낮은 소리에서 높은 소리로 갈 때 목소리 느낌이 바뀌는 구간이에요. 이 구간을 부드럽게 넘기는 연습을 해요.'],
            ['믹스', '단단한 소리와 가벼운 소리의 느낌을 섞어 쓰는 소리예요.'],
            ['비브라토', '길게 낸 음이 일정하게 살짝 흔들리는 거예요. 음정 체크에서 표시가 조금 흔들려도 괜찮아요.'],
            ['리프 (Riff)', '노래 중간에 여러 음을 빠르게 이어 꾸미는 짧은 선율이에요. R&B·가스펠에서 많이 써요.'],
        ]],
        ['화면', [
            ['음정 체크', '지금 내는 음의 이름과 정확도를 보여 줘요. 초록 칸 안이면 정확해요.'],
            ['녹음 비교', '연습 전과 후에 같은 소절을 녹음해 달라진 소리를 들어 보는 곳이에요.'],
        ]],
    ];
    function buildGlossary() {
        const s = el(`<section id="glossary-section" class="section">
            <p class="vf-gl-lead">앱에 나오는 말을 쉽게 풀었어요. 궁금한 말을 눌러 보세요.</p>
            ${GLOSSARY.map(([g, items]) => `<div class="vf-gl-group"><div class="vf-gl-h">${g}</div>
                ${items.map(([t, d]) => `<details class="vf-gl-item"><summary>${t}</summary><p>${d}</p></details>`).join('')}</div>`).join('')}
        </section>`);
        return s;
    }


    // ───────────────────────── 37차: 녹음 비교 메모 ─────────────────────────
    // 소절 하나에서 변수 하나만 바꿔 A/B로 비교하고, 나아진 조합을 한 줄로 기기에 남긴다. (녹음 파일은 저장하지 않음)
    const AB_VARS = ['모음', '소리 크기', '턱·혀 힘', '호흡', '높이(키)', '기타'];
    let abNotes = [];
    async function setupAbNotes() {
        try { abNotes = JSON.parse(await store.get('abNotes') || '[]') || []; } catch (e) { abNotes = []; }
        const box = document.querySelector('.vf-ab-note');
        if (!box) return;
        let pick = '';
        const text = box.querySelector('.vf-ab-text'), save = box.querySelector('.vf-ab-save');
        const sync = () => { save.disabled = !(pick || text.value.trim()); };
        box.querySelectorAll('.vf-ab-chips .vf-chip').forEach(b => b.addEventListener('click', () => {
            tap(); pick = pick === b.dataset.v ? '' : b.dataset.v;
            box.querySelectorAll('.vf-ab-chips .vf-chip').forEach(x => { const on = x.dataset.v === pick; x.classList.toggle('active', on); x.setAttribute('aria-checked', on); });
            sync();
        }));
        text.addEventListener('input', sync);
        save.addEventListener('click', () => {
            tap();
            abNotes.unshift({ d: dayKey(), v: pick, t: text.value.trim().slice(0, 80) });
            abNotes = abNotes.slice(0, 30);
            store.set('abNotes', JSON.stringify(abNotes));
            pick = ''; text.value = '';
            box.querySelectorAll('.vf-ab-chips .vf-chip').forEach(x => x.classList.remove('active'));
            sync(); renderAbNotes();
        });
        box.querySelector('.vf-ab-list').addEventListener('click', e => {
            const b = e.target.closest('[data-del]');
            if (!b) return;
            tap(); abNotes.splice(+b.dataset.del, 1); store.set('abNotes', JSON.stringify(abNotes)); renderAbNotes();
        });
        renderAbNotes();
    }
    function renderAbNotes() {
        const list = document.querySelector('.vf-ab-list');
        if (!list) return;
        list.innerHTML = abNotes.length ? `<div class="vf-ab-h">내가 찾은 방법</div>` + abNotes.map((n, i) => `<div class="vf-ab-row">
            <span class="vf-ab-date">${+n.d.slice(5, 7)}.${+n.d.slice(8, 10)}</span>
            <span class="vf-ab-t">${n.v ? `<em>${n.v}</em>` : ''}<span></span></span>
            <button type="button" class="vf-ab-del" data-del="${i}" aria-label="이 메모 지우기">${ICON.close}</button></div>`).join('') : '';
        list.querySelectorAll('.vf-ab-row').forEach((r, i) => { r.querySelector('.vf-ab-t > span').textContent = abNotes[i].t; });
    }

    // ───────────────────────── 38차: 레슨 과제 메모 ─────────────────────────
    // 코치가 내준 과제를 적어 두면 오늘 화면 맨 위에 보인다. 기기에만 저장.
    let lessonMemo = { t: '', d: '' }, lessonPast = [];
    function buildLesson() {
        const s = el(`<section id="lesson-section" class="section">
            <div class="card vf-cl-card" id="vf-cl-card"></div>
            <div class="card">
                <div class="card-label">내 메모</div>
                <p class="vf-p">레슨에서 들은 내용이나 주의할 점을 직접 적어 두세요. 오늘 화면 맨 위에 보여요.</p>
                <textarea class="vf-input vf-lesson-text" rows="6" maxlength="400" placeholder="예: 워밍업 2를 느리게로 매일, 고음에서 턱 힘 빼기"></textarea>
                <div class="vf-lesson-foot"><span class="vf-lesson-date"></span><button type="button" class="btn btn-purple vf-lesson-save">저장</button></div>
            </div>
            <div class="vf-lesson-past"></div>
        </section>`);
        s.querySelector('.vf-lesson-save').addEventListener('click', () => {
            tap();
            const t = s.querySelector('.vf-lesson-text').value.trim().slice(0, 400);
            // 58차: 과제를 새로 적으면 예전 과제는 '지난 과제'로 남긴다 (최근 10개)
            if (lessonMemo.t && lessonMemo.t !== t) { lessonPast.unshift({ t: lessonMemo.t, d: lessonMemo.d }); lessonPast = lessonPast.slice(0, 10); store.set('lessonPast', JSON.stringify(lessonPast)); }
            lessonMemo = { t, d: t ? dayKey() : '' };
            store.set('lessonMemo', JSON.stringify(lessonMemo));
            renderLesson();
            const b = s.querySelector('.vf-lesson-save'); b.textContent = '저장했어요'; setTimeout(() => { b.textContent = '저장'; }, 1500);
        });
        return s;
    }
    async function setupLesson() {
        try { lessonMemo = JSON.parse(await store.get('lessonMemo') || 'null') || { t: '', d: '' }; } catch (e) { lessonMemo = { t: '', d: '' }; }
        try { lessonPast = JSON.parse(await store.get('lessonPast') || '[]') || []; } catch (e) { lessonPast = []; }
        const past = document.querySelector('.vf-lesson-past');
        if (past) past.addEventListener('click', e => {
            const b = e.target.closest('[data-del]'); if (!b) return;
            tap(); lessonPast.splice(+b.dataset.del, 1); store.set('lessonPast', JSON.stringify(lessonPast)); renderLesson();
        });
        const ta = document.querySelector('.vf-lesson-text');
        if (ta) ta.value = lessonMemo.t || '';
        const slot = document.querySelector('#today-section .vf-cond-slot');
        if (slot && !document.querySelector('.vf-lesson-card')) {
            const card = el(`<button type="button" class="vf-lesson-card"><span class="vf-lesson-k">레슨 과제</span><span class="vf-lesson-t"></span><span class="vf-lesson-go">${ICON.chevron}</span></button>`);
            card.addEventListener('click', () => { tap(); switchTab('lesson'); });
            slot.before(card);
        }
        renderLesson();
    }
    function renderLesson() {
        const card = document.querySelector('.vf-lesson-card');
        if (card) {
            card.hidden = !lessonMemo.t;
            card.querySelector('.vf-lesson-t').textContent = lessonMemo.t;
        }
        const past = document.querySelector('.vf-lesson-past');
        if (past) {
            past.innerHTML = lessonPast.length ? `<div class="vf-ab-h">지난 과제</div>` + lessonPast.map((p, i) => `<div class="vf-ab-row"><span class="vf-ab-date">${+p.d.slice(5, 7)}.${+p.d.slice(8, 10)}</span><span class="vf-ab-t vf-past-t"></span><button type="button" class="vf-ab-del" data-del="${i}" aria-label="이 과제 지우기">${ICON.close}</button></div>`).join('') : '';
            past.querySelectorAll('.vf-past-t').forEach((n, i) => { n.textContent = lessonPast[i].t; });
        }
        const d = document.querySelector('.vf-lesson-date');
        if (d) d.textContent = lessonMemo.d ? `${+lessonMemo.d.slice(5, 7)}월 ${+lessonMemo.d.slice(8, 10)}일에 적음` : '';
    }


    // ───────────────────────── 레슨 과제 (코치가 계정에 적어 줌) ─────────────────────────
    // 코치: 코치 피드백 › 관리자 모드 › 계정 정보 › 학생 누르기 → 날짜·내용을 적어 저장
    // 학생: 더보기 › 레슨 과제 맨 위에 날짜별로 보임. 서버가 로그인한 본인 과제만 보내요.
    const lessonDayTxt = d => { const t = new Date(d + 'T00:00:00'); return isNaN(t) ? d : `${t.getFullYear()}년 ${t.getMonth() + 1}월 ${t.getDate()}일 (${'일월화수목금토'[t.getDay()]})`; };
    async function loadCoachLessons() {
        renderCoachLessons();
        if (!acct.token || coachLessonsBusy) return;
        if (!coachLessons) { try { const c = JSON.parse((await store.get('coachLessons')) || 'null'); if (c && acct.user && c.u === acct.user.id) { coachLessons = c.list; renderCoachLessons(); } } catch (e) {} }
        coachLessonsBusy = true;
        try {
            const r = await acctCall({ action: 'lessonList', token: acct.token });
            coachLessons = r.lessons || []; coachLessonsErr = '';
            if (acct.user) store.set('coachLessons', JSON.stringify({ u: acct.user.id, list: coachLessons }));
        } catch (e) {
            if (e.status === 401) { coachLessonsBusy = false; return window.vfAccount.expire(); }
            coachLessonsErr = coachLessons ? '' : (navigator.onLine === false ? '인터넷에 연결되면 코치가 적어 준 과제를 불러와요.' : e.message);
        }
        coachLessonsBusy = false;
        renderCoachLessons();
    }
    function renderCoachLessons() {
        const box = document.getElementById('vf-cl-card');
        if (!box) return;
        const head = '<div class="card-label">코치가 내준 레슨 과제</div>';
        if (!acct.token) {
            box.innerHTML = head + '<p class="vf-p">보컬핏 계정으로 로그인하면 코치가 적어 준 과제를 날짜별로 볼 수 있어요.</p><button type="button" class="btn btn-purple vf-cl-login">로그인하러 가기</button>';
            box.querySelector('.vf-cl-login').addEventListener('click', goLogin);
            return;
        }
        if (!coachLessons) { box.innerHTML = head + `<p class="vf-p">${coachLessonsErr ? escA(coachLessonsErr) : '불러오는 중…'}</p>`; return; }
        box.innerHTML = head + (coachLessons.length ? '<div class="vf-cl-list">' + coachLessons.map(x => `<div class="vf-cl-item">
                <div class="vf-cl-date">${escA(lessonDayTxt(x.date))}</div>
                <div class="vf-cl-text">${escA(x.text)}</div>
            </div>`).join('') + '</div>' : '<p class="vf-p">아직 코치가 적어 준 과제가 없어요. 레슨 뒤에 코치가 적어 주면 여기에 날짜와 함께 보여요.</p>');
    }

    // 코치 화면: 계정 정보 (관리자 계정으로 로그인했거나 관리자 비밀번호로 들어온 상태)
    // 학생을 누르면 레슨 과제 + 계정 관리(수강생 구분 바꾸기·비밀번호 1234 초기화·계정 삭제). 서버 기능은 웹과 같아요.
    function coachCreds() {
        let pw = ''; try { pw = sessionStorage.getItem('vfPracticeAdmin') || ''; } catch (e) {}
        return { token: acct.token || undefined, adminPassword: pw && pw !== '@account' ? pw : undefined };
    }
    async function openCoachAccounts() {
        const old = document.querySelector('.vf-sheet'); if (old) old.remove();
        const ov = el(`<div class="vf-sheet vf-csheet" role="dialog" aria-modal="true" aria-label="계정 정보">
            <div class="vf-sheet-card">
                <div class="vf-sheet-top">
                    <button type="button" class="vf-coach-back" aria-label="학생 목록으로" hidden>${ICON.back}</button>
                    <h2 class="vf-coach-h">계정 정보</h2>
                    <button type="button" class="vf-sheet-x" aria-label="닫기">${ICON.close}</button>
                </div>
                <div class="vf-coach-body"><p class="vf-p">불러오는 중…</p></div>
            </div>
        </div>`);
        document.body.appendChild(ov);
        const body = ov.querySelector('.vf-coach-body'), h = ov.querySelector('.vf-coach-h'), backB = ov.querySelector('.vf-coach-back');
        let users = [], q = '', who = null, lessons = [], editing = null;
        const close = () => ov.remove();
        ov.querySelector('.vf-sheet-x').addEventListener('click', () => { tap(); if (who) showList(); else close(); });
        ov.addEventListener('click', e => { if (e.target === ov) close(); });
        backB.addEventListener('click', () => { tap(); showList(); });
        const fail = e => { if (e.status === 401) { close(); window.vfAccount.expire(); return true; } return false; };
        const delDue = t => { const d = new Date(t + 7 * 86400000); return `${d.getMonth() + 1}/${d.getDate()}까지 삭제`; };

        function showList() {
            who = null; editing = null; backB.hidden = true;
            const nStu = users.filter(u => u.type === 'student').length;
            const nDel = users.filter(u => u.deleteRequestedAt).length;
            h.innerHTML = `계정 정보 <small>${users.length}명 · 수강생 ${nStu}</small>`;
            body.innerHTML = `${nDel ? `<p class="vf-p vf-coach-delnote">탈퇴 요청 ${nDel}건이 있어요. 요청한 날부터 7일 안에 학생을 눌러 맨 아래 <b>계정 삭제</b>를 해 주세요.</p>` : ''}<input class="vf-in vf-coach-q" placeholder="이름·닉네임·아이디 검색" value="${escA(q)}">
                <p class="vf-p vf-coach-tip">학생을 누르면 레슨 과제를 적고, 수강생 구분·비밀번호 초기화·계정 삭제를 할 수 있어요.</p>
                <div class="vf-coach-users">${users.length ? users.map(u => `<button type="button" class="vf-coach-user" data-id="${escA(u.id)}" data-q="${escA((u.name + ' ' + u.nick + ' ' + u.id).toLowerCase())}">
                    <b>${escA(u.nick)}</b><span>${escA(u.name)} · ${escA(u.id)}</span><em class="${u.type === 'student' ? 'stu' : ''}">${escA(u.typeLabel || '')}</em>${u.owner ? '<em>대표 관리자</em>' : u.isAdmin ? '<em>매니저</em>' : ''}${u.tempPw ? '<em>임시 비밀번호</em>' : ''}${u.deleteRequestedAt ? `<em class="del">탈퇴 요청 · ${delDue(u.deleteRequestedAt)}</em>` : ''}${ICON.chevron}</button>`).join('') : '<p class="vf-p">아직 가입한 학생이 없어요.</p>'}</div>
                <button type="button" class="btn btn-ghost vf-coach-web">매니저 설정·캡처 기록은 웹에서</button>`;
            const qi = body.querySelector('.vf-coach-q');
            const filt = () => { q = qi.value.trim().toLowerCase(); body.querySelectorAll('.vf-coach-user').forEach(r => { r.hidden = !!q && !r.dataset.q.includes(q); }); };
            qi.addEventListener('input', filt); filt();
            body.querySelectorAll('.vf-coach-user').forEach(b => b.addEventListener('click', () => { tap(); openStudent(users.find(u => u.id === b.dataset.id)); }));
            body.querySelector('.vf-coach-web').addEventListener('click', () => {
                tap();
                if (webCoachSheet) { close(); webCoachSheet(); return; }   // [웹] 같은 사이트의 계정 창
                if (isNative && Browser) Browser.open({ url: SERVER + '/?from=app' }).catch(() => {});
                else window.open(SERVER + '/?from=app', '_blank');
            });
        }
        async function openStudent(u) {
            if (!u) return;
            who = u; editing = null; backB.hidden = false;
            h.innerHTML = `${escA(u.nick)} <small>${escA(u.name)} · 레슨 과제·계정 관리</small>`;
            body.innerHTML = '<p class="vf-p">불러오는 중…</p>';
            ov.querySelector('.vf-sheet-card').scrollTop = 0;
            try { lessons = (await acctCall({ action: 'adminLessonList', id: u.id, ...coachCreds() })).lessons || []; }
            catch (e) { if (!fail(e)) body.innerHTML = `<p class="vf-p">${escA(e.message)}</p>`; return; }
            if (who === u) renderStudent();
        }
        function renderStudent() {
            const it = editing ? lessons.find(x => x.lid === editing) : null;
            body.innerHTML = `<div class="vf-coach-form">
                    <label class="vf-coach-lab">레슨 날짜<input type="date" class="vf-in vf-coach-date" value="${escA(it ? it.date : dayKey())}"></label>
                    <textarea class="vf-input vf-coach-text" rows="6" maxlength="1000" placeholder="예: 워밍업 2를 느리게로 매일 / 고음에서 턱 힘 빼기"></textarea>
                    <p class="vf-p vf-coach-msg" aria-live="polite"></p>
                    <div class="vf-coach-btns">${it ? '<button type="button" class="btn btn-ghost vf-coach-cancel">고치기 취소</button>' : ''}<button type="button" class="btn btn-purple vf-coach-save">${it ? '고친 내용 저장' : '과제 저장'}</button></div>
                    <p class="vf-p vf-coach-tip">저장하면 ${escA(who.nick)} 님 앱의 더보기 › 레슨 과제에 날짜와 함께 보여요. 이 학생만 볼 수 있어요.</p>
                </div>
                <div class="vf-ab-h">적어 준 과제 ${lessons.length}개</div>
                <div class="vf-cl-list">${lessons.map(x => `<div class="vf-cl-item${x.lid === editing ? ' on' : ''}">
                    <div class="vf-cl-date">${escA(lessonDayTxt(x.date))}</div>
                    <div class="vf-cl-text">${escA(x.text)}</div>
                    <div class="vf-cl-ctl"><button type="button" class="btn btn-ghost" data-edit="${escA(x.lid)}">고치기</button><button type="button" class="btn btn-ghost vf-danger" data-del="${escA(x.lid)}">지우기</button></div>
                </div>`).join('')}</div>
                <div class="vf-ab-h">계정 관리</div>
                <div class="vf-coach-acct">
                    <div class="vf-coach-info"><span>아이디</span><b>${escA(who.id)}</b><span>구분</span><b>${escA(who.typeLabel || '')}</b>${who.phone ? `<span>휴대폰</span><b><a href="tel:${escA(who.phone)}">${escA(who.phone)}</a></b>` : ''}${who.deleteRequestedAt ? `<span>탈퇴 요청</span><b class="vf-danger">${delDue(who.deleteRequestedAt)}</b>` : ''}</div>
                    <button type="button" class="btn btn-ghost vf-coach-type">${who.type === 'student' ? '비수강생으로 바꾸기' : '보컬핏 수강생으로 바꾸기'}</button>
                    <button type="button" class="btn btn-ghost vf-coach-reset">비밀번호 1234로 초기화</button>
                    <p class="vf-p vf-coach-amsg" aria-live="polite"></p>
                    ${who.owner ? '' : `<button type="button" class="btn btn-ghost vf-danger vf-coach-delopen">계정 삭제</button>
                    <div class="vf-coach-delbox" hidden>
                        <p class="vf-p">계정을 지우면 이 학생이 올린 피드백 글·녹음·영상과 레슨 과제도 함께 지워지고, 되살릴 수 없어요. 지우려면 아이디 <b>${escA(who.id)}</b>를 그대로 적어 주세요.</p>
                        <input class="vf-in vf-coach-delid" autocapitalize="none" autocomplete="off" spellcheck="false" placeholder="${escA(who.id)}">
                        <div class="vf-coach-btns"><button type="button" class="btn btn-ghost vf-coach-delno">취소</button><button type="button" class="btn vf-coach-delgo" disabled>영구 삭제</button></div>
                    </div>`}
                </div>`;
            const ta = body.querySelector('.vf-coach-text'), msg = body.querySelector('.vf-coach-msg');
            ta.value = it ? it.text : '';
            body.querySelector('.vf-coach-save').addEventListener('click', async ev => {
                tap();
                const text = ta.value.trim();
                if (!text) { msg.textContent = '과제 내용을 적어 주세요.'; return; }
                const btn = ev.currentTarget; btn.disabled = true; msg.textContent = '저장하는 중…';
                try {
                    lessons = (await acctCall({ action: 'adminLessonSave', id: who.id, date: body.querySelector('.vf-coach-date').value, text, ...(editing ? { lid: editing } : {}), ...coachCreds() })).lessons || [];
                    editing = null; renderStudent(); appToast('레슨 과제를 저장했어요.');
                } catch (e) { if (!fail(e)) { msg.textContent = e.message; btn.disabled = false; } }
            });
            const amsg = body.querySelector('.vf-coach-amsg');
            const syncWho = nu => { if (!nu) return; const i = users.findIndex(x => x.id === nu.id); Object.assign(who, nu); if (i >= 0) users[i] = who; };
            body.querySelector('.vf-coach-type').addEventListener('click', async () => {
                tap();
                const to = who.type === 'student' ? 'guest' : 'student';
                if (!confirm(`${who.nick}(${who.id}) 계정을 ${to === 'student' ? '보컬핏 수강생' : '비수강생'}으로 바꿀까요?`)) return;
                try { syncWho((await acctCall({ action: 'adminSetType', id: who.id, type: to, ...coachCreds() })).user); renderStudent(); appToast(to === 'student' ? '보컬핏 수강생으로 바꿨어요.' : '비수강생으로 바꿨어요.'); }
                catch (e) { if (!fail(e)) amsg.textContent = e.message; }
            });
            body.querySelector('.vf-coach-reset').addEventListener('click', async () => {
                tap();
                if (!confirm(`${who.nick}(${who.id}) 계정의 비밀번호를 1234로 초기화할까요? 학생이 쓰던 기기에서는 로그아웃돼요.`)) return;
                try {
                    const r = await acctCall({ action: 'adminReset', id: who.id, ...coachCreds() });
                    who.tempPw = true;
                    amsg.innerHTML = `비밀번호를 <b>${escA(r.tempPassword || '1234')}</b>로 초기화했어요. 학생에게 1234로 로그인한 뒤 새 비밀번호로 바꾸라고 알려 주세요.`;
                } catch (e) { if (!fail(e)) amsg.textContent = e.message; }
            });
            const delOpen = body.querySelector('.vf-coach-delopen');
            if (delOpen) {
                const box = body.querySelector('.vf-coach-delbox'), inp = box.querySelector('.vf-coach-delid'), go = box.querySelector('.vf-coach-delgo');
                delOpen.addEventListener('click', () => { tap(); delOpen.hidden = true; box.hidden = false; inp.focus(); });
                box.querySelector('.vf-coach-delno').addEventListener('click', () => { tap(); inp.value = ''; go.disabled = true; box.hidden = true; delOpen.hidden = false; });
                inp.addEventListener('input', () => { go.disabled = inp.value.trim().toLowerCase() !== who.id; });
                go.addEventListener('click', async () => {
                    tap();
                    if (inp.value.trim().toLowerCase() !== who.id) return;
                    go.disabled = true; go.textContent = '지우는 중…';
                    try {
                        const r = await acctCall({ action: 'adminDelete', id: who.id, ...coachCreds() });
                        users = users.filter(x => x.id !== who.id);
                        appToast(`${who.nick} 계정을 지웠어요.${r.posts ? ` 피드백 글 ${r.posts}개도 함께 지웠어요.` : ''}`);
                        showList();
                    } catch (e) { if (!fail(e)) { amsg.textContent = e.message; go.disabled = false; go.textContent = '영구 삭제'; } }
                });
            }
            const cancel = body.querySelector('.vf-coach-cancel');
            if (cancel) cancel.addEventListener('click', () => { tap(); editing = null; renderStudent(); });
            body.querySelectorAll('[data-edit]').forEach(b => b.addEventListener('click', () => { tap(); editing = b.dataset.edit; renderStudent(); ov.querySelector('.vf-sheet-card').scrollTop = 0; }));
            body.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => {
                tap();
                if (!confirm('이 과제를 지울까요? 학생 앱에서도 사라져요.')) return;
                try { lessons = (await acctCall({ action: 'adminLessonDelete', id: who.id, lid: b.dataset.del, ...coachCreds() })).lessons || []; if (editing === b.dataset.del) editing = null; renderStudent(); }
                catch (e) { if (!fail(e)) alert(e.message); }
            }));
        }

        try { users = ((await acctCall({ action: 'adminList', ...coachCreds() })).users || []).sort((x, y) => (y.deleteRequestedAt ? 1 : 0) - (x.deleteRequestedAt ? 1 : 0) || (x.type === 'student' ? 0 : 1) - (y.type === 'student' ? 0 : 1) || String(x.nick).localeCompare(String(y.nick), 'ko')); }
        catch (e) { if (!fail(e)) body.innerHTML = `<p class="vf-p">${escA(e.message === '관리자 비밀번호가 맞지 않아요.' ? '관리자 계정으로 로그인해야 볼 수 있어요.' : e.message)}</p>`; return; }
        if (document.body.contains(ov)) showList();
    }


    // ───────────────────────── 42차: 음 유지 시간 ─────────────────────────
    // 음정 체크에서 같은 음을 초록 칸(±10센트) 안에 유지한 시간과 오늘 최고 기록. 기기에만 저장.
    let holdBest = { d: '', s: 0 };
    async function setupHold() {
        try { holdBest = JSON.parse(await store.get('holdBest') || 'null') || { d: '', s: 0 }; } catch (e) { holdBest = { d: '', s: 0 }; }
        if (holdBest.d !== dayKey()) holdBest = { d: dayKey(), s: 0 };
        const card = document.getElementById('note-big')?.closest('.card');
        if (!card || card.querySelector('.vf-hold')) return;
        const box = el(`<div class="vf-hold" aria-live="off">
            <div><small>초록 칸 유지</small><b class="vf-hold-now">0.0<i>초</i></b></div>
            <div><small>오늘 최고</small><b class="vf-hold-best">0.0<i>초</i></b></div>
        </div>`);
        card.appendChild(box);
        const now = box.querySelector('.vf-hold-now'), best = box.querySelector('.vf-hold-best');
        const show = (n, sec) => { n.innerHTML = `${sec.toFixed(1)}<i>초</i>`; };
        show(best, holdBest.s);
        let start = 0, midi = null, lastSeen = 0, saveT = 0;
        window.addEventListener('vf:pitch', e => {
            const d = e.detail, t = performance.now();
            const good = d && Math.abs(d.cents) <= 10;
            // 비브라토 등으로 아주 잠깐(0.25초 이하) 벗어난 건 끊지 않는다
            if (good && (d.midi === midi) && start) lastSeen = t;
            else if (good) { midi = d.midi; start = t; lastSeen = t; }
            else if (start && t - lastSeen > 250) { start = 0; midi = null; box.classList.remove('on'); show(now, 0); return; }
            if (!start) return;
            const sec = (lastSeen - start) / 1000;
            box.classList.add('on');
            show(now, sec);
            if (holdBest.d !== dayKey()) holdBest = { d: dayKey(), s: 0 };
            if (sec > holdBest.s) {
                holdBest.s = sec; show(best, sec);
                clearTimeout(saveT); saveT = setTimeout(() => store.set('holdBest', JSON.stringify(holdBest)), 800);
            }
        });
    }


    // ───────────────────────── 48차: 고른 설정 기억하기 ─────────────────────────
    // 루틴 빠르기·피아노 소리, 발성 연습 스케일·시작 키·빠르기·진행 방식을 앱을 다시 열어도 그대로.
    // 웹앱 함수를 감싸서 바뀔 때 저장하고, 시작할 때 한 번 되돌린다 (스케일 설명 창은 띄우지 않음).
    async function setupRemember() {
        let saved = {};
        try { saved = JSON.parse(await store.get('prefs') || '{}') || {}; } catch (e) { saved = {}; }
        const save = (k, v) => { saved[k] = v; store.set('prefs', JSON.stringify(saved)); };
        const wrap = (name, after) => {
            const f = window[name];
            if (typeof f !== 'function' || f.vfRemember) return;
            window[name] = function () { const r = f.apply(this, arguments); try { after.apply(this, arguments); } catch (e) {} return r; };
            window[name].vfRemember = true;
        };
        const g = expr => { try { return Function('return ' + expr)(); } catch (e) { return undefined; } }; // 웹앱의 let 변수 읽기
        // 되돌리기 (저장값이 있을 때만)
        try {
            if (saved.rBpm && typeof window.setRoutineBpm === 'function') window.setRoutineBpm(saved.rBpm);
            if (saved.pVol != null && typeof window.setPianoVolume === 'function') window.setPianoVolume(saved.pVol);
            if (saved.scale && typeof window.setScaleType === 'function' && document.getElementById('sb-' + saved.scale)) {
                window.setScaleType(saved.scale);
                if (typeof window.closeScaleSheet === 'function') window.closeScaleSheet();
            }
            if (saved.prog && typeof window.setProgMode === 'function') window.setProgMode(saved.prog);
            if (saved.bpm && typeof window.updateBPM === 'function') { window.updateBPM(saved.bpm); const sl = document.getElementById('bpm-slider'); if (sl) sl.value = saved.bpm; }
        } catch (e) { console.warn('[app] remember restore', e); }
        // 시작 키는 기본 목소리(남성·여성)를 적용한 뒤에 되돌린다 (목소리를 바꾸면 키가 처음으로 돌아가서)
        restoreKey = () => { try { if (saved.key != null && typeof window.selKey === 'function' && !g('isPlaying') && saved.key < (window.getKeys ? window.getKeys().length : 99)) window.selKey(saved.key); } catch (e) {} };
        wrap('setRoutineBpm', () => save('rBpm', g('ROUTINE_BPM')));
        wrap('setPianoVolume', () => save('pVol', g('pianoVolume')));
        wrap('setScaleType', t => { save('scale', t); save('bpm', g('bpm')); save('key', g('keyIdx')); });
        wrap('setProgMode', m => save('prog', m));
        wrap('updateBPM', v => save('bpm', parseInt(v, 10)));
        wrap('selKey', () => save('key', g('keyIdx')));
    }
    let restoreKey = () => {};

    // ───────────────────────── 31~33차: 마이크 안내 ─────────────────────────
    // 31: 권한이 꺼져 있을 때 '브라우저에서 허용' 대신 휴대폰 설정에서 켜는 법을 보여 준다.
    // 32: 처음 마이크를 쓰기 직전에 한 번, 왜 쓰는지와 저장하지 않는다는 점을 먼저 알려 준다.
    // 33: 앱이 뒤로 가면(홈 화면, 다른 앱) 켜져 있던 마이크와 녹음을 끈다.
    let micAsked = false;
    function micSheet(kind) {
        const old = document.querySelector('.vf-sheet');
        if (old) old.remove();
        const ios = platform === 'ios', android = platform === 'android';
        const how = ios ? '설정 앱 › 보컬핏 › 마이크를 켜 주세요.'
            : android ? '설정 앱 › 애플리케이션 › 보컬핏 › 권한 › 마이크를 허용해 주세요.'
            : '브라우저 주소창의 마이크 표시를 눌러 허용해 주세요.';
        const body = kind === 'ask'
            ? `<h2>마이크를 쓸게요</h2>
               <ol class="vf-steps">
                 <li><span class="vf-steps-n">01</span><div><b>쓰는 곳</b><p>녹음 비교, 화음 연습 녹음, 코치 피드백 녹음에서 시작 버튼을 누를 때만 써요. 루틴과 발성·리프 연습, 악기는 마이크 없이 돼요.</p></div></li>
                 <li><span class="vf-steps-n">02</span><div><b>저장하지 않아요</b><p>녹음 비교의 녹음은 앱을 닫으면 지워져요. 코치 피드백 받기를 눌러 직접 올린 녹음만 코치에게 가요.</p></div></li>
                 <li><span class="vf-steps-n">03</span><div><b>다음 화면</b><p>휴대폰이 마이크를 허용할지 물어보면 '허용'을 눌러 주세요.</p></div></li>
               </ol>
               <button type="button" class="btn btn-purple vf-sheet-go" data-act="ok">계속</button>
               <button type="button" class="vf-text-btn vf-sheet-later" data-act="no">나중에</button>`
            : `<h2>마이크가 꺼져 있어요</h2>
               <p class="vf-sheet-p">녹음하려면 마이크 권한이 필요해요. ${how}</p>
               <p class="vf-sheet-tip">켠 뒤 앱으로 돌아와 시작 버튼을 다시 누르면 돼요. 루틴과 발성·리프 연습은 마이크 없이도 쓸 수 있어요.</p>
               <button type="button" class="btn btn-purple vf-sheet-go" data-act="ok">확인</button>`;
        return new Promise(resolve => {
            const ov = el(`<div class="vf-sheet" role="dialog" aria-modal="true" aria-label="마이크 안내">
                <div class="vf-sheet-card">
                    <div class="vf-sheet-top"><span class="vf-kicker">${ICON.pitch}<span>MICROPHONE</span></span>
                    <button type="button" class="vf-sheet-x" aria-label="닫기" data-act="no">${ICON.close}</button></div>
                    ${body}
                </div></div>`);
            const done = ok => { ov.remove(); resolve(ok); };
            ov.addEventListener('click', e => {
                if (e.target === ov) return done(false);
                const b = e.target.closest('[data-act]');
                if (b) { tap(); done(b.dataset.act === 'ok'); }
            });
            ov.addEventListener('keydown', e => { if (e.key === 'Escape') done(false); });
            document.body.appendChild(ov);
            const h = ov.querySelector('h2'); h.setAttribute('tabindex', '-1');
            try { h.focus({ preventScroll: true }); } catch (e) {}
        });
    }
    // 53차: 음정 체크·녹음 중에는 화면이 꺼지지 않게 (재생 중 화면 유지는 웹앱이 이미 함)
    let awakeByMic = false, awakeTimer = 0;
    function keepAwake() {
        if (typeof window.acquireWakeLock !== 'function') return;
        window.acquireWakeLock(); awakeByMic = true;
        clearInterval(awakeTimer);
        awakeTimer = setInterval(() => {
            if (micBusy()) return;
            clearInterval(awakeTimer);
            if (!awakeByMic) return;
            awakeByMic = false;
            let playing = false;
            try { playing = Function('return !!(isPlaying || wuActive || wu2Active || hvActive || lvActive)')(); } catch (e) {}
            if (!playing && typeof window.releaseWakeLock === 'function') window.releaseWakeLock();
        }, 3000);
    }
    let getDeviceMedia = null;
    async function requestMedia(constraints, job = null) {
        if (!constraints?.audio) return getDeviceMedia(constraints);
        if (!micAsked) {
            if (job) job.micStage = '마이크 안내';
            const ok = await micSheet('ask');
            if (!ok || document.hidden || (job && (job !== rec || !recordingViewActive()))) {
                const e = new Error('cancelled');
                e.name = 'AbortError';
                e.cancelledByUser = true;
                throw e;
            }
            micAsked = true;
            store.set('micIntro', '1');
        }
        pendingMic++;
        const type = job?.autoSession ? 'auto' : 'play-and-record';
        let stream;
        try {
            setSession(type);
            if (job) {
                job.micStage = '기기 요청';
                job.micAttempts++;
            }
            stream = await getDeviceMedia(constraints);
            liveStreams.add(stream);
        } catch (e) {
            if (job) console.warn('[VF 앱] 녹음 ' + REC_PREVIEW + ' getUserMedia', e?.name, e?.message,
                '시도=' + job.micAttempts, '요청=' + type, '현재=' + (retrySessionType() ?? '확인 불가'),
                '화면=' + document.visibilityState, '앱 활성=' + nativeActive);
            if (permissionError(e)) micSheet('denied');
            throw e;
        } finally {
            pendingMic--;
            restorePlayback();
        }
        // 화면 켜기 실패가 마이크 요청 자체의 실패로 보고되지 않게 한다.
        try { keepAwake(); } catch (e) { console.warn('[VF 앱] 화면 유지 실패', e.name); }
        return stream;
    }
    async function setupMicGuide() {
        micAsked = (await store.get('micIntro')) === '1';
        const md = navigator.mediaDevices;
        if (md?.getUserMedia) {
            getDeviceMedia = md.getUserMedia.bind(md);
            // 기존 웹앱의 음정·분석 호출도 같은 안내, 세션 설정, 스트림 추적을 거친다.
            try { md.getUserMedia = constraints => requestMedia(constraints); }
            catch (e) { console.warn('[VF 앱] 음정·분석 마이크 안내 연결 실패', e.name); }
        }
        // 웹앱의 '브라우저에서 허용' 알림은 앱에서는 위 안내로 대신한다
        if (typeof window.vfToast === 'function') {
            const t = window.vfToast;
            window.vfToast = function (msg) {
                if (/마이크 권한이 필요/.test(String(msg))) return; // 안내 창이 이미 떴거나, '나중에'를 고른 경우
                return t.apply(this, arguments);
            };
        }
        window.addEventListener('pagehide', () => { pageAway = true; stopRecording(); });
        window.addEventListener('pageshow', () => { pageAway = false; });
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) return;
            try { if (typeof isMicOn !== 'undefined' && isMicOn && typeof stopMic === 'function') stopMic(); } catch (e) {}
            try { if (typeof specRunning !== 'undefined' && specRunning && typeof stopSpecMic === 'function') stopSpecMic(); } catch (e) {}
            stopRecording();
        });
    }

    // ───────────────────────── 오늘 화면 (첫 탭) ─────────────────────────
    // 완전 처음인 사람도 따라갈 수 있게: 처음 5단계 체크리스트 → 오늘 목 상태 → 오늘 연습 요약.
    // 체크리스트는 실제로 해 본 것만 체크한다 (기기에 저장, 서버 없음).
    const TUT = [
        ['cond',    '오늘 목 상태 고르기',      '바로 위에서 좋음·보통·피곤함 중 하나를 눌러요. 루틴 화면에 그날 해 볼 루틴이 표시돼요.', ''],
        ['routine', '루틴 하나 따라 부르기',    '워밍업 1을 재생하고 피아노 소리를 따라 불러요. 잘 안 돼도 괜찮아요.',     '워밍업 1 하러 가기'],
        ['pitch',   '내 음정 확인하기',          '마이크 시작을 누르고 편한 높이로 "아—" 하고 길게 내 보세요. 초록 칸 안에 들어오면 정확한 음이에요.',     '음정 체크 하러 가기'],
        ['exercise','스케일 하나 연습하기',      '스케일은 도레미처럼 차례로 오르내리는 음이에요. 하나를 고르고 시작을 누르면 피아노가 반음씩 올려 가며 들려줘요.', '발성 연습 하러 가기'],
        ['record',  '연습 전·후 녹음해 비교하기', '좋아하는 노래 한 소절을 연습 전에 한 번, 연습 후에 한 번 녹음하고 이어 들어 봐요.',             '녹음 비교 하러 가기'],
    ];
    let tut = {};
    let tutOpen = null; // 다 한 뒤 펼쳐 볼 때만 true
    let tutShowDone = false; // 진행 중에는 해 본 단계를 한 줄로 접어 지금 할 단계가 위에 보이게
    function flash(node) {
        if (!node) return;
        const top = node.getBoundingClientRect().top + window.scrollY - ((document.querySelector('.vf-appbar') || {}).offsetHeight || 0) - 16;
        window.scrollTo({ top, behavior: 'smooth' });
        node.classList.remove('vf-flash'); void node.offsetWidth; node.classList.add('vf-flash');
    }
    function openRoutine(id) {
        switchTab('routine');
        const body = document.getElementById(id + '-body');
        if (body && !body.classList.contains('open') && typeof window.toggleAccordion === 'function') window.toggleAccordion(id);
        const item = document.getElementById(id + '-arrow')?.closest('.accordion-item');
        if (item) setTimeout(() => flash(item), 60);
    }
    const TUT_GO = {
        cond: () => flash(document.querySelector('.vf-cond')),
        routine: () => openRoutine('wu'),
        pitch: () => switchTab('pitch'),
        exercise: () => switchTab('exercise'),
        record: () => switchTab('record'),
    };
    // 오늘 화면 '바로 워밍업': 루틴 화면으로 가서 그 워밍업을 펼치고 바로 재생
    function startWarmup(id) {
        openRoutine(id);
        const b = document.getElementById(id + '-play-btn');
        if (b && !b.disabled && !b.classList.contains('btn-red')) b.click();   // 이미 재생 중이면 그대로
    }

    // ───────────────────────── 오늘 › 나의 피드백 ─────────────────────────
    // 로그인한 계정으로 올린 코치 피드백 글을 보여 주고, 코치가 짠 연습 플랜(1~5)을 눌러 바로 연습.
    // 서버는 웹과 같은 /api/practice (list: 내 글 표시 mine, open: 계정이 글쓴이면 비밀번호 없이 열림). 서버 변경 없음.
    const FB_COACH = { kei: '케이 코치', ryueun: '류은 코치' };
    const fb = { posts: null, total: 0, at: 0, busy: false, err: '', open: null, plans: {}, loading: '', folded: false, all: [], showAll: false };
    store.get('fbFolded').then(v => { fb.folded = v === '1'; renderMyFeedback(); }).catch(() => {});
    async function fbCall(body) {
        const r = await fetch(SERVER + '/api/practice', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, token: acct.token }) });
        let j = {}; try { j = await r.json(); } catch (e) {}
        if (r.status === 401 && window.vfAccount) window.vfAccount.expire();
        if (!r.ok) throw new Error(j.error || '연결이 불안정해요.');
        return j;
    }
    async function loadMyFeedback(force) {
        if (!acct.token || fb.busy) return;
        if (!force && fb.posts && Date.now() - fb.at < 60000) return;
        if (navigator.onLine === false) { fb.err = '인터넷에 연결되면 코치 피드백이 보여요.'; renderMyFeedback(); return; }
        fb.busy = true; if (!fb.posts) renderMyFeedback();
        const token = acct.token;
        try {
            const r = await fbCall({ action: 'list' });
            if (token !== acct.token) return;
            const mine = (r.posts || []).filter(p => p.mine);
            fb.total = mine.length;
            fb.all = mine;
            fb.posts = fb.showAll ? mine : mine.slice(0, 3);
            fb.at = Date.now(); fb.err = '';
        } catch (e) { fb.err = '피드백을 불러오지 못했어요. 잠시 후 다시 열어 주세요.'; }
        finally { fb.busy = false; renderMyFeedback(); }
    }
    function fbDate(t) { const d = new Date(t); return `${d.getMonth() + 1}월 ${d.getDate()}일`; }
    function planLabel(st) {
        const sd = typeof SCALE_DATA !== 'undefined' && st.scale ? SCALE_DATA[st.scale] : null;
        if (sd) return sd.name + (st.scaleCustom ? ` (${st.scaleCustom})` : '');
        if (st.scale === 'riff') return '리프 ' + (st.scaleCustom || '');
        if (st.scale === 'lip') return '립트릴';
        return st.scaleCustom || (st.scale ? '직접 연습' : '');
    }
    const planCanPlay = st => st.scale === 'riff' || (typeof SCALE_DATA !== 'undefined' && !!SCALE_DATA[st.scale]);
    function planStepHtml(st, i) {
        const meta = [st.low || st.top ? `${st.low || '—'} → ${st.top || '—'}` : '', st.bpm ? st.bpm + ' BPM' : '', st.vowel || '', st.reps || ''].filter(Boolean).map(escHtml).join(' · ');
        return `<li class="vf-fb-step">
            <span class="vf-fb-no">${i + 1}</span>
            <span class="vf-fb-txt"><b>${escHtml(planLabel(st)) || '연습'}</b>${meta ? `<small>${meta}</small>` : ''}${st.note ? `<em>${escHtml(st.note)}</em>` : ''}</span>
            ${planCanPlay(st) ? `<button type="button" class="vf-fb-go" data-step="${i}" aria-label="${i + 1}번 연습 시작">▶</button>` : ''}
        </li>`;
    }
    function escHtml(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
    function renderMyFeedback() {
        const box = document.querySelector('#today-section .vf-myfb');
        if (!box) return;
        // 접기·펼치기 (케이 요청: 나중에 많아질 테니). 접혀 있으면 제목과 개수·루틴 도착 수만
        const arrived = (fb.all || []).filter(p => p.planned).length;
        const sum = acct.token && fb.posts ? (fb.total ? `${fb.total}개${arrived ? ` · 루틴 도착 ${arrived}` : ''}` : '아직 없음') : '';
        const head = `<button type="button" class="vf-myfb-head vf-myfb-toggle" data-fb="toggle" aria-expanded="${!fb.folded}">
            <span class="vf-myfb-title"><span class="vf-kicker">${ICON.feedback}<span>MY FEEDBACK</span></span><b>나의 피드백</b></span>
            <span class="vf-myfb-sum">${sum ? `<span class="${arrived ? 'vf-myfb-new' : ''}">${sum}</span>` : ''}<span class="vf-myfb-chev">${ICON.chevron}</span></span>
        </button>`;
        box.classList.toggle('is-folded', !!fb.folded);
        if (fb.folded) { box.innerHTML = head; return; }
        let body;
        if (!acct.token) {
            body = `<p class="vf-myfb-empty">로그인하면 코치에게 받은 연습 루틴이 여기에 떠요. 누르면 바로 따라 할 수 있어요.</p>
                <button type="button" class="btn btn-outline vf-myfb-cta" data-fb="all">코치 피드백 받기</button>`;
        } else if (!fb.posts) {
            body = `<p class="vf-myfb-empty">${fb.err ? escHtml(fb.err) : '불러오는 중…'}</p>`;
        } else if (!fb.posts.length) {
            body = `<p class="vf-myfb-empty">아직 올린 피드백이 없어요. 내 소리를 올리면 코치가 연습 루틴을 만들어 줘요.</p>
                <button type="button" class="btn btn-outline vf-myfb-cta" data-fb="all">코치에게 피드백 받기</button>`;
        } else {
            body = fb.posts.map(p => {
                const badge = p.planned ? '<span class="vf-fb-badge done">루틴 도착</span>' : p.seen ? '<span class="vf-fb-badge">코치 확인 중</span>' : '<span class="vf-fb-badge">접수됨</span>';
                const opened = fb.open === p.id;
                const plan = fb.plans[p.id];
                let inner = '';
                if (opened) {
                    if (fb.loading === p.id) inner = '<p class="vf-myfb-empty">불러오는 중…</p>';
                    else if (plan && plan.err) inner = `<p class="vf-myfb-empty">${escHtml(plan.err)}</p>`;
                    else if (plan) inner = fbDetailHtml(p, plan);
                }
                return `<div class="vf-fb-item${opened ? ' open' : ''}">
                    <button type="button" class="vf-fb-row" data-fb-id="${escHtml(p.id)}" aria-expanded="${opened}">
                        <span class="vf-fb-row-txt"><b>${fbDate(p.createdAt)} 피드백</b><small>${escHtml(FB_COACH[p.coach] || '코치')}</small></span>
                        ${badge}
                    </button>
                    ${inner}
                </div>`;
            }).join('') + (fb.total > 3 ? `<div class="vf-myfb-all"><button type="button" class="vf-text-btn" data-fb="${fb.showAll ? 'less' : 'more'}">${fb.showAll ? '접기' : `전체 보기 (${fb.total})`}</button></div>` : '');
        }
        box.innerHTML = head + body;
    }
    // 피드백 한 개를 그 자리에서 펼쳐 보여 줌 (케이 요청: 다른 화면으로 넘어가지 않게)
    const FB_COACH_TEXT = [['coachGood', '잘하고 있는 점'], ['coachFix', '고쳐 볼 점'], ['coachNext', '다음 녹음 과제'], ['coachNote', '코치 한마디']];
    function fbDetailHtml(p, plan) {
        const post = plan.post || {};
        let h = '';
        if (post.content) h += `<div class="vf-fb-sec"><small>내가 남긴 글</small><p class="vf-fb-mine">${escHtml(post.content)}</p></div>`;
        const texts = FB_COACH_TEXT.filter(([k]) => post[k] && String(post[k]).trim());
        if (texts.length) h += `<div class="vf-fb-sec">${texts.map(([k, label]) => `<small>${label}</small><p>${escHtml(post[k])}</p>`).join('')}</div>`;
        const steps = (plan.steps || []).map((st, i) => [st, i]).filter(([st]) => st.scale || st.low || st.top || st.bpm || st.vowel || st.note || st.reps);
        if (steps.length) h += `<div class="vf-fb-sec"><small>코치가 만든 연습 루틴</small><ol class="vf-fb-steps">${steps.map(([st, i]) => planStepHtml(st, i)).join('')}</ol>
            ${steps.some(([st]) => planCanPlay(st)) ? '<p class="vf-myfb-hint">▶를 누르면 코치가 정한 스케일·시작 키·빠르기로 연습 화면이 열려요.</p>' : ''}</div>`;
        const cm = (post.comments || []).filter(c => c && c.text);
        if (cm.length) h += `<div class="vf-fb-sec"><small>주고받은 말 ${cm.length}개</small>${cm.slice(-3).map(c => `<p class="vf-fb-cmt${c.by === 'author' ? ' me' : ''}"><b>${c.by === 'author' ? '나' : '코치'}</b> ${escHtml(c.text)}</p>`).join('')}</div>`;
        if (!p.planned && !texts.length) h += '<p class="vf-myfb-empty">코치가 아직 답을 쓰고 있어요. 답이 오면 여기에 루틴이 보여요.</p>';
        h += '<button type="button" class="vf-text-btn vf-fb-more" data-fb="all">녹음 올리기·답글은 코치 피드백 화면에서</button>';
        return `<div class="vf-fb-detail">${h}</div>`;
    }
    async function onMyFeedbackClick(e) {
        const b = e.target.closest('button');
        if (!b) return;
        tap();
        if (b.dataset.fb === 'all') { switchTab('practice'); return; }
        // 전체 보기: 화면을 바꾸지 않고 그 자리에서 나머지도 펼침 (케이 요청)
        if (b.dataset.fb === 'more' || b.dataset.fb === 'less') {
            fb.showAll = b.dataset.fb === 'more';
            fb.posts = fb.showAll ? fb.all : fb.all.slice(0, 3);
            if (!fb.showAll && fb.open && !fb.posts.some(x => x.id === fb.open)) fb.open = null;
            renderMyFeedback();
            return;
        }
        if (b.dataset.fb === 'toggle') { fb.folded = !fb.folded; store.set('fbFolded', fb.folded ? '1' : '0'); renderMyFeedback(); return; }
        if (b.dataset.step != null) {
            const plan = fb.plans[fb.open];
            if (plan && plan.steps[+b.dataset.step]) goPlanStep(plan.steps[+b.dataset.step]);
            return;
        }
        const id = b.dataset.fbId;
        if (!id) return;
        const p = (fb.posts || []).find(x => x.id === id);
        if (!p) return;
        if (fb.open === id) { fb.open = null; renderMyFeedback(); return; }
        fb.open = id;
        if (!fb.plans[id] || fb.plans[id].err) {
            fb.loading = id; renderMyFeedback();
            try {
                const r = await fbCall({ action: 'open', id });
                fb.plans[id] = { steps: (r.post && r.post.plan) || [], post: r.post || {} };
            } catch (err) { fb.plans[id] = { err: '피드백을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.' }; }
            fb.loading = '';
        }
        renderMyFeedback();
    }
    // 플랜 한 칸 → 발성 연습(스케일·시작 키·빠르기 적용) 또는 리프. 코치 피드백 화면의 '이 설정으로 연습하기'와 같은 동작
    function goPlanStep(st) {
        try {
            if (typeof isPlaying !== 'undefined' && isPlaying && typeof stopEx === 'function') stopEx();
            if (st.scale === 'riff') { switchTab('riff'); return; }
            if (typeof resetToStart === 'function') resetToStart();
            switchTab('exercise');
            if (typeof setScaleType === 'function') setScaleType(st.scale);
            try { if (typeof closeScaleSheet === 'function') closeScaleSheet(); } catch (e) {}
            if (st.bpm && typeof updateBPM === 'function') { updateBPM(st.bpm); const sl = document.getElementById('bpm-slider'); if (sl) sl.value = st.bpm; }
            const m = String(st.low || '').match(/^([A-G]#?)(\d)$/);
            if (m && typeof getKeys === 'function' && typeof selKey === 'function') {
                const midi = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'].indexOf(m[1]) + (+m[2] + 1) * 12;
                const keys = getKeys();
                let best = 0;
                keys.forEach((k, i) => { if (Math.abs(k.midi - midi) < Math.abs(keys[best].midi - midi)) best = i; });
                if (keys.length) selKey(best);
            }
            appToast('코치가 정한 설정을 넣었어요. 시작을 눌러 연습해요.');
        } catch (e) { console.warn('[app] plan step', e); }
    }

    function buildToday() {
        const s = el(`<section id="today-section" class="section">
            <div class="vf-cond-slot"></div>
            <!-- 큰 워밍업 시작 버튼 줄은 뺌 (케이 요청: 루틴 화면에 같은 게 있음) -->
            <div class="vf-myfb" aria-live="polite"></div>
            <div class="vf-day">
                <div class="vf-day-head"><span class="vf-kicker">${ICON.wave}<span>TODAY</span></span><b>오늘 연습</b></div>
                <div class="vf-day-nums"></div>
                <div class="vf-week">
                    <div class="vf-week-top"><b>이번 주</b><span class="vf-week-n"></span></div>
                    <div class="vf-week-days" aria-hidden="true"></div>
                </div>
                <p class="vf-day-yest"></p>
                <p class="vf-day-hint"></p>
            </div>
        </section>`);
        s.querySelectorAll('[data-goal]').forEach(b => b.addEventListener('click', () => {
            tap(); weekGoal = +b.dataset.goal; store.set('weekGoal', String(weekGoal)); renderTodaySummary();
        }));
        s.querySelector('.vf-myfb').addEventListener('click', onMyFeedbackClick);
        return s;
    }
    function tutCount() { return TUT.filter(([k]) => tut[k]).length; }
    function renderTutorial() {
        const box = document.querySelector('#today-section .vf-tut');
        if (!box) return;
        const n = tutCount(), all = n === TUT.length;
        const nextKey = (TUT.find(([k]) => !tut[k]) || [])[0];
        const open = all ? !!tutOpen : true;
        box.classList.toggle('is-done', all);
        box.innerHTML = `
            <div class="vf-tut-head">
                <div><span class="vf-tut-k">${all ? '기초 5단계 완료' : '처음이라면 여기부터'}</span>
                <b>${all ? '다섯 가지를 모두 해 봤어요' : '하나씩 따라 하면 쓰는 법을 다 알게 돼요'}</b></div>
                <span class="vf-tut-n">${n}/${TUT.length}</span>
            </div>
            <div class="vf-tut-bar" aria-hidden="true"><i style="width:${n / TUT.length * 100}%"></i></div>
            ${open ? `<ol class="vf-tut-list">${!all && n ? `<li class="vf-tut-donesum">
                    <span class="vf-tut-dot">${ICON.check}</span>
                    <div class="vf-tut-txt"><b>해 본 단계 ${n}개</b></div>
                    <button type="button" class="vf-tut-again vf-tut-showdone" aria-expanded="${tutShowDone}">${tutShowDone ? '접기' : '보기'}${ICON.chevron}</button>
                </li>` : ''}${TUT.map(([k, t, d, go], i) => {
                const done = !!tut[k], now = k === nextKey;
                if (done && !all && !tutShowDone) return '';
                return `<li class="${done ? 'done' : ''}${now ? ' now' : ''}">
                    <span class="vf-tut-dot">${done ? ICON.check : i + 1}</span>
                    <div class="vf-tut-txt"><b>${t}</b>${now ? `<p>${d}</p>${go ? `<button type="button" class="btn btn-purple vf-tut-go" data-go="${k}">${go}</button>` : ''}` : ''}</div>
                    ${now ? '' : `<button type="button" class="vf-tut-again" data-go="${k}" aria-label="${t} ${done ? '다시 하기' : '바로 가기'}">${done ? '다시' : '가기'}${ICON.chevron}</button>`}
                </li>`; }).join('')}</ol>` : ''}
            ${all ? `<button type="button" class="vf-text-btn vf-tut-toggle">${open ? '접기' : '5단계 다시 보기'}</button>` : ''}`;
    }
    function tutDone(k) {
        if (tut[k]) return;
        tut[k] = 1;
        store.set('tutorial', JSON.stringify(tut));
        renderTutorial();
    }
    async function setupTutorial() {
        try { tut = JSON.parse(await store.get('tutorial') || '{}') || {}; } catch (e) { tut = {}; }
        { const g = parseInt(await store.get('weekGoal') || '', 10); if (g >= 1 && g <= 7) weekGoal = g; }
        // 앞 버전부터 쓰던 사람: 이미 해 본 것은 체크해 둔다
        if (!tut.routine && Object.values(practiceLog).some(a => a && a.length)) tut.routine = 1;
        window.addEventListener('vf:pitch', e => { if (e.detail && current === 'pitch') tutDone('pitch'); });
        const ex = document.getElementById('play-btn');
        if (ex) new MutationObserver(() => { if (ex.classList.contains('btn-red')) tutDone('exercise'); })
            .observe(ex, { attributes: true, attributeFilter: ['class'] });
        renderTutorial();
    }
    function renderTodaySummary() {
        const box = document.querySelector('#today-section .vf-day-nums');
        if (!box) return;
        const today = practiceLog[dayKey()] || [];
        const done = ROUTINE_IDS.filter(id => today.includes(id)).length;
        const streak = streakDays();
        // 목 컨디션 지수: 최근 7일 동안 고른 목 상태의 평균 (좋음 100 · 보통 60 · 피곤함 20점, 고른 날만)
        const ci = condIndex();
        box.innerHTML = `<div><b>${streak}<i>일</i></b><span>연속 연습</span></div>
            <div class="vf-ci${ci ? ' vf-ci-' + ci.level : ''}"><b>${ci ? ci.score + '<i>점</i>' : '–'}</b><span>목 컨디션 지수</span><small>${ci ? `최근 7일 중 ${ci.days}일 평균 · ${CONDITIONS[ci.level].label}` : '목 상태를 고르면 계산돼요'}</small></div>`;
        renderQuick(today);
        const go = document.querySelector('#today-section .vf-day-go');
        // 34차: 목 상태를 골랐으면 아직 안 한 다음 추천 루틴을 바로 연다
        const next = nextRecommended();
        const c = CONDITIONS[condition];
        if (go) {
            go.dataset.next = next || '';
            if (!c && done > 0 && !today.includes('cooldown')) go.dataset.next = 'cooldown';
            go.textContent = go.dataset.next === 'cooldown' && !next ? '쿨다운으로 마무리하기' : next ? `${ROUTINE_NAMES[next]} 시작하기` : c ? '추천 루틴을 다 했어요 · 루틴 보기' : done ? '루틴 이어서 하기' : '루틴 시작하기';
        }
        renderWeekAndYesterday();
        const hint = document.querySelector('#today-section .vf-day-hint');
        const coolLeft = !c && done > 0 && !today.includes('cooldown');
        if (hint) hint.textContent = coolLeft ? '오늘 연습을 마칠 때는 쿨다운으로 3~5분 정리해 주세요.' : c ? (next ? `오늘 '${c.label}' 추천 ${c.rec.length}개 중 ${c.rec.filter(id => today.includes(id)).length}개 했어요` : `오늘 '${c.label}' 추천 루틴을 모두 했어요. 수고했어요!`) : '위에서 목 상태를 고르면 오늘 할 루틴을 골라 드려요';
    }
    // 40차: 어제 한 것과 그날 목 상태 한 줄 (오늘 강도를 정하는 데 참고), 피곤함이 잦으면 쉬어 가기 안내
    // 41차: 이번 주(월~일) 연습한 날과 주간 목표
    let weekGoal = 4;
    function renderWeekAndYesterday() {
        const wk = document.querySelector('#today-section .vf-week');
        if (wk) {
            const now = new Date(), mon = new Date(now);
            mon.setDate(now.getDate() - ((now.getDay() + 6) % 7));
            const days = [...Array(7)].map((_, i) => { const d = new Date(mon); d.setDate(mon.getDate() + i); return d; });
            const did = d => (practiceLog[dayKey(d)] || []).length > 0 || minutesOf(d) > 0;
            const n = days.filter(did).length;
            // 주간 목표는 뺌 (케이 요청): 이번 주 연습한 날 수만
            wk.querySelector('.vf-week-n').textContent = `${n}일 연습`;
            wk.querySelector('.vf-week-n').setAttribute('aria-label', `이번 주 ${n}일 연습`);
            wk.querySelector('.vf-week-days').innerHTML = days.map(d => `<i class="${did(d) ? 'on' : ''}${dayKey(d) === dayKey() ? ' today' : ''}"><small>${WEEKDAY[d.getDay()]}</small></i>`).join('');
            wk.querySelectorAll('[data-goal]').forEach(b => { const on = +b.dataset.goal === weekGoal; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); });
        }
        const y = document.querySelector('#today-section .vf-day-yest');
        if (y) {
            const d = new Date(); d.setDate(d.getDate() - 1);
            const k = dayKey(d), ids = practiceLog[k] || [], m = minutesOf(d), c = condLog[k];
            const tired = [...Array(7)].map((_, i) => { const x = new Date(); x.setDate(x.getDate() - i); return condLog[dayKey(x)]; }).filter(v => v === 'tired').length;
            const parts = [];
            if (ids.length) parts.push(ids.map(id => ROUTINE_NAMES[id] || id).join('·'));
            if (m) parts.push(`${m}분`);
            if (c && CONDITIONS[c]) parts.push(`목 상태 ${CONDITIONS[c].label}`);
            y.textContent = parts.length ? `어제: ${parts.join(', ')}` : '';
            y.hidden = !parts.length;
            // 노란 '피곤함이 잦아요' 안내 박스는 오늘 화면에서 뺌 (케이 요청). 연습 기록 화면에는 그대로
        }
    }
    // 오늘의 큰 버튼: 오늘 아직 안 한 워밍업부터 (둘 다 했으면 쿨다운)
    function renderQuick(today) {
        const main = document.querySelector('#today-section .vf-quick-main');
        if (!main) return;
        const next = ['wu', 'wu2'].find(id => !today.includes(id)) || 'cooldown';
        main.dataset.wu = next;
        main.querySelector('b').textContent = next === 'cooldown' ? '쿨다운으로 마무리' : '워밍업 시작';
        main.querySelector('small').textContent = next === 'wu' ? '워밍업 1부터 바로 재생' : next === 'wu2' ? '워밍업 1을 했어요 · 워밍업 2 바로 재생' : '워밍업 두 개를 다 했어요';
        const sub = document.querySelector('#today-section .vf-quick-sub [data-wu]');
        if (sub) { const other = next === 'wu' ? 'wu2' : 'wu'; sub.dataset.wu = other; sub.textContent = other === 'wu' ? '워밍업 1 다시 하기' : '워밍업 2 하기'; }
    }
    const COND_SCORE = { good: 100, okay: 60, tired: 20 };
    function condIndex() {
        const vals = [];
        for (let i = 0; i < 7; i++) { const d = new Date(); d.setDate(d.getDate() - i); const c = condLog[dayKey(d)]; if (COND_SCORE[c] != null) vals.push(COND_SCORE[c]); }
        if (!vals.length) return null;
        const score = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
        return { score, days: vals.length, level: score >= 75 ? 'good' : score >= 45 ? 'okay' : 'tired' };
    }
    function nextRecommended() {
        const c = CONDITIONS[condition];
        if (!c) return null;
        const today = practiceLog[dayKey()] || [];
        return c.rec.find(id => !today.includes(id)) || null;
    }
    // 35차: 루틴 하나를 끝까지 하면 다음 추천 루틴을 아래에 잠깐 띄운다
    function setupNextUp() {
        ['wu', 'wu2', 'hv', 'lv'].forEach(id => {
            const btn = document.getElementById(id + '-play-btn');
            if (!btn) return;
            let startedAt = 0;
            new MutationObserver(() => {
                const red = btn.classList.contains('btn-red');
                if (red && !startedAt) startedAt = Date.now();
                else if (!red && startedAt) {
                    const long = Date.now() - startedAt > 25000;
                    startedAt = 0;
                    if (long && current === 'routine') setTimeout(() => showNextUp(id), 300);
                }
            }).observe(btn, { attributes: true, attributeFilter: ['class'] });
        });
    }
    function showNextUp(doneId) {
        const old = document.querySelector('.vf-nextup');
        if (old) old.remove();
        const next = nextRecommended();
        const box = el(`<div class="vf-nextup" role="status">
            <div class="vf-nextup-txt"><b></b><span></span></div>
            ${next ? '<button type="button" class="btn btn-purple vf-nextup-go">시작</button>' : ''}
            <button type="button" class="vf-nextup-x" aria-label="닫기">${ICON.close}</button>
        </div>`);
        box.querySelector('b').textContent = `${ROUTINE_NAMES[doneId] || '루틴'} 끝!`;
        const coolDone = (practiceLog[dayKey()] || []).includes('cooldown');
        box.querySelector('span').textContent = next ? `다음 추천: ${ROUTINE_NAMES[next]}` : condition ? '오늘 추천 루틴을 모두 했어요' : coolDone ? '목이 편하면 다음 루틴도 해 보세요' : '마칠 때는 쿨다운으로 정리해 주세요';
        const close = () => box.remove();
        box.querySelector('.vf-nextup-x').addEventListener('click', () => { tap(); close(); });
        const go = box.querySelector('.vf-nextup-go');
        if (go) go.addEventListener('click', () => { tap(); close(); openRoutine(next); });
        document.body.appendChild(box);
        setTimeout(close, 12000);
    }
    function renderCondMini() {
        const mini = document.querySelector('.vf-cond-mini');
        if (!mini) return;
        const c = CONDITIONS[condition];
        mini.querySelector('.vf-cond-mini-txt').innerHTML = c
            ? `오늘 목 상태 <b class="vf-hist-cond vf-cond-${condition}">${c.label}</b> · 추천 루틴에 표시했어요`
            : '오늘 목 상태를 고르면 해 볼 루틴을 표시해 드려요';
        mini.querySelector('.vf-cond-mini-go').textContent = c ? '바꾸기' : '고르러 가기';
    }

    // ───────────────────────── 화면마다 '이 화면은 뭐 하는 곳' 한 줄 ─────────────────────────
    const GUIDE = {
        // 루틴·발성 연습 맨 위 안내 박스와 '따라 하기' 버튼은 뺌 (케이 요청). 사용법은 앱 바의 ? 버튼에 그대로
        // 리프·녹음 맨 위 안내 박스와 '따라 하기'도 뺌 (케이 요청)
        more: '연습 기록, 레슨 과제, 코치 피드백, 코노대결, 설정이 모여 있어요.',
    };
    // ? 사용법 창 아래 '지금 해 보기' 버튼
    const GO = {
        routine: ['워밍업 1 펼치기', () => openRoutine('wu')],
    };
    function addGuides() {
        Object.entries(GUIDE).forEach(([id, txt]) => {
            const sec = document.getElementById(id + '-section');
            if (!sec || sec.querySelector(':scope > .vf-guide')) return;
            const g = el(`<div class="vf-guide"><p></p>${HELP[id] ? `<button type="button" class="vf-guide-btn">따라 하기</button>` : ''}</div>`);
            g.querySelector('p').textContent = txt;
            const b = g.querySelector('button');
            if (b) b.addEventListener('click', () => { tap(); showHelp(id); });
            sec.prepend(g);
        });
    }

    // ───────────────────────── 시작 ─────────────────────────
    let started = false;
    async function start() {
        if (started) return;
        started = true;
        await setupMicGuide();
        buildChrome();
        tidyWebNotes();
        cleanLabels();
        routineRows();
        watchButtons();
        routineHero();
        simplifyPlayback();
        routineSettings();
        scaleNote();
        keyFold();
        scaleFold();
        exerciseKeyboard();
        studioHero();
        selfcheckPolish();
        notesPolish();
        specPolish();
        await setupRiffFilter();
        await loadLog();
        await setupPracticeTime();
        trackPractice();
        await setupTutorial();
        await setupCondition();
        { const last = await store.get('lastRoutine'); if (last) renderResume(last); }
        await setupRange();
        wrapSwitchTab();
        wrapServerInit('practice');
        wrapServerInit('kono');
        bindExternalLinks();
        setupAudioSession();
        await setupAccount();
        setupCapture();
        setupNextUp();
        await setupAbNotes();
        await setupLesson();
        await setupHold();
        await setupRemember();
        setupReminder();
        addGuides();
        window.switchTab('today');

        applyFont(await store.get('fontSize'), false);
        applyTheme(await store.get('theme'), false);
        const v = await store.get('voice');
        if (v) applyVoice(v, false);
        restoreKey();
        const done = await store.get('introDone');
        if (!done) showIntro();

        // 안드로이드 뒤로 가기: 더보기 하위 화면 → 더보기, 다른 탭 → 루틴
        document.addEventListener('backbutton', () => {});
        // iOS 기본 브리지는 리스너 핸들을 바로 반환하고, registerPlugin은 Promise를 반환한다.
        const App = plugin('App');
        if (App && platform === 'android') {
            Promise.resolve(App.addListener('backButton', () => {
                const info = SCREENS[current] || {};
                if (document.querySelector('.vf-intro')) return;
                if (closeTopLayer()) return; // 52차: 열린 안내 창·설명 창부터 닫기
                if (info.back) switchTab('more');
                else if (current !== 'today') switchTab('today');
                else App.exitApp();
            })).catch(() => {});
        }
        // 안드로이드 아래쪽 내비게이션 막대: 하단 탭이 흰색이라 버튼을 어두운 색으로 (설정의 DARK는 위쪽 남색 바 기준)
        if (platform === 'android') {
            try {
                const Bars = plugin('SystemBars');
                if (Bars && Bars.setStyle) Promise.resolve(Bars.setStyle({ style: 'LIGHT', bar: 'NavigationBar' })).catch(() => {});
            } catch (e) {}
        }
        // 미리보기 자동 갱신으로 메모리에 남은 비교 녹음을 잃지 않게 한다.
        if (App) {
            let leftAt = 0;
            // 권한 창에서도 잠시 비활성화될 수 있다. 실제 백그라운드 전환은 pause로 구분한다.
            Promise.resolve(App.addListener('pause', () => stopRecording())).catch(() => {});
            Promise.resolve(App.addListener('appStateChange', st => {
                nativeActive = st.isActive;
                if (!nativeActive) {
                    leftAt = Date.now();
                    if (rec?.retryPending) stopRecording();
                    return;
                }
                if (LIVE && leftAt && Date.now() - leftAt > 30000 && !micBusy() && !takes.before && !takes.after) location.reload();
                leftAt = 0;
            })).catch(() => {});
        }
        if (Splash) setTimeout(() => Splash.hide().catch(() => {}), 150);
    }

    // 52차: 안드로이드 뒤로 가기를 누르면 화면을 바꾸기 전에 열린 창부터 닫는다
    function closeTopLayer() {
        const sheet = document.querySelector('.vf-sheet');
        if (sheet) { const x = sheet.querySelector('[data-act="no"], .vf-sheet-x'); if (x) x.click(); else sheet.remove(); return true; }
        const nu = document.querySelector('.vf-nextup');
        if (nu) { nu.remove(); return true; }
        const ss = document.getElementById('scale-sheet');
        if (ss && ss.classList.contains('open') && typeof window.closeScaleSheet === 'function') { window.closeScaleSheet(); return true; }
        const bo = document.getElementById('booking-overlay');
        if (bo && bo.classList.contains('open') && typeof window.closeBookingModal === 'function') { window.closeBookingModal(); return true; }
        const tv = document.getElementById('riff-train-view');
        if (current === 'riff' && tv && tv.style.display !== 'none' && typeof window.riffBackToList === 'function') { window.riffBackToList(); return true; }
        return false;
    }
    window.vfCloseTopLayer = closeTopLayer; // 점검용

    // 45차: 시작 중 오류가 나도 시작 화면(스플래시)에 멈춰 있지 않게 하고, 다시 불러오기 안내를 띄운다
    async function startSafe() {
        try { await start(); }
        catch (e) {
            console.error('[app] start failed', e);
            try { if (Splash) Splash.hide().catch(() => {}); } catch (x) {}
            showStartError();
        }
    }
    function showStartError() {
        if (document.querySelector('.vf-crash')) return;
        const box = document.createElement('div');
        box.className = 'vf-crash';
        box.setAttribute('role', 'alertdialog');
        box.innerHTML = '<div class="vf-crash-card"><b>화면을 불러오지 못했어요</b><p>잠시 후 다시 불러와 주세요. 계속 그러면 앱을 완전히 닫았다가 다시 열어 주세요. 연습 기록은 그대로 있어요.</p><button type="button" class="btn btn-purple">다시 불러오기</button></div>';
        box.querySelector('button').addEventListener('click', () => location.reload());
        document.body.appendChild(box);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startSafe);
    else startSafe();
})();
