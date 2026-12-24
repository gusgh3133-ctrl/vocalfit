// 개인 연습 게시판 API — POST JSON { action, ... }
import { putJSON, getJSON, listKeys, delKeys, headKey, signedUrl, hashPw, isAdmin, role, sleep, postKey, validId, newId, readBody, send, appCors } from './_store.js';
import crypto from 'node:crypto';
import { cleanPron } from './_pron.js';
import { sessionUser, TYPES, isAdminUser, putUser } from './_acct.js';
const isAdminReq = async b => isAdmin(b.password) || (!!b.token && isAdminUser(await sessionUser(b.token)));

// 글쓴이 확인: 글 비밀번호, 관리자 비밀번호, 또는 글을 쓴 계정으로 로그인한 상태
async function roleOf(post, b) {
    const r = role(post, b.password);
    if (r) return r;
    if (b.token) {
        const u = await sessionUser(b.token);
        if (isAdminUser(u)) return 'admin';
        if (u && post && post.accountId && u.id === post.accountId) return 'author';
    }
    return null;
}

const SLOT_COUNT = 5;
const COACHES = ['kei', 'ryueun'];
const CONCERNS = ['고음', '목이 쉬어요', '음정', '호흡', '발음', '음색', '성구 전환', '리듬·박자', '곡 연습', '오디션·공연'];
const studentFiles = p => (p.voices || []).filter(v => v.kind !== 'coach');
const coachFiles = p => (p.voices || []).filter(v => v.kind === 'coach');
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function publicPost(p) {
    const { pwHash, salt, ...rest } = p;
    return rest;
}
function safeJSON(t) { try { return JSON.parse(t); } catch { return null; } }
function cleanPlan(plan) {
    const arr = Array.isArray(plan) ? plan : [];
    return Array.from({ length: SLOT_COUNT }, (_, i) => {
        const s = arr[i] || {};
        const bpm = parseInt(s.bpm, 10);
        return {
            scale: str(s.scale, 40),
            scaleCustom: str(s.scaleCustom, 60),
            low: str(s.low, 4),
            top: str(s.top, 4),
            bpm: bpm >= 30 && bpm <= 200 ? bpm : null,
            vowel: str(s.vowel, 80),
            reps: str(s.reps, 40),
            note: str(s.note, 300),
            ...(cleanPron(typeof s.pron === 'string' ? safeJSON(s.pron) : s.pron) ? { pron: cleanPron(typeof s.pron === 'string' ? safeJSON(s.pron) : s.pron) } : {}),
        };
    });
}

export default async function handler(req, res) {
    if (appCors(req, res)) return;
    if (req.method !== 'POST') return send(res, 405, { error: '잘못된 요청이에요.' });
    let b;
    try { b = JSON.parse((await readBody(req, 20000)).toString('utf8') || '{}'); }
    catch { return send(res, 400, { error: '잘못된 요청이에요.' }); }

    try {
        switch (b.action) {
        case 'list': {
            const keys = (await listKeys('practice/posts/')).filter(k => k.endsWith('.json'));
            const posts = (await Promise.all(keys.map(k => getJSON(k)))).filter(Boolean);
            posts.sort((x, y) => y.createdAt - x.createdAt);
            const admin = await isAdminReq(b);
            const me = b.token ? await sessionUser(b.token) : null;
            return send(res, 200, { admin, posts: posts.map(p => {
                const sv = studentFiles(p);
                return {
                    id: p.id, nickname: p.nickname, createdAt: p.createdAt, coach: p.coach || '',
                    realName: admin ? (p.realName || '') : undefined,   // 실제 이름은 관리자(코치)에게만
                    memberType: admin ? (TYPES[p.memberType] || '') : undefined,
                    mine: !!(me && p.accountId && p.accountId === me.id),
                    payment: admin && p.memberType === 'guest' ? (p.paidAt ? 'paid' : 'wait') : undefined,   // 비수강생 결제 확인 (코치만)
                    guestNo: admin && p.memberType === 'guest' && p.guestNo ? p.guestNo : undefined,   // 비수강생 몇 번째 신청인지 (코치만, 2회차부터 따로 연락)
                    title: admin ? p.title : null,          // 제목은 관리자에게만
                    planned: !!p.plannedAt, seen: !!p.seenAt, voices: sv.length,
                    newVoice: admin && sv.some(v => v.uploadedAt > (p.plannedAt || 0)) && !!p.plannedAt,
                    newComment: admin && (p.comments || []).some(c => c.by === 'author' && c.at > (p.plannedAt || 0)),
                };
            }) });
        }
        case 'create': {
            // 로그인한 계정이면 이름·닉네임은 계정 것으로 채우고, 글 비밀번호 없이 계정으로 열어요
            const acct = b.token ? await sessionUser(b.token) : null;
            const nickname = acct ? acct.nick : str(b.nickname, 20), title = str(b.title, 60), content = str(b.content, 2000);
            const password = acct ? crypto.randomBytes(18).toString('base64url') : (typeof b.password === 'string' ? b.password : '');
            if (!nickname) return send(res, 400, { error: '닉네임을 적어 주세요.' });
            if (password.length < 4 || (!acct && password.length > 20)) return send(res, 400, { error: '비밀번호는 4~20자로 정해 주세요.' });
            if (!title) return send(res, 400, { error: '제목을 적어 주세요.' });
            const salt = crypto.randomBytes(8).toString('hex');
            const id = newId();
            const concerns = (Array.isArray(b.concerns) ? b.concerns : []).filter(c => CONCERNS.includes(c)).slice(0, CONCERNS.length);
            const coach = COACHES.includes(b.coach) ? b.coach : '';
            if (!coach) return send(res, 400, { error: '피드백 받을 코치를 골라 주세요.' });
            const post = { id, nickname, realName: acct ? acct.name : str(b.realName, 20), title,
                ...(acct ? { accountId: acct.id, memberType: acct.type } : {}), content, concerns, coach, song: str(b.song, 80), practiceTime: str(b.practiceTime, 20),
                comments: [], salt, pwHash: hashPw(password, salt),
                createdAt: Date.now(), plan: cleanPlan([]), plannedAt: null, voices: [] };
            // 비수강생: 첫 피드백 1회는 무료, 2회차부터는 코치가 따로 연락 → 몇 번째 신청인지 계정에 세어 둠 (글을 지워도 줄지 않음)
            if (acct && acct.type === 'guest') {
                let n = acct.feedbackCount || 0;
                if (!n) {   // 이 기능 전에 쓴 글도 세기
                    const keys = (await listKeys('practice/posts/')).filter(k => k.endsWith('.json'));
                    n = (await Promise.all(keys.map(k => getJSON(k)))).filter(p => p && p.accountId === acct.id).length;
                }
                post.guestNo = n + 1;
                acct.feedbackCount = n + 1;
                await putUser(acct);
            }
            await putJSON(postKey(id), post);
            return send(res, 200, { id });
        }
        case 'admin': {
            if (!(await isAdminReq(b))) { await sleep(600); return send(res, 403, { error: '관리자 비밀번호가 맞지 않아요.' }); }
            return send(res, 200, { ok: true });
        }
        case 'open': {
            if (!validId(b.id)) return send(res, 400, { error: '없는 글이에요.' });
            const post = await getJSON(postKey(b.id));
            if (!post) return send(res, 404, { error: '없는 글이에요.' });
            const r = await roleOf(post, b);
            if (!r) { await sleep(600); return send(res, 403, { error: '비밀번호가 맞지 않아요.' }); }
            if (r === 'admin' && !post.seenAt) { post.seenAt = Date.now(); await putJSON(postKey(b.id), post); }
            const out = publicPost(post);
            if (r !== 'admin') delete out.guestNo;   // 몇 번째 신청인지는 코치만 봐요
            return send(res, 200, { role: r, post: out });
        }
        case 'setPaid': {
            // 비수강생 네이버 결제를 코치가 확인했다고 표시 (또는 취소)
            if (!validId(b.id)) return send(res, 400, { error: '없는 글이에요.' });
            if (!(await isAdminReq(b))) { await sleep(600); return send(res, 403, { error: '관리자만 할 수 있어요.' }); }
            const post = await getJSON(postKey(b.id));
            if (!post) return send(res, 404, { error: '없는 글이에요.' });
            post.paidAt = b.paid ? Date.now() : null;
            await putJSON(postKey(b.id), post);
            return send(res, 200, { post: publicPost(post) });
        }
        case 'savePlan': {
            if (!validId(b.id)) return send(res, 400, { error: '없는 글이에요.' });
            if (!(await isAdminReq(b))) { await sleep(600); return send(res, 403, { error: '관리자만 저장할 수 있어요.' }); }
            const post = await getJSON(postKey(b.id));
            if (!post) return send(res, 404, { error: '없는 글이에요.' });
            post.plan = cleanPlan(b.plan);
            post.coachNote = str(b.coachNote, 1000);
            post.coachGood = str(b.coachGood, 1000);
            post.coachFix = str(b.coachFix, 1000);
            post.coachNext = str(b.coachNext, 1000);
            post.plannedAt = Date.now();
            await putJSON(postKey(b.id), post);
            return send(res, 200, { post: publicPost(post) });
        }
        case 'delete': {
            if (!validId(b.id)) return send(res, 400, { error: '없는 글이에요.' });
            const post = await getJSON(postKey(b.id));
            if (!post) return send(res, 404, { error: '없는 글이에요.' });
            if (!(await roleOf(post, b))) { await sleep(600); return send(res, 403, { error: '비밀번호가 맞지 않아요.' }); }
            await delKeys([...(post.voices || []).map(v => v.key), postKey(b.id)]);
            return send(res, 200, { ok: true });
        }
        case 'comment': {
            if (!validId(b.id)) return send(res, 400, { error: '없는 글이에요.' });
            const text = str(b.text, 1000);
            if (!text) return send(res, 400, { error: '내용을 적어 주세요.' });
            const post = await getJSON(postKey(b.id));
            if (!post) return send(res, 404, { error: '없는 글이에요.' });
            const r = await roleOf(post, b);
            if (!r) { await sleep(600); return send(res, 403, { error: '비밀번호가 맞지 않아요.' }); }
            post.comments = post.comments || [];
            if (post.comments.length >= 100) return send(res, 400, { error: '댓글이 너무 많아요. 새 글로 이어서 남겨 주세요.' });
            post.comments.push({ by: r === 'admin' ? 'admin' : 'author', text, at: Date.now() });
            await putJSON(postKey(b.id), post);
            return send(res, 200, { post: publicPost(post) });
        }
        case 'addVoice': {
            // 브라우저가 Blob에 직접 올린 파일을 글에 연결
            if (!validId(b.id)) return send(res, 400, { error: '없는 글이에요.' });
            const post = await getJSON(postKey(b.id));
            if (!post) return send(res, 404, { error: '없는 글이에요.' });
            const r = await roleOf(post, b);
            if (!r) { await sleep(600); return send(res, 403, { error: '비밀번호가 맞지 않아요.' }); }
            const key = typeof b.key === 'string' ? b.key : '';
            if (!key.startsWith(`practice/voices/${b.id}/`) || key.includes('..')) return send(res, 400, { error: '잘못된 파일이에요.' });
            post.voices = post.voices || [];
            if (!post.voices.some(v => v.key === key)) {
                const coach = b.kind === 'coach';
                if (coach && r !== 'admin') return send(res, 403, { error: '코치만 올릴 수 있어요.' });
                if ((coach ? coachFiles(post) : studentFiles(post)).length >= 5) return send(res, 400, { error: '파일은 글 하나에 5개까지 올릴 수 있어요.' });
                const h = await headKey(key);
                if (!h) return send(res, 404, { error: '파일을 찾지 못했어요. 다시 올려 주세요.' });
                post.voices.push({ key, name: str(b.name, 80) || '녹음', type: h.type || str(b.type, 60),
                    size: h.size, kind: coach ? 'coach' : (b.kind === 'rec' ? 'rec' : 'file'), uploadedAt: Date.now() });
                await putJSON(postKey(b.id), post);
            }
            return send(res, 200, { post: publicPost(post) });
        }
        case 'voiceUrl': {
            // 들을 때만 1시간짜리 주소 발급
            if (!validId(b.id)) return send(res, 400, { error: '없는 글이에요.' });
            const post = await getJSON(postKey(b.id));
            if (!post) return send(res, 404, { error: '없는 글이에요.' });
            if (!(await roleOf(post, b))) { await sleep(600); return send(res, 403, { error: '비밀번호가 맞지 않아요.' }); }
            const v = (post.voices || []).find(x => x.key === b.key);
            if (!v) return send(res, 404, { error: '없는 파일이에요.' });
            return send(res, 200, { url: await signedUrl(v.key), type: v.type });
        }
        case 'deleteVoice': {
            if (!validId(b.id)) return send(res, 400, { error: '없는 글이에요.' });
            const post = await getJSON(postKey(b.id));
            if (!post) return send(res, 404, { error: '없는 글이에요.' });
            const r = await roleOf(post, b);
            if (!r) { await sleep(600); return send(res, 403, { error: '비밀번호가 맞지 않아요.' }); }
            const v = (post.voices || []).find(x => x.key === b.key);
            if (!v) return send(res, 404, { error: '없는 파일이에요.' });
            if (v.kind === 'coach' && r !== 'admin') return send(res, 403, { error: '코치 녹음은 코치만 지울 수 있어요.' });
            post.voices = post.voices.filter(x => x.key !== b.key);
            await putJSON(postKey(b.id), post);
            await delKeys([v.key]);
            return send(res, 200, { post: publicPost(post) });
        }
        default:
            return send(res, 400, { error: '잘못된 요청이에요.' });
        }
    } catch (e) {
        console.error('practice api', b && b.action, e);
        return send(res, e.code === 413 ? 413 : 500, { error: '잠시 후 다시 시도해 주세요.' });
    }
}
