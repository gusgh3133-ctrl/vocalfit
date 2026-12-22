/* ════════════════════════════════════════════════════════════════
   🔧 보컬 루틴 관리자 편집
   - 일반 사용자: 저장된 루틴 설정을 불러와 반영만 함 (항목 클릭 = 재생, 그대로)
   - 관리자(개인 피드백과 같은 관리자 비밀번호): 루틴마다 '수정하기'
     항목 네모 칸 선택 → 발음·이름·설명·스케일·시작음(남/여)·순서, 카테고리 제목
   - 저장: /api/routines (관리자 비밀번호 확인은 서버에서)
   ════════════════════════════════════════════════════════════════ */
(function () {
    const API = '/api/routines';
    const ADMIN_KEY = 'vfPracticeAdmin';      // 개인 피드백 관리자 모드와 공유
    const R = {
        wu:  { arr: () => WARMUP_STEPS,  render: () => renderWuSteps(),  stop: () => wuStop(),  active: () => wuActive || warmupPending.has('wu'),  play: 'wu-play-btn',  rewind: () => { wuStepIdx = 0; } },
        wu2: { arr: () => WARMUP2_STEPS, render: () => renderWu2Steps(), stop: () => wu2Stop(), active: () => wu2Active || warmupPending.has('wu2'), play: 'wu2-play-btn', rewind: () => { wu2StepIdx = 0; } },
        hv:  { arr: () => HEAVY_STEPS,   render: () => renderHvSteps(),  stop: () => hvStop(),  active: () => hvActive,  play: 'hv-play-btn' },
        lv:  { arr: () => LIGHT_STEPS,   render: () => renderLvSteps(),  stop: () => lvStop(),  active: () => lvActive,  play: 'lv-play-btn' },
    };
    const IDS = Object.keys(R);
    const isWarmup = id => id === 'wu' || id === 'wu2';
    // 루틴별 기본 음역(코드에 있는 값) — 시작음은 이 안에서만 고를 수 있음
    const RANGE_DEF = { wu: () => WU_DEFAULTS, wu2: () => WU2_DEFAULTS, hv: () => HV_DEFAULTS, lv: () => LV_DEFAULTS };
    function validRange(id, voice, sType) {
        const d = RANGE_DEF[id]()[voice];
        if (id === 'hv' && sType === 'desc') return [d.lowDesc, d.highDesc];
        const is1358 = sType === '1358' || sType === '1358s';
        return is1358 ? [d.low1358, d.high1358] : [d.low, d.high];
    }
    // 스케일을 바꿔 시작음이 새 음역 밖이 되면 '기본'으로 되돌림
    function fitStart(id, s) {
        if (!s.start) { s.start = { male: null, female: null }; return ''; }
        const out = [];
        ['male', 'female'].forEach(v => {
            const m = s.start[v];
            if (typeof m !== 'number') return;
            const [lo, hi] = validRange(id, v, s.scaleType);
            if (m < lo || m > hi) { s.start[v] = null; out.push(v === 'male' ? '남성' : '여성'); }
        });
        return out.length ? `${out.join('·')} 시작음이 새 스케일 음역 밖이라 '기본'으로 바꿨어요.` : '';
    }
    const SYLLABLES = ['Lip Trill', 'Woo', 'Mum', 'Nay', 'Goo', 'Nuh', 'Noh', 'Mam', 'Bub', 'Goog', 'Hoh', 'Mah', 'Hum', 'Nan', 'Geg'];
    const SYL_LABEL = { 'Lip Trill': '립트릴 (Lip Trill)', Woo: 'Woo(우)', Mum: 'Mum(멈)', Nay: 'Nay(네이)', Goo: 'Goo(구)', Nuh: 'Nuh(너)',
        Noh: 'Noh(노)', Mam: 'Mam(맘)', Bub: 'Bub(뻡)', Goog: 'Goog(꾹)', Hoh: 'Hoh(호)', Mah: 'Mah(마)', Hum: 'Hum(허밍)', Nan: 'Nan(난)', Geg: 'Geg(껙)' };
    // ── 발음 조합 (영어 표기 기반) ──
    // 사이트 기존 표기에서 확인한 것: Mum(멈) Nay(네이) Goo(구) Nuh(너) Noh(노) Mam(맘) Bub(뻡) Goog(꾹) Hoh(호) Mah(마) Hum(허밍) Nan(난) Geg(껙) Woo(우)
    // → 영어 글자 하나가 한국어 평·경·격음과 1:1로 대응하지 않음(G가 구/꾹/껙 모두). 그래서 '자음 느낌'은 철자와 따로 메모로 저장.
    // 아래 모음 철자와 끝소리 규칙은 기존 표기를 따른 '가정'이며, 결과는 항상 화면에 보여 주고 직접 고칠 수 있게 함.
    // 자음: [저장 id, 철자, 소리 힌트(영어 예시 단어)]. 힌트는 영어 소리 설명이며 한국어 자음과 1:1 대응이 아님.
    // Th는 영어에서 철자가 같아도 무성(think)·유성(this) 두 소리가 있어 따로 고르게 하고, 철자는 둘 다 'Th'로 둠(가정).
    const CONS_GROUPS = [
        ['입술', [['M', 'M', 'me'], ['B', 'B', 'be'], ['P', 'P', 'pea'], ['W', 'W', 'we']]],
        ['입술·이', [['F', 'F', 'fee'], ['V', 'V', 'vee']]],
        ['이·혀', [['Th', 'Th', 'think'], ['Th_v', 'Th', 'this']]],
        ['혀끝', [['N', 'N', 'knee'], ['D', 'D', 'dee'], ['T', 'T', 'tea'], ['L', 'L', 'lee'], ['R', 'R', 'ree']]],
        ['마찰', [['S', 'S', 'see'], ['Z', 'Z', 'zee'], ['Sh', 'Sh', 'she'], ['Zh', 'Zh', 'measure']]],
        ['파찰', [['Ch', 'Ch', 'cheese'], ['J', 'J', 'gee']]],
        ['혀 뒤', [['G', 'G', 'go'], ['K', 'K', 'key'], ['Ng', 'Ng', 'sing']]],
        ['숨·반모음', [['H', 'H', 'he'], ['Y', 'Y', 'yes']]],
    ];
    const CONS = Object.fromEntries(CONS_GROUPS.flatMap(([, l]) => l.map(([id, sp, hint]) => [id, { sp, hint }])));
    const CONS_NOTE = { Th: '무성 Th·think', Th_v: '유성 Th·this' };
    const VOWELS = [   // [id, 단독 철자, 끝소리 앞 철자, 참고 읽기]
        ['ee', 'ee', 'ee', '이'], ['eh', 'eh', 'e', '에'], ['ah', 'ah', 'a', '아'], ['oh', 'oh', 'o', '오'], ['oo', 'oo', 'oo', '우'],
        ['uh', 'uh', 'u', '어'], ['ay', 'ay', 'ay', '에이'], ['weh', 'weh', 'we', '웨'], ['wee', 'wee', 'wee', '위'],
    ];
    const ENDS = ['', 'm', 'n', 'ng', 'g', 'b', 'd', 't', 'k', 'p', 'l', 's'];
    const FEELS = [['', '없음'], ['soft', '평음 느낌 (예: 브)'], ['tense', '경음 느낌 (예: 쁘)'], ['aspirated', '격음 느낌 (예: 프)']];
    const FEEL_SHORT = { soft: '평음 느낌', tense: '경음 느낌', aspirated: '격음 느낌' };
    function buildSyllable(pr) {
        const v = VOWELS.find(x => x[0] === pr.v); if (!v) return '';
        const end = ENDS.includes(pr.end) ? pr.end : '';
        let core = end ? v[2] : v[1];
        const c = (CONS[pr.c] && CONS[pr.c].sp) || '';
        let w = c + core + end;
        // 자음 W 뒤에 w로 시작하는 모음이 오면 겹치지 않게 (W + weh → Weh)
        if (pr.c === 'W' && /^w/.test(core)) w = core + end;
        return w.charAt(0).toUpperCase() + w.slice(1);
    }
    const SCALE_TYPES = ['1.5oct', '2.0oct', '1358', '1358s', '1358r', '5tone', 'broken', '1358rd', 'desc'];
    const NOTE_N = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
    const NOTE_K = ['도', '도#', '레', '레#', '미', '파', '파#', '솔', '솔#', '라', '라#', '시'];
    const noteLabel = m => NOTE_N[m % 12] + (Math.floor(m / 12) - 1);

    const clone = o => JSON.parse(JSON.stringify(o));
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const adminPw = () => { try { return sessionStorage.getItem(ADMIN_KEY) || ''; } catch { return ''; } };
    const setAdminPw = v => { try { v ? sessionStorage.setItem(ADMIN_KEY, v) : sessionStorage.removeItem(ADMIN_KEY); } catch {} };
    const scaleName = t => { try { return (SCALE_DATA[t] && SCALE_DATA[t].name) || t; } catch { return t; } };
    const scaleSum = t => { try { return (SCALE_DATA[t] && SCALE_DATA[t].summary) || ''; } catch { return ''; } };

    // 기본값(코드에 들어 있는 원래 루틴) 보관
    const DEFAULTS = {};
    IDS.forEach(id => {
        DEFAULTS[id] = { title: getTitle(id), steps: clone(R[id].arr()).map(s => ({ ...s, start: { male: null, female: null } })) };
    });
    let saved = {};          // 서버에 저장된 설정
    const applied = { ...DEFAULTS }; // 최초 재생 목록에는 선택 필드인 start가 없을 수 있다.
    let loadState = 'idle';
    const S = { editing: null, sel: 0, draft: null, busy: false, msg: '', ask: false };

    function header(id) { const b = document.getElementById(id + '-body'); return b && b.parentElement.querySelector('.accordion-title'); }
    function titleNode(id) { const h = header(id); return h && [...h.childNodes].find(n => n.nodeType === 3 && n.textContent.trim()); }
    // vf-plus.js가 제목을 .vf-row-name으로 다시 그리는 경우와 원래 텍스트 둘 다 지원
    function getTitle(id) {
        const h = header(id); if (!h) return '';
        const nm = h.querySelector('.vf-row-name');
        if (nm) return nm.textContent.trim();
        const tn = titleNode(id); return tn ? parseTitle(tn.textContent) : '';
    }
    function setTitle(id, title) {
        const h = header(id); if (!h) return;
        const nm = h.querySelector('.vf-row-name');
        if (nm) { nm.textContent = title; return; }
        const tn = titleNode(id);
        if (tn) tn.textContent = `🎯 ${routineNo(id)}. ${title}\n                    `;
    }
    function parseTitle(t) { return t.replace(/^\s*🎯\s*\d+\.\s*/, '').trim(); }
    function routineNo(id) { return IDS.indexOf(id) + 1; }

    // 이전 형식의 start, pron은 선택 사항. 짧은 루틴도 그대로 사용한다.
    function validSteps(steps) {
        return Array.isArray(steps) && steps.length > 0 && steps.length <= 20 &&
            steps.every(s => typeof s?.name === 'string' && s.name.trim() &&
                typeof s.syllable === 'string' && s.syllable.trim() && SCALE_TYPES.includes(s.scaleType));
    }
    function currentRoutine(id) {
        return validSteps(saved[id]?.steps) ? saved[id] : DEFAULTS[id];
    }
    function dirty() {
        return S.editing && JSON.stringify(S.draft) !== JSON.stringify(currentRoutine(S.editing));
    }

    // ── 설정 반영 (배열은 기존 참조를 유지한 채 내용만 바꿈) ──
    function apply(id) {
        const src = currentRoutine(id);
        const arr = R[id].arr();
        if (JSON.stringify(applied[id].steps) !== JSON.stringify(src.steps)) {
            // 재생 중이던 단계나 준비 중인 피아노가 이전 순서를 참조하지 않도록 한다.
            if (R[id].active()) R[id].stop();
            R[id].rewind?.();
            arr.splice(0, arr.length, ...clone(src.steps));
            applied[id] = src;
        }
        setTitle(id, src.title || DEFAULTS[id].title);
        const badge = header(id) && header(id).querySelector('.routine-badge');
        if (badge && /자동 재생/.test(badge.textContent)) badge.textContent = `자동 재생 · ${arr.length}단계`;
        try { R[id].render(); } catch {}
    }

    async function call(body) {
        const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        let j = {}; try { j = await r.json(); } catch {}
        if (r.status === 403 && body.action === 'save') window.vfEndAdminSession(true);
        if (!r.ok) throw new Error(j.error || '연결이 불안정해요. 잠시 후 다시 시도해 주세요.');
        return j;
    }
    async function verifyAdmin() {
        const pw = adminPw(); if (!pw) return;
        try {
            const r = await fetch('/api/practice', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'admin', password: pw }) });
            if (r.status === 403 && pw === adminPw()) window.vfEndAdminSession(true);
        } catch {}
    }
    async function load() {
        if (S.editing || loadState === 'loading') return;
        loadState = 'loading';
        await verifyAdmin();
        try {
            const { config } = await call({ action: 'get' });
            if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error();
            saved = config;
            loadState = 'ready';
        } catch {
            // 마지막으로 확인한 목록을 유지하고, 불러오기 실패 시 기본값으로 덮어쓰지 않는다.
            loadState = 'failed';
        }
        IDS.forEach(apply);
        renderAdminBars();
    }

    // ── 관리자 진입 표시 ──
    function renderAdminBars() {
        const admin = !!adminPw();
        IDS.forEach(id => {
            const body = document.getElementById(id + '-body');
            if (!body) return;
            let bar = body.querySelector('.ra-bar');
            if (!bar) {
                bar = document.createElement('div'); bar.className = 'ra-bar';
                const list = document.getElementById(id + '-step-list');
                list.parentNode.insertBefore(bar, list);
            }
            const label = loadState === 'failed' ? '루틴 불러오기 실패 · 다시 시도' :
                loadState === 'ready' ? '✏️ 수정하기 <span>(관리자)</span>' : '루틴 불러오는 중…';
            bar.innerHTML = admin && S.editing !== id
                ? `<button class="ra-edit-btn" data-ra-edit="${id}" ${loadState === 'loading' ? 'disabled' : ''}>${label}</button>` : '';
            bar.style.display = admin && S.editing !== id ? '' : 'none';
        });
        let foot = document.getElementById('ra-foot');
        const sec = document.getElementById('routine-section');
        if (!foot && sec) { foot = document.createElement('div'); foot.id = 'ra-foot'; foot.className = 'ra-foot'; sec.appendChild(foot); }
        // 학생 화면에는 관리자 진입 버튼을 두지 않음. 관리자는 별도 주소(/vf-coach/)에서 로그인한 뒤에만 이 줄이 보임.
        if (foot) { foot.innerHTML = admin
            ? `<span>관리자 모드</span><button class="ra-link" data-ra="admin-out">로그아웃</button>` : '';
            foot.style.display = admin ? '' : 'none'; }
        bindAll();
    }

    // ── 편집기 ──
    window.addEventListener('vf-before-logout', e => {
        if (dirty() && !confirm('저장하지 않은 루틴 변경을 버리고 로그아웃할까요?')) e.preventDefault();
    });
    function clearAdminEditor() {
        S.ask = false; S.busy = false; S.msg = '';
        if (S.editing) closeEditor();
        else renderAdminBars();
    }
    window.addEventListener('vf-admin-logout', clearAdminEditor);
    window.addEventListener('pageshow', e => {
        if (e.persisted && !adminPw()) clearAdminEditor();
    });
    function openEditor(id) {
        if (!adminPw() || S.busy || S.editing === id) return;
        if (loadState === 'failed') return load();
        if (loadState !== 'ready') return;
        if (dirty() && !confirm('저장하지 않은 변경을 버리고 다른 루틴을 열까요?')) return;
        if (S.editing) closeEditor();
        if (R[id].active()) R[id].stop();
        S.editing = id; S.sel = 0; S.msg = '';
        S.draft = clone(currentRoutine(id));
        if (saved[id] && !validSteps(saved[id].steps)) S.msg = '저장된 항목을 읽지 못해 기본 루틴을 열었어요. 저장하기 전까지 기존 설정은 유지돼요.';
        const list = document.getElementById(id + '-step-list');
        list.style.display = 'none';
        const play = document.getElementById(R[id].play);
        if (play) play.disabled = true;
        renderEditor();
        renderAdminBars();
    }
    function closeEditor() {
        const id = S.editing; if (!id) return;
        const ed = document.getElementById('ra-editor');
        if (ed) ed.remove();
        document.getElementById(id + '-step-list').style.display = '';
        const play = document.getElementById(R[id].play);
        if (play) play.disabled = false;
        S.editing = null; S.draft = null;
        renderAdminBars();
    }
    function autoName(s) {
        const pr = s.pron || {};
        const read = pr.read ? pr.read.trim() : '';
        const feel = FEEL_SHORT[pr.feel] || '';
        const voicing = pr.mode === 'combo' && CONS_NOTE[pr.c] ? CONS_NOTE[pr.c] : '';
        const inParen = [read, voicing, feel].filter(Boolean).join(', ');
        const label = inParen ? `${s.syllable}(${inParen})` : (SYL_LABEL[s.syllable] || s.syllable);
        return `${label} – ${scaleName(s.scaleType)}`;
    }
    function pronMode(s) { return (s.pron && s.pron.mode) || (SYLLABLES.includes(s.syllable) ? 'preset' : 'custom'); }

    function comboUI(s) {
        const pr = s.pron || {};
        const c = pr.c || '', v = pr.v || '', end = pr.end || '';
        return `<div class="ra-combo">
            <div class="ra-sub">① 자음 <span>(없음 = 모음만)</span></div>
            <div class="ra-cons">
                <button class="ra-k${!c ? ' on' : ''}" data-ra-c="">없음</button>
                ${CONS_GROUPS.map(([g, list]) => `<span class="ra-kgrp"><span class="ra-kg">${g}</span>${list.map(([id, sp, hint]) => `<button class="ra-k ra-kc${c === id ? ' on' : ''}" data-ra-c="${id}" title="${esc(CONS_NOTE[id] || hint)}"><b>${sp}</b><i>${esc(hint)}</i></button>`).join('')}</span>`).join('')}
            </div>
            <div class="ra-sub">② 모음 <span>(작은 글씨는 참고 읽기)</span></div>
            <div class="ra-vows">${VOWELS.map(([id, sp, , ko]) => `<button class="ra-k ra-v${v === id ? ' on' : ''}" data-ra-v="${id}"><b>${sp}</b><i>${ko}</i></button>`).join('')}</div>
            <div class="ra-sub">③ 끝소리 (선택)</div>
            <div class="ra-ends">${ENDS.map(x => `<button class="ra-k${end === x ? ' on' : ''}" data-ra-end="${x}">${x || '없음'}</button>`).join('')}</div>
        </div>`;
    }
    function applyCombo(s) {
        const w = buildSyllable(s.pron);
        if (w) { s.syllable = w; s.name = autoName(s); }
    }

    function renderEditor() {
        const id = S.editing;
        if (!S.draft.steps[S.sel]) {
            S.draft = clone(currentRoutine(id));
            S.sel = 0;
            S.msg = '항목을 확인하지 못해 마지막으로 불러온 루틴을 복원했어요.';
        }
        const d = S.draft, s = d.steps[S.sel];
        let ed = document.getElementById('ra-editor');
        if (!ed) {
            ed = document.createElement('div'); ed.id = 'ra-editor'; ed.className = 'ra-editor';
            const list = document.getElementById(id + '-step-list');
            list.parentNode.insertBefore(ed, list);
        }
        const noteTiles = voice => {
            const [lo, hi] = validRange(id, voice, s.scaleType);
            const cur = s.start && s.start[voice];
            const none = typeof cur !== 'number';
            const notes = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
            return `<div class="ra-notes" role="radiogroup" aria-label="${voice === 'male' ? '남성' : '여성'} 시작음">
                <button class="ra-note ra-note-def${none ? ' on' : ''}" data-ra-note="${voice}" data-v="" aria-pressed="${none}"><b>기본</b><span>${noteLabel(lo)}~</span></button>
                ${notes.map(m => `<button class="ra-note${cur === m ? ' on' : ''}" data-ra-note="${voice}" data-v="${m}" aria-pressed="${cur === m}"><b>${noteLabel(m)}</b><span>${NOTE_K[m % 12]}</span></button>`).join('')}
            </div>`;
        };
        const sylKnown = SYLLABLES.includes(s.syllable);
        ed.innerHTML = `
            <div class="ra-head"><b>✏️ ${esc(DEFAULTS[id].title)} 수정</b><span>저장하기 전에는 학생 화면에 반영되지 않아요.</span></div>
            <label class="ra-l">카테고리 제목</label>
            <input class="ra-input" data-ra-f="title" maxlength="30" value="${esc(d.title)}" placeholder="${esc(DEFAULTS[id].title)}">

            <div class="ra-l" role="status">항목 ${d.steps.length}개 <span class="ra-sub">네모 칸을 눌러 고르세요</span></div>
            <div class="ra-tiles">${d.steps.map((x, i) => `
                <button class="ra-tile${i === S.sel ? ' on' : ''}" data-ra-sel="${i}" aria-pressed="${i === S.sel}">
                    <span class="ra-tile-no">${i + 1}</span>
                    <b>${esc(x.syllable)}</b>
                    <span class="ra-tile-sc">${esc(scaleName(x.scaleType))}</span>
                    ${x.start && (x.start.male != null || x.start.female != null) ? '<span class="ra-tile-dot" title="시작음 지정">●</span>' : ''}
                </button>`).join('')}</div>

            <div class="ra-panel">
                <div class="ra-panel-t">${S.sel + 1}번 항목 <span class="ra-sub">/ 총 ${d.steps.length}개</span></div>
                <div class="ra-order">
                    <button class="ra-mini" data-ra="up" ${S.sel === 0 ? 'disabled' : ''}>◀ 앞으로</button>
                    <button class="ra-mini" data-ra="down" ${S.sel === d.steps.length - 1 ? 'disabled' : ''}>뒤로 ▶</button>
                    ${isWarmup(id) ? `<button type="button" class="ra-mini ra-delete" data-ra="delete" aria-label="${S.sel + 1}번 항목 삭제" ${d.steps.length === 1 ? 'disabled' : ''}>항목 삭제</button>` : ''}
                </div>
                ${isWarmup(id) && d.steps.length === 1 ? '<div class="ra-sub">워밍업은 최소 1개 항목이 필요해요.</div>' : ''}

                <label class="ra-l">발음 <span class="ra-result">지금 표기: <b data-ra-result>${esc(s.syllable)}</b>${s.pron && (s.pron.read || s.pron.feel) ? ` <span>(${esc([s.pron.read, FEEL_SHORT[s.pron.feel]].filter(Boolean).join(', '))})</span>` : ''}</span></label>
                <div class="ra-seg">${[['preset', '프리셋'], ['combo', '자음+모음 조합'], ['custom', '직접 입력']].map(([k, t]) =>
                    `<button class="ra-seg-b${pronMode(s) === k ? ' on' : ''}" data-ra-mode="${k}">${t}</button>`).join('')}</div>
                ${pronMode(s) === 'preset' ? `
                <div class="ra-chips">${SYLLABLES.map(x => `<button class="ra-chip${s.syllable === x ? ' on' : ''}" data-ra-syl="${esc(x)}">${esc(x)}</button>`).join('')}</div>`
                : pronMode(s) === 'combo' ? comboUI(s) : `
                <input class="ra-input" data-ra-f="syllable" maxlength="20" value="${esc(s.syllable)}" placeholder="예: Ngah, Vee, Lip Roll">`}
                ${pronMode(s) !== 'preset' ? `<div class="ra-row ra-row-tight">
                    <div><span class="ra-sub">한글 읽기 (선택)</span><input class="ra-input" data-ra-pr="read" maxlength="10" value="${esc((s.pron && s.pron.read) || '')}" placeholder="예: 네이"></div>
                    <div><span class="ra-sub">자음 느낌 (선택 · 철자와 별개)</span><select class="ra-input" data-ra-pr="feel">${FEELS.map(([k, t]) => `<option value="${k}" ${((s.pron && s.pron.feel) || '') === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
                </div>` : ''}

                <label class="ra-l">스케일</label>
                <div class="ra-scales">${SCALE_TYPES.map(t => `<button class="ra-scale${s.scaleType === t ? ' on' : ''}" data-ra-scale="${t}"><b>${esc(scaleName(t))}</b><span>${esc(scaleSum(t))}</span></button>`).join('')}</div>

                <label class="ra-l">시작음</label>
                <div class="ra-voice-l">남성 <span class="ra-sub">${(() => { const [a, b] = validRange(id, 'male', s.scaleType); return `기본 음역 ${noteLabel(a)}~${noteLabel(b)}`; })()}</span></div>
                ${noteTiles('male')}
                <div class="ra-voice-l">여성 <span class="ra-sub">${(() => { const [a, b] = validRange(id, 'female', s.scaleType); return `기본 음역 ${noteLabel(a)}~${noteLabel(b)}`; })()}</span></div>
                ${noteTiles('female')}
                <div class="ra-sub">${s.scaleType === 'desc' && id === 'hv' ? '하행 스케일은 고른 음에서 내려와요. ' : ''}학생이 최저·최고음을 직접 고르면 학생 설정이 먼저 적용돼요.</div>

                <label class="ra-l">항목 이름</label>
                <input class="ra-input" data-ra-f="name" maxlength="60" value="${esc(s.name)}">
                <label class="ra-l">설명</label>
                <textarea class="ra-input ra-text" data-ra-f="desc" maxlength="200">${esc(s.desc)}</textarea>
            </div>

            ${S.msg ? `<div class="ra-msg${/못|맞지|없어요|있어야/.test(S.msg) ? ' err' : ''}">${esc(S.msg)}</div>` : ''}
            <div class="ra-actions">
                <button class="ra-mini" data-ra="cancel">취소</button>
                <button class="ra-mini" data-ra="defaults">원래 루틴 불러오기</button>
                <button class="btn btn-green ra-save" data-ra="save" ${S.busy ? 'disabled' : ''}>${S.busy ? '저장 중…' : '저장'}</button>
            </div>`;
        if (S.busy) ed.querySelectorAll('button, input, textarea, select').forEach(el => { el.disabled = true; });
        bindAll();
    }

    async function save() {
        if (!adminPw() || !S.editing || S.busy) return;
        const id = S.editing, d = S.draft;
        if (!validSteps(d.steps)) { S.msg = '항목은 1~20개여야 하고, 발음·이름·스케일이 있어야 해요.'; renderEditor(); return; }
        S.busy = true; S.msg = ''; renderEditor();
        try {
            const isDefault = JSON.stringify(d) === JSON.stringify(DEFAULTS[id]);
            const r = await call(isDefault
                ? { action: 'save', password: adminPw(), config: {}, reset: [id] }
                : { action: 'save', password: adminPw(), config: { [id]: d } });
            if (S.draft !== d) return;
            if (!r.config || typeof r.config !== 'object' || Array.isArray(r.config) ||
                (isDefault ? id in r.config : !validSteps(r.config[id]?.steps) || r.config[id].steps.length !== d.steps.length)) {
                throw new Error('저장 결과를 확인하지 못했어요. 다시 시도해 주세요.');
            }
            saved = r.config;
            S.busy = false;
            closeEditor();
            apply(id);
            flash(id, '저장했어요. 이미 열어 둔 학생 화면은 새로고침하면 반영돼요.');
        } catch (e) {
            if (S.draft !== d) return;
            S.busy = false; S.msg = e.message;
            if (!adminPw()) return clearAdminEditor();
            renderEditor();
        }
    }
    function flash(id, text) {
        const body = document.getElementById(id + '-body');
        const bar = body && body.querySelector('.ra-bar');
        if (!bar) return;
        const m = document.createElement('div'); m.className = 'ra-msg'; m.textContent = text;
        bar.after(m); setTimeout(() => m.remove(), 4000);
    }

    // ── 이벤트 ──
    function bindAll() {
        document.querySelectorAll('[data-ra-edit]').forEach(b => b.onclick = e => { e.stopPropagation(); openEditor(b.dataset.raEdit); });
        document.querySelectorAll('[data-ra]').forEach(b => b.onclick = e => { e.stopPropagation(); act(b.dataset.ra); });
        document.querySelectorAll('[data-ra-sel]').forEach(b => b.onclick = () => { S.sel = +b.dataset.raSel; renderEditor(); });
        document.querySelectorAll('[data-ra-syl]').forEach(b => b.onclick = () => {
            const s = S.draft.steps[S.sel]; s.syllable = b.dataset.raSyl; s.pron = { mode: 'preset' }; s.name = autoName(s); renderEditor(); });
        document.querySelectorAll('[data-ra-mode]').forEach(b => b.onclick = () => {
            const s = S.draft.steps[S.sel], m = b.dataset.raMode;
            const prev = s.pron || {};
            s.pron = { ...prev, mode: m };
            if (m === 'preset' && !SYLLABLES.includes(s.syllable)) { s.syllable = SYLLABLES[0]; s.pron = { mode: 'preset' }; s.name = autoName(s); }
            if (m === 'combo') { if (!s.pron.v) s.pron.v = 'ah'; applyCombo(s); }
            renderEditor(); });
        const comboSet = (k, val) => { const s = S.draft.steps[S.sel]; s.pron = { ...(s.pron || {}), mode: 'combo', [k]: val }; if (!s.pron.v) s.pron.v = 'ah'; applyCombo(s); renderEditor(); };
        document.querySelectorAll('[data-ra-c]').forEach(b => b.onclick = () => comboSet('c', b.dataset.raC));
        document.querySelectorAll('[data-ra-v]').forEach(b => b.onclick = () => comboSet('v', b.dataset.raV));
        document.querySelectorAll('[data-ra-end]').forEach(b => b.onclick = () => comboSet('end', b.dataset.raEnd));
        document.querySelectorAll('[data-ra-pr]').forEach(inp => inp.oninput = inp.onchange = () => {
            const s = S.draft.steps[S.sel]; s.pron = { ...(s.pron || {}), mode: pronMode(s), [inp.dataset.raPr]: inp.value.trim() };
            s.name = autoName(s);
            const nameInp = document.querySelector('[data-ra-f="name"]'); if (nameInp) nameInp.value = s.name;
            if (inp.tagName === 'SELECT') renderEditor(); });
        document.querySelectorAll('[data-ra-scale]').forEach(b => b.onclick = () => {
            const s = S.draft.steps[S.sel]; s.scaleType = b.dataset.raScale; s.name = autoName(s); S.msg = fitStart(S.editing, s); renderEditor(); });
        document.querySelectorAll('[data-ra-note]').forEach(b => b.onclick = () => {
            const s = S.draft.steps[S.sel]; s.start = s.start || { male: null, female: null };
            s.start[b.dataset.raNote] = b.dataset.v === '' ? null : +b.dataset.v; S.msg = ''; renderEditor(); });
        document.querySelectorAll('[data-ra-f]').forEach(inp => inp.oninput = () => {
            const f = inp.dataset.raF;
            if (f === 'title') { S.draft.title = inp.value; return; }
            const s = S.draft.steps[S.sel];
            if (f === 'syllable') {
                s.syllable = inp.value.trim();
                s.pron = { ...(s.pron || {}), mode: 'custom' };
                const res = document.querySelector('[data-ra-result]'); if (res) res.textContent = s.syllable;
                if (s.syllable) s.name = autoName(s);
                const nameInp = document.querySelector('[data-ra-f="name"]'); if (nameInp) nameInp.value = s.name;
                document.querySelectorAll('[data-ra-syl]').forEach(c => c.classList.toggle('on', c.dataset.raSyl === s.syllable));
                const tileB = document.querySelector(`[data-ra-sel="${S.sel}"] b`); if (tileB) tileB.textContent = s.syllable;
                return;
            }
            s[f] = inp.value;
        });
        const pw = document.getElementById('ra-admin-pw');
        if (pw) pw.onkeydown = e => { if (e.key === 'Enter') act('admin-go'); };
    }

    async function act(a) {
        const d = S.draft;
        if (S.busy && a !== 'admin-out') return;
        switch (a) {
        case 'delete': {
            if (!isWarmup(S.editing) || !d || d.steps.length <= 1) return;
            const step = d.steps[S.sel];
            if (!step || !confirm(`${S.sel + 1}번 ‘${step.name || step.syllable}’ 항목을 삭제할까요?\n저장하면 학생 화면에 반영돼요.`)) return;
            d.steps.splice(S.sel, 1);
            S.sel = Math.min(S.sel, d.steps.length - 1);
            S.msg = '';
            renderEditor();
            document.querySelector(`[data-ra-sel="${S.sel}"]`)?.focus({ preventScroll: true });
            break;
        }
        case 'up': case 'down': {
            const j = a === 'up' ? S.sel - 1 : S.sel + 1;
            if (j < 0 || j >= d.steps.length) return;
            [d.steps[S.sel], d.steps[j]] = [d.steps[j], d.steps[S.sel]];
            S.sel = j; renderEditor(); break;
        }
        case 'cancel': closeEditor(); break;
        case 'defaults': S.draft = clone(DEFAULTS[S.editing]); S.sel = 0; S.msg = '원래 루틴을 불러왔어요. 저장하면 원래대로 돌아가요.'; renderEditor(); break;
        case 'save': return save();
        case 'admin': S.ask = true; S.msg = ''; renderAdminBars(); setTimeout(() => { const i = document.getElementById('ra-admin-pw'); if (i) i.focus(); }, 30); break;
        case 'admin-out': window.vfEndAdminSession(); break;
        case 'admin-go': {
            const pw = (document.getElementById('ra-admin-pw') || {}).value || '';
            if (!pw) return;
            try {
                const r = await fetch('/api/practice', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'admin', password: pw }) });
                if (!r.ok) throw new Error('관리자 비밀번호가 맞지 않아요.');
                setAdminPw(pw); S.ask = false; S.msg = '';
            } catch (e) { S.msg = e.message; }
            renderAdminBars();
            break;
        }
        }
    }

    // 다른 탭(개인 피드백)에서 관리자 모드를 켜고 돌아와도 버튼이 보이게
    const origSwitch = window.switchTab;
    if (typeof origSwitch === 'function') {
        window.switchTab = function (tab) { const r = origSwitch.apply(this, arguments); if (tab === 'routine') renderAdminBars(); return r; };
    }
    window.vfRoutineAdmin = { reload: load, defaults: () => clone(DEFAULTS) };
    // 개인 피드백 연습 플랜(코치 작성)에서도 같은 발음 조합을 쓰도록 공개
    window.vfPron = { SYLLABLES, SYL_LABEL, CONS_GROUPS, CONS, CONS_NOTE, VOWELS, ENDS, FEELS, FEEL_SHORT, buildSyllable };
    load();
})();
