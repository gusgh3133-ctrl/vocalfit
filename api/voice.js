// 내 목소리 업로드 / 듣기
//  POST /api/voice?id=..&name=..  (본문 = 오디오 파일, 헤더 x-vf-pw = 비밀번호)
//  POST /api/voice?mode=play      (본문 JSON {id, password, key}) → 오디오
import { getJSON, putJSON, putFile, getFile, role, sleep, postKey, validId, readBody, send } from './_store.js';
import crypto from 'node:crypto';

const MAX = 4 * 1024 * 1024;   // Vercel 함수 본문 한도(4.5MB) 안쪽
const MAX_FILES = 5;
const EXT = { 'audio/mpeg':'mp3', 'audio/mp3':'mp3', 'audio/mp4':'m4a', 'audio/x-m4a':'m4a', 'audio/m4a':'m4a', 'audio/aac':'aac',
    'audio/wav':'wav', 'audio/x-wav':'wav', 'audio/wave':'wav', 'audio/webm':'webm', 'audio/ogg':'ogg', 'audio/3gpp':'3gp', 'video/mp4':'m4a' };

export const config = { api: { bodyParser: false } };

export default async function handler(req, res) {
    if (req.method !== 'POST') return send(res, 405, { error: '잘못된 요청이에요.' });
    const q = new URL(req.url, 'http://x').searchParams;
    try {
        if (q.get('mode') === 'play') {
            let b;
            try { b = JSON.parse((await readBody(req, 4000)).toString('utf8')); } catch { return send(res, 400, { error: '잘못된 요청이에요.' }); }
            if (!validId(b.id)) return send(res, 400, { error: '없는 글이에요.' });
            const post = await getJSON(postKey(b.id));
            if (!post) return send(res, 404, { error: '없는 글이에요.' });
            if (!role(post, b.password)) { await sleep(600); return send(res, 403, { error: '비밀번호가 맞지 않아요.' }); }
            const v = (post.voices || []).find(x => x.key === b.key);
            if (!v) return send(res, 404, { error: '없는 파일이에요.' });
            const f = await getFile(v.key);
            if (!f) return send(res, 404, { error: '파일을 찾지 못했어요.' });
            res.statusCode = 200;
            res.setHeader('Content-Type', v.type || f.type);
            res.setHeader('Cache-Control', 'no-store');
            res.setHeader('X-Content-Type-Options', 'nosniff');
            return res.end(f.buf);
        }

        // 업로드
        const id = q.get('id');
        if (!validId(id)) return send(res, 400, { error: '없는 글이에요.' });
        let pw = '';
        try { pw = decodeURIComponent(req.headers['x-vf-pw'] || ''); } catch {}
        const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
        const ext = EXT[type];
        if (!ext) return send(res, 415, { error: 'mp3·m4a·wav 같은 소리 파일만 올릴 수 있어요.' });
        const post = await getJSON(postKey(id));
        if (!post) return send(res, 404, { error: '없는 글이에요.' });
        if (!role(post, pw)) { await sleep(600); return send(res, 403, { error: '비밀번호가 맞지 않아요.' }); }
        if ((post.voices || []).length >= MAX_FILES) return send(res, 400, { error: `파일은 글 하나에 ${MAX_FILES}개까지 올릴 수 있어요. 예전 파일을 지우고 올려 주세요.` });
        let buf;
        try { buf = await readBody(req, MAX); } catch (e) { return send(res, 413, { error: '파일이 너무 커요. 4MB 이하로 올려 주세요. (1~2분 녹음이면 충분해요)' }); }
        if (buf.length < 100) return send(res, 400, { error: '빈 파일이에요.' });
        const key = `practice/voices/${id}/${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}.${ext}`;
        await putFile(key, buf, type);
        let name = '';
        try { name = decodeURIComponent(q.get('name') || '').slice(0, 80); } catch {}
        // 업로드 중 다른 저장이 있었을 수 있으니 최신본에 추가
        const fresh = (await getJSON(postKey(id))) || post;
        fresh.voices = [...(fresh.voices || []), { key, name: name || `녹음.${ext}`, type, size: buf.length, uploadedAt: Date.now() }];
        await putJSON(postKey(id), fresh);
        const { pwHash, salt, ...pub } = fresh;
        return send(res, 200, { post: pub });
    } catch (e) {
        console.error('voice api', e);
        return send(res, 500, { error: '잠시 후 다시 시도해 주세요.' });
    }
}
