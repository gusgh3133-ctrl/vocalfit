/* ════════════════════════════════════════════════════════════════
   🎤 코노대결 — 코인노래방 영상 올리고 하트로 응원하기
   · 분기별 순위, 1~3위만 공개 · 한 사람 한 달에 영상 1개 · 댓글 없음
   · 서버: /api/kono (영상은 Cloudflare R2에 직접 업로드, 하트는 Upstash)
   ════════════════════════════════════════════════════════════════ */
(function () {
    const API = (window.VF_KONO_API || '/api/kono');
    const S = {
        view: 'home',      // home | write
        data: null, busy: false, msg: '', err: false,
        draft: {}, file: null, fileInfo: null, progress: '',
        demo: false, loaded: false,
    };
    const MEDAL = ['🥇', '🥈', '🥉'];
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const root = () => document.getElementById('kono-section');
    const ls = {
        get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
        set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
    };
    function device() {
        let d = ls.get('vfDevice', '');
        if (!/^[a-f0-9]{32}$/.test(d)) {
            const a = new Uint8Array(16);
            (window.crypto || {}).getRandomValues ? crypto.getRandomValues(a) : a.forEach((_, i) => (a[i] = Math.random() * 256 | 0));
            d = Array.from(a, x => x.toString(16).padStart(2, '0')).join('');
            ls.set('vfDevice', d);
        }
        return d;
    }
    const mine = () => ls.get('vfKonoMine', {});
    const setMine = (id, pw) => { const m = mine(); if (pw) m[id] = pw; else delete m[id]; ls.set('vfKonoMine', m); };
    const adminPw = () => { try { return sessionStorage.getItem('vfPracticeAdmin') || ''; } catch { return ''; } };
    const setAdminPw = v => { try { v ? sessionStorage.setItem('vfPracticeAdmin', v) : sessionStorage.removeItem('vfPracticeAdmin'); } catch {} };

    async function call(action, body = {}) {
        const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...body }) });
        let j = {};
        try { j = await r.json(); } catch {}
        if (!r.ok) throw Object.assign(new Error(j.error || '잠시 후 다시 시도해 주세요.'), { studentOnly: !!j.studentOnly });
        return j;
    }
    // 수강생 전용: 비수강생에게는 알림과 안내 화면
    const LOCK_MSG = '코노대결은 보컬핏 수강생 회원만 이용할 수 있어요.';
    function lockedForMe() {
        const A = window.vfAccount, u = A && A.user();
        if (!u || adminPw()) return false;              // 로그인 정보가 없으면 서버가 판단
        return u.type !== 'student' && !u.isAdmin;
    }
    function showLockAlert() {
        document.querySelectorAll('.kn-lock-alert').forEach(x => x.remove());
        const m = document.createElement('div');
        m.className = 'kn-lock-alert'; m.setAttribute('role', 'alertdialog'); m.setAttribute('aria-modal', 'true');
        m.innerHTML = `<div class="kn-lock-box"><div class="kn-lock-t">🎤 수강생 전용이에요</div><p>${LOCK_MSG}<br>보컬핏 레슨을 받고 있다면 코치에게 말해 주세요. 수강생으로 바꿔 드려요.</p><button type="button" class="btn btn-purple">확인</button></div>`;
        m.querySelector('button').onclick = () => m.remove();
        document.body.appendChild(m);
    }
    function lockedView() {
        return `<div class="card kn-head"><div class="kn-title">🎤 코노대결</div><div class="kn-sub">🔒 ${LOCK_MSG}</div>
            <div class="kn-sub" style="margin-top:6px;">보컬핏 레슨을 받고 있다면 코치에게 말해 주세요. 수강생으로 바꿔 드려요.</div></div>`;
    }
    const say = (msg, err = false) => { S.msg = msg; S.err = err; };

    // ── 기간 표시 ──
    const KST = 9 * 3600 * 1000;
    function periodLocal(t = Date.now()) {
        const d = new Date(t + KST), y = d.getUTCFullYear(), m = d.getUTCMonth(), qn = Math.floor(m / 3) + 1;
        return { q: `${y}Q${qn}`, year: y, qn, start: Date.UTC(y, (qn - 1) * 3, 1) - KST, end: Date.UTC(qn === 4 ? y + 1 : y, qn === 4 ? 0 : qn * 3, 1) - KST };
    }
    const qLabel = q => { const [y, n] = String(q).split('Q'); return `${y}년 ${n}분기`; };
    function periodText(p) {
        const last = new Date(p.end - 1 + KST);
        const left = Math.max(0, Math.ceil((p.end - Date.now()) / 86400000));
        return `${qLabel(p.q)} · ${last.getUTCMonth() + 1}월 ${last.getUTCDate()}일 마감 · ${left ? 'D-' + left : '오늘 마감'}`;
    }
    const nextMonthText = () => { const d = new Date(Date.now() + KST); return `${(d.getUTCMonth() + 1) % 12 + 1}월 1일`; };
    const secTxt = s => s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '';
    const limTxt = s => `${Math.floor(s / 60)}분${s % 60 ? ` ${s % 60}초` : ''}`;   // 4분, 1분 30초

    // ── 예시 화면 (저장소 연결 전 / ?kono=demo) ──
    function demoData() {
        const p = periodLocal();
        const ex = (id, nickname, song, hearts) => ({ id, nickname, song, hearts, demo: true, createdAt: Date.now() });
        return {
            ready: false, demo: true, period: p, limits: { maxBytes: 150 * 1048576, maxSec: 90 },
            top: [ex('d1', '고음요정', '좋은 날', 42), ex('d2', '코노마스터', '나만, 봄', 31), ex('d3', '퇴근길가수', '사랑은 늘 도망가', 18)],
            entries: [ex('d4', '첫참가', '밤양갱'), ex('d5', '박자왕', '취중고백')],
            myHearts: [], myMonthEntry: null, prev: { q: '', top: [] }, admin: false,
        };
    }

    async function load() {
        S.busy = true; render();
        const forceDemo = /[?&]kono=demo\b/.test(location.search);
        if (lockedForMe()) { S.locked = true; S.busy = false; S.loaded = true; render(); showLockAlert(); return; }
        try {
            const d = await call('list', { device: device(), password: adminPw() || undefined });
            S.locked = false;
            if (!d.ready || forceDemo) { S.data = { ...demoData(), period: d.period || periodLocal(), limits: d.limits || demoData().limits }; S.demo = true; }
            else { S.data = d; S.demo = false; }
        } catch (e) {
            if (e.studentOnly) { S.locked = true; S.busy = false; S.loaded = true; render(); showLockAlert(); return; }
            S.data = demoData(); S.demo = true;
        }
        S.busy = false; S.loaded = true; render();
    }

    // ── 그리기 ──
    function videoBox(e, eager) {
        if (e.demo) return `<div class="kn-video kn-demo-video" aria-hidden="true"><span>🎤</span></div>`;
        const src = esc(e.url) + (eager ? '#t=0.1' : '');
        return `<video class="kn-video" controls playsinline preload="${eager ? 'metadata' : 'none'}" src="${src}"></video>`;
    }
    function heartBtn(e, d) {
        const on = (d.myHearts || []).includes(e.id);
        const own = !!mine()[e.id];
        if (own) return `<span class="kn-own">내 영상</span>`;
        return `<button class="kn-heart${on ? ' on' : ''}" data-act="heart" data-id="${esc(e.id)}" aria-pressed="${on}" ${S.demo ? 'disabled' : ''}>${on ? '♥ 응원했어요' : '♡ 하트'}</button>`;
    }
    function entryCard(e, d, rank) {
        const own = !!mine()[e.id];
        return `<div class="kn-card${rank ? ' kn-rank kn-r' + rank : ''}">
            ${rank ? `<div class="kn-medal">${MEDAL[rank - 1]}<span>${rank}위</span></div>` : ''}
            ${videoBox(e, !!rank)}
            <div class="kn-meta">
                <div class="kn-who"><b>${esc(e.nickname)}</b><span class="kn-song">${esc(e.song)}${e.duration ? ' · ' + secTxt(e.duration) : ''}</span></div>
                ${rank ? `<div class="kn-count" aria-label="하트 ${e.hearts}개">♥ ${Number(e.hearts || 0).toLocaleString('ko-KR')}</div>` : ''}
            </div>
            <div class="kn-row">
                ${heartBtn(e, d)}
                <span class="kn-gap"></span>
                ${own ? `<button class="kn-link" data-act="delete" data-id="${esc(e.id)}">지우기</button>`
                      : (S.demo ? '' : `<button class="kn-link" data-act="report" data-id="${esc(e.id)}">신고</button>`)}
            </div>
        </div>`;
    }
    function homeView() {
        const d = S.data;
        const lim = d.limits || { maxBytes: 150 * 1048576, maxSec: 90 };
        const used = !!d.myMonthEntry;
        const rules = [
            '하트를 많이 받을수록 순위가 올라가요. <b>1~3위만</b> 공개돼요.',
            '순위는 <b>분기마다</b> 새로 시작해요.',
            `한 사람당 <b>한 달에 영상 1개</b>까지 올릴 수 있어요.`,
            '댓글 없이 <b>하트로만</b> 응원해요. 영상마다 하트는 한 번씩이에요.',
            '실력이 많이 향상한 사람은 <b>비포에프터 상</b>을 드립니다.',
            `영상은 <b>${limTxt(lim.maxSec)} · ${Math.round(lim.maxBytes / 1048576)}MB</b>까지예요.`,
        ];
        return `
        <div class="card kn-head">
            <div class="kn-title">🎤 코노대결</div>
            <div class="kn-sub">코인노래방에서 부른 영상을 올리고, 하트로 서로 응원해요.</div>
            <div class="kn-period">${esc(periodText(d.period))}</div>
            <ul class="kn-rules">${rules.map(r => `<li>${r}</li>`).join('')}</ul>
            ${S.demo ? `<div class="kn-note">지금은 예시 화면이에요. 영상 저장소 연결이 끝나면 영상을 올리고 하트를 줄 수 있어요.</div>` : ''}
            <button class="btn btn-purple kn-go" data-act="write" ${used || S.demo ? 'disabled' : ''}>
                ${used ? `이번 달 참가 완료 · ${nextMonthText()}부터 다시 올릴 수 있어요` : '영상 올리기'}</button>
        </div>
        ${S.msg ? `<div class="kn-msg${S.err ? ' err' : ''}">${esc(S.msg)}</div>` : ''}
        <div class="card">
            <div class="kn-h">이번 분기 TOP 3</div>
            ${d.top.length ? `<div class="kn-podium">${d.top.map((e, i) => entryCard(e, d, i + 1)).join('')}</div>`
                           : `<div class="kn-empty">아직 하트를 받은 영상이 없어요. 아래 영상에 첫 하트를 눌러 주세요.</div>`}
        </div>
        <div class="card">
            <div class="kn-h">참가 영상 <span class="kn-h-sub">최신순 · 순위는 1~3위만 보여요</span></div>
            ${d.entries.length ? `<div class="kn-list">${d.entries.map(e => entryCard(e, d, 0)).join('')}</div>`
                               : `<div class="kn-empty">${d.top.length ? '다른 참가 영상이 아직 없어요.' : '첫 번째 참가자가 되어 보세요!'}</div>`}
        </div>
        ${d.prev && d.prev.top && d.prev.top.length ? `
        <div class="card">
            <div class="kn-h">${esc(qLabel(d.prev.q))} TOP 3</div>
            <div class="kn-prev">${d.prev.top.map((e, i) => `<div class="kn-prev-item">${MEDAL[i]} <b>${esc(e.nickname)}</b> <span class="kn-song">${esc(e.song)} · ♥ ${e.hearts}</span></div>`).join('')}</div>
        </div>` : ''}
        ${adminView(d)}
        <div class="kn-foot">
            <span>노래방 반주 저작권 신고가 들어온 영상은 내려갈 수 있어요.</span>
            ${S.demo ? '' : `<button class="kn-link" data-act="${d.admin ? 'adminOut' : 'adminIn'}">${d.admin ? '관리자 나가기' : '관리자'}</button>`}
        </div>`;
    }
    function adminView(d) {
        if (!d.admin || !d.adminAll) return '';
        const row = e => `<div class="kn-admin-row">
            <div><b>${esc(e.nickname)}</b> · ${esc(e.song)}<div class="kn-song">${e.status === 'live' ? '공개' : '업로드 중'}${e.hidden ? ' · 숨김(' + (e.hidden === 'reported' ? '신고' : '관리자') + ')' : ''} · ♥ ${e.heartsAll} · 신고 ${e.reports} · ${Math.round((e.size || 0) / 1048576)}MB</div></div>
            <div class="kn-admin-btns">
                ${e.status === 'live' ? `<a class="kn-link" href="${esc(e.url)}" target="_blank" rel="noopener">보기</a>` : ''}
                <button class="kn-link" data-act="hide" data-id="${esc(e.id)}" data-on="${e.hidden ? '0' : '1'}">${e.hidden ? '다시 보이기' : '숨기기'}</button>
                <button class="kn-link danger" data-act="delete" data-id="${esc(e.id)}" data-admin="1">지우기</button>
            </div></div>`;
        return `<div class="card kn-admin">
            <div class="kn-h">관리자 · 이번 분기 전체 ${d.adminAll.length}개</div>
            ${d.adminAll.map(row).join('') || '<div class="kn-empty">아직 영상이 없어요.</div>'}
            <button class="btn-outline kn-clean" data-act="cleanup">지난 분기 영상 정리 (1~3위만 남기기)</button>
        </div>`;
    }
    function writeView() {
        const d = S.data, lim = d.limits, f = S.draft, fi = S.fileInfo;
        return `
        <div class="card kn-form">
            <button class="kn-link kn-back" data-act="home">← 코노대결</button>
            <div class="kn-title sm">영상 올리기</div>
            <div class="kn-sub">한 달에 1개만 올릴 수 있어요. 올린 뒤 지우면 이번 달에 다시 올릴 수 있어요.</div>
            <label class="kn-l" for="kn-nick">닉네임</label>
            <input id="kn-nick" class="kn-input" maxlength="20" autocomplete="nickname" value="${esc(f.nickname || '')}">
            <label class="kn-l" for="kn-song">부른 노래</label>
            <input id="kn-song" class="kn-input" maxlength="60" placeholder="예) 아이유 - 좋은 날" value="${esc(f.song || '')}">
            <label class="kn-l" for="kn-pw">비밀번호 <span class="kn-help">(내 영상을 지울 때 써요, 4~20자)</span></label>
            <input id="kn-pw" class="kn-input" type="password" maxlength="20" autocomplete="new-password" value="${esc(f.password || '')}">
            <label class="kn-l" for="kn-file">영상</label>
            <input id="kn-file" class="kn-input" type="file" accept="video/mp4,video/quicktime,video/webm,video/*">
            <div class="kn-help">${fi ? esc(fi) : `${limTxt(lim.maxSec)} · ${Math.round(lim.maxBytes / 1048576)}MB까지. 길면 하이라이트만 잘라서 올려 주세요.`}</div>
            <label class="kn-agree"><input id="kn-agree" type="checkbox" ${f.agree ? 'checked' : ''}> 제가 직접 부른 영상이에요. 함께 나온 사람이 있으면 동의를 받았어요.</label>
            ${S.msg ? `<div class="kn-msg${S.err ? ' err' : ''}">${esc(S.msg)}</div>` : ''}
            ${S.progress ? progressView() : ''}
            <button class="btn btn-purple" data-act="submit" ${S.busy ? 'disabled' : ''}>${S.busy ? '올리는 중…' : '올리기'}</button>
        </div>`;
    }
    // [앱] 올리는 중: 진행 막대 + 퍼센트 + 취소
    function progressView() {
        const pct = typeof S.pct === 'number' ? S.pct : null;
        return `<div class="kn-progress" role="status" aria-live="polite">
            <div class="kn-progress-row"><span class="kn-progress-t">${esc(S.progress)}</span>${pct !== null ? `<b class="kn-progress-p">${pct}%</b>` : ''}</div>
            <div class="kn-bar"><i style="width:${pct !== null ? pct : 4}%"></i></div>
            ${S.busy && S.canCancel ? '<button type="button" class="btn btn-ghost kn-cancel" data-act="cancel-upload">올리기 취소</button>' : ''}
        </div>`;
    }
    function setPct(p) {
        S.pct = p;
        const el = root() && root().querySelector('.kn-progress');
        if (!el) return render();
        const b = el.querySelector('.kn-progress-p'); if (b) b.textContent = p + '%'; else render();
        const bar = el.querySelector('.kn-bar i'); if (bar) bar.style.width = p + '%';
    }
    function render() {
        const r = root();
        if (!r) return;
        if (!S.loaded) { r.innerHTML = `<div class="card kn-head"><div class="kn-title">🎤 코노대결</div><div class="kn-sub">불러오는 중…</div></div>`; return; }
        r.innerHTML = S.locked ? lockedView() : S.view === 'write' ? writeView() : homeView();
    }
    function keepDraft() {
        const v = id => (document.getElementById(id) || {}).value;
        if (!document.getElementById('kn-nick')) return;
        S.draft = { nickname: v('kn-nick'), song: v('kn-song'), password: v('kn-pw'), agree: !!(document.getElementById('kn-agree') || {}).checked };
    }

    // 영상 길이 읽기
    function readDuration(file) {
        return new Promise(resolve => {
            const v = document.createElement('video');
            const url = URL.createObjectURL(file);
            let done = false;
            const end = val => { if (done) return; done = true; URL.revokeObjectURL(url); resolve(val); };
            v.preload = 'metadata'; v.muted = true;
            v.onloadedmetadata = () => end(isFinite(v.duration) ? v.duration : 0);
            v.onerror = () => end(0);
            setTimeout(() => end(0), 8000);
            v.src = url;
        });
    }
    // [앱] 취소할 수 있게 요청을 들고 있고, 실패하면 어디서 막혔는지 구분해서 알려 줘요.
    let upXhr = null;
    function putFile(url, file, type, onProgress) {
        return new Promise((resolve, reject) => {
            const x = new XMLHttpRequest();
            upXhr = x;
            let sent = 0;
            x.open('PUT', url);
            x.setRequestHeader('Content-Type', type);
            x.upload.onprogress = e => { if (e.lengthComputable && e.total) { sent = e.loaded; onProgress(Math.min(99, Math.round(e.loaded / e.total * 100))); } };
            x.onload = () => { upXhr = null; x.status >= 200 && x.status < 300 ? resolve() : reject(new Error(`영상 저장소가 받지 않았어요. 다시 올려 주세요. (코드 ${x.status})`)); };
            x.onerror = () => { upXhr = null; reject(new Error(sent > 0
                ? '올리는 중에 인터넷 연결이 끊겼어요. 와이파이나 데이터 연결을 확인하고 다시 올려 주세요.'
                : '영상 저장소에 연결하지 못했어요. 잠시 뒤 다시 올려 주세요. 계속 안 되면 코치에게 알려 주세요. (코드 R2-연결)')); };
            x.onabort = () => { upXhr = null; reject(Object.assign(new Error('올리기를 취소했어요.'), { cancelled: true })); };
            x.send(file);
        });
    }
    function cancelUpload() { if (upXhr) upXhr.abort(); }

    async function onFile(input) {
        keepDraft();
        const file = input.files && input.files[0];
        S.file = null; S.fileInfo = null; say('');
        if (!file) return render();
        const lim = S.data.limits;
        const dur = await readDuration(file);
        const mb = (file.size / 1048576).toFixed(1);
        if (file.size > lim.maxBytes) { say(`영상이 ${mb}MB예요. ${Math.round(lim.maxBytes / 1048576)}MB 이하로 줄여 주세요.`, true); return render(); }
        if (!dur) { say('영상 길이를 읽지 못했어요. mp4나 mov 영상을 골라 주세요.', true); return render(); }
        if (dur > lim.maxSec + 1) { say(`영상이 ${secTxt(dur)}예요. ${secTxt(lim.maxSec)} 이하로 잘라서 올려 주세요.`, true); return render(); }
        S.file = { file, duration: dur, type: file.type || 'video/mp4' };
        S.fileInfo = `${file.name} · ${secTxt(dur)} · ${mb}MB`;
        render();
    }

    async function submit() {
        keepDraft();
        const f = S.draft;
        if (!S.file) { say('영상을 골라 주세요.', true); return render(); }
        if (!f.agree) { say('참가 안내에 체크해 주세요.', true); return render(); }
        S.busy = true; say(''); S.progress = '올릴 준비 중…'; S.pct = null; S.canCancel = false; render();
        let id = null;
        try {
            const c = await call('create', { device: device(), nickname: f.nickname, song: f.song, password: f.password,
                size: S.file.file.size, type: S.file.type, duration: S.file.duration, agree: true });
            id = c.id;
            setMine(id, f.password);
            S.progress = '영상 올리는 중'; S.pct = 0; S.canCancel = true; render();
            await putFile(c.uploadUrl, S.file.file, S.file.type, setPct);
            S.progress = '거의 다 됐어요. 확인하는 중'; S.pct = 100; S.canCancel = false; render();
            await call('confirm', { id, password: f.password });
            S.view = 'home'; S.draft = {}; S.file = null; S.fileInfo = null; S.progress = ''; S.pct = null;
            say('영상이 올라갔어요! 하트를 많이 받으면 1~3위에 보여요.');
            S.busy = false;
            await load();
        } catch (e) {
            if (id) { try { await call('delete', { id, password: f.password }); } catch {} setMine(id, ''); }
            S.busy = false; S.progress = ''; S.pct = null; S.canCancel = false; say(e.message, !e.cancelled); render();
        }
    }

    async function onClick(ev) {
        const b = ev.target.closest('[data-act]');
        if (!b || !root().contains(b)) return;
        const act = b.dataset.act, id = b.dataset.id;
        if (act === 'cancel-upload') { cancelUpload(); return; }
        if (act === 'write') { S.view = 'write'; say(''); render(); return; }
        if (act === 'home') { keepDraft(); S.view = 'home'; say(''); render(); return; }
        if (act === 'submit') return submit();
        if (S.busy) return;
        try {
            if (act === 'heart') {
                b.disabled = true;
                const r = await call('heart', { id, device: device() });
                const set = new Set(S.data.myHearts || []);
                r.on ? set.add(id) : set.delete(id);
                S.data.myHearts = [...set];
                const t = S.data.top.find(e => e.id === id);
                if (t) t.hearts += r.on ? 1 : -1;
                // 보던 영상이 멈추지 않게 버튼과 숫자만 바꿈 (순위는 다음에 열 때 반영)
                b.classList.toggle('on', r.on); b.setAttribute('aria-pressed', String(r.on));
                b.textContent = r.on ? '♥ 응원했어요' : '♡ 하트'; b.disabled = false;
                const cnt = b.closest('.kn-card')?.querySelector('.kn-count');
                if (t && cnt) { cnt.textContent = '♥ ' + Number(t.hearts).toLocaleString('ko-KR'); cnt.setAttribute('aria-label', `하트 ${t.hearts}개`); }
            } else if (act === 'report') {
                if (!confirm('이 영상을 신고할까요? 신고가 여러 번 쌓이면 영상이 숨겨지고 관리자가 확인해요.')) return;
                await call('report', { id, device: device() });
                say('신고했어요. 관리자가 확인할게요.'); render();
            } else if (act === 'delete') {
                const admin = b.dataset.admin === '1';
                if (!confirm(admin ? '이 영상을 지울까요? 하트도 함께 사라져요.' : '내 영상을 지울까요? 받은 하트도 함께 사라지고, 이번 달에 다시 올릴 수 있어요.')) return;
                await call('delete', { id, password: admin ? adminPw() : mine()[id] });
                setMine(id, '');
                say('영상을 지웠어요.'); await load();
            } else if (act === 'hide') {
                await call('hide', { id, hidden: b.dataset.on === '1', password: adminPw() });
                await load();
            } else if (act === 'cleanup') {
                if (!confirm('지난 분기 영상 중 1~3위만 남기고 모두 지울까요? 되돌릴 수 없어요.')) return;
                const r = await call('cleanup', { password: adminPw() });
                say(`정리했어요. ${r.removed}개를 지우고 ${r.kept}개를 남겼어요.`); await load();
            } else if (act === 'adminIn') {
                const pw = prompt('관리자 비밀번호');
                if (!pw) return;
                setAdminPw(pw); await load();
                if (!S.data.admin) { setAdminPw(''); say('관리자 비밀번호가 맞지 않아요.', true); render(); }
            } else if (act === 'adminOut') {
                setAdminPw(''); await load();
            }
        } catch (e) { say(e.message, true); render(); }
    }

    let wired = false;
    function init() {
        const r = root();
        if (!r) return;
        if (!wired) {
            wired = true;
            r.addEventListener('click', onClick);
            r.addEventListener('change', e => { if (e.target.id === 'kn-file') onFile(e.target); });
            // 하나 재생하면 나머지는 멈춤
            r.addEventListener('play', e => { r.querySelectorAll('video').forEach(v => { if (v !== e.target) v.pause(); }); }, true);
        }
        if ((S.view === 'home' || S.locked) && !S.busy) { S.view = 'home'; load(); } else render();
    }
    window.konoInit = init;
    window.__vfKono = { S, periodLocal, demoData };   // 테스트용
})();
