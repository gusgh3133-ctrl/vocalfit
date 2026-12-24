/* ════════════════════════════════════════════════════════════════
   👤 보컬핏 학생 계정 — 로그인해야 사이트를 쓸 수 있어요
   - 아이디·비밀번호·실제 이름·닉네임, 수강생/비수강생 구분
   - 서버: /api/account (Upstash 저장, 비밀번호는 해시만 저장)
   - 앱(vf-app·Capacitor) 안에서는 로그인 화면을 띄우지 않아요
   ════════════════════════════════════════════════════════════════ */
(function () {
    const API = '/api/account';
    const TK = 'vfAcctToken', UK = 'vfAcctUser';
    const html = document.documentElement;
    const C = window.Capacitor;
    const inApp = html.classList.contains('vf-app') || !!(C && C.isNativePlatform && C.isNativePlatform());

    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const ls = {
        get(k) { try { return localStorage.getItem(k); } catch { return null; } },
        set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} },
    };
    const adminPw = () => { try { return sessionStorage.getItem('vfPracticeAdmin') || ''; } catch { return ''; } };

    let token = ls.get(TK) || '';
    let user = null;
    try { user = JSON.parse(ls.get(UK) || 'null'); } catch {}
    if (!token) user = null;

    // 비수강생 결제는 잠시 꺼 둠 (practice.js PAY_ON). 켜도 보컬핏 앱에서 연 화면에는 결제 안내를 보여 주지 않아요 (앱스토어 결제 규정)
    const PAY_ON = false;
    const noPay = () => { if (!PAY_ON) return true; const c = document.documentElement && document.documentElement.classList; return !!c && (c.contains('vf-from-app') || c.contains('vf-app')); };
    async function call(body) {
        const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        let j = {};
        try { j = await r.json(); } catch {}
        if (!r.ok) throw Object.assign(new Error(j.error || '연결이 불안정해요. 잠시 후 다시 시도해 주세요.'), { status: r.status });
        return j;
    }
    // 관리자로 지정된 계정이면 관리자 모드를 켜요 (서버는 토큰으로 확인)
    const SENT = '@account';
    function syncAdmin() {
        try {
            const cur = sessionStorage.getItem('vfPracticeAdmin') || '';
            if (user && user.isAdmin) { if (!cur) sessionStorage.setItem('vfPracticeAdmin', SENT); }
            else if (cur === SENT) sessionStorage.removeItem('vfPracticeAdmin');
        } catch {}
    }
    function setSession(t, u) {
        token = t || ''; user = t ? u : null;
        ls.set(TK, token || null); ls.set(UK, user ? JSON.stringify(user) : null);
        syncAdmin();
        renderChip();
        window.dispatchEvent(new Event('vf-account'));
    }

    // ── 저작권·개인정보 안내 문구 ──
    const COPYRIGHT = `
        <ul>
            <li>보컬핏 사이트의 <b>루틴, 발성·리프 연습 자료, 스케일·음원, 영상, 글, 그림, 디자인</b>은 모두 보컬핏(Vocal Fit Studio)의 저작물이에요.</li>
            <li>내 연습을 위해 사이트 안에서 보고 듣고 따라 하는 건 자유롭게 하셔도 돼요.</li>
            <li>다만 자료를 <b>캡처·녹음·다운로드해서 다른 곳에 올리거나, 다른 사람에게 보내거나, 판매·수업 자료로 쓰는 것은 안 돼요.</b> 꼭 필요하면 코치에게 먼저 물어봐 주세요.</li>
            <li>코치가 써 준 <b>개인 피드백과 연습 플랜</b>도 나만 보는 자료예요. 다른 사람에게 공유하지 말아 주세요.</li>
            <li>내가 올린 녹음·영상의 저작권은 <b>나에게</b> 있어요. 보컬핏은 피드백과 해당 서비스(예: 코노대결 순위 표시) 안에서만 써요. 홍보 등 다른 곳에 쓸 때는 따로 허락을 받을게요.</li>
            <li>노래 원곡의 저작권은 원래 권리자에게 있어요. 다른 사람의 목소리·영상을 허락 없이 올리지 말아 주세요.</li>
            <li>이 약속을 어기면 계정 이용이 제한될 수 있고, 저작권법에 따라 민·형사상 책임을 질 수 있어요.</li>
        </ul>`;
    // 휴대폰 번호 (선택): 따로 동의한 경우에만 받아요
    const PHONE_INFO = `<ul>
            <li><b>모으는 정보:</b> 휴대폰 번호</li>
            <li><b>쓰는 곳:</b> 코치가 피드백과 관련해 연락할 때</li>
            <li><b>보는 사람:</b> 나와 코치만 봐요.</li>
            <li><b>보관 기간:</b> 계정을 지울 때까지예요.</li>
            <li>동의하지 않아도 가입하고 모든 기능을 쓸 수 있어요.</li>
        </ul>`;
    const normPhone = v => String(v || '').replace(/[^0-9]/g, '');
    const fmtPhone = v => { const d = normPhone(v); return d.length === 11 ? `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}` : d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : d; };
    const PRIVACY = `
        <ul>
            <li><b>모으는 정보:</b> 아이디, 실제 이름, 닉네임, 수강생 여부 (비수강생은 취미/음성 관련 직업 여부)</li>
            <li><b>쓰는 곳:</b> 로그인, 개인 피드백 신청서 자동 입력, 코치가 누가 신청했는지 확인하기</li>
            <li><b>보는 사람:</b> 실제 이름은 나와 코치만 봐요. 다른 사람에게는 닉네임만 보여요.</li>
            <li><b>자료 보호:</b> 로그인하면 화면에 내 아이디가 옅게 표시돼요. 캡처한 자료가 밖에 퍼졌을 때 누구 것인지 알 수 있게 하려는 거예요.</li>
            <li><b>캡처 기록:</b> 보컬핏 앱에 로그인한 상태로 화면을 캡처하면 아이디, 시각, 화면 이름이 기록되고 코치가 볼 수 있어요.</li>
            <li><b>보관 기간:</b> 계정을 지울 때까지예요. 계정을 지우면 내가 쓴 피드백 신청 글과 녹음·영상도 함께 지워져요. 계정을 지우고 싶으면 코치에게 말하거나 보컬핏 앱 설정에서 탈퇴를 요청해 주세요.</li>
            <li><b>만 14세 미만</b>은 가입할 수 없어요.</li>
            <li>동의하지 않으면 가입할 수 없어요.</li>
            <li>자세한 내용은 <a href="/privacy/" target="_blank" rel="noopener">개인정보처리방침</a>에서 볼 수 있어요.</li>
        </ul>`;

    // ═══════════ 로그인 화면 (게이트) ═══════════
    const G = { mode: 'login', step: 1, type: '', msg: '', busy: false, f: {} };
    let gateEl = null;

    function gateHtml() {
        const tabs = `<div class="ac-tabs">
            <button class="ac-tab${G.mode === 'login' ? ' on' : ''}" data-ac="mode-login">로그인</button>
            <button class="ac-tab${G.mode === 'signup' ? ' on' : ''}" data-ac="mode-signup">회원가입</button>
        </div>`;
        const msg = G.msg ? `<div class="ac-msg">${esc(G.msg)}</div>` : '';
        let body = '';
        if (G.mode === 'login') {
            body = `
            <label class="ac-l">아이디</label>
            <input class="ac-in" id="ac-id" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="16" value="${esc(G.f.id)}">
            <label class="ac-l">비밀번호</label>
            <input class="ac-in" id="ac-pw" type="password" autocomplete="current-password" maxlength="30">
            ${msg}
            <button class="ac-btn main" data-ac="login" ${G.busy ? 'disabled' : ''}>${G.busy ? '확인 중…' : '로그인'}</button>
            <div class="ac-help">비밀번호를 잊었으면 코치에게 말해 주세요.</div>`;
        } else if (G.mode === 'signup' && G.step === 1) {
            body = `
            <div class="ac-q">어떤 분이세요?</div>
            <button class="ac-type${G.type === 'student' ? ' on' : ''}" data-ac="type" data-v="student"><b>🎤 보컬핏 수강생</b><span>보컬핏에서 레슨을 받았거나 받고 있어요</span></button>
            <button class="ac-type${G.type === 'guest' ? ' on' : ''}" data-ac="type" data-v="guest"><b>🙋 비수강생</b><span>보컬핏 레슨을 받은 적이 없어요</span></button>
            ${msg}
            <button class="ac-btn main" data-ac="next" ${G.type ? '' : 'disabled'}>다음</button>`;
        } else {
            const f = G.f;
            body = `
            <button class="ac-chosen" data-ac="back1">${G.type === 'student' ? '🎤 보컬핏 수강생' : '🙋 비수강생'} <span>바꾸기</span></button>
            ${G.type === 'guest' ? `<label class="ac-l">어떤 분이세요?</label>
            <label class="ac-check"><input type="radio" name="ac-purpose" data-p="hobby" ${f.purpose === 'hobby' ? 'checked' : ''}> 취미로 노래해요</label>
            <label class="ac-check"><input type="radio" name="ac-purpose" data-p="pro" ${f.purpose === 'pro' ? 'checked' : ''}> 음성 관련 일을 해요 <span class="ac-muted">(보컬 코치, 의사, 언어재활사 등)</span></label>` : ''}
            <label class="ac-l">아이디 <em>영어 소문자·숫자·_ 4~16자</em></label>
            <input class="ac-in" data-f="id" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="16" value="${esc(f.id)}">
            <label class="ac-l">비밀번호 <em>6자 이상</em></label>
            <input class="ac-in" data-f="pw" type="password" autocomplete="new-password" maxlength="30" value="${esc(f.pw)}">
            <input class="ac-in" data-f="pw2" type="password" autocomplete="new-password" maxlength="30" placeholder="한 번 더 입력" value="${esc(f.pw2)}">
            <label class="ac-l">실제 이름</label>
            <input class="ac-in" data-f="name" autocomplete="name" maxlength="20" placeholder="예: 김민지" value="${esc(f.name)}">
            <div class="ac-help">🔒 나와 코치만 봐요.${noPay() ? '' : ' 네이버 예약으로 결제한다면 예약자 이름으로 써 주세요.'}</div>
            <label class="ac-l">닉네임</label>
            <input class="ac-in" data-f="nick" autocomplete="off" maxlength="20" placeholder="예: 고음요정" value="${esc(f.nick)}">
            <div class="ac-help">다른 사람에게 보이는 이름이에요. 개인 정보는 쓰지 마세요.</div>

            <div class="ac-box"><div class="ac-box-t">개인정보 수집·이용 안내</div>${PRIVACY}</div>
            <label class="ac-check"><input type="checkbox" data-c="agreeAge" ${f.agreeAge ? 'checked' : ''}> 만 14세 이상이에요 (필수)</label>
            <label class="ac-check"><input type="checkbox" data-c="agreePrivacy" ${f.agreePrivacy ? 'checked' : ''}> 개인정보 수집·이용에 동의해요 (필수)</label>
            <label class="ac-l">휴대폰 번호 <em>선택 · 피드백 관련 연락용</em></label>
            <input class="ac-in" data-f="phone" type="tel" inputmode="numeric" autocomplete="tel" maxlength="13" placeholder="예: 010-1234-5678" value="${esc(f.phone)}">
            <div class="ac-box"><div class="ac-box-t">휴대폰 번호 수집·이용 안내 (선택)</div>${PHONE_INFO}</div>
            <label class="ac-check"><input type="checkbox" data-c="agreePhone" ${f.agreePhone ? 'checked' : ''}> 휴대폰 번호 수집·이용에 동의해요 (선택)</label>
            <div class="ac-box"><div class="ac-box-t">저작권 안내</div>${COPYRIGHT}</div>
            <label class="ac-check"><input type="checkbox" data-c="agreeCopyright" ${f.agreeCopyright ? 'checked' : ''}> 저작권 안내를 읽고 지킬게요 (필수)</label>
            ${msg}
            <button class="ac-btn main" data-ac="signup" ${G.busy ? 'disabled' : ''}>${G.busy ? '가입하는 중…' : '가입하고 시작하기'}</button>`;
        }
        return `<div class="ac-card" role="dialog" aria-modal="true" aria-label="보컬핏 로그인">
            <div class="ac-brand">VOCAL FIT PRO</div>
            <div class="ac-title">${G.mode === 'login' ? '로그인하고 시작해요' : '보컬핏 회원가입'}</div>
            ${tabs}${body}
            <button class="ac-coach" data-ac="coach">코치(관리자) 로그인</button>
            ${G.coachAsk ? `<div class="ac-coach-box">
                <input class="ac-in" id="ac-admin" type="password" autocomplete="off" placeholder="관리자 비밀번호">
                <button class="ac-btn" data-ac="coach-go">확인</button></div>` : ''}
        </div>`;
    }
    function showGate() {
        if (!gateEl) {
            gateEl = document.createElement('div');
            gateEl.id = 'vf-gate';
            gateEl.className = 'ac-gate';
            document.body.appendChild(gateEl);
        }
        html.classList.add('vf-gated');
        renderGate();
    }
    function hideGate() {
        html.classList.remove('vf-gated');
        if (gateEl) { gateEl.remove(); gateEl = null; }
    }
    function renderGate() {
        if (!gateEl) return;
        const y = gateEl.scrollTop;
        gateEl.innerHTML = gateHtml();
        gateEl.scrollTop = y;
        gateEl.querySelectorAll('[data-ac]').forEach(b => b.onclick = () => gateAct(b.dataset.ac, b));
        gateEl.querySelectorAll('[data-f]').forEach(i => i.oninput = () => { G.f[i.dataset.f] = i.value; });
        gateEl.querySelectorAll('[data-c]').forEach(i => i.onchange = () => { G.f[i.dataset.c] = i.checked; });
        gateEl.querySelectorAll('[data-p]').forEach(i => i.onchange = () => { if (i.checked) G.f.purpose = i.dataset.p; });
        const enter = (id, a) => { const i = gateEl.querySelector(id); if (i) i.onkeydown = e => { if (e.key === 'Enter') gateAct(a); }; };
        enter('#ac-pw', 'login'); enter('#ac-admin', 'coach-go');
        const idIn = gateEl.querySelector('#ac-id'); if (idIn) idIn.oninput = () => { G.f.id = idIn.value; };
    }
    async function gateAct(a, btn) {
        const val = id => ((gateEl && gateEl.querySelector(id)) || {}).value || '';
        const fail = m => { G.msg = m; G.busy = false; renderGate(); };
        switch (a) {
        case 'mode-login': Object.assign(G, { mode: 'login', msg: '' }); renderGate(); break;
        case 'mode-signup': Object.assign(G, { mode: 'signup', step: 1, msg: '' }); renderGate(); break;
        case 'type': G.type = btn.dataset.v; G.msg = ''; renderGate(); break;
        case 'next': if (G.type) { G.step = 2; G.msg = ''; renderGate(); gateEl.scrollTop = 0; } break;
        case 'back1': G.step = 1; G.msg = ''; renderGate(); break;
        case 'coach': G.coachAsk = !G.coachAsk; renderGate(); setTimeout(() => { const i = gateEl && gateEl.querySelector('#ac-admin'); if (i) i.focus(); }, 30); break;
        case 'coach-go': {
            const pw = val('#ac-admin');
            if (!pw) return;
            G.busy = true;
            try {
                const r = await fetch('/api/practice', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'admin', password: pw }) });
                if (!r.ok) { let j = {}; try { j = await r.json(); } catch {} return fail(j.error || '관리자 비밀번호가 맞지 않아요.'); }
                try { sessionStorage.setItem('vfPracticeAdmin', pw); } catch {}
                G.busy = false; G.coachAsk = false; hideGate();
                window.dispatchEvent(new Event('vf-account'));
            } catch { fail('연결이 불안정해요. 잠시 후 다시 시도해 주세요.'); }
            break;
        }
        case 'login': {
            const id = val('#ac-id').trim(), pw = val('#ac-pw');
            G.f.id = id;
            if (!id || !pw) return fail('아이디와 비밀번호를 입력해 주세요.');
            G.busy = true; G.msg = ''; renderGate();
            try {
                const r = await call({ action: 'login', id, password: pw });
                G.busy = false; setSession(r.token, r.user); hideGate();
                if (r.mustChange) openMe('임시 비밀번호로 들어왔어요. 새 비밀번호로 바꿔 주세요.');
            } catch (e) { fail(e.message); }
            break;
        }
        case 'signup': {
            const f = G.f;
            const id = (f.id || '').trim().toLowerCase();
            if (G.type === 'guest' && !f.purpose) return fail('취미인지 음성 관련 일을 하는지 골라 주세요.');
            if (!/^[a-z0-9_]{4,16}$/.test(id)) return fail('아이디는 영어 소문자·숫자·_ 로 4~16자예요.');
            if ((f.pw || '').length < 6) return fail('비밀번호는 6자 이상으로 정해 주세요.');
            if (f.pw !== f.pw2) return fail('비밀번호 두 개가 서로 달라요.');
            if (!(f.name || '').trim()) return fail('실제 이름을 적어 주세요.');
            if (!(f.nick || '').trim()) return fail('닉네임을 적어 주세요.');
            if (!f.agreeAge) return fail('만 14세 이상만 가입할 수 있어요.');
            if (!f.agreePrivacy) return fail('개인정보 수집·이용에 동의해 주세요.');
            if (!f.agreeCopyright) return fail('저작권 안내를 확인하고 체크해 주세요.');
            const phone = normPhone(f.phone);
            if (phone && !/^01\d{8,9}$/.test(phone)) return fail('휴대폰 번호를 다시 확인해 주세요. 예: 010-1234-5678');
            if (phone && !f.agreePhone) return fail('휴대폰 번호를 남기려면 수집·이용에 동의해 주세요. 남기지 않으려면 번호 칸을 비워 주세요.');
            G.busy = true; G.msg = ''; renderGate();
            try {
                const r = await call({ action: 'signup', id, password: f.pw, name: f.name.trim(), nick: f.nick.trim(), type: G.type, purpose: G.type === 'guest' ? f.purpose : '',
                    agreeAge: true, agreePrivacy: true, agreeCopyright: true, ...(phone && f.agreePhone ? { phone, agreePhone: true } : {}) });
                G.busy = false; G.f = {}; setSession(r.token, r.user); hideGate();
                toast(`${r.user.nick}님, 가입을 환영해요!`);
            } catch (e) { fail(e.message); }
            break;
        }
        }
    }

    // ═══════════ 내 계정 (상단 버튼 → 시트) ═══════════
    let chip = null;
    // 전체 메뉴 맨 아래에 작게 '내 계정 정보'
    function renderMoreLink() {
        const sh = document.getElementById('mob-more-sheet');
        if (!sh) return;
        let a = sh.querySelector('.ac-more-link');
        if (!a) {
            a = document.createElement('button'); a.className = 'ac-more-link'; a.type = 'button';
            a.textContent = '내 계정 정보 · 비밀번호 바꾸기';
            a.onclick = () => { if (typeof window.closeMobMore === 'function') window.closeMobMore(); openMe(); };
            sh.appendChild(a);
        }
        a.hidden = !user;
    }
    // 자료 보호: 로그인한 학생의 아이디를 화면 전체에 옅게 깔아 둬요 (캡처본에 남음)
    function renderWatermark() {
        let wm = document.getElementById('vf-wm');
        const show = !!user && !inApp;
        if (!show) { if (wm) wm.remove(); return; }
        if (!wm) { wm = document.createElement('div'); wm.id = 'vf-wm'; wm.setAttribute('aria-hidden', 'true'); document.body.appendChild(wm); }
        const t = String(user.id || '').replace(/[^a-z0-9_]/g, '');
        if (wm.dataset.t === t) return;
        wm.dataset.t = t;
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="260" height="170"><text x="130" y="95" text-anchor="middle" transform="rotate(-24 130 85)" font-family="sans-serif" font-size="15" font-weight="700" fill="#7f8fa6">${t} · VOCAL FIT</text></svg>`;
        wm.style.backgroundImage = `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg).replace(/[()']/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase())}")`;
    }
    function renderChip() {
        renderMoreLink();
        renderWatermark();
        const hd = document.querySelector('header.header');
        if (!hd) return;
        if (!chip) { chip = document.createElement('button'); chip.className = 'ac-chip'; chip.onclick = () => openMe(); hd.appendChild(chip); }
        const coach = !user && adminPw();
        chip.hidden = !user && !coach;
        chip.innerHTML = user ? `${user.isAdmin ? '🛠' : '👤'} ${esc(user.nick)}` : coach ? '🛠 코치' : '';
        if (coach) chip.onclick = () => openCoach(); else chip.onclick = () => openMe();
    }
    function sheet(inner) {
        closeSheet();
        const s = document.createElement('div');
        s.className = 'ac-sheet-wrap'; s.id = 'ac-sheet';
        s.innerHTML = `<div class="ac-sheet" role="dialog" aria-modal="true">${inner}</div>`;
        s.onclick = e => { if (e.target === s) closeSheet(); };
        document.body.appendChild(s);
        return s;
    }
    function closeSheet() { const s = document.getElementById('ac-sheet'); if (s) s.remove(); }
    function toast(t) {
        const d = document.createElement('div'); d.className = 'ac-toast'; d.textContent = t;
        document.body.appendChild(d); setTimeout(() => d.remove(), 2600);
    }

    function openMe(note) {
        if (!user) return;
        const s = sheet(`
            <div class="ac-sheet-h">내 계정 정보<button class="ac-x" data-x>✕</button></div>
            ${note ? `<div class="ac-msg">${esc(note)}</div>` : ''}
            <div class="ac-info">
                <div><span>닉네임</span><b>${esc(user.nick)}</b></div>
                <div><span>실제 이름</span><b>${esc(user.name)}</b></div>
                <div><span>아이디</span><b>${esc(user.id)}</b></div>
                <div><span>구분</span><b>${esc(user.typeLabel || '')}${user.isAdmin ? ' · 관리자' : ''}</b></div>
                <div><span>휴대폰</span><b>${user.phone ? esc(fmtPhone(user.phone)) : '없음 (선택)'}</b></div>
            </div>
            ${user.isAdmin ? `<button class="ac-btn" data-a="accounts">👥 계정 정보 보기 (관리자)</button>` : ''}
            <details class="ac-det" ${note ? 'open' : ''}><summary>비밀번호 바꾸기</summary>
                <input class="ac-in" id="ac-old" type="password" autocomplete="current-password" placeholder="지금 비밀번호">
                <input class="ac-in" id="ac-new" type="password" autocomplete="new-password" placeholder="새 비밀번호 (6자 이상)">
                <input class="ac-in" id="ac-new2" type="password" autocomplete="new-password" placeholder="새 비밀번호 한 번 더">
                <button class="ac-btn" data-a="pw">바꾸기</button>
            </details>
            <div class="ac-msg" id="ac-me-msg" hidden></div>
            <button class="ac-btn main" data-a="logout">로그아웃</button>
            <div class="ac-help" style="margin-top:12px;">탈퇴(계정 삭제)는 더보기 › 설정 › 보컬핏 계정에서 요청할 수 있어요.</div>`);
        const m = t => { const e = s.querySelector('#ac-me-msg'); e.hidden = !t; e.textContent = t; };
        const v = id => (s.querySelector(id) || {}).value || '';
        s.querySelector('[data-x]').onclick = closeSheet;
        const ab = s.querySelector('[data-a=accounts]'); if (ab) ab.onclick = () => openCoach();
        s.querySelector('[data-a=pw]').onclick = async () => {
            if (v('#ac-new').length < 6) return m('새 비밀번호는 6자 이상으로 정해 주세요.');
            if (v('#ac-new') !== v('#ac-new2')) return m('새 비밀번호 두 개가 서로 달라요.');
            try { const r = await call({ action: 'changePw', token, password: v('#ac-old'), newPassword: v('#ac-new') }); setSession(r.token, r.user); closeSheet(); toast('비밀번호를 바꿨어요.'); }
            catch (e) { if (e.status === 401) return expire(); m(e.message); }
        };
        s.querySelector('[data-a=logout]').onclick = logout;
    }

    // ═══════════ 코치 화면: 학생 계정 목록·비밀번호 초기화 ═══════════
    let S_mgr = false;
    async function openCoach(keepMgr) {
        if (!keepMgr) S_mgr = false;
        const pw = adminPw();
        if (!pw) return;
        const s = sheet(`<div class="ac-sheet-h">계정 정보<button class="ac-x" data-x>✕</button></div><div class="ac-help">불러오는 중…</div>`);
        s.querySelector('[data-x]').onclick = closeSheet;
        let users;
        try { users = (await call({ action: 'adminList', adminPassword: pw, token })).users || []; }
        catch (e) { s.querySelector('.ac-help').textContent = e.message; return; }
        const fmt = t => { const d = new Date(t); return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`; };
        const nStu = users.filter(u => u.type === 'student').length;
        // 탈퇴 요청한 계정을 맨 위로 (요청한 날부터 7일 안에 삭제)
        const nDel = users.filter(u => u.deleteRequestedAt).length;
        users.sort((x, y) => (y.deleteRequestedAt ? 1 : 0) - (x.deleteRequestedAt ? 1 : 0));
        const dueTxt = t => { const d = new Date(t + 7 * 86400000); return `${d.getMonth() + 1}/${d.getDate()}까지 삭제`; };
        s.querySelector('.ac-sheet').innerHTML = `
            <div class="ac-sheet-h">계정 정보 <small>${users.length}명 · 수강생 ${nStu} · 비수강생 ${users.length - nStu}</small><button class="ac-x" data-x>✕</button></div>
            ${nDel ? `<div class="ac-msg ac-delreq-note">🗑 탈퇴 요청 ${nDel}건이 있어요. 요청한 날부터 7일 안에 <b>삭제</b>를 눌러 주세요. 올린 피드백 글과 녹음도 함께 지워져요.</div>` : ''}
            <input class="ac-in" id="ac-q" placeholder="이름·닉네임·아이디 검색">
            <div class="ac-help">비밀번호를 잊은 학생은 <b>초기화</b>를 누르면 비밀번호가 <b>1234</b>로 돌아가요. 학생이 1234로 로그인하면 새 비밀번호로 바꾸라는 안내가 떠요.</div>
            <button class="ac-btn${S_mgr ? ' main' : ''}" data-mgr>${S_mgr ? '매니저 설정 끝내기' : '🛠 매니저 설정'}</button>
            ${S_mgr ? '<div class="ac-help">계정을 누르면 매니저(관리자)로 지정되거나 해제돼요. 매니저는 로그인하면 자동으로 관리자 모드로 들어가요.</div>' : ''}
            <details class="ac-det" id="ac-caps"><summary>📸 앱 캡처 기록</summary><div class="ac-help">불러오는 중…</div></details>
            <div class="ac-users">${users.length ? users.map(u => `
                <div class="ac-user${S_mgr && !u.owner ? ' pick' : ''}${u.isAdmin ? ' is-adm' : ''}${u.deleteRequestedAt ? ' del-req' : ''}" data-id="${esc(u.id)}" data-q="${esc((u.name + ' ' + u.nick + ' ' + u.id + ' ' + (u.phone || '')).toLowerCase())}">
                    <div class="ac-user-main"><b>${esc(u.nick)}</b> <span>${esc(u.name)} · ${esc(u.id)}${u.phone ? ` · 📞 <a href="tel:${esc(u.phone)}">${esc(fmtPhone(u.phone))}</a>` : ''}</span>
                        <em class="${u.type === 'student' ? 'stu' : ''}">${esc(u.typeLabel)}</em>${u.owner ? '<em class="adm">대표 관리자</em>' : u.isAdmin ? '<em class="adm">매니저</em>' : ''}${S_mgr && !u.owner ? `<em class="mgr-act">${u.isAdmin ? '눌러서 매니저 해제' : '눌러서 매니저 지정'}</em>` : ''}${u.tempPw ? '<em>임시 비밀번호</em>' : ''}${u.deleteRequestedAt ? `<em class="del">탈퇴 요청 · ${dueTxt(u.deleteRequestedAt)}</em>` : ''}<i>${fmt(u.createdAt)} 가입</i></div>
                    ${S_mgr ? '' : `<div class="ac-user-ctl"><button class="ac-btn sm" data-type="${esc(u.id)}" data-to="${u.type === 'student' ? 'guest' : 'student'}">${u.type === 'student' ? '비수강생으로' : '수강생으로'}</button><button class="ac-btn sm" data-reset="${esc(u.id)}">초기화</button>${u.owner ? '' : `<button class="ac-btn sm danger" data-del="${esc(u.id)}">삭제</button>`}</div>`}
                    <div class="ac-temp" hidden></div>
                </div>`).join('') : '<div class="ac-help">아직 가입한 학생이 없어요.</div>'}</div>`;
        s.querySelector('[data-x]').onclick = closeSheet;
        const caps = s.querySelector('#ac-caps');
        caps.addEventListener('toggle', async () => {
            if (!caps.open || caps.dataset.loaded) return;
            caps.dataset.loaded = '1';
            const box = caps.querySelector('.ac-help');
            try {
                const rows = (await call({ action: 'adminCaptures', adminPassword: pw, token })).captures || [];
                const tm = t => { const d = new Date(t); return `${fmt(t)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
                box.innerHTML = rows.length ? rows.map(r => `<div class="ac-cap"><b>${esc(r.nick || '')}</b> <span>${esc(r.id)}</span> · ${tm(r.at)}${r.screen ? ` · ${esc(r.screen)}` : ''}${r.platform ? ` · ${esc(r.platform)}` : ''}</div>`).join('') : '아직 기록이 없어요.';
            } catch (e) { box.textContent = e.message; }
        });
        s.querySelector('[data-mgr]').onclick = () => { S_mgr = !S_mgr; openCoach(true); };
        s.querySelectorAll('.ac-user.pick').forEach(row => row.onclick = async () => {
            const id = row.dataset.id, on = !row.classList.contains('is-adm');
            if (!confirm(on ? `${id} 계정을 매니저(관리자)로 지정할까요?` : `${id} 계정의 매니저를 해제할까요?`)) return;
            try { await call({ action: 'adminSetManager', adminPassword: pw, token, id, manager: on }); openCoach(true); }
            catch (e) { alert(e.message); }
        });
        const q = s.querySelector('#ac-q');
        q.oninput = () => { const t = q.value.trim().toLowerCase(); s.querySelectorAll('.ac-user').forEach(r => { r.hidden = !!t && !r.dataset.q.includes(t); }); };
        s.querySelectorAll('[data-type]').forEach(b => b.onclick = async () => {
            const to = b.dataset.to;
            if (!confirm(`${b.dataset.type} 계정을 ${to === 'student' ? '보컬핏 수강생' : '비수강생'}으로 바꿀까요?`)) return;
            try { await call({ action: 'adminSetType', adminPassword: pw, token, id: b.dataset.type, type: to }); openCoach(S_mgr); }
            catch (e) { alert(e.message); }
        });
        s.querySelectorAll('[data-reset]').forEach(b => b.onclick = async () => {
            if (!confirm(`${b.dataset.reset} 계정의 비밀번호를 1234로 초기화할까요? 학생이 쓰던 기기에서는 로그아웃돼요.`)) return;
            const box = b.closest('.ac-user').querySelector('.ac-temp');
            try { const r = await call({ action: 'adminReset', adminPassword: pw, token, id: b.dataset.reset }); box.hidden = false; box.innerHTML = `비밀번호를 <b>${esc(r.tempPassword)}</b>로 초기화했어요. <span>학생에게 1234로 로그인한 뒤 새 비밀번호로 바꾸라고 알려 주세요.</span>`; }
            catch (e) { box.hidden = false; box.textContent = e.message; }
        });
        s.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
            if (!confirm(`${b.dataset.del} 계정을 지울까요? 올린 피드백 글과 녹음·영상도 함께 지워지고, 되살릴 수 없어요.`)) return;
            try { await call({ action: 'adminDelete', adminPassword: pw, token, id: b.dataset.del }); b.closest('.ac-user').remove(); }
            catch (e) { alert(e.message); }
        });
    }

    async function logout() {
        try { await call({ action: 'logout', token }); } catch {}
        closeSheet(); setSession('', null); showGate();
    }
    function showLogin() { if (inApp) return; G.mode = 'login'; G.msg = ''; showGate(); }
    function expire() { closeSheet(); setSession('', null); G.msg = '로그인이 만료됐어요. 다시 로그인해 주세요.'; G.mode = 'login'; showGate(); }

    // 사이트의 다른 관리 화면(루틴 편집·코노대결·개인 피드백)도 계정으로 확인되게 토큰을 붙여 보내요
    const ofetch = window.fetch && window.fetch.bind(window);
    if (ofetch) window.fetch = function (input, init) {
        try {
            const url = typeof input === 'string' ? input : (input && input.url) || '';
            const path = new URL(url, location.href);
            const need = path.origin === location.origin && (path.pathname === '/api/practice'
                || path.pathname === '/api/kono'
                || (user && user.isAdmin && path.pathname === '/api/routines'));
            if (need && token && init && typeof init.body === 'string' && init.body[0] === '{') {
                const b = JSON.parse(init.body);
                if (b && typeof b === 'object' && !b.token) init = { ...init, body: JSON.stringify({ ...b, token }) };
            }
        } catch {}
        return ofetch(input, init);
    };

    window.vfAccount = {
        token: () => token,
        user: () => user,
        openMe, openCoach,
        expire, logout, showLogin,
    };

    // ═══════════ 시작 ═══════════
    function start() {
        syncAdmin();
        renderChip();
        if (inApp) return;                       // 앱에서는 로그인 없이 그대로
        window.addEventListener('vf-admin-logout', () => { renderChip(); if (!user) showGate(); });
        if (adminPw()) return;                    // 코치 관리자 세션
        if (token && user) {
            // 바로 들어가게 하고, 뒤에서 확인 (만료됐을 때만 다시 로그인)
            call({ action: 'me', token }).then(r => {
                if (r.ready === false) return;
                if (r.user) { user = r.user; ls.set(UK, JSON.stringify(user)); syncAdmin(); renderChip(); window.dispatchEvent(new Event('vf-account')); }
                if (r.mustChange) openMe('임시 비밀번호로 들어왔어요. 새 비밀번호로 바꿔 주세요.');
            }).catch(e => { if (e.status === 401) expire(); });
            return;
        }
        showGate();
        call({ action: 'status' }).then(r => { if (r.ready === false) hideGate(); }).catch(() => {});
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
