/* ════════════════════════════════════════════════════════════════
   🎯 개인 피드백 — 요청 글 · 쌤 연습 플랜(1~5) · 내 목소리 업로드
   글 내용은 서버(/api/practice, /api/voice)에 비공개로 저장
   ════════════════════════════════════════════════════════════════ */
(function () {
    const API = '/api/practice';
    const SLOTS = 5;
    // 네이버 예약 결제 링크 (외부 신청용). 비워 두면 안내가 숨겨져요.
    const BOOKING_URL = 'https://map.naver.com/p/entry/place/1735650181?placePath=%2Fticket';
    // 비수강생 결제(네이버 이용권)는 잠시 꺼 둠 (2026-12-24 케이). true로 바꾸면 웹에서만 다시 보여요.
    // 다시 켜도 보컬핏 앱에서 연 화면(앱 안 브라우저, ?from=app)에는 결제·가격·이용권 안내를 보여 주지 않아요 (앱스토어 결제 규정)
    const PAY_ON = false;
    const inApp = () => { const c = document.documentElement && document.documentElement.classList; return !!c && (c.contains('vf-from-app') || c.contains('vf-app')); };
    const showPay = () => PAY_ON && !inApp();
    // 결제를 꺼 둔 동안: 비수강생 첫 신청은 무료, 2회차부터는 코치가 따로 연락 → 코치 화면에만 '2회차 이상' 표시 (학생 화면은 그대로)
    const FREE_FIRST = !PAY_ON;
    const NOTE_EN = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
    const NOTE_KO = ['도','도#','레','레#','미','파','파#','솔','솔#','라','라#','시'];
    const NOTES = [];
    for (let m = 36; m <= 84; m++) NOTES.push(NOTE_EN[m % 12] + (Math.floor(m / 12) - 1));
    const noteKo = n => { const i = NOTE_EN.indexOf(n.replace(/\d+$/, '')); return i < 0 ? '' : NOTE_KO[i]; };

    const S = {
        view: 'home',       // home | list | write | auth | post
        posts: [],
        post: null,
        role: null,
        pw: '',             // 지금 연 글의 비밀번호 (관리자면 관리자 비밀번호)
        authId: null,
        busy: false,
        msg: '',
        draft: {},          // 글쓰기 입력값 (다시 그려도 유지)
        pending: [],        // 선택한 음성·동영상 파일 [{blob, name, type, size, kind, url}]
        progress: '',
        filter: 'all', q: '',
        planDraft: null, coachDraft: null, dirty: false, cmtDraft: '', others: [],
    };
    // 코치별 회당 가격: 정해지면 price에 숫자(원)를 넣으세요. 비워 두면 '오픈 전'으로 보여요.
    const COACHES = [
        { id: 'kei',    name: '케이 코치', sub: '발성 원리와 꾸준한 훈련', price: '' },
        { id: 'ryueun', name: '류은 코치', sub: '재미있게, 곡에 바로 적용', price: '' },
    ];
    const coachName = id => (COACHES.find(c => c.id === id) || {}).name || '';
    const priceTxt = c => !showPay() ? '' : c.price ? `회당 ${Number(c.price).toLocaleString('ko-KR')}원` : '가격 오픈 전';
    const CONCERNS = ['고음', '목이 쉬어요', '음정', '호흡', '발음', '음색', '성구 전환', '리듬·박자', '곡 연습', '오디션·공연'];
    // 로그인한 학생 계정 (account.js)
    const acct = () => (window.vfAccount && window.vfAccount.user()) || null;
    const acctToken = () => (window.vfAccount && window.vfAccount.token()) || '';
    const myPosts = () => { try { return JSON.parse(localStorage.getItem('vfMyPosts') || '{}'); } catch { return {}; } };
    const saveMyPost = (id, pw) => { try { const m = myPosts(); if (pw) m[id] = pw; else delete m[id]; localStorage.setItem('vfMyPosts', JSON.stringify(m)); } catch {} };
    const MAX_MEDIA = 5, MAX_BYTES = 200 * 1024 * 1024;
    const LIMIT_TXT = `📌 글 하나에 ${MAX_MEDIA}개까지 · 파일 하나 200MB까지`;
    const adminPw = () => { try { return sessionStorage.getItem('vfPracticeAdmin') || ''; } catch { return ''; } };
    const setAdminPw = v => { try { v ? sessionStorage.setItem('vfPracticeAdmin', v) : sessionStorage.removeItem('vfPracticeAdmin'); } catch {} };

    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
    const fmtDate = t => { const d = new Date(t); return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`; };
    const fmtDateTime = t => { const d = new Date(t); return `${fmtDate(t)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
    const fmtSize = n => n > 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB';
    const root = () => document.getElementById('practice-section');

    // 두 편집 화면은 같은 탭에서 관리자 세션을 공유한다.
    // 로그아웃 전에 시작한 응답이 관리자 글이나 권한을 복원하지 않도록 한다.
    let sessionVersion = 0;
    function endAdminSession(forced = false) {
        if (!forced) {
            if ((S.dirty || S.pending.length) &&
                !confirm('저장하지 않은 플랜이나 올리지 않은 파일이 있어요. 변경을 버리고 로그아웃할까요?')) return;
            if (!window.dispatchEvent(new Event('vf-before-logout', { cancelable: true }))) return;
        }
        sessionVersion++;
        setAdminPw('');
        try { sessionStorage.removeItem('vfAdminEntry'); } catch {}
        clearPending();
        Object.assign(S, {
            role: null, pw: '', post: null, posts: [], others: [], authId: null,
            view: 'home', backTo: 'home', adminAsk: false, mineOnly: false,
            planDraft: null, coachDraft: null, dirty: false, cmtDraft: '',
            filter: 'all', coachF: '', q: '', progress: '', busy: false,
            msg: forced ? '관리자 로그인이 만료됐어요.' : '로그아웃했어요.'
        });
        render();
        window.dispatchEvent(new Event('vf-admin-logout'));
    }
    window.vfEndAdminSession = endAdminSession;
    window.addEventListener('pageshow', e => {
        if (e.persisted && !adminPw() && (S.role === 'admin' || S.posts.some(p => p.title))) {
            endAdminSession(true);
        }
    });

    async function call(body) {
        const version = sessionVersion;
        const t = acctToken();
        const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(t ? { ...body, token: t } : body) });
        let j = {};
        try { j = await r.json(); } catch {}
        if (version !== sessionVersion) throw new Error('로그아웃했어요.');
        if (r.status === 403 && S.role === 'admin') endAdminSession(true);
        if (!r.ok) throw new Error(j.error || '연결이 불안정해요. 잠시 후 다시 시도해 주세요.');
        return j;
    }
    function setBusy(v, msg) { S.busy = v; if (msg !== undefined) S.msg = msg; render(); }

    // ── 스케일 선택지: 발성 탭 스케일 + 리프 + 직접 입력 ──
    function scaleOptions() {
        const opts = [];
        try {
            if (typeof SCALE_DATA !== 'undefined') Object.entries(SCALE_DATA).forEach(([k, v]) => opts.push([k, `${v.name} · ${v.summary}`]));
        } catch {}
        opts.push(['riff', '리프 패턴']);
        opts.push(['lip', '립트릴']);
        opts.push(['custom', '직접 입력']);
        return opts;
    }
    function scaleLabel(s) {
        if (!s.scale) return '';
        if (s.scale === 'custom' || s.scale === 'riff') return (s.scale === 'riff' ? '리프 ' : '') + (s.scaleCustom || (s.scale === 'riff' ? '' : '직접 입력'));
        const o = scaleOptions().find(([k]) => k === s.scale);
        return o ? o[1] + (s.scaleCustom ? ` (${s.scaleCustom})` : '') : s.scale;
    }

    // ═══════════ 렌더 ═══════════
    function render() {
        const el = root();
        if (!el) return;
        const views = { home: viewHome, list: viewList, write: viewWrite, auth: viewAuth, post: viewPost };
        el.innerHTML = (views[S.view] || viewList)();
        bind();
    }

    function head(sub) {
        return `<div class="card pr-head">
            <div class="card-label">🎯 코치 1:1 피드백</div>
            <div class="pr-sub">${sub}</div>
        </div>`;
    }

    function viewHome() {
        const admin = !!adminPw();
        const mine = admin ? null : myPosts();
        const myList = mine ? S.posts.filter(p => p.mine || mine[p.id]) : [];
        const news = S.posts.filter(p => p.newVoice || p.newComment || !p.seen).length;
        const tile = (act, icon, t, sub, cls = '') => `<button class="pr-tile ${cls}" data-act="${act}"><span class="pr-tile-ic">${icon}</span><b>${t}</b>${sub ? `<span>${sub}</span>` : ''}</button>`;
        return `<div class="pr-hero">
            <div class="pr-hero-t">🎯 코치 1:1 피드백</div>
            ${showPay() ? '<div class="pr-hero-tag">수강생은 무료, 비수강생은 이용권</div>' : ''}
            <div class="pr-hero-s"><b>레슨 없는 날에도</b> 코치 피드백을 받아요.<br>녹음을 올리면 내 목소리에 맞는<br>발성 연습 루틴 5가지를 짜 드려요.</div>
        </div>
        ${S.msg ? `<div class="pr-msg pr-msg-top">${esc(S.msg)}</div>` : ''}
        <div class="pr-tiles">
            ${admin ? tile('manage', '🛠', '요청 관리', news ? `새 소식 ${news}개` : `전체 ${S.posts.length}개`, 'admin') + tile('accounts', '👥', '계정 정보', '가입한 계정 · 비밀번호 초기화', 'admin') : `
                ${tile('write', '✏️', '피드백 신청', '글 쓰고 파일 올리기', 'main')}
                ${tile('mine', '📂', '내 피드백', myList.length ? `${myList.length}개 · 바로 열기` : (acct() ? '내 계정으로 쓴 글' : '이 기기에 저장된 글'))}
                ${''/* [앱] '내 글 찾기'는 뺌 (오늘 탭 '나의 피드백'과 '내 피드백'으로 충분, 2026-12-24 케이) */}`}
        </div>
        ${myList.length ? `<div class="card"><div class="card-label">📂 내 피드백</div><div class="pr-list">${myList.map(itemHtml).join('')}</div></div>` : ''}
        <div class="card pr-steps-card">
            <div class="card-label">이렇게 진행돼요</div>
            <div class="pr-steps">
                <div><b>1</b><span>요청 글 쓰기</span></div>
                <div><b>2</b><span>녹음·영상 올리기</span></div>
                <div><b>3</b><span>코치가 연습 플랜 작성</span></div>
                <div><b>4</b><span>연습 후 파일 추가</span></div>
            </div>
        </div>
        <div class="card pr-class">
            <div class="pr-class-tag">피드백 레슨반</div>
            <div class="pr-class-t">바쁜 직장인, 레슨이 부담스러운 분도<br>내 시간에 맞춰 피드백 받으세요</div>
            <ul class="pr-class-list">
                <li><b>보컬핏 레슨생</b> — 레슨 외 시간에도 바로 신청할 수 있어요.</li>
                ${showPay() ? '<li><b>레슨생이 아니어도</b> — 매 회 결제 후 신청할 수 있어요.</li>' : ''}
            </ul>
            <div class="pr-class-coaches">${COACHES.map(c => `<div class="pr-class-coach"><b>${c.name}</b><span>${c.sub}</span><em>${priceTxt(c)}</em></div>`).join('')}</div>
            ${''/* [앱] 신청 시 받는 것 안내 상자는 뺌 (2026-12-24 케이) */}
            ${showPay() ? `<div class="pr-help" style="margin-top:10px;">레슨생이 아닌 분은 네이버 예약에서 결제하신 뒤 신청해 주세요. 가입할 때 적은 실제 이름이 <b>예약자 이름</b>과 다르면 요청 내용에 예약자 이름을 적어 주세요. 실제 이름은 코치만 봐요.</div>
            ${BOOKING_URL ? `<a class="btn btn-purple pr-book-btn" href="${BOOKING_URL}" target="_blank" rel="noopener">네이버에서 이용권 결제하기</a>` : ''}` : ''}
        </div>
        <div class="pr-foot">${admin
            ? `<button class="pr-link" data-act="admin-out">관리자 로그아웃</button>`
            : ''}</div>
        ${S.adminAsk ? `
        <div class="card">
            <div class="pr-field-label">관리자 비밀번호</div>
            <div class="pr-row">
                <input class="pr-input" type="password" inputmode="numeric" autocomplete="off" id="pr-admin-pw" placeholder="관리자 비밀번호를 입력하세요">
                <button class="btn btn-purple pr-mini" data-act="admin-go">확인</button>
            </div>
        </div>` : ''}`;
    }

    function itemHtml(p) {
        // [앱] 실제 이름·회원 구분은 코치 관리 화면(관리자 모드)에서만. 매니저 계정이어도 '내 글 찾기' 목록에는 닉네임만
        const showNames = !!adminPw();
        const mine = myPosts();
        if (p.mine) mine[p.id] = true;
        const status = p.planned ? '<span class="pr-badge done">플랜 완료</span>'
            : p.seen ? '<span class="pr-badge seen">코치 확인</span>' : '<span class="pr-badge">접수</span>';
        return `
            <button class="pr-item${mine[p.id] ? ' mine' : ''}" data-open="${esc(p.id)}">
                <span class="pr-item-main">
                    <span class="pr-item-title">🔒 ${p.title ? esc(p.title) : `${esc(p.nickname)}님의 피드백 요청`}</span>
                    <span class="pr-item-meta">${esc(p.nickname)}${showNames && p.realName ? ` (${esc(p.realName)})` : ''}${showNames && p.memberType ? ` · ${esc(p.memberType)}` : ''} · ${fmtDate(p.createdAt)}${p.coach ? ` · ${coachName(p.coach)}` : ''}${mine[p.id] ? ' · <b>내 글</b>' : ''}</span>
                </span>
                <span class="pr-badges">
                    ${status}
                    ${p.guestNo ? (p.guestNo >= 2 ? '<span class="pr-badge hot">2회차 이상</span>' : '<span class="pr-badge">첫 무료</span>') : ''}
                    ${!PAY_ON ? '' : p.payment === 'wait' ? '<span class="pr-badge hot">결제 대기</span>' : p.payment === 'paid' ? '<span class="pr-badge done">결제 확인</span>' : ''}
                    ${p.newVoice ? '<span class="pr-badge hot">새 녹음</span>' : ''}
                    ${p.newComment ? '<span class="pr-badge hot">새 질문</span>' : ''}
                    ${p.voices ? `<span class="pr-badge voice">🎤 ${p.voices}</span>` : ''}
                </span>
                <span class="pr-chev">›</span>
            </button>`;
    }

    function viewList() {
        const admin = !!adminPw();
        let list = S.posts;
        if (S.mineOnly) { const m = myPosts(); list = list.filter(p => p.mine || m[p.id]); }
        if (admin && S.filter === 'wait') list = list.filter(p => !p.planned);
        if (admin && S.filter === 'done') list = list.filter(p => p.planned);
        if (admin && S.filter === 'new') list = list.filter(p => p.newVoice || p.newComment || !p.seen);
        if (admin && S.filter === 'pay') list = list.filter(p => p.payment === 'wait');
        if (admin && S.filter === 'extra') list = list.filter(p => p.guestNo >= 2);
        if (admin && S.coachF) list = list.filter(p => p.coach === S.coachF);
        if (S.q) list = list.filter(p => (p.nickname + ' ' + (p.title || '')).toLowerCase().includes(S.q.toLowerCase()));
        const items = list.length ? list.map(itemHtml).join('')
            : `<div class="pr-empty">${S.busy ? '불러오는 중…' : (S.posts.length ? '찾는 글이 없어요.' : '아직 글이 없어요.')}</div>`;
        return `
        <div class="pr-topbar"><button class="pr-back" data-act="home">‹</button><b>${admin ? '요청 관리' : S.mineOnly ? '내 피드백' : '내 글 찾기'}</b></div>
        <div class="card">
            ${admin ? `<div class="pr-filter">
                ${[['all', '전체'], ['new', '새 소식'], ['wait', '플랜 전'], ['done', '플랜 완료'], ...(PAY_ON ? [['pay', '결제 대기']] : []), ...(FREE_FIRST ? [['extra', '2회차 이상']] : [])].map(([k, t]) =>
                    `<button class="pr-chip${(S.filter || 'all') === k ? ' on' : ''}" data-filter="${k}">${t}</button>`).join('')}
            </div>
            <div class="pr-filter" style="margin-top:0;">
                ${[['', '모든 코치'], ...COACHES.map(c => [c.id, c.name])].map(([k, t]) =>
                    `<button class="pr-chip${(S.coachF || '') === k ? ' on' : ''}" data-coachf="${k}">${t}</button>`).join('')}
            </div>` : `<div class="pr-help" style="margin-bottom:8px;">${S.mineOnly ? '이 기기에서 기억한 내 글이에요.' : '내 닉네임을 찾아 누르고, 글 비밀번호를 입력하세요.'}</div>`}
            ${S.mineOnly ? '' : `<input class="pr-input pr-search" id="pr-q" placeholder="${admin ? '닉네임·제목 검색' : '닉네임 검색'}" value="${esc(S.q || '')}">`}
            ${S.msg ? `<div class="pr-msg">${esc(S.msg)}</div>` : ''}
            <div class="pr-list">${items}</div>
        </div>`;
    }

    function viewWrite() {
        const d = S.draft, cs = d.concerns || [], u = acct();
        return `<div class="pr-topbar"><button class="pr-back" data-act="back">‹</button><b>피드백 신청</b></div>
        <div class="pr-help" style="margin:0 4px 10px;">요청 글을 남기면 코치가 1~5번 연습 플랜을 짜 드려요.</div>`+`
        <div class="card pr-form">
            ${u ? `<div class="pr-field-label">이름 · 닉네임</div>
            <div class="pr-auto"><b>${esc(u.nick)}</b> (${esc(u.name)})<span>내 계정에서 자동으로 들어가요</span></div>
            <div class="pr-help">🔒 실제 이름은 <b>코치만</b> 봐요. 글 목록에는 닉네임만 보여요.</div>
` : `            <div class="pr-field-label">실제 이름</div>
            <input class="pr-input" id="pr-real" data-d="realName" maxlength="20" autocomplete="name" placeholder="예: 김민지" value="${esc(d.realName)}">
            <div class="pr-help">🔒 <b>코치만</b> 볼 수 있어요. 글 목록이나 다른 사람에게는 보이지 않아요.${showPay() ? `<br>
                네이버 예약으로 결제하셨다면 <b>예약자 이름</b>으로 써 주세요.` : ''}</div>

            <div class="pr-field-label">닉네임 등록하기</div>
            <input class="pr-input" id="pr-nick" data-d="nick" maxlength="20" autocomplete="off" placeholder="예: 고음요정" value="${esc(d.nick)}">
            <div class="pr-help">글 목록에 보이는 이름이에요. 쓰고 싶은 닉네임을 자유롭게 써 주세요.<br>
                전화번호 같은 개인 정보는 쓰지 마세요.</div>

`}
            <div class="pr-field-label">피드백 받을 코치</div>
            <div class="pr-coach-pick">${COACHES.map(c => `<button type="button" class="pr-coach-opt${d.coach === c.id ? ' on' : ''}" data-coach="${c.id}"><b>${c.name}</b><span>${c.sub}</span><em>${priceTxt(c)}</em></button>`).join('')}</div>
            <div class="pr-help">레슨생은 레슨받는 코치를 골라 주세요.${showPay() ? ' 레슨생이 아닌 분은 결제하신 코치를 골라 주세요.' : ''}</div>

            ${u ? '' : `            <div class="pr-field-label">비밀번호 설정</div>
            <input class="pr-input" id="pr-pw" data-d="pw" type="password" maxlength="20" autocomplete="new-password" placeholder="4자 이상" value="${esc(d.pw)}">
            <input class="pr-input" id="pr-pw2" data-d="pw2" type="password" maxlength="20" autocomplete="new-password" placeholder="한 번 더 입력" value="${esc(d.pw2)}">
            <div class="pr-help">이 글을 다시 볼 때 필요해요. 잊어버리면 코치에게 말해 주세요.</div>
            <label class="pr-check"><input type="checkbox" data-dc="remember" ${d.remember ? 'checked' : ''}> 이 기기에서 내 글 기억하기 <span class="pr-muted">(내 폰에서만, 다음에 비밀번호 없이 열기)</span></label>

`}
            <div class="pr-field-label">어떤 고민이에요? <span class="pr-opt">(여러 개 선택)</span></div>
            <div class="pr-chips">${CONCERNS.map(c => `<button type="button" class="pr-chip${cs.includes(c) ? ' on' : ''}" data-concern="${esc(c)}">${esc(c)}</button>`).join('')}</div>

            <div class="pr-field-label">제목</div>
            <input class="pr-input" id="pr-title" data-d="title" maxlength="60" placeholder="예: 고음 올라갈 때 목이 조여요" value="${esc(d.title)}">

            <div class="pr-field-label">요청 내용</div>
            <textarea class="pr-input pr-text" id="pr-content" data-d="content" maxlength="2000" placeholder="예: 후렴 고음(미~솔)에서 목이 조이고 쉽게 쉬어요. 노래한 다음 날 목이 잠겨요.">${esc(d.content)}</textarea>

            <div class="pr-row pr-row-top">
                <div style="flex:3;"><label class="pr-l">연습하는 곡 <span class="pr-opt">(선택)</span></label>
                    <input class="pr-input" data-d="song" maxlength="80" placeholder="예: 가수 - 곡 제목" value="${esc(d.song)}"></div>
                <div style="flex:2;"><label class="pr-l">하루 연습 시간</label>
                    <select class="pr-input" data-d="practiceTime">${['', '10분 이하', '15분', '30분', '1시간 이상'].map(t =>
                        `<option value="${t}" ${d.practiceTime === t ? 'selected' : ''}>${t || '선택'}</option>`).join('')}</select></div>
            </div>

            <div class="pr-field-label">음성·동영상 첨부 <span class="pr-opt">(선택)</span></div>
            <div class="pr-help">기기에 저장된 음성이나 동영상을 선택해 주세요. 글을 올리면 함께 첨부돼요.</div>
            <div class="pr-help pr-limit">${LIMIT_TXT}</div>
            <div id="pr-media">${mediaBox()}</div>

            ${u && u.type === 'guest' && showPay() ? `<div class="pr-help pr-pay-note">💳 비수강생은 글을 올린 다음 화면에서 <b>네이버 이용권 결제</b>로 이어져요.</div>` : ''}
            <label class="pr-check pr-consent"><input type="checkbox" data-dc="consent" ${d.consent ? 'checked' : ''}> 올린 글과 녹음은 <b>코치가 피드백을 위해서만</b> 보고 들어요. 글을 지우면 녹음도 함께 지워져요. (동의)</label>

            ${S.msg ? `<div class="pr-msg err">${esc(S.msg)}</div>` : ''}
            <div class="pr-actions">
                <button class="btn pr-mini" data-act="back">취소</button>
                <button class="btn btn-green" data-act="submit" ${S.busy ? 'disabled' : ''}>${S.busy ? '올리는 중…' : '글 올리기'}</button>
            </div>
        </div>`;
    }

    function viewAuth() {
        const p = S.posts.find(x => x.id === S.authId) || {};
        return `<div class="pr-topbar"><button class="pr-back" data-act="back">‹</button><b>비밀글</b></div>`+`
        <div class="card pr-form">
            <div class="pr-auth-title">🔒 ${p.title ? esc(p.title) : `${esc(p.nickname || '')}님의 피드백 요청`}</div>
            <div class="pr-item-meta">${esc(p.nickname || '')}${p.createdAt ? ' · ' + fmtDate(p.createdAt) : ''}</div>
            <div class="pr-field-label" style="margin-top:14px;">비밀번호</div>
            <input class="pr-input" id="pr-auth-pw" type="password" autocomplete="off" placeholder="관리자 비밀번호 또는 글쓴이 비밀번호를 입력하세요">
            ${S.msg ? `<div class="pr-msg err">${esc(S.msg)}</div>` : ''}
            <div class="pr-actions">
                <button class="btn btn-purple" data-act="auth-go" ${S.busy ? 'disabled' : ''}>${S.busy ? '확인 중…' : '열기'}</button>
            </div>
        </div>`;
    }

    function slotView(s, i) {
        const has = s.scale || s.low || s.top || s.bpm || s.vowel || s.note || s.reps;
        if (!has) return `<div class="pr-slot empty"><div class="pr-slot-no">${i + 1}</div><div class="pr-slot-body"><span class="pr-muted">비어 있어요</span></div></div>`;
        const canPlay = s.scale && (typeof SCALE_DATA !== 'undefined' && SCALE_DATA[s.scale] || s.scale === 'riff');
        return `<div class="pr-slot"><div class="pr-slot-no">${i + 1}</div><div class="pr-slot-body">
            <div class="pr-slot-scale">${esc(scaleLabel(s)) || '스케일 미정'}</div>
            <div class="pr-slot-grid">
                ${s.low || s.top ? `<span><em>시작 키 → 목표 탑 노트</em>${s.low ? `${esc(s.low)} (${esc(noteKo(s.low))})` : '—'} → ${s.top ? `${esc(s.top)} (${esc(noteKo(s.top))})` : '—'}</span>` : ''}
                ${s.bpm ? `<span><em>속도</em>${s.bpm} BPM</span>` : ''}
                ${s.vowel ? `<span><em>발음</em>${esc(s.vowel)}${pronExtras(s.pron) ? ` <small>(${esc(pronExtras(s.pron))})</small>` : ''}</span>` : ''}
                ${s.reps ? `<span><em>횟수</em>${esc(s.reps)}</span>` : ''}
            </div>
            ${s.note ? `<div class="pr-slot-note">${esc(s.note)}</div>` : ''}
            ${canPlay && s.scale !== 'riff' ? `<div class="pr-help">스케일과 지정한 속도·시작 키를 적용해요. 탑 노트는 목표이며 자동 진행은 그 위로 올라갈 수 있어요.</div>` : ''}
            ${canPlay ? `<button class="btn pr-mini pr-go" data-act="go-practice" data-slot="${i}">${s.scale === 'riff' ? '리프 연습 열기' : '▶ 이 설정으로 연습하기'}</button>` : ''}
        </div></div>`;
    }

    // ── 코치 연습 플랜 칸 편집 (스케일·음·발음을 네모 칸으로) ──
    // 저장 형식은 기존과 같음: scale, scaleCustom, low, top('C3' 같은 음 이름, C2~C6), bpm, vowel(표시용 발음 글자), reps, note
    // + 선택: pron(발음 조합 메모 — 루틴 편집과 같은 규칙). 예전 플랜(pron 없음)은 '직접 입력'으로 열림.
    const P = () => window.vfPron || null;
    function pronModeOf(s) {
        if (s.pron && s.pron.mode) return s.pron.mode;
        const v = P();
        return v && v.SYLLABLES.includes(s.vowel) ? 'preset' : 'custom';
    }
    function pronExtras(pr) {
        const v = P(); if (!pr || !v) return '';
        const voicing = pr.mode === 'combo' && v.CONS_NOTE[pr.c] ? v.CONS_NOTE[pr.c] : '';
        return [pr.read, voicing, v.FEEL_SHORT[pr.feel]].filter(Boolean).join(', ');
    }
    const rangeLabel = s => `시작 키 ${s.low || '—'} → 탑 노트 ${s.top || '—'}`;
    const rangeReversed = s => s.low && s.top && NOTES.indexOf(s.top) < NOTES.indexOf(s.low);
    const copyFields = {
        range: { low: '시작 키', top: '탑 노트' },
        pace: { bpm: '속도(BPM)', reps: '횟수·세트' },
    };
    function slotEdit(s, i) {
        const v = P();
        const mode = pronModeOf(s), pr = s.pron || {};
        const opts = scaleOptions();
        const copyButton = (group, label) => i === 0 ? '' : `
            <div class="pf-copy-row">
                <button type="button" class="pf-copy-btn" data-copy-prev="${group}" ${S.busy ? 'disabled' : ''}
                    aria-label="${i}번 ${label} 복사 → ${i + 1}번">${i}번 ${label} 복사</button>
                <span class="pf-copy-status" role="status"></span>
            </div>`;
        const noteTiles = (field, cur) => {
            const octs = [2, 3, 4, 5, 6];
            return `<div class="pf-notes" role="radiogroup">
                <button class="pf-k pf-none${!cur ? ' on' : ''}" data-pf="${field}" data-v="" aria-pressed="${!cur}">—</button>
                ${octs.map(o => `<div class="pf-oct"><span>${o}</span>${NOTES.filter(n => n.endsWith(String(o)) && !n.endsWith('#' + o) || n.match(new RegExp('^[A-G]#' + o + '$'))).filter(n => +n.slice(-1) === o)
                    .map(n => `<button class="pf-k pf-n${cur === n ? ' on' : ''}" data-pf="${field}" data-v="${n}" aria-pressed="${cur === n}"><b>${n.replace(/\d$/, '')}</b><i>${noteKo(n)}</i></button>`).join('')}</div>`).join('')}
            </div>`;
        };
        const pronUI = !v ? `<input class="pr-input" data-f="vowel" maxlength="80" value="${esc(s.vowel)}" placeholder="예: 냐 / 구 / 립트릴">` : `
            <div class="pf-seg">${[['preset', '프리셋'], ['combo', '자음+모음 조합'], ['custom', '직접 입력']].map(([k, t]) =>
                `<button class="pf-seg-b${mode === k ? ' on' : ''}" data-pf="mode" data-v="${k}">${t}</button>`).join('')}</div>
            ${mode === 'preset' ? `<div class="pf-chips">${v.SYLLABLES.map(x => `<button class="pf-k${s.vowel === x ? ' on' : ''}" data-pf="preset" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div>`
            : mode === 'combo' ? `<div class="pf-combo">
                <div class="pf-sub">① 자음 <span>(없음 = 모음만)</span></div>
                <div class="pf-cons"><button class="pf-k${!pr.c ? ' on' : ''}" data-pf="c" data-v="">없음</button>
                    ${v.CONS_GROUPS.map(([g, list]) => `<span class="pf-grp"><span class="pf-g">${g}</span>${list.map(([id, sp, hint]) => `<button class="pf-k pf-c${pr.c === id ? ' on' : ''}" data-pf="c" data-v="${id}" title="${esc(v.CONS_NOTE[id] || hint)}"><b>${sp}</b><i>${esc(hint)}</i></button>`).join('')}</span>`).join('')}</div>
                <div class="pf-sub">② 모음 <span>(작은 글씨는 참고 읽기)</span></div>
                <div class="pf-vows">${v.VOWELS.map(([id, sp, , ko]) => `<button class="pf-k pf-c${pr.v === id ? ' on' : ''}" data-pf="v" data-v="${id}"><b>${sp}</b><i>${ko}</i></button>`).join('')}</div>
                <div class="pf-sub">③ 끝소리 (선택)</div>
                <div class="pf-ends">${v.ENDS.map(x => `<button class="pf-k${(pr.end || '') === x ? ' on' : ''}" data-pf="end" data-v="${x}">${x || '없음'}</button>`).join('')}</div>
            </div>` : `<input class="pr-input" data-f="vowel" maxlength="80" value="${esc(s.vowel)}" placeholder="예: 냐 / 구 / 립트릴 / Bree">`}
            ${mode !== 'preset' ? `<div class="pr-row pf-extra">
                <div style="flex:1;"><span class="pf-sub">한글 읽기 (선택)</span><input class="pr-input" data-pfx="read" maxlength="10" value="${esc(pr.read || '')}" placeholder="예: 네이"></div>
                <div style="flex:1;"><span class="pf-sub">자음 느낌 (선택)</span><select class="pr-input" data-pfx="feel">${v.FEELS.map(([k, t]) => `<option value="${k}" ${(pr.feel || '') === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
            </div>` : ''}
            ${mode !== 'custom' ? `<input type="hidden" data-f="vowel" value="${esc(s.vowel)}">` : ''}`;
        return `<div class="pr-slot edit" data-slot="${i}">
            <div class="pr-slot-no">${i + 1}</div>
            <div class="pr-slot-body">
                <input type="hidden" data-f="scale" value="${esc(s.scale)}">
                <input type="hidden" data-f="low" value="${esc(s.low)}">
                <input type="hidden" data-f="top" value="${esc(s.top)}">
                <input type="hidden" data-f="pron" value="${esc(s.pron ? JSON.stringify(s.pron) : '')}">
                <label class="pr-l">스케일 설정</label>
                <div class="pf-scales">
                    <button class="pf-k pf-sc${!s.scale ? ' on' : ''}" data-pf="scale" data-v=""><b>선택 안 함</b></button>
                    ${opts.map(([k, t]) => { const [nm, sm] = t.split(' · '); return `<button class="pf-k pf-sc${s.scale === k ? ' on' : ''}" data-pf="scale" data-v="${k}"><b>${esc(nm)}</b>${sm ? `<i>${esc(sm)}</i>` : ''}</button>`; }).join('')}
                </div>
                <input class="pr-input" data-f="scaleCustom" maxlength="60" value="${esc(s.scaleCustom)}" placeholder="패턴 이름이나 메모 (예: 리프 65321, 1-3-5-3-1)">
                <label class="pr-l">음역 설정 <span class="pf-sub pf-range-value">${esc(rangeLabel(s))}</span></label>
                ${copyButton('range', '음역')}
                <div class="pf-sub">시작 키</div>${noteTiles('low', s.low)}
                <div class="pf-sub">탑 노트 · 목표 음이며 재생 상한에는 적용되지 않아요.</div>${noteTiles('top', s.top)}
                <div class="pf-warn" ${rangeReversed(s) ? '' : 'hidden'}>탑 노트가 시작음보다 낮아요. 의도한 게 아니면 다시 골라 주세요.</div>
                ${copyButton('pace', '속도·횟수·세트')}
                <div class="pr-row">
                    <div style="flex:1;"><label class="pr-l">속도 (BPM)</label>
                        <input class="pr-input" data-f="bpm" type="number" inputmode="numeric" min="30" max="200" value="${s.bpm ?? ''}" placeholder="예: 80"></div>
                    <div style="flex:2;"><label class="pr-l">횟수·세트</label>
                        <input class="pr-input" data-f="reps" maxlength="40" value="${esc(s.reps)}" placeholder="예: 3세트 · 하루 2번"></div>
                </div>
                <label class="pr-l">발음 <span class="pf-result">지금 표기: <b>${esc(s.vowel) || '—'}</b>${pronExtras(s.pron) ? ` (${esc(pronExtras(s.pron))})` : ''}</span></label>
                ${pronUI}
                <label class="pr-l">메모</label>
                <textarea class="pr-input pr-text sm" data-f="note" maxlength="300" placeholder="예: 탑에서 턱 힘 빼기">${esc(s.note)}</textarea>
            </div>
        </div>`;
    }

    // 화면의 최신 입력값을 읽고 선택한 두 칸만 갱신한다. 첨부 플레이어와 다른 입력은 유지한다.
    function copyPrevious(button, planInput) {
        if (!isCoachMode() || !adminPw() || S.busy || !button.isConnected) return;
        const row = button.closest('.pr-slot.edit');
        const i = Number(row?.dataset.slot);
        const group = button.dataset.copyPrev;
        if (!Number.isInteger(i) || i < 1 || i >= SLOTS || !Object.prototype.hasOwnProperty.call(copyFields, group)) return;
        const prev = root().querySelector(`.pr-slot.edit[data-slot="${i - 1}"]`);
        if (!prev) return;
        const status = button.nextElementSibling;
        const changes = [];
        let hasValue = false;
        for (const [key, label] of Object.entries(copyFields[group])) {
            const selector = `[data-f="${key}"]`;
            const source = prev.querySelector(selector), target = row.querySelector(selector);
            const value = source.value;
            if (key === 'bpm' && (source.validity?.badInput || (value && (!/^\d+$/.test(value) || +value < 30 || +value > 200)))) {
                status.textContent = `${i}번 속도를 30~200 사이 정수로 입력해 주세요.`;
                return;
            }
            if (!value.trim()) continue;
            if (group === 'range' && !NOTES.includes(value)) {
                status.textContent = `${i}번 ${label}를 다시 선택해 주세요.`;
                return;
            }
            hasValue = true;
            if (value !== target.value) changes.push({ target, value, label });
        }
        if (!changes.length) {
            status.textContent = hasValue ? '이미 같은 값이에요.' : `${i}번에 복사할 값이 없어요.`;
            return;
        }
        const overwrite = changes.filter(c => c.target.value || c.target.validity?.badInput);
        if (overwrite.length && !confirm(`${i + 1}번의 ${overwrite.map(c => c.label).join(', ')} 값을 ${i}번 값으로 덮어쓸까요?`)) {
            status.textContent = '복사를 취소했어요.';
            return;
        }
        for (const { target, value } of changes) target.value = value;
        planInput();
        if (group === 'range') {
            const slot = S.planDraft[i];
            row.querySelector('.pf-range-value').textContent = rangeLabel(slot);
            row.querySelector('.pf-warn').hidden = !rangeReversed(slot);
            row.querySelectorAll('[data-pf="low"], [data-pf="top"]').forEach(b => {
                const selected = b.dataset.v === slot[b.dataset.pf];
                b.classList.toggle('on', selected);
                b.setAttribute('aria-pressed', String(selected));
            });
        }
        status.textContent = `${changes.map(c => c.label).join(', ')} 복사 완료`;
    }

    // 칸 클릭 → 그 칸의 값을 바꾸고 다시 그림 (저장 전까지는 화면 초안만 바뀜)
    function pfChange(slot, key, val) {
        const plan = collectPlan();
        const s = plan[slot] || {};
        const v = P();
        const setPron = pr => { s.pron = pr; };
        if (key === 'scale' || key === 'low' || key === 'top') s[key] = val;
        else if (key === 'mode') {
            const prev = s.pron || {};
            if (val === 'preset') { if (!v.SYLLABLES.includes(s.vowel)) s.vowel = v.SYLLABLES[0]; setPron({ mode: 'preset' }); }
            else if (val === 'combo') { const pr = { ...prev, mode: 'combo', v: prev.v || 'ah', c: prev.c || '', end: prev.end || '' }; setPron(pr); s.vowel = v.buildSyllable(pr); }
            else setPron({ ...prev, mode: 'custom' });
        }
        else if (key === 'preset') { s.vowel = val; setPron({ mode: 'preset' }); }
        else if (key === 'c' || key === 'v' || key === 'end') {
            const pr = { ...(s.pron || {}), mode: 'combo', [key]: val }; if (!pr.v) pr.v = 'ah';
            setPron(pr); s.vowel = v.buildSyllable(pr);
        }
        plan[slot] = s;
        S.planDraft = plan; S.coachDraft = collectCoach(); S.dirty = true;
        const y = window.scrollY; render(); window.scrollTo(0, y);
    }

    function mediaItem(v, n, canDel) {
        return `
            <div class="pr-voice" data-key="${esc(v.key)}">
                <div class="pr-voice-meta"><b>${n ? `<span class="pr-take">${n}</span>` : ''}${isVideo(v.type) ? '🎬' : '🎙'} ${esc(v.name)}</b><span>${fmtDateTime(v.uploadedAt)} · ${fmtSize(v.size)}</span></div>
                <div class="pr-voice-ctl">
                    <button class="btn pr-mini" data-act="play" data-key="${esc(v.key)}">▶ 듣기</button>
                    ${canDel ? `<button class="btn pr-mini pr-del" data-act="del-voice" data-key="${esc(v.key)}">삭제</button>` : ''}
                </div>
                <div class="pr-player" id="pr-player-${mid(v.key)}"></div>
            </div>`;
    }

    function statusBar(p) {
        const st = p.plannedAt ? 3 : p.seenAt ? 2 : 1;
        return `<div class="pr-status">${['접수', '코치 확인', '플랜 완료'].map((t, i) =>
            `<span class="${i + 1 <= st ? 'on' : ''}">${i + 1 <= st ? '●' : '○'} ${t}</span>`).join('<i></i>')}</div>`;
    }

    function viewPost() {
        const p = S.post;
        const admin = S.role === 'admin';
        const plan = p.plan || [];
        const studentV = (p.voices || []).filter(v => v.kind !== 'coach');
        const coachV = (p.voices || []).filter(v => v.kind === 'coach');
        const pd = S.planDraft || plan;
        const cd = S.coachDraft || { coachNote: p.coachNote, coachGood: p.coachGood, coachFix: p.coachFix, coachNext: p.coachNext };
        const coachText = [['coachGood', '👍 잘하고 있는 점'], ['coachFix', '🔧 고쳐 볼 점'], ['coachNext', '🎯 다음 녹음 과제'], ['coachNote', '💬 코치 한마디']];
        const comments = (p.comments || []).map(c => `
            <div class="pr-cmt ${c.by}"><b>${c.by === 'admin' ? '코치' : esc(p.nickname)}</b><span>${fmtDateTime(c.at)}</span><div>${esc(c.text)}</div></div>`).join('');
        return `
        <div class="pr-topbar"><button class="pr-back" data-act="back">‹</button><b>${admin ? '요청 보기' : '내 피드백'}</b></div>
        ${!admin && p.memberType === 'guest' && p.paidAt && showPay() ? `<div class="card pr-pay">
            <div class="card-label">✅ 결제 확인</div>
            <div class="pr-help">코치가 결제를 확인했어요. 피드백을 기다려 주세요.</div>
        </div>` : ''}
        ${!admin && p.memberType === 'guest' && !p.paidAt && BOOKING_URL && showPay() ? `<div class="card pr-pay">
            <div class="card-label">💳 결제 안내</div>
            <div class="pr-help">비수강생은 피드백 1회마다 결제가 필요해요. 네이버 이용권에서 결제해 주시면, 코치가 결제를 확인하고 피드백을 시작해요.<br>
                예약자 이름은 가입할 때 적은 실제 이름(<b>${esc(p.realName || '')}</b>)과 같게 해 주세요.</div>
            <a class="btn btn-purple pr-book-btn" href="${BOOKING_URL}" target="_blank" rel="noopener">네이버에서 이용권 결제하기</a>
        </div>` : ''}
        ${admin && FREE_FIRST && p.memberType === 'guest' && p.guestNo ? `<div class="card pr-pay">
            <div class="card-label">${p.guestNo >= 2 ? '📞 2회차 이상' : '🎁 첫 신청 (무료)'}</div>
            <div class="pr-help">${p.guestNo >= 2 ? `비수강생의 ${p.guestNo}번째 신청이에요. 학생에게 따로 연락해 주세요. (학생 화면에는 보이지 않아요)` : '비수강생의 첫 신청이라 무료예요. (학생 화면에는 보이지 않아요)'}</div>
        </div>` : ''}
        ${admin && p.memberType === 'guest' && PAY_ON ? `<div class="card pr-pay">
            <div class="card-label">💳 비수강생 결제</div>
            <div class="pr-help">${p.paidAt ? `${fmtDateTime(p.paidAt)}에 결제 확인으로 표시했어요.` : '아직 결제 확인 전이에요. 네이버 예약에서 예약자 이름(실제 이름)으로 결제를 확인해 주세요.'}</div>
            <button class="btn ${p.paidAt ? 'pr-mini' : 'btn-green'}" data-act="set-paid" data-paid="${p.paidAt ? '0' : '1'}" ${S.busy ? 'disabled' : ''}>${p.paidAt ? '결제 확인 취소' : '결제 확인으로 표시'}</button>
        </div>` : ''}
        <div class="card pr-post">
            <div class="pr-post-title" style="margin-top:0;">${esc(p.title)}</div>
            <div class="pr-item-meta">${esc(p.nickname)}${p.realName ? ` (${esc(p.realName)}${admin ? '' : ' · 코치만 봐요'})` : ''} · ${fmtDate(p.createdAt)}${p.coach ? ` · ${coachName(p.coach)}` : ''}${admin ? ' · <b class="pr-admin-tag">관리자</b>' : ''}</div>
            ${statusBar(p)}
            ${(p.concerns || []).length ? `<div class="pr-chips static">${p.concerns.map(c => `<span class="pr-chip on">${esc(c)}</span>`).join('')}</div>` : ''}
            ${p.song || p.practiceTime ? `<div class="pr-slot-grid" style="margin-top:8px;">${p.song ? `<span><em>곡</em>${esc(p.song)}</span>` : ''}${p.practiceTime ? `<span><em>하루 연습</em>${esc(p.practiceTime)}</span>` : ''}</div>` : ''}
            <div class="pr-content">${esc(p.content) || '<span class="pr-muted">내용 없음</span>'}</div>
        </div>
        ${S.msg ? `<div class="pr-msg pr-msg-top">${esc(S.msg)}</div>` : ''}

        <div class="card">
            <div class="card-label">🎤 ${admin ? '학생 녹음' : '내 녹음'} <span class="pr-opt">${studentV.length}/${MAX_MEDIA}</span></div>
            ${!admin ? `<div class="pr-help">기기에 저장된 음성이나 동영상을 올려 주세요. 연습 전후의 파일을 올리면 비교할 수 있어요.</div>
            <div class="pr-help pr-limit">${LIMIT_TXT}</div>
            <div id="pr-media">${mediaBox(true)}</div>` : ''}
            <div class="pr-voices">${studentV.length ? studentV.map((v, i) => mediaItem(v, `${i + 1}번째`, true)).join('')
                : `<div class="pr-muted" style="margin-top:8px;">${admin ? '아직 학생이 올린 녹음이 없어요.' : '아직 올린 녹음이 없어요.'}</div>`}</div>
        </div>

        <div class="card">
            <div class="card-label">🎼 연습 플랜 1~5</div>
            ${admin
                ? `<div class="pr-help" style="margin-bottom:8px;">학생에게 맞춰 1~5번을 채우고 저장하세요. 빈 칸은 학생에게 "비어 있음"으로 보여요.</div>
                   ${S.others && S.others.length ? `<div class="pr-row" style="margin-bottom:6px;"><select class="pr-input" id="pr-copy-from"><option value="">다른 글 플랜 불러오기…</option>${S.others.map(o => `<option value="${esc(o.id)}">${esc(o.nickname)} · ${esc(o.title || '')} (${fmtDate(o.createdAt)})</option>`).join('')}</select><button class="btn pr-mini" data-act="copy-plan">불러오기</button></div>` : ''}
                   ${Array.from({ length: SLOTS }, (_, i) => slotEdit(pd[i] || {}, i)).join('')}
                   <div class="pr-coach-edit">${coachText.map(([k, t]) => `<label class="pr-l">${t}</label>
                       <textarea class="pr-input pr-text sm" data-c="${k}" maxlength="1000">${esc(cd[k] || '')}</textarea>`).join('')}</div>
                   <button class="btn btn-green" data-act="save-plan" style="margin-top:10px;" ${S.busy ? 'disabled' : ''}>${S.busy ? '저장 중…' : (S.dirty ? '플랜 저장 (저장 안 된 변경 있음)' : '플랜 저장')}</button>`
                : (p.plannedAt
                    ? Array.from({ length: SLOTS }, (_, i) => slotView(plan[i] || {}, i)).join('') +
                      coachText.filter(([k]) => p[k]).map(([k, t]) => `<div class="pr-coach"><b>${t}</b><br>${esc(p[k])}</div>`).join('')
                    : `<div class="pr-empty">코치가 아직 연습을 짜는 중이에요. 녹음을 먼저 올려 두면 더 정확하게 짜 드릴 수 있어요.</div>`)}
            ${p.plannedAt ? `<div class="pr-help" style="margin-top:6px;">마지막 저장 ${fmtDateTime(p.plannedAt)}</div>` : ''}
        </div>

        <div class="card">
            <div class="card-label">🗣 코치 피드백 녹음 <span class="pr-opt">${coachV.length}/${MAX_MEDIA}</span></div>
            ${admin ? `<div class="pr-help">설명이나 시범이 담긴 음성·동영상 파일을 선택해 주세요. 학생은 재생만 할 수 있어요.</div>
                <div id="pr-media">${mediaBox(true)}</div>` : ''}
            <div class="pr-voices">${coachV.length ? coachV.map(v => mediaItem(v, '', admin)).join('')
                : `<div class="pr-muted" style="margin-top:8px;">${admin ? '아직 올린 코치 녹음이 없어요.' : '코치 녹음이 올라오면 여기서 들을 수 있어요.'}</div>`}</div>
        </div>

        <div class="card">
            <div class="card-label">💬 질문·답변</div>
            <div class="pr-cmts">${comments || '<div class="pr-muted">플랜을 보고 궁금한 점을 남겨 주세요.</div>'}</div>
            <textarea class="pr-input pr-text sm" id="pr-cmt" maxlength="1000" placeholder="${admin ? '학생에게 답변 남기기' : '예: 3번에서 목이 따가운데 속도를 낮춰도 될까요?'}">${esc(S.cmtDraft || '')}</textarea>
            <button class="btn btn-purple" data-act="comment" ${S.busy ? 'disabled' : ''}>남기기</button>
        </div>

        <div class="pr-foot"><button class="btn pr-mini pr-del" data-act="del-post">이 글 삭제</button></div>`;
    }

    // ═══════════ 동작 ═══════════
    async function loadList(view) {
        const version = sessionVersion;
        clearPending(); S.progress = '';
        S.view = view || 'home'; S.post = null; S.role = null; S.pw = '';
        S.planDraft = null; S.coachDraft = null; S.dirty = false; S.cmtDraft = '';
        setBusy(true, '');
        try {
            const r = await call({ action: 'list', password: adminPw() });
            if (version !== sessionVersion) return;
            if (adminPw() && !r.admin) return endAdminSession(true);
            S.posts = r.posts || [];
        }
        catch (e) { S.msg = e.message; }
        setBusy(false);
    }

    async function openPost(id, pw) {
        const version = sessionVersion;
        setBusy(true, '');
        try {
            const r = await call({ action: 'open', id, password: pw });
            if (version !== sessionVersion) return;
            S.post = r.post; S.role = r.role; S.pw = pw; S.view = 'post'; S.msg = '';
            S.planDraft = null; S.coachDraft = null; S.dirty = false; S.cmtDraft = '';
            S.others = r.role === 'admin' ? S.posts.filter(o => o.id !== id && o.planned) : [];
            if (r.role === 'author' && pw && myPosts()[id] && myPosts()[id] !== pw) saveMyPost(id, pw);
            setTimeout(() => { const el = root(); if (el) el.scrollIntoView({ block: 'start' }); }, 0);
            if (r.role === 'admin') setAdminPw(pw);
        } catch (e) {
            if (version !== sessionVersion) return;
            S.msg = e.message;
            if (myPosts()[id] === pw) saveMyPost(id, '');
            if (S.view !== 'auth') { S.authId = id; S.view = 'auth'; }
        }
        setBusy(false);
    }

    function collectPlan() {
        return Array.from(document.querySelectorAll('#practice-section .pr-slot.edit')).map(el => {
            const o = {};
            el.querySelectorAll('[data-f]').forEach(f => { o[f.dataset.f] = f.value; });
            if (o.pron) { try { o.pron = JSON.parse(o.pron); } catch { delete o.pron; } } else delete o.pron;
            // 한글 읽기·자음 느낌 입력칸 반영
            el.querySelectorAll('[data-pfx]').forEach(f => { o.pron = { ...(o.pron || { mode: 'custom' }), [f.dataset.pfx]: f.value.trim() }; });
            return o;
        });
    }

    function collectCoach() {
        const o = {};
        document.querySelectorAll('#practice-section [data-c]').forEach(t => { o[t.dataset.c] = t.value; });
        return o;
    }
    function saveDraft() { try { const { pw, pw2, ...rest } = S.draft; sessionStorage.setItem('vfPracticeDraft', JSON.stringify(rest)); } catch {} }
    function loadDraft() { try { return JSON.parse(sessionStorage.getItem('vfPracticeDraft') || '{}'); } catch { return {}; } }

    // 플랜 칸 → 발성/리프 탭으로 바로 연습
    function goPractice(s) {
        try {
            if (isPlaying) stopEx();
            if (s.scale === 'riff') { switchTab('riff'); return; }
            // 새 플랜은 이전 재생 위치를 이어받지 않는다.
            resetToStart();
            switchTab('exercise');
            setScaleType(s.scale);
            try { closeScaleSheet(); } catch {}
            if (s.bpm) { updateBPM(s.bpm); const sl = document.getElementById('bpm-slider'); if (sl) sl.value = s.bpm; }
            if (s.low) {
                const m = s.low.match(/^([A-G]#?)(\d)$/);
                if (m) {
                    const midi = NOTE_EN.indexOf(m[1]) + (+m[2] + 1) * 12;
                    const keys = getKeys();
                    let best = 0;
                    keys.forEach((k, i) => { if (Math.abs(k.midi - midi) < Math.abs(keys[best].midi - midi)) best = i; });
                    selKey(best);
                    if (keys[best].midi !== midi) {
                        vfToast(`현재 음역에서 ${s.low}에 가장 가까운 ${keys[best].label}로 시작해요.`, 5000);
                    }
                }
            }
        } catch (e) { console.warn('goPractice', e); }
    }

    const isVideo = t => /^video\//.test(t || '');
    const mid = k => String(k).replace(/[^a-z0-9]/gi, '');
    const extOf = (name, type) => {
        const e = (String(name).split('.').pop() || '').toLowerCase();
        if (/^(m4a|mp3|wav|aac|ogg|webm|mp4|mov|3gp|caf|m4v)$/.test(e)) return e;
        return { 'audio/mp4':'m4a', 'audio/mpeg':'mp3', 'audio/wav':'wav', 'audio/webm':'webm', 'audio/ogg':'ogg', 'video/mp4':'mp4', 'video/quicktime':'mov' }[type] || 'bin';
    };
    const guessType = (name, type) => {
        if (type) return type.split(';')[0];
        return { m4a:'audio/mp4', mp3:'audio/mpeg', wav:'audio/wav', aac:'audio/aac', ogg:'audio/ogg', webm:'audio/webm',
                 mp4:'video/mp4', mov:'video/quicktime', m4v:'video/mp4', '3gp':'video/3gpp', caf:'audio/x-caf' }[extOf(name, '')] || '';
    };

    // ── 음성·동영상 파일 첨부 ──
    const isCoachMode = () => S.view === 'post' && S.role === 'admin';
    const usedCount = () => S.view === 'post' && S.post ? (S.post.voices || []).filter(v => (v.kind === 'coach') === isCoachMode()).length : 0;
    function mediaBox(inPost) {
        const used = inPost ? usedCount() : 0;
        const left = MAX_MEDIA - used - S.pending.length;
        const pend = S.pending.map((m, i) => `
            <div class="pr-pend">
                <div class="pr-voice-meta"><b>${isVideo(m.type) ? '🎬' : '🎙'} ${esc(m.name)}</b><span>${fmtSize(m.size)} · 아직 안 올라감</span></div>
                ${isVideo(m.type) ? `<video class="pr-media-el" src="${m.url}" controls playsinline preload="metadata"></video>`
                                  : `<audio class="pr-media-el" src="${m.url}" controls preload="metadata"></audio>`}
                <button class="btn pr-mini pr-del" data-m="remove" data-i="${i}">빼기</button>
            </div>`).join('');
        return `
            <div class="pr-media-btns">
                <label class="btn pr-mini pr-pick ${left <= 0 || S.busy ? 'disabled' : ''}">📁 파일·동영상 선택
                    <input type="file" id="pr-file" accept="audio/*,video/*,.m4a,.mp3,.wav,.aac,.mov,.mp4" multiple hidden ${left <= 0 || S.busy ? 'disabled' : ''}>
                </label>
            </div>
            ${left <= 0 ? `<div class="pr-help">글 하나에 ${MAX_MEDIA}개까지예요.${inPost ? ' 예전 파일을 지우면 더 올릴 수 있어요.' : ''}</div>` : ''}
            ${pend}
            ${inPost && S.pending.length ? `<button class="btn btn-green" data-m="send" style="margin-top:10px;" ${S.busy ? 'disabled' : ''}>${S.busy ? '올리는 중…' : `${S.pending.length}개 올리기`}</button>` : ''}
            ${S.progress ? progressView() : ''}`;
    }
    // [앱] 올리는 중: 진행 막대 + 퍼센트 + 취소
    function progressView() {
        const pct = typeof S.pct === 'number' ? S.pct : null;
        return `<div class="pr-progress" role="status" aria-live="polite">
            <div class="pr-progress-row"><span class="pr-progress-t">${esc(S.progress)}</span>${pct !== null ? `<b class="pr-progress-p">${pct}%</b>` : ''}</div>
            <div class="pr-bar"><i style="width:${pct !== null ? pct : 4}%"></i></div>
            ${upAbort ? '<button type="button" class="btn pr-mini pr-cancel" data-m="cancel">올리기 취소</button>' : ''}
        </div>`;
    }
    function setProgress(label, pct) {
        S.progress = label; S.pct = pct;
        const el = document.querySelector('#pr-media .pr-progress');
        if (!el) return renderMedia();
        el.querySelector('.pr-progress-t').textContent = label;
        const b = el.querySelector('.pr-progress-p');
        if (b) b.textContent = pct + '%'; else return renderMedia();
        const bar = el.querySelector('.pr-bar i'); if (bar) bar.style.width = pct + '%';
    }
    function renderMedia() {
        const box = document.getElementById('pr-media');
        if (!box) return;
        box.innerHTML = mediaBox(S.view === 'post');
        bindMedia();
    }
    function addPending(blob) {
        const name = blob.name;
        const type = guessType(name, blob.type);
        if (!/^(audio|video)\//.test(type)) { S.msg = '소리나 동영상 파일만 올릴 수 있어요.'; showMsg(); return; }
        if (blob.size > MAX_BYTES) { S.msg = `${name}: 파일이 너무 커요. 200MB 이하로 올려 주세요. (긴 영상은 필요한 부분만 잘라 주세요)`; showMsg(); return; }
        const used = usedCount();
        if (used + S.pending.length >= MAX_MEDIA) { S.msg = `글 하나에 ${MAX_MEDIA}개까지 올릴 수 있어요.`; showMsg(); return; }
        S.pending.push({ blob, name, type, size: blob.size, kind: isCoachMode() ? 'coach' : 'file', url: URL.createObjectURL(blob) });
    }
    function clearPending() { S.pending.forEach(m => URL.revokeObjectURL(m.url)); S.pending = []; }
    function showMsg() {
        let el = document.getElementById('pr-media-msg');
        const box = document.getElementById('pr-media');
        if (!el && box) { el = document.createElement('div'); el.id = 'pr-media-msg'; el.className = 'pr-msg err'; box.after(el); }
        if (el) { el.textContent = S.msg; el.style.display = S.msg ? '' : 'none'; }
    }

    // ── 올리기 (브라우저 → 저장소 직접) ──
    let blobClient = null;
    let upAbort = null;   // [앱] 올리기 취소용
    async function uploadPending(id, pw) {
        if (!S.pending.length) return;
        if (!blobClient) blobClient = await import('/vendor/blob-client.js');
        const items = S.pending.slice();
        let done = 0, post = null;
        upAbort = new AbortController();
        try {
        for (const m of items) {
            const path = `practice/voices/${id}/${Date.now().toString(36)}.${extOf(m.name, m.type)}`;
            const file = m.blob.type ? m.blob : new Blob([m.blob], { type: m.type });
            const label = items.length > 1 ? `파일 ${done + 1}/${items.length} 올리는 중` : '파일 올리는 중';
            S.progress = label; S.pct = 0; renderMedia();
            const r = await blobClient.upload(path, file, {
                abortSignal: upAbort.signal,
                access: 'private', handleUploadUrl: '/api/upload', contentType: m.type,
                clientPayload: JSON.stringify({ id, password: pw, token: acctToken(), kind: m.kind === 'coach' ? 'coach' : 'student' }),
                multipart: m.size > 8 * 1024 * 1024,
                onUploadProgress: ev => setProgress(label, Math.min(99, Math.round(ev.percentage))),
            });
            setProgress(label, 100);
            post = (await call({ action: 'addVoice', id, password: pw, key: r.pathname, name: m.name, type: m.type, kind: m.kind })).post;
            URL.revokeObjectURL(m.url);
            S.pending.splice(S.pending.indexOf(m), 1);
            done++;
        }
        } catch (e) {
            if (upAbort && upAbort.signal.aborted) throw Object.assign(new Error(done ? `올리기를 취소했어요. ${done}개는 이미 올라갔어요.` : '올리기를 취소했어요.'), { cancelled: true });
            throw e;
        } finally { upAbort = null; S.pct = null; }
        S.progress = '';
        return post;
    }
    function uploadError(e) {
        const t = String(e && e.message || '');
        if (e && e.cancelled) return t;
        if (/비밀번호|개까지|없는 글|잘못/.test(t)) return t;
        if (/content type|contentType/i.test(t)) return '소리나 동영상 파일만 올릴 수 있어요.';
        if (/size|large|exceed/i.test(t)) return '파일이 너무 커요. 200MB 이하로 올려 주세요.';
        return '올리지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.';
    }

    async function playVoice(key, btn) {
        const box = document.getElementById('pr-player-' + mid(key));
        if (!box) return;
        const el0 = box.querySelector('audio,video');
        if (el0) { el0.play().catch(() => {}); return; }
        btn.textContent = '불러오는 중…'; btn.disabled = true;
        try {
            const r = await call({ action: 'voiceUrl', id: S.post.id, password: S.pw, key });
            box.innerHTML = isVideo(r.type)
                ? `<video class="pr-media-el" src="${esc(r.url)}" controls playsinline autoplay></video>`
                : `<audio class="pr-media-el" src="${esc(r.url)}" controls autoplay></audio>`;
            btn.textContent = '▶ 재생';
        } catch (e) { btn.textContent = '다시 시도'; S.msg = e.message; showMsg(); }
        btn.disabled = false;
    }

    function bindMedia() {
        const box = document.getElementById('pr-media');
        if (!box) return;
        box.querySelectorAll('[data-m]').forEach(b => b.onclick = async () => {
            const m = b.dataset.m;
            if (m === 'cancel') { if (upAbort) upAbort.abort(); return; }
            if (m === 'remove') { const it = S.pending.splice(+b.dataset.i, 1)[0]; if (it) URL.revokeObjectURL(it.url); renderMedia(); }
            else if (m === 'send') {
                S.busy = true; S.msg = ''; showMsg(); renderMedia();
                try { const p = await uploadPending(S.post.id, S.pw); if (p) S.post = p; S.busy = false; S.msg = isCoachMode() ? '코치 피드백 파일을 올렸어요.' : '파일을 올렸어요. 코치가 확인할 수 있어요.'; render(); }
                catch (e) { S.busy = false; S.progress = ''; S.msg = uploadError(e); renderMedia(); showMsg(); }
            }
        });
        const f = document.getElementById('pr-file');
        if (f) f.onchange = () => { Array.from(f.files || []).forEach(addPending); f.value = ''; renderMedia(); };
    }

    function bind() {
        const el = root();
        el.querySelectorAll('[data-open]').forEach(b => b.onclick = () => {
            const id = b.dataset.open, a = adminPw(), mine = myPosts()[id];
            S.backTo = S.view === 'home' ? 'home' : 'list';
            if (a) { openPost(id, a); return; }
            if (mine) { openPost(id, mine); return; }
            if ((S.posts.find(p => p.id === id) || {}).mine) { openPost(id, ''); return; }
            S.authId = id; S.view = 'auth'; S.msg = ''; render();
            setTimeout(() => { const i = document.getElementById('pr-auth-pw'); if (i) i.focus(); }, 50);
        });
        el.querySelectorAll('[data-act]').forEach(b => b.onclick = () => act(b.dataset.act, b));
        const ap = document.getElementById('pr-auth-pw');
        if (ap) ap.onkeydown = e => { if (e.key === 'Enter') act('auth-go'); };
        const adp = document.getElementById('pr-admin-pw');
        if (adp) adp.onkeydown = e => { if (e.key === 'Enter') act('admin-go'); };
        el.querySelectorAll('[data-d]').forEach(i => i.oninput = i.onchange = () => { S.draft[i.dataset.d] = i.value; saveDraft(); });
        el.querySelectorAll('[data-dc]').forEach(i => i.onchange = () => { S.draft[i.dataset.dc] = i.checked; saveDraft(); });
        el.querySelectorAll('[data-concern]').forEach(b => b.onclick = () => {
            const c = b.dataset.concern, cs = S.draft.concerns = S.draft.concerns || [];
            const k = cs.indexOf(c); if (k < 0) cs.push(c); else cs.splice(k, 1);
            b.classList.toggle('on', k < 0); saveDraft();
        });
        el.querySelectorAll('[data-coach]').forEach(b => b.onclick = () => {
            S.draft.coach = b.dataset.coach; saveDraft();
            el.querySelectorAll('[data-coach]').forEach(x => x.classList.toggle('on', x === b));
        });
        el.querySelectorAll('[data-filter]').forEach(b => b.onclick = () => { S.filter = b.dataset.filter; render(); });
        el.querySelectorAll('[data-coachf]').forEach(b => b.onclick = () => { S.coachF = b.dataset.coachf; render(); });
        const q = document.getElementById('pr-q');
        if (q) q.oninput = () => { S.q = q.value; const pos = q.selectionStart; render(); const q2 = document.getElementById('pr-q'); if (q2) { q2.focus(); q2.setSelectionRange(pos, pos); } };
        const planInput = () => { S.planDraft = collectPlan(); S.coachDraft = collectCoach(); if (!S.dirty) { S.dirty = true; const sb = el.querySelector('[data-act=save-plan]'); if (sb) sb.textContent = '플랜 저장 (저장 안 된 변경 있음)'; } };
        el.querySelectorAll('.pr-slot.edit [data-f], [data-c]').forEach(i => i.oninput = i.onchange = planInput);
        el.querySelectorAll('.pr-slot.edit [data-copy-prev]').forEach(b => b.onclick = () => copyPrevious(b, planInput));
        el.querySelectorAll('.pr-slot.edit [data-pfx]').forEach(i => i.oninput = planInput);
        el.querySelectorAll('.pr-slot.edit select[data-pfx]').forEach(i => i.onchange = () => { planInput(); const y = window.scrollY; render(); window.scrollTo(0, y); });
        el.querySelectorAll('.pr-slot.edit [data-pf]').forEach(b => b.onclick = e => {
            e.preventDefault();
            pfChange(+b.closest('.pr-slot.edit').dataset.slot, b.dataset.pf, b.dataset.v);
        });
        const cm = document.getElementById('pr-cmt');
        if (cm) cm.oninput = () => { S.cmtDraft = cm.value; };
        bindMedia();
    }

    async function act(a, btn) {
        const v = id => (document.getElementById(id) || {}).value || '';
        switch (a) {
        case 'write': S.view = 'write'; S.msg = ''; if (!Object.keys(S.draft).length) S.draft = loadDraft(); render(); break;
        case 'back':
            if (S.busy) return;
            if (S.dirty && !confirm('저장하지 않은 플랜이 있어요. 그래도 나갈까요?')) return;
            if (S.pending.length && !confirm('아직 올리지 않은 파일이 있어요. 그래도 나갈까요?')) return;
            S.adminAsk = false;
            if (S.view === 'post' || S.view === 'auth') loadList(adminPw() ? 'list' : (S.mineOnly ? 'list' : (S.backTo || 'home')));
            else loadList('home');
            break;
        case 'home': S.mineOnly = false; S.q = ''; S.view = 'home'; S.msg = ''; render(); break;
        case 'find': S.mineOnly = false; S.q = ''; S.backTo = 'list'; S.view = 'list'; S.msg = ''; render(); setTimeout(() => { const i = document.getElementById('pr-q'); if (i) i.focus(); }, 50); break;
        case 'accounts': if (window.vfAccount) window.vfAccount.openCoach(); break;
        case 'manage': S.mineOnly = false; S.view = 'list'; S.msg = ''; render(); break;
        case 'mine': {
            const m = myPosts(), list = S.posts.filter(p => p.mine || m[p.id]);
            if (list.length === 1) { S.backTo = 'home'; openPost(list[0].id, m[list[0].id] || ''); }
            else if (list.length) { S.mineOnly = true; S.backTo = 'list'; S.view = 'list'; render(); }
            else { S.msg = '이 기기에 기억된 글이 없어요. "내 글 찾기"에서 닉네임을 찾아 열어 주세요.'; render(); }
            break;
        }
        case 'go-practice': goPractice((S.post.plan || [])[+btn.dataset.slot] || {}); break;
        case 'copy-plan': {
            const from = v('pr-copy-from');
            if (!from) return;
            setBusy(true, '');
            try {
                const o = (await call({ action: 'open', id: from, password: S.pw })).post;
                S.planDraft = o.plan; S.dirty = true; S.msg = '불러왔어요. 고친 뒤 저장하세요.';
            } catch (e) { S.msg = e.message; }
            setBusy(false);
            break;
        }
        case 'comment': {
            const text = (S.cmtDraft || '').trim();
            if (!text) return;
            if (S.dirty) { S.planDraft = collectPlan(); S.coachDraft = collectCoach(); }
            setBusy(true, '');
            try { S.post = (await call({ action: 'comment', id: S.post.id, password: S.pw, text })).post; S.cmtDraft = ''; S.msg = '남겼어요.'; }
            catch (e) { S.msg = e.message; }
            setBusy(false);
            break;
        }
        case 'admin': S.adminAsk = true; S.msg = ''; render(); setTimeout(() => { const i = document.getElementById('pr-admin-pw'); if (i) i.focus(); }, 50); break;
        case 'admin-out': endAdminSession(); break;
        case 'admin-go': {
            const pw = v('pr-admin-pw');
            if (!pw) return;
            setBusy(true, '');
            try { await call({ action: 'admin', password: pw }); setAdminPw(pw); S.adminAsk = false; S.busy = false; await loadList('list'); S.msg = '관리자 모드가 켜졌어요.'; }
            catch (e) { S.msg = e.message; }
            setBusy(false);
            break;
        }
        case 'submit': {
            const d = S.draft;
            const u = acct();
            const realName = u ? u.name : (d.realName || '').trim(), nickname = u ? u.nick : (d.nick || '').trim(), pw = u ? '' : (d.pw || ''), pw2 = u ? '' : (d.pw2 || ''), title = (d.title || '').trim(), content = (d.content || '').trim();
            const extra = { realName, coach: d.coach || '', concerns: d.concerns || [], song: (d.song || '').trim(), practiceTime: d.practiceTime || '' };
            const fail = m => { S.msg = m; render(); };
            if (!realName) return fail('실제 이름을 적어 주세요.');
            if (!nickname) return fail('닉네임을 적어 주세요.');
            if (!u && pw.length < 4) return fail('비밀번호는 4자 이상으로 정해 주세요.');
            if (!u && pw !== pw2) return fail('비밀번호 두 개가 서로 달라요.');
            if (!d.coach) return fail('피드백 받을 코치를 골라 주세요.');
            if (!title) return fail('제목을 적어 주세요.');
            if (!d.consent) return fail('아래 안내에 동의 체크를 해 주세요.');
            S.busy = true; S.msg = ''; render();
            let id;
            try { id = (await call({ action: 'create', nickname, password: pw, title, content, ...extra })).id; }
            catch (e) { S.busy = false; return fail(e.message); }
            let upErr = '';
            if (S.pending.length) {
                try { await uploadPending(id, pw); }
                catch (e) { upErr = uploadError(e); S.progress = ''; }
            }
            if (d.remember && !u) saveMyPost(id, pw);
            S.busy = false; S.draft = {}; try { sessionStorage.removeItem('vfPracticeDraft'); } catch {}
            const keep = S.pending.slice(); S.pending = [];
            await openPost(id, pw);
            S.pending = keep;
            const guest = (S.post && S.post.memberType === 'guest');
            S.msg = upErr ? `글은 올렸는데 파일은 못 올렸어요. ${upErr} 아래에서 다시 올려 주세요.`
                : guest && showPay() ? '글을 올렸어요. 위 결제 안내에 따라 네이버에서 결제해 주세요. 결제를 확인하면 코치가 피드백을 시작해요.'
                : '글을 올렸어요. 코치가 확인하고 연습을 짜 드릴게요.';
            render();
            break;
        }
        case 'auth-go': {
            const pw = v('pr-auth-pw');
            if (!pw) { S.msg = '비밀번호를 입력하세요.'; render(); return; }
            await openPost(S.authId, pw);
            break;
        }
        case 'save-plan': {
            if (S.role !== 'admin' || !adminPw()) return endAdminSession(true);
            if (S.busy) return;
            const version = sessionVersion;
            const plan = collectPlan(), coach = collectCoach();
            setBusy(true, '');
            try {
                S.post = (await call({ action: 'savePlan', id: S.post.id, password: S.pw, plan, ...coach })).post;
                S.planDraft = null; S.coachDraft = null; S.dirty = false; S.msg = '플랜을 저장했어요.';
            } catch (e) {
                if (version !== sessionVersion) return;
                S.planDraft = plan; S.coachDraft = coach; S.dirty = true; S.msg = e.message;
            }
            setBusy(false);
            break;
        }
        case 'play': playVoice(btn.dataset.key, btn); break;
        case 'del-voice': {
            if (!confirm('이 녹음을 지울까요? 지우면 되살릴 수 없어요.')) return;
            setBusy(true, '');
            if (S.dirty) { S.planDraft = collectPlan(); S.coachDraft = collectCoach(); }
            try { S.post = (await call({ action: 'deleteVoice', id: S.post.id, password: S.pw, key: btn.dataset.key })).post; S.msg = '녹음을 지웠어요.'; }
            catch (e) { S.msg = e.message; }
            setBusy(false);
            break;
        }
        case 'set-paid': {
            if (S.role !== 'admin') return;
            const paid = btn.dataset.paid === '1';
            if (!paid && !confirm('결제 확인 표시를 취소할까요?')) return;
            if (S.dirty) { S.planDraft = collectPlan(); S.coachDraft = collectCoach(); }
            setBusy(true, '');
            try { S.post = (await call({ action: 'setPaid', id: S.post.id, password: S.pw, paid })).post; S.msg = paid ? '결제 확인으로 표시했어요.' : '결제 확인을 취소했어요.'; }
            catch (e) { S.msg = e.message; }
            setBusy(false);
            break;
        }
        case 'del-post': {
            if (!confirm('이 글과 올린 녹음을 모두 지울까요? 지우면 되살릴 수 없어요.')) return;
            setBusy(true, '');
            try { await call({ action: 'delete', id: S.post.id, password: S.pw }); saveMyPost(S.post.id, ''); S.dirty = false; await loadList('home'); S.msg = '글을 지웠어요.'; render(); }
            catch (e) { S.msg = e.message; setBusy(false); }
            break;
        }
        }
    }

    // 업로드·저장 안 된 플랜이 있을 때 페이지 이탈 경고
    window.addEventListener('beforeunload', e => {
        if ((S.busy && S.progress) || S.dirty || (S.pending.length && S.view === 'post')) { e.preventDefault(); e.returnValue = ''; }
    });

    // 로그인·로그아웃하면 목록·신청서를 다시 그림
    window.addEventListener('vf-account', () => { if (S.view === 'write') render(); else if (S.view === 'home' || S.view === 'list') loadList(S.view); });

    // [앱] 녹음 화면의 녹음을 글쓰기에 붙여서 열기 (올리기는 글을 보낼 때, 진행률·취소 그대로)
    window.vfPracticeAttach = function (file) {
        S.view = 'write'; S.msg = '';
        if (!Object.keys(S.draft).length) S.draft = loadDraft();
        addPending(file);
        render();
        try { document.getElementById('pr-media')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {}
    };

    // 탭 진입 시 목록 새로고침
    window.practiceInit = function () {
        if (S.role === 'admin' && !adminPw()) return endAdminSession(true);
        if (S.view === 'home' || S.view === 'list' || !S.posts.length) loadList(S.view === 'list' ? 'list' : 'home');
    };
})();
