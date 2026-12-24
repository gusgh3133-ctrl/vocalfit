// 녹음·동영상 업로드 토큰 발급 (브라우저 → Blob 직접 업로드, 큰 파일 가능)
import { handleUpload } from '@vercel/blob/client';
import { getJSON, role, sleep, postKey, validId, readBody, send, appCors } from './_store.js';
import { sessionUser, isAdminUser } from './_acct.js';

export const MAX_MEDIA = 5;
export const MAX_BYTES = 200 * 1024 * 1024;   // 파일 하나 200MB

export default async function handler(req, res) {
    if (appCors(req, res)) return;
    if (req.method !== 'POST') return send(res, 405, { error: '잘못된 요청이에요.' });
    let body;
    try { body = JSON.parse((await readBody(req, 20000)).toString('utf8')); }
    catch { return send(res, 400, { error: '잘못된 요청이에요.' }); }
    try {
        const json = await handleUpload({
            body,
            request: req,
            onBeforeGenerateToken: async (pathname, clientPayload) => {
                let p = {};
                try { p = JSON.parse(clientPayload || '{}'); } catch {}
                if (!validId(p.id) || !pathname.startsWith(`practice/voices/${p.id}/`) || pathname.includes('..'))
                    throw new Error('잘못된 요청이에요.');
                const post = await getJSON(postKey(p.id));
                if (!post) throw new Error('없는 글이에요.');
                let r = role(post, p.password);
                if (!r && p.token) { const u = await sessionUser(p.token); if (isAdminUser(u)) r = 'admin'; else if (u && post.accountId && u.id === post.accountId) r = 'author'; }
                if (!r) { await sleep(600); throw new Error('비밀번호가 맞지 않아요.'); }
                const coach = p.kind === 'coach';
                if (coach && r !== 'admin') throw new Error('코치만 올릴 수 있어요.');
                if ((post.voices || []).filter(v => (v.kind === 'coach') === coach).length >= MAX_MEDIA)
                    throw new Error(`파일은 글 하나에 ${MAX_MEDIA}개까지 올릴 수 있어요. 예전 파일을 지우고 올려 주세요.`);
                return {
                    allowedContentTypes: ['audio/*', 'video/*'],
                    maximumSizeInBytes: MAX_BYTES,
                    addRandomSuffix: true,
                    allowOverwrite: false,
                };
            },
        });
        return send(res, 200, json);
    } catch (e) {
        return send(res, 400, { error: e.message || '올리지 못했어요.' });
    }
}
