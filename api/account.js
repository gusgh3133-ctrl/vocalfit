// 학생 계정 API — POST JSON { action, ... }
// signup · login · me · logout · changePw · deleteRequest · lessonList · (코치) adminList · adminReset · adminDelete · adminLessonList · adminLessonSave · adminLessonDelete
import crypto from 'node:crypto';
import { kv, kvPipe } from './_kv.js';
import { isAdmin, sleep, readBody, send, appCors, listKeys, getJSON, delKeys } from './_store.js';
import { kvReady, TYPES, PURPOSES, uKey, nKey, sKey, IDS, DELETE_DAYS, sha, normId, validLoginId, normNick, hashPassword, checkPassword,
    getUser, putUser, newSession, sessionUser, publicUser, clientIp, adminByToken, isOwnerUser, RESET_PASSWORD } from './_acct.js';

const isAdminReq = async b => isAdmin(b.adminPassword) || (b.token ? await adminByToken(b.token) : false);

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const pwOk = p => typeof p === 'string' && p.length >= 6 && p.length <= 30;
const PW_MSG = '비밀번호는 6~30자로 정해 주세요.';

// 같은 곳에서 너무 많이 틀리면 잠시 막기
async function limited(req, kind, max, sec) {
    const k = `acct:rl:${kind}:${sha('vf:' + clientIp(req)).slice(0, 24)}`;
    const [n] = await kvPipe([['INCR', k], ['EXPIRE', k, sec]]);
    return Number(n) > max;
}

const CAP_KEY = 'acct:captures';

// ── 레슨 과제: 코치가 학생 계정마다 적어 주는 과제 (날짜 + 내용). 그 학생 본인과 관리자만 볼 수 있어요.
const lessonKey = id => `acct:lesson:${id}`;
const LESSON_MAX = 60, LESSON_LEN = 1000;
const validDay = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d + 'T00:00:00Z'));
const todayKST = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
async function getLessons(id) {
    try { const raw = await kv(['GET', lessonKey(id)]); const a = raw ? JSON.parse(raw) : []; return Array.isArray(a) ? a : []; } catch { return []; }
}
const sortLessons = a => a.sort((x, y) => (y.date < x.date ? -1 : y.date > x.date ? 1 : y.at - x.at));

// 로그인 토큰은 남아 있는데 계정이 없으면 = 코치가 계정을 지운 것 (앱이 '삭제 완료'를 알려 줄 수 있게)
async function deletedSession(tok) {
    if (typeof tok !== 'string' || tok.length < 20 || tok.length > 100) return false;
    try {
        const raw = await kv(['GET', sKey(tok)]);
        if (!raw) return false;
        return !(await getUser(JSON.parse(raw).u));
    } catch { return false; }
}

export default async function handler(req, res) {
    if (appCors(req, res)) return;
    if (req.method !== 'POST') return send(res, 405, { error: '잘못된 요청이에요.' });
    let b;
    try { b = JSON.parse((await readBody(req, 8000)).toString('utf8') || '{}'); }
    catch { return send(res, 400, { error: '잘못된 요청이에요.' }); }
    // 저장소가 연결 안 된 곳(로컬 등)에서는 계정 기능을 끈다
    if (!kvReady()) return send(res, 200, { ready: false });

    try {
        switch (b.action) {
        case 'status': return send(res, 200, { ready: true });

        case 'signup': {
            const id = normId(b.id), name = str(b.name, 20), nick = str(b.nick, 20), type = b.type;
            if (!TYPES[type]) return send(res, 400, { error: '수강생인지 비수강생인지 골라 주세요.' });
            const purpose = type === 'guest' ? b.purpose : '';
            if (type === 'guest' && !PURPOSES[purpose]) return send(res, 400, { error: '취미인지 음성 관련 직업인지 골라 주세요.' });
            if (!validLoginId(id)) return send(res, 400, { error: '아이디는 영어 소문자·숫자·_ 로 4~16자예요.' });
            if (!pwOk(b.password)) return send(res, 400, { error: PW_MSG });
            if (!name) return send(res, 400, { error: '이름을 적어 주세요.' });
            if (!nick || !normNick(nick)) return send(res, 400, { error: '닉네임을 적어 주세요.' });
            if (!b.agreeAge) return send(res, 400, { error: '만 14세 이상만 가입할 수 있어요.' });
            if (!b.agreePrivacy) return send(res, 400, { error: '개인정보 수집에 동의해 주세요.' });
            if (!b.agreeCopyright) return send(res, 400, { error: '저작권 안내를 확인해 주세요.' });
            // 휴대폰 번호는 선택: 따로 동의했을 때만 저장 (피드백 관련 연락용)
            const phone = typeof b.phone === 'string' ? b.phone.replace(/[^0-9]/g, '') : '';
            if (phone && !/^01\d{8,9}$/.test(phone)) return send(res, 400, { error: '휴대폰 번호를 다시 확인해 주세요.' });
            if (phone && !b.agreePhone) return send(res, 400, { error: '휴대폰 번호를 남기려면 수집·이용에 동의해 주세요.' });
            if (await limited(req, 'signup', 10, 3600)) return send(res, 429, { error: '가입 시도가 너무 많아요. 잠시 후 다시 해 주세요.' });
            const [nickOk] = await kvPipe([['SET', nKey(nick), id, 'NX']]);
            if (nickOk !== 'OK') return send(res, 409, { error: '이미 쓰는 닉네임이에요. 다른 닉네임을 적어 주세요.' });
            const { salt, hash } = hashPassword(b.password);
            const now = Date.now();
            const u = { id, name, nick, type, ...(purpose ? { purpose } : {}), salt, hash, ver: 0, createdAt: now, agreedPrivacyAt: now, agreedCopyrightAt: now, ageConfirmedAt: now, ...(phone ? { phone, agreedPhoneAt: now } : {}) };
            const [idOk] = await kvPipe([['SET', uKey(id), JSON.stringify(u), 'NX']]);
            if (idOk !== 'OK') { await kv(['DEL', nKey(nick)]); return send(res, 409, { error: '이미 있는 아이디예요. 다른 아이디를 적어 주세요.' }); }
            await kv(['SADD', IDS, id]);
            return send(res, 200, { token: await newSession(u), user: publicUser(u) });
        }

        case 'login': {
            const id = normId(b.id);
            if (await limited(req, 'login', 20, 900)) return send(res, 429, { error: '여러 번 틀려서 잠시 막혔어요. 15분 뒤에 다시 해 주세요.' });
            const u = validLoginId(id) ? await getUser(id) : null;
            if (!u || !checkPassword(b.password, u)) { await sleep(500); return send(res, 403, { error: '아이디나 비밀번호가 맞지 않아요.' }); }
            return send(res, 200, { token: await newSession(u), user: publicUser(u), mustChange: !!u.tempPw });
        }

        case 'me': {
            const u = await sessionUser(b.token);
            if (!u) return send(res, 401, { error: '다시 로그인해 주세요.', ...(await deletedSession(b.token) ? { deleted: true } : {}) });
            return send(res, 200, { user: publicUser(u), mustChange: !!u.tempPw });
        }

        case 'logout': {
            if (typeof b.token === 'string' && b.token) await kv(['DEL', sKey(b.token)]);
            return send(res, 200, { ok: true });
        }

        case 'changePw': {
            const u = await sessionUser(b.token);
            if (!u) return send(res, 401, { error: '다시 로그인해 주세요.' });
            if (!checkPassword(b.password, u)) { await sleep(500); return send(res, 403, { error: '지금 비밀번호가 맞지 않아요.' }); }
            if (!pwOk(b.newPassword)) return send(res, 400, { error: PW_MSG });
            Object.assign(u, hashPassword(b.newPassword), { ver: (u.ver || 0) + 1, tempPw: false });
            await putUser(u);
            return send(res, 200, { token: await newSession(u), user: publicUser(u) });
        }


        // 탈퇴 요청: 학생이 앱·웹에서 요청하면 코치의 계정 정보 화면에 '탈퇴 요청'으로 보이고, 코치가 삭제해요
        case 'deleteRequest': {
            const u = await sessionUser(b.token);
            if (!u) return send(res, 401, { error: '다시 로그인해 주세요.' });
            if (isOwnerUser(u)) return send(res, 400, { error: '대표 관리자 계정은 탈퇴를 요청할 수 없어요.' });
            if (b.cancel) delete u.deleteRequestedAt;
            else if (!u.deleteRequestedAt) u.deleteRequestedAt = Date.now();
            await putUser(u);
            return send(res, 200, { user: publicUser(u), days: DELETE_DAYS });
        }

        // 앱에서 화면 캡처를 감지하면 남기는 기록 (로그인한 계정만)
        case 'captureLog': {
            const u = await sessionUser(b.token);
            if (!u) return send(res, 401, { error: '다시 로그인해 주세요.' });
            if (await limited(req, 'cap', 120, 3600)) return send(res, 200, { ok: true });
            const rec = { id: u.id, nick: u.nick, at: Date.now(), screen: str(b.screen, 40), platform: str(b.platform, 12) };
            await kvPipe([['LPUSH', CAP_KEY, JSON.stringify(rec)], ['LTRIM', CAP_KEY, 0, 499]]);
            return send(res, 200, { ok: true });
        }

        // 학생: 내 레슨 과제 (로그인한 본인 것만)
        case 'lessonList': {
            const u = await sessionUser(b.token);
            if (!u) return send(res, 401, { error: '다시 로그인해 주세요.' });
            return send(res, 200, { lessons: sortLessons(await getLessons(u.id)) });
        }

        // ── 코치(관리자) ──
        case 'adminLessonList': {
            if (!(await isAdminReq(b))) { await sleep(600); return send(res, 403, { error: '관리자 비밀번호가 맞지 않아요.' }); }
            const u = await getUser(normId(b.id));
            if (!u) return send(res, 404, { error: '없는 계정이에요.' });
            return send(res, 200, { lessons: sortLessons(await getLessons(u.id)) });
        }
        case 'adminLessonSave': {
            // lid가 있으면 그 과제를 고치고, 없으면 새로 추가
            if (!(await isAdminReq(b))) { await sleep(600); return send(res, 403, { error: '관리자 비밀번호가 맞지 않아요.' }); }
            const u = await getUser(normId(b.id));
            if (!u) return send(res, 404, { error: '없는 계정이에요.' });
            const text = str(b.text, LESSON_LEN);
            if (!text) return send(res, 400, { error: '과제 내용을 적어 주세요.' });
            const date = validDay(b.date) ? b.date : todayKST();
            let list = await getLessons(u.id);
            if (b.lid) {
                const it = list.find(x => x.lid === b.lid);
                if (!it) return send(res, 404, { error: '없는 과제예요. 새로 고침해 주세요.' });
                Object.assign(it, { date, text, editedAt: Date.now() });
            } else {
                list.push({ lid: crypto.randomBytes(6).toString('hex'), date, text, at: Date.now() });
            }
            list = sortLessons(list).slice(0, LESSON_MAX);
            await kv(['SET', lessonKey(u.id), JSON.stringify(list)]);
            return send(res, 200, { lessons: list });
        }
        case 'adminLessonDelete': {
            if (!(await isAdminReq(b))) { await sleep(600); return send(res, 403, { error: '관리자 비밀번호가 맞지 않아요.' }); }
            const u = await getUser(normId(b.id));
            if (!u) return send(res, 404, { error: '없는 계정이에요.' });
            const list = (await getLessons(u.id)).filter(x => x.lid !== b.lid);
            await kv(['SET', lessonKey(u.id), JSON.stringify(list)]);
            return send(res, 200, { lessons: sortLessons(list) });
        }
        case 'adminCaptures': {
            if (!(await isAdminReq(b))) { await sleep(600); return send(res, 403, { error: '관리자 비밀번호가 맞지 않아요.' }); }
            const rows = (await kv(['LRANGE', CAP_KEY, 0, 199]) || []).map(r => { try { return JSON.parse(r); } catch { return null; } }).filter(Boolean);
            return send(res, 200, { captures: rows });
        }
        case 'adminList': {
            if (!(await isAdminReq(b))) { await sleep(600); return send(res, 403, { error: '관리자 비밀번호가 맞지 않아요.' }); }
            const ids = await kv(['SMEMBERS', IDS]) || [];
            const raws = ids.length ? await kv(['MGET', ...ids.map(uKey)]) : [];
            const users = raws.map(r => { try { return JSON.parse(r); } catch { return null; } }).filter(Boolean)
                .map(u => ({ ...publicUser(u), tempPw: !!u.tempPw }))
                .sort((x, y) => y.createdAt - x.createdAt);
            return send(res, 200, { users });
        }
        case 'adminReset': {
            if (!(await isAdminReq(b))) { await sleep(600); return send(res, 403, { error: '관리자 비밀번호가 맞지 않아요.' }); }
            const u = await getUser(normId(b.id));
            if (!u) return send(res, 404, { error: '없는 계정이에요.' });
            Object.assign(u, hashPassword(RESET_PASSWORD), { ver: (u.ver || 0) + 1, tempPw: true });
            await putUser(u);
            return send(res, 200, { tempPassword: RESET_PASSWORD });
        }
        case 'adminSetType': {
            // 비수강생 ↔ 보컬핏 수강생 바꾸기 (관리자·매니저)
            if (!(await isAdminReq(b))) { await sleep(600); return send(res, 403, { error: '관리자 비밀번호가 맞지 않아요.' }); }
            if (!TYPES[b.type]) return send(res, 400, { error: '잘못된 요청이에요.' });
            const u = await getUser(normId(b.id));
            if (!u) return send(res, 404, { error: '없는 계정이에요.' });
            u.type = b.type;
            await putUser(u);
            return send(res, 200, { user: publicUser(u) });
        }
        case 'adminSetManager': {
            if (!(await isAdminReq(b))) { await sleep(600); return send(res, 403, { error: '관리자 비밀번호가 맞지 않아요.' }); }
            const u = await getUser(normId(b.id));
            if (!u) return send(res, 404, { error: '없는 계정이에요.' });
            if (isOwnerUser(u)) return send(res, 400, { error: '대표 관리자는 여기서 바꿀 수 없어요.' });
            u.manager = !!b.manager;
            await putUser(u);
            return send(res, 200, { user: publicUser(u) });
        }
        case 'adminDelete': {
            if (!(await isAdminReq(b))) { await sleep(600); return send(res, 403, { error: '관리자 비밀번호가 맞지 않아요.' }); }
            const u = await getUser(normId(b.id));
            if (!u) return send(res, 404, { error: '없는 계정이에요.' });
            if (isOwnerUser(u)) return send(res, 400, { error: '대표 관리자 계정은 지울 수 없어요.' });
            await kvPipe([['DEL', uKey(u.id), nKey(u.nick), lessonKey(u.id)], ['SREM', IDS, u.id]]);
            // 개인정보처리방침: 계정을 지우면 그 계정으로 쓴 피드백 신청 글과 녹음·영상도 함께 지워요
            const keys = (await listKeys('practice/posts/')).filter(k => k.endsWith('.json'));
            let posts = 0;
            for (const k of keys) {
                const p = await getJSON(k);
                if (!p || p.accountId !== u.id) continue;
                await delKeys([...(p.voices || []).map(v => v.key), k]);
                posts++;
            }
            return send(res, 200, { ok: true, posts });
        }
        default:
            return send(res, 400, { error: '잘못된 요청이에요.' });
        }
    } catch (e) {
        console.error('account api', b && b.action, e);
        return send(res, 500, { error: '잠시 후 다시 시도해 주세요.' });
    }
}
