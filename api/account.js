// 학생 계정 API — POST JSON { action, ... }
// signup · login · me · logout · changePw · deleteRequest · (코치) adminList · adminReset · adminDelete
import { kv, kvPipe } from './_kv.js';
import { isAdmin, sleep, readBody, send, listKeys, getJSON, delKeys } from './_store.js';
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

// 보컬핏 앱(아이폰·안드로이드)에서 로그인·캡처 기록을 보낼 수 있게 허용하는 출처
const APP_ORIGINS = ['capacitor://localhost', 'https://localhost', 'http://localhost', 'ionic://localhost'];
const CAP_KEY = 'acct:captures';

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
    const origin = req.headers && req.headers.origin;
    if (origin && APP_ORIGINS.includes(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }
    if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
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

        // ── 코치(관리자) ──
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
            await kvPipe([['DEL', uKey(u.id), nKey(u.nick)], ['SREM', IDS, u.id]]);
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
