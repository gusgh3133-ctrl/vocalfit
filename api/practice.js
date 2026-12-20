// 개인 연습 게시판 API — POST JSON { action, ... }
import { putJSON, getJSON, listKeys, delKeys, headKey, signedUrl, hashPw, isAdmin, role, sleep, postKey, validId, newId, readBody, send } from './_store.js';
import crypto from 'node:crypto';

const SLOT_COUNT = 5;
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function publicPost(p) {
    const { pwHash, salt, ...rest } = p;
    return rest;
}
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
            note: str(s.note, 300),
        };
    });
}

export default async function handler(req, res) {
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
            return send(res, 200, { posts: posts.map(p => ({
                id: p.id, nickname: p.nickname, title: p.title, createdAt: p.createdAt,
                planned: !!p.plannedAt, voices: (p.voices || []).length,
            })) });
        }
        case 'create': {
            const nickname = str(b.nickname, 20), title = str(b.title, 60), content = str(b.content, 2000);
            const password = typeof b.password === 'string' ? b.password : '';
            if (!nickname) return send(res, 400, { error: '닉네임을 적어 주세요.' });
            if (password.length < 4 || password.length > 20) return send(res, 400, { error: '비밀번호는 4~20자로 정해 주세요.' });
            if (!title) return send(res, 400, { error: '제목을 적어 주세요.' });
            const salt = crypto.randomBytes(8).toString('hex');
            const id = newId();
            const post = { id, nickname, title, content, salt, pwHash: hashPw(password, salt),
                createdAt: Date.now(), plan: cleanPlan([]), plannedAt: null, voices: [] };
            await putJSON(postKey(id), post);
            return send(res, 200, { id });
        }
        case 'admin': {
            if (!isAdmin(b.password)) { await sleep(600); return send(res, 403, { error: '관리자 비밀번호가 맞지 않아요.' }); }
            return send(res, 200, { ok: true });
        }
        case 'open': {
            if (!validId(b.id)) return send(res, 400, { error: '없는 글이에요.' });
            const post = await getJSON(postKey(b.id));
            if (!post) return send(res, 404, { error: '없는 글이에요.' });
            const r = role(post, b.password);
            if (!r) { await sleep(600); return send(res, 403, { error: '비밀번호가 맞지 않아요.' }); }
            return send(res, 200, { role: r, post: publicPost(post) });
        }
        case 'savePlan': {
            if (!validId(b.id)) return send(res, 400, { error: '없는 글이에요.' });
            if (!isAdmin(b.password)) { await sleep(600); return send(res, 403, { error: '관리자만 저장할 수 있어요.' }); }
            const post = await getJSON(postKey(b.id));
            if (!post) return send(res, 404, { error: '없는 글이에요.' });
            post.plan = cleanPlan(b.plan);
            post.coachNote = str(b.coachNote, 1000);
            post.plannedAt = Date.now();
            await putJSON(postKey(b.id), post);
            return send(res, 200, { post: publicPost(post) });
        }
        case 'delete': {
            if (!validId(b.id)) return send(res, 400, { error: '없는 글이에요.' });
            const post = await getJSON(postKey(b.id));
            if (!post) return send(res, 404, { error: '없는 글이에요.' });
            if (!role(post, b.password)) { await sleep(600); return send(res, 403, { error: '비밀번호가 맞지 않아요.' }); }
            await delKeys([...(post.voices || []).map(v => v.key), postKey(b.id)]);
            return send(res, 200, { ok: true });
        }
        case 'addVoice': {
            // 브라우저가 Blob에 직접 올린 파일을 글에 연결
            if (!validId(b.id)) return send(res, 400, { error: '없는 글이에요.' });
            const post = await getJSON(postKey(b.id));
            if (!post) return send(res, 404, { error: '없는 글이에요.' });
            if (!role(post, b.password)) { await sleep(600); return send(res, 403, { error: '비밀번호가 맞지 않아요.' }); }
            const key = typeof b.key === 'string' ? b.key : '';
            if (!key.startsWith(`practice/voices/${b.id}/`) || key.includes('..')) return send(res, 400, { error: '잘못된 파일이에요.' });
            post.voices = post.voices || [];
            if (!post.voices.some(v => v.key === key)) {
                if (post.voices.length >= 5) return send(res, 400, { error: '파일은 글 하나에 5개까지 올릴 수 있어요.' });
                const h = await headKey(key);
                if (!h) return send(res, 404, { error: '파일을 찾지 못했어요. 다시 올려 주세요.' });
                post.voices.push({ key, name: str(b.name, 80) || '녹음', type: h.type || str(b.type, 60),
                    size: h.size, kind: str(b.kind, 10) === 'rec' ? 'rec' : 'file', uploadedAt: Date.now() });
                await putJSON(postKey(b.id), post);
            }
            return send(res, 200, { post: publicPost(post) });
        }
        case 'voiceUrl': {
            // 들을 때만 1시간짜리 주소 발급
            if (!validId(b.id)) return send(res, 400, { error: '없는 글이에요.' });
            const post = await getJSON(postKey(b.id));
            if (!post) return send(res, 404, { error: '없는 글이에요.' });
            if (!role(post, b.password)) { await sleep(600); return send(res, 403, { error: '비밀번호가 맞지 않아요.' }); }
            const v = (post.voices || []).find(x => x.key === b.key);
            if (!v) return send(res, 404, { error: '없는 파일이에요.' });
            return send(res, 200, { url: await signedUrl(v.key), type: v.type });
        }
        case 'deleteVoice': {
            if (!validId(b.id)) return send(res, 400, { error: '없는 글이에요.' });
            const post = await getJSON(postKey(b.id));
            if (!post) return send(res, 404, { error: '없는 글이에요.' });
            if (!role(post, b.password)) { await sleep(600); return send(res, 403, { error: '비밀번호가 맞지 않아요.' }); }
            const v = (post.voices || []).find(x => x.key === b.key);
            if (!v) return send(res, 404, { error: '없는 파일이에요.' });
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
