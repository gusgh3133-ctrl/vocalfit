// 발음 조합 메모 검사 — 루틴 편집과 개인 피드백 연습 플랜이 함께 씀
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
// 발음 조합 메모(선택). 정해진 값만 저장.
const PRON_MODES = ['preset', 'combo', 'custom'];
const PRON_C = ['', 'M', 'B', 'P', 'W', 'F', 'V', 'Th', 'Th_v', 'N', 'D', 'T', 'L', 'R', 'S', 'Z', 'Sh', 'Zh', 'Ch', 'J', 'G', 'K', 'Ng', 'H', 'Y'];
const PRON_V = ['ee', 'eh', 'ah', 'oh', 'oo', 'uh', 'ay', 'weh', 'wee'];
const PRON_END = ['', 'm', 'n', 'ng', 'g', 'b', 'd', 't', 'k', 'p', 'l', 's'];
const PRON_FEEL = ['', 'soft', 'tense', 'aspirated'];
export function cleanPron(p) {
    if (!p || typeof p !== 'object' || !PRON_MODES.includes(p.mode)) return null;
    const o = { mode: p.mode };
    if (p.mode === 'combo') {
        if (!PRON_V.includes(p.v)) return null;
        o.v = p.v; o.c = PRON_C.includes(p.c) ? p.c : ''; o.end = PRON_END.includes(p.end) ? p.end : '';
    }
    if (p.mode !== 'preset') { o.read = str(p.read, 10); o.feel = PRON_FEEL.includes(p.feel) ? p.feel : ''; }
    return o;
}
