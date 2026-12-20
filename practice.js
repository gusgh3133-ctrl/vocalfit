/* ════════════════════════════════════════════════════════════════
   🎯 개인 피드백 — 요청 글 · 쌤 연습 처방(1~5) · 내 목소리 업로드
   글 내용은 서버(/api/practice, /api/voice)에 비공개로 저장
   ════════════════════════════════════════════════════════════════ */
(function () {
    const API = '/api/practice';
    const SLOTS = 5;
    // 네이버 예약 결제 링크 (외부 신청용). 비워 두면 안내가 숨겨져요.
    const BOOKING_URL = '';
    const NOTE_EN = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
    const NOTE_KO = ['도','도#','레','레#','미','파','파#','솔','솔#','라','라#','시'];
    const NOTES = [];
    for (let m = 36; m <= 84; m++) NOTES.push(NOTE_EN[m % 12] + (Math.floor(m / 12) - 1));
    const noteKo = n => { const i = NOTE_EN.indexOf(n.replace(/\d+$/, '')); return i < 0 ? '' : NOTE_KO[i]; };

    const S = {
        view: 'list',       // list | write | auth | post
        posts: [],
        post: null,
        role: null,
        pw: '',             // 지금 연 글의 비밀번호 (관리자면 관리자 비밀번호)
        authId: null,
        busy: false,
        msg: '',
    };
    const adminPw = () => { try { return sessionStorage.getItem('vfPracticeAdmin') || ''; } catch { return ''; } };
    const setAdminPw = v => { try { v ? sessionStorage.setItem('vfPracticeAdmin', v) : sessionStorage.removeItem('vfPracticeAdmin'); } catch {} };

    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
    const fmtDate = t => { const d = new Date(t); return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`; };
    const fmtSize = n => n > 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB';
    const root = () => document.getElementById('practice-section');

    async function call(body) {
        const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        let j = {};
        try { j = await r.json(); } catch {}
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
        const views = { list: viewList, write: viewWrite, auth: viewAuth, post: viewPost };
        el.innerHTML = (views[S.view] || viewList)();
        bind();
    }

    function head(sub) {
        return `<div class="card pr-head">
            <div class="card-label">🎯 개인 피드백</div>
            <div class="pr-sub">${sub}</div>
        </div>`;
    }

    function viewList() {
        const admin = !!adminPw();
        const items = S.posts.length ? S.posts.map((p, i) => `
            <button class="pr-item" data-open="${esc(p.id)}">
                <span class="pr-no">${S.posts.length - i}</span>
                <span class="pr-item-main">
                    <span class="pr-item-title">🔒 ${esc(p.title)}</span>
                    <span class="pr-item-meta">${esc(p.nickname)} · ${fmtDate(p.createdAt)}</span>
                </span>
                <span class="pr-badges">
                    ${p.planned ? '<span class="pr-badge done">연습 처방 완료</span>' : '<span class="pr-badge">대기</span>'}
                    ${p.voices ? `<span class="pr-badge voice">🎤 ${p.voices}</span>` : ''}
                </span>
            </button>`).join('')
            : `<div class="pr-empty">${S.busy ? '불러오는 중…' : '아직 글이 없어요. 첫 글을 남겨 보세요.'}</div>`;
        return head(`내 목소리에 맞는 연습을 코치에게 요청하는 곳이에요. 글은 <b>코치와 나만</b> 볼 수 있어요.`) +
            (BOOKING_URL ? `<div class="card pr-book"><div class="pr-help">보컬핏 레슨생이 아니신가요? 네이버 예약에서 피드백을 결제하신 뒤 글을 남겨 주세요.</div>
                <a class="btn btn-purple pr-book-btn" href="${BOOKING_URL}" target="_blank" rel="noopener">네이버 예약으로 결제하기</a></div>` : '') + `
        <div class="card">
            <div class="pr-actions">
                <button class="btn btn-green pr-write-btn" data-act="write">✏️ 글쓰기</button>
                ${admin
                    ? `<button class="btn pr-admin-btn on" data-act="admin-out">관리자 모드 끄기</button>`
                    : `<button class="btn pr-admin-btn" data-act="admin">관리자</button>`}
            </div>
            ${admin ? '<div class="pr-admin-on">관리자 모드 — 모든 글을 비밀번호 없이 열 수 있어요.</div>' : ''}
            ${S.msg ? `<div class="pr-msg">${esc(S.msg)}</div>` : ''}
            <div class="pr-list">${items}</div>
        </div>
        ${S.adminAsk ? `
        <div class="card">
            <div class="pr-field-label">관리자 비밀번호</div>
            <div class="pr-row">
                <input class="pr-input" type="password" inputmode="numeric" autocomplete="off" id="pr-admin-pw" placeholder="관리자 비밀번호를 입력하세요">
                <button class="btn btn-purple pr-mini" data-act="admin-go">확인</button>
            </div>
        </div>` : ''}`;
    }

    function viewWrite() {
        return head('요청 글을 남기면 코치가 1~5번 연습을 짜 드려요.') + `
        <div class="card pr-form">
            <div class="pr-field-label">닉네임 등록하기</div>
            <input class="pr-input" id="pr-nick" maxlength="20" autocomplete="off" placeholder="예: 민지">
            <div class="pr-help">쌤만 알아볼 수 있는 닉네임을 자유롭게 써 주세요.<br>
                레슨생은 <b>성을 빼고 이름만</b> 써 주시면 쌤이 알아볼 수 있어요. 예) 김민지 → <b>민지</b><br>
                네이버 예약으로 결제하셨다면 <b>예약자 이름에서 성을 뺀 이름</b>으로 써 주세요.<br>
                전화번호 같은 개인 정보는 쓰지 마세요.</div>

            <div class="pr-field-label">비밀번호 설정</div>
            <input class="pr-input" id="pr-pw" type="password" maxlength="20" autocomplete="new-password" placeholder="4자 이상">
            <input class="pr-input" id="pr-pw2" type="password" maxlength="20" autocomplete="new-password" placeholder="한 번 더 입력">
            <div class="pr-help">이 글을 다시 볼 때 필요해요. 잊어버리면 코치에게 말해 주세요.</div>

            <div class="pr-field-label">제목</div>
            <input class="pr-input" id="pr-title" maxlength="60" placeholder="예: 고음 올라갈 때 목이 조여요">

            <div class="pr-field-label">요청 내용</div>
            <textarea class="pr-input pr-text" id="pr-content" maxlength="2000" placeholder="예: 후렴 고음(미~솔)에서 목이 조이고 쉽게 쉬어요. 다음 달 공연곡 ○○을 연습하고 싶어요. 하루 15분 정도 연습할 수 있어요."></textarea>

            ${S.msg ? `<div class="pr-msg err">${esc(S.msg)}</div>` : ''}
            <div class="pr-actions">
                <button class="btn pr-mini" data-act="back">취소</button>
                <button class="btn btn-green" data-act="submit" ${S.busy ? 'disabled' : ''}>${S.busy ? '올리는 중…' : '글 올리기'}</button>
            </div>
        </div>`;
    }

    function viewAuth() {
        const p = S.posts.find(x => x.id === S.authId) || {};
        return head('비밀글이에요.') + `
        <div class="card pr-form">
            <div class="pr-auth-title">🔒 ${esc(p.title || '')}</div>
            <div class="pr-item-meta">${esc(p.nickname || '')}${p.createdAt ? ' · ' + fmtDate(p.createdAt) : ''}</div>
            <div class="pr-field-label" style="margin-top:14px;">비밀번호</div>
            <input class="pr-input" id="pr-auth-pw" type="password" autocomplete="off" placeholder="관리자 비밀번호 또는 글쓴이 비밀번호를 입력하세요">
            ${S.msg ? `<div class="pr-msg err">${esc(S.msg)}</div>` : ''}
            <div class="pr-actions">
                <button class="btn pr-mini" data-act="back">← 목록</button>
                <button class="btn btn-purple" data-act="auth-go" ${S.busy ? 'disabled' : ''}>${S.busy ? '확인 중…' : '열기'}</button>
            </div>
        </div>`;
    }

    function slotView(s, i) {
        const has = s.scale || s.low || s.top || s.bpm || s.vowel || s.note;
        if (!has) return `<div class="pr-slot empty"><div class="pr-slot-no">${i + 1}</div><div class="pr-slot-body"><span class="pr-muted">아직 비어 있어요</span></div></div>`;
        return `<div class="pr-slot"><div class="pr-slot-no">${i + 1}</div><div class="pr-slot-body">
            <div class="pr-slot-scale">${esc(scaleLabel(s)) || '스케일 미정'}</div>
            <div class="pr-slot-grid">
                ${s.low || s.top ? `<span><em>음역</em>${esc(s.low)}${s.low ? ` (${noteKo(s.low)})` : ''} → ${esc(s.top)}${s.top ? ` (${noteKo(s.top)})` : ''}</span>` : ''}
                ${s.bpm ? `<span><em>속도</em>${s.bpm} BPM</span>` : ''}
                ${s.vowel ? `<span><em>발음</em>${esc(s.vowel)}</span>` : ''}
            </div>
            ${s.note ? `<div class="pr-slot-note">${esc(s.note)}</div>` : ''}
        </div></div>`;
    }

    function slotEdit(s, i) {
        const so = scaleOptions().map(([k, t]) => `<option value="${k}" ${s.scale === k ? 'selected' : ''}>${esc(t)}</option>`).join('');
        const no = sel => `<option value="">—</option>` + NOTES.map(n => `<option value="${n}" ${sel === n ? 'selected' : ''}>${n} ${noteKo(n)}</option>`).join('');
        return `<div class="pr-slot edit" data-slot="${i}">
            <div class="pr-slot-no">${i + 1}</div>
            <div class="pr-slot-body">
                <label class="pr-l">스케일 설정</label>
                <select class="pr-input" data-f="scale"><option value="">선택 안 함</option>${so}</select>
                <input class="pr-input" data-f="scaleCustom" maxlength="60" value="${esc(s.scaleCustom)}" placeholder="패턴 이름이나 메모 (예: 리프 65321, 1-3-5-3-1)">
                <label class="pr-l">음역 설정 (시작음 → 탑 노트)</label>
                <div class="pr-row">
                    <select class="pr-input" data-f="low">${no(s.low)}</select>
                    <span class="pr-arrow">→</span>
                    <select class="pr-input" data-f="top">${no(s.top)}</select>
                </div>
                <div class="pr-row">
                    <div style="flex:1;"><label class="pr-l">속도 (BPM)</label>
                        <input class="pr-input" data-f="bpm" type="number" inputmode="numeric" min="30" max="200" value="${s.bpm ?? ''}" placeholder="예: 80"></div>
                    <div style="flex:2;"><label class="pr-l">발음</label>
                        <input class="pr-input" data-f="vowel" maxlength="80" value="${esc(s.vowel)}" placeholder="예: 냐 / 구 / 립트릴"></div>
                </div>
                <label class="pr-l">메모</label>
                <textarea class="pr-input pr-text sm" data-f="note" maxlength="300" placeholder="예: 탑에서 턱 힘 빼기, 3세트">${esc(s.note)}</textarea>
            </div>
        </div>`;
    }

    function viewPost() {
        const p = S.post;
        const admin = S.role === 'admin';
        const plan = p.plan || [];
        const voices = (p.voices || []).map(v => `
            <div class="pr-voice" data-key="${esc(v.key)}">
                <div class="pr-voice-meta"><b>${esc(v.name)}</b><span>${fmtDate(v.uploadedAt)} · ${fmtSize(v.size)}</span></div>
                <div class="pr-voice-ctl">
                    <button class="btn pr-mini" data-act="play" data-key="${esc(v.key)}">▶ 듣기</button>
                    <button class="btn pr-mini pr-del" data-act="del-voice" data-key="${esc(v.key)}">삭제</button>
                </div>
                <audio class="pr-audio" id="pr-audio-${esc(v.key).replace(/[^a-z0-9]/gi, '')}" controls preload="none" hidden></audio>
            </div>`).join('');
        return `
        <div class="card pr-post">
            <button class="btn pr-mini" data-act="back">← 목록</button>
            <div class="pr-post-title">${esc(p.title)}</div>
            <div class="pr-item-meta">${esc(p.nickname)} · ${fmtDate(p.createdAt)}${admin ? ' · <b class="pr-admin-tag">관리자</b>' : ''}</div>
            <div class="pr-content">${esc(p.content) || '<span class="pr-muted">내용 없음</span>'}</div>
        </div>

        <div class="card">
            <div class="card-label">🎼 연습 처방 1~5</div>
            ${admin
                ? `<div class="pr-help" style="margin-bottom:8px;">학생에게 맞춰 1~5번을 채우고 저장하세요. 빈 칸은 학생에게 "비어 있음"으로 보여요.</div>
                   ${Array.from({ length: SLOTS }, (_, i) => slotEdit(plan[i] || {}, i)).join('')}
                   <label class="pr-l">코치 한마디</label>
                   <textarea class="pr-input pr-text sm" id="pr-coach-note" maxlength="1000" placeholder="예: 1→5번 순서로 하루 15분. 목이 따가우면 그날은 1·2번만.">${esc(p.coachNote || '')}</textarea>
                   <button class="btn btn-green" data-act="save-plan" style="margin-top:10px;" ${S.busy ? 'disabled' : ''}>${S.busy ? '저장 중…' : '처방 저장'}</button>`
                : (p.plannedAt
                    ? Array.from({ length: SLOTS }, (_, i) => slotView(plan[i] || {}, i)).join('') +
                      (p.coachNote ? `<div class="pr-coach"><b>코치 한마디</b><br>${esc(p.coachNote)}</div>` : '')
                    : `<div class="pr-empty">코치가 아직 연습을 짜는 중이에요. 녹음을 먼저 올려 두면 더 정확하게 짜 드릴 수 있어요.</div>`)}
            ${p.plannedAt ? `<div class="pr-help" style="margin-top:6px;">마지막 저장 ${fmtDate(p.plannedAt)}</div>` : ''}
        </div>

        <div class="card">
            <div class="card-label">🎤 내 목소리 업로드하기</div>
            <div class="pr-help">휴대폰으로 녹음한 파일(m4a·mp3·wav)을 올려 주세요. 파일 하나에 4MB까지, 글 하나에 5개까지 올릴 수 있어요. (1~2분 녹음이면 충분해요)</div>
            <label class="btn btn-purple pr-upload">
                파일 고르기
                <input type="file" id="pr-file" accept="audio/*,.m4a,.mp3,.wav,.aac" hidden>
            </label>
            <div class="pr-voices">${voices || '<div class="pr-muted" style="margin-top:8px;">아직 올린 녹음이 없어요.</div>'}</div>
        </div>

        ${S.msg ? `<div class="card"><div class="pr-msg">${esc(S.msg)}</div></div>` : ''}
        <div class="pr-foot"><button class="btn pr-mini pr-del" data-act="del-post">이 글 삭제</button></div>`;
    }

    // ═══════════ 동작 ═══════════
    async function loadList() {
        S.view = 'list'; S.post = null; S.role = null; S.pw = '';
        setBusy(true, '');
        try { S.posts = (await call({ action: 'list' })).posts || []; }
        catch (e) { S.msg = e.message; }
        setBusy(false);
    }

    async function openPost(id, pw) {
        setBusy(true, '');
        try {
            const r = await call({ action: 'open', id, password: pw });
            S.post = r.post; S.role = r.role; S.pw = pw; S.view = 'post'; S.msg = '';
            setTimeout(() => { const el = root(); if (el) el.scrollIntoView({ block: 'start' }); }, 0);
            if (r.role === 'admin') setAdminPw(pw);
        } catch (e) {
            S.msg = e.message;
            if (S.view !== 'auth') { S.authId = id; S.view = 'auth'; }
        }
        setBusy(false);
    }

    function collectPlan() {
        return Array.from(document.querySelectorAll('#practice-section .pr-slot.edit')).map(el => {
            const o = {};
            el.querySelectorAll('[data-f]').forEach(f => { o[f.dataset.f] = f.value; });
            return o;
        });
    }

    async function uploadFile(file) {
        if (!file) return;
        if (file.size > 4 * 1024 * 1024) { S.msg = '파일이 너무 커요. 4MB 이하로 올려 주세요. (1~2분 녹음이면 충분해요)'; render(); return; }
        let type = file.type;
        if (!type) { const ext = (file.name.split('.').pop() || '').toLowerCase(); type = { m4a:'audio/mp4', mp3:'audio/mpeg', wav:'audio/wav', aac:'audio/aac', ogg:'audio/ogg', webm:'audio/webm' }[ext] || ''; }
        setBusy(true, '올리는 중…');
        try {
            const r = await fetch(`/api/voice?id=${encodeURIComponent(S.post.id)}&name=${encodeURIComponent(file.name)}`, {
                method: 'POST', headers: { 'Content-Type': type || 'application/octet-stream', 'x-vf-pw': encodeURIComponent(S.pw) }, body: file,
            });
            let j = {}; try { j = await r.json(); } catch {}
            if (!r.ok) throw new Error(j.error || (r.status === 413 ? '파일이 너무 커요. 4MB 이하로 올려 주세요.' : '올리지 못했어요. 잠시 후 다시 시도해 주세요.'));
            S.post = j.post; S.msg = '녹음을 올렸어요.';
        } catch (e) { S.msg = e.message; }
        setBusy(false);
    }

    async function playVoice(key, btn) {
        const audio = document.getElementById('pr-audio-' + key.replace(/[^a-z0-9]/gi, ''));
        if (!audio) return;
        if (audio.src) { audio.hidden = false; audio.play().catch(() => {}); return; }
        btn.textContent = '불러오는 중…'; btn.disabled = true;
        try {
            const r = await fetch('/api/voice?mode=play', { method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: S.post.id, password: S.pw, key }) });
            if (!r.ok) { let j = {}; try { j = await r.json(); } catch {} throw new Error(j.error || '불러오지 못했어요.'); }
            audio.src = URL.createObjectURL(await r.blob());
            audio.hidden = false;
            audio.play().catch(() => {});
            btn.textContent = '▶ 듣기';
        } catch (e) { btn.textContent = '다시 시도'; S.msg = e.message; }
        btn.disabled = false;
    }

    function bind() {
        const el = root();
        el.querySelectorAll('[data-open]').forEach(b => b.onclick = () => {
            const id = b.dataset.open, a = adminPw();
            if (a) { openPost(id, a); return; }
            S.authId = id; S.view = 'auth'; S.msg = ''; render();
            setTimeout(() => { const i = document.getElementById('pr-auth-pw'); if (i) i.focus(); }, 50);
        });
        el.querySelectorAll('[data-act]').forEach(b => b.onclick = () => act(b.dataset.act, b));
        const ap = document.getElementById('pr-auth-pw');
        if (ap) ap.onkeydown = e => { if (e.key === 'Enter') act('auth-go'); };
        const adp = document.getElementById('pr-admin-pw');
        if (adp) adp.onkeydown = e => { if (e.key === 'Enter') act('admin-go'); };
        const f = document.getElementById('pr-file');
        if (f) f.onchange = () => uploadFile(f.files[0]);
    }

    async function act(a, btn) {
        const v = id => (document.getElementById(id) || {}).value || '';
        switch (a) {
        case 'write': S.view = 'write'; S.msg = ''; render(); break;
        case 'back': S.adminAsk = false; loadList(); break;
        case 'admin': S.adminAsk = true; S.msg = ''; render(); setTimeout(() => { const i = document.getElementById('pr-admin-pw'); if (i) i.focus(); }, 50); break;
        case 'admin-out': setAdminPw(''); S.msg = '관리자 모드를 껐어요.'; render(); break;
        case 'admin-go': {
            const pw = v('pr-admin-pw');
            if (!pw) return;
            setBusy(true, '');
            try { await call({ action: 'admin', password: pw }); setAdminPw(pw); S.adminAsk = false; S.msg = '관리자 모드가 켜졌어요.'; }
            catch (e) { S.msg = e.message; }
            setBusy(false);
            break;
        }
        case 'submit': {
            const nickname = v('pr-nick').trim(), pw = v('pr-pw'), pw2 = v('pr-pw2'), title = v('pr-title').trim(), content = v('pr-content').trim();
            const keep = () => { const vals = { nickname, pw, pw2, title, content }; render();
                [['pr-nick','nickname'],['pr-pw','pw'],['pr-pw2','pw2'],['pr-title','title'],['pr-content','content']].forEach(([id, k]) => { const i = document.getElementById(id); if (i) i.value = vals[k]; }); };
            if (!nickname) { S.msg = '닉네임을 적어 주세요.'; keep(); return; }
            if (pw.length < 4) { S.msg = '비밀번호는 4자 이상으로 정해 주세요.'; keep(); return; }
            if (pw !== pw2) { S.msg = '비밀번호 두 개가 서로 달라요.'; keep(); return; }
            if (!title) { S.msg = '제목을 적어 주세요.'; keep(); return; }
            S.busy = true; S.msg = ''; keep();
            try {
                const r = await call({ action: 'create', nickname, password: pw, title, content });
                S.busy = false;
                await openPost(r.id, pw);
                S.msg = '글을 올렸어요. 이제 녹음을 올려 두면 코치가 들어 볼 수 있어요.'; render();
            } catch (e) { S.busy = false; S.msg = e.message; keep(); }
            break;
        }
        case 'auth-go': {
            const pw = v('pr-auth-pw');
            if (!pw) { S.msg = '비밀번호를 입력하세요.'; render(); return; }
            await openPost(S.authId, pw);
            break;
        }
        case 'save-plan': {
            const plan = collectPlan(), coachNote = v('pr-coach-note');
            setBusy(true, '');
            try { S.post = (await call({ action: 'savePlan', id: S.post.id, password: S.pw, plan, coachNote })).post; S.msg = '처방을 저장했어요.'; }
            catch (e) { S.msg = e.message; }
            setBusy(false);
            break;
        }
        case 'play': playVoice(btn.dataset.key, btn); break;
        case 'del-voice': {
            if (!confirm('이 녹음을 지울까요? 지우면 되살릴 수 없어요.')) return;
            setBusy(true, '');
            try { S.post = (await call({ action: 'deleteVoice', id: S.post.id, password: S.pw, key: btn.dataset.key })).post; S.msg = '녹음을 지웠어요.'; }
            catch (e) { S.msg = e.message; }
            setBusy(false);
            break;
        }
        case 'del-post': {
            if (!confirm('이 글과 올린 녹음을 모두 지울까요? 지우면 되살릴 수 없어요.')) return;
            setBusy(true, '');
            try { await call({ action: 'delete', id: S.post.id, password: S.pw }); await loadList(); S.msg = '글을 지웠어요.'; render(); }
            catch (e) { S.msg = e.message; setBusy(false); }
            break;
        }
        }
    }

    // 탭 진입 시 목록 새로고침
    window.practiceInit = function () {
        if (S.view === 'list' || !S.posts.length) loadList();
    };
})();
