// 보컬 루틴 편집 설정 — POST JSON { action: 'get' } | { action: 'save', password, config }
// 읽기는 누구나(루틴 내용은 공개 정보), 저장은 기존 관리자 비밀번호(VF_ADMIN_PASSWORD)로만.
import { putJSON, getJSON, isAdmin, sleep, readBody, send } from './_store.js';
import { adminByToken } from './_acct.js';
import { cleanPron } from './_pron.js';

const KEY = 'routines/config.json';
const ROUTINE_IDS = ['wu', 'wu2', 'hv', 'lv'];
const SCALE_TYPES = ['1.5oct', '2.0oct', '1358', '1358s', '1358r', '5tone', 'broken', '1358rd', 'desc'];
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const midiOrNull = v => (Number.isInteger(v) && v >= 36 && v <= 84 ? v : null);

function clean(config) {
    const out = {};
    const src = config && typeof config === 'object' ? config : {};
    for (const id of ROUTINE_IDS) {
        const r = src[id];
        if (!r || typeof r !== 'object' || !Array.isArray(r.steps)) continue;
        const steps = r.steps.slice(0, 20).map(s => {
            const st = s && typeof s === 'object' ? s : {};
            const scaleType = SCALE_TYPES.includes(st.scaleType) ? st.scaleType : null;
            const start = st.start && typeof st.start === 'object'
                ? { male: midiOrNull(st.start.male), female: midiOrNull(st.start.female) } : { male: null, female: null };
            const out = { name: str(st.name, 60), syllable: str(st.syllable, 20), scaleType, desc: str(st.desc, 200), start };
            const pr = cleanPron(st.pron);
            if (pr) out.pron = pr;
            return out;
        });
        if (!steps.length || steps.some(s => !s.scaleType || !s.syllable || !s.name)) {
            const e = new Error('항목마다 발음·이름·스케일이 있어야 해요.'); e.code = 400; throw e;
        }
        out[id] = { title: str(r.title, 30), steps };
    }
    return out;
}

export default async function handler(req, res) {
    if (req.method !== 'POST') return send(res, 405, { error: '잘못된 요청이에요.' });
    let b;
    try { b = JSON.parse((await readBody(req, 60000)).toString('utf8') || '{}'); }
    catch { return send(res, 400, { error: '잘못된 요청이에요.' }); }
    try {
        if (b.action === 'get') {
            const c = await getJSON(KEY);
            return send(res, 200, { config: (c && c.routines) || {}, updatedAt: (c && c.updatedAt) || null });
        }
        if (b.action === 'save') {
            if (!isAdmin(b.password) && !(b.token && await adminByToken(b.token))) { await sleep(600); return send(res, 403, { error: '관리자만 저장할 수 있어요.' }); }
            const routines = clean(b.config);
            const prev = (await getJSON(KEY)) || {};
            const next = { routines: { ...(prev.routines || {}), ...routines }, updatedAt: Date.now() };
            for (const id of (Array.isArray(b.reset) ? b.reset : [])) if (ROUTINE_IDS.includes(id)) delete next.routines[id];
            await putJSON(KEY, next);
            return send(res, 200, { config: next.routines, updatedAt: next.updatedAt });
        }
        return send(res, 400, { error: '잘못된 요청이에요.' });
    } catch (e) {
        if (e.code === 400) return send(res, 400, { error: e.message });
        console.error('routines api', e);
        return send(res, 500, { error: '잠시 후 다시 시도해 주세요.' });
    }
}
