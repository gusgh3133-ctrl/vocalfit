// routine-admin.js(웹)에서 잘라 온 발음 목록 — scripts/sync-web-screens.mjs가 만들어요. 직접 고치지 마세요.
(function () {
    const SYLLABLES = ['Lip Trill', 'Woo', 'Mum', 'Nay', 'Goo', 'Nuh', 'Noh', 'Mam', 'Bub', 'Goog', 'Hoh', 'Mah', 'Hum', 'Nan', 'Geg'];
    const SYL_LABEL = { 'Lip Trill': '립트릴 (Lip Trill)', Woo: 'Woo(우)', Mum: 'Mum(멈)', Nay: 'Nay(네이)', Goo: 'Goo(구)', Nuh: 'Nuh(너)',
        Noh: 'Noh(노)', Mam: 'Mam(맘)', Bub: 'Bub(뻡)', Goog: 'Goog(꾹)', Hoh: 'Hoh(호)', Mah: 'Mah(마)', Hum: 'Hum(허밍)', Nan: 'Nan(난)', Geg: 'Geg(껙)' };
    // ── 발음 조합 (영어 표기 기반) ──
    // 사이트 기존 표기에서 확인한 것: Mum(멈) Nay(네이) Goo(구) Nuh(너) Noh(노) Mam(맘) Bub(뻡) Goog(꾹) Hoh(호) Mah(마) Hum(허밍) Nan(난) Geg(껙) Woo(우)
    // → 영어 글자 하나가 한국어 평·경·격음과 1:1로 대응하지 않음(G가 구/꾹/껙 모두). 그래서 '자음 느낌'은 철자와 따로 메모로 저장.
    // 아래 모음 철자와 끝소리 규칙은 기존 표기를 따른 '가정'이며, 결과는 항상 화면에 보여 주고 직접 고칠 수 있게 함.
    // 자음: [저장 id, 철자, 소리 힌트(영어 예시 단어)]. 힌트는 영어 소리 설명이며 한국어 자음과 1:1 대응이 아님.
    // Th는 영어에서 철자가 같아도 무성(think)·유성(this) 두 소리가 있어 따로 고르게 하고, 철자는 둘 다 'Th'로 둠(가정).
    const CONS_GROUPS = [
        ['입술', [['M', 'M', 'me'], ['B', 'B', 'be'], ['P', 'P', 'pea'], ['W', 'W', 'we']]],
        ['입술·이', [['F', 'F', 'fee'], ['V', 'V', 'vee']]],
        ['이·혀', [['Th', 'Th', 'think'], ['Th_v', 'Th', 'this']]],
        ['혀끝', [['N', 'N', 'knee'], ['D', 'D', 'dee'], ['T', 'T', 'tea'], ['L', 'L', 'lee'], ['R', 'R', 'ree']]],
        ['마찰', [['S', 'S', 'see'], ['Z', 'Z', 'zee'], ['Sh', 'Sh', 'she'], ['Zh', 'Zh', 'measure']]],
        ['파찰', [['Ch', 'Ch', 'cheese'], ['J', 'J', 'gee']]],
        ['혀 뒤', [['G', 'G', 'go'], ['K', 'K', 'key'], ['Ng', 'Ng', 'sing']]],
        ['숨·반모음', [['H', 'H', 'he'], ['Y', 'Y', 'yes']]],
    ];
    const CONS = Object.fromEntries(CONS_GROUPS.flatMap(([, l]) => l.map(([id, sp, hint]) => [id, { sp, hint }])));
    const CONS_NOTE = { Th: '무성 Th·think', Th_v: '유성 Th·this' };
    const VOWELS = [   // [id, 단독 철자, 끝소리 앞 철자, 참고 읽기]
        ['ee', 'ee', 'ee', '이'], ['eh', 'eh', 'e', '에'], ['ah', 'ah', 'a', '아'], ['oh', 'oh', 'o', '오'], ['oo', 'oo', 'oo', '우'],
        ['uh', 'uh', 'u', '어'], ['ay', 'ay', 'ay', '에이'], ['weh', 'weh', 'we', '웨'], ['wee', 'wee', 'wee', '위'],
    ];
    const ENDS = ['', 'm', 'n', 'ng', 'g', 'b', 'd', 't', 'k', 'p', 'l', 's'];
    const FEELS = [['', '없음'], ['soft', '평음 느낌 (예: 브)'], ['tense', '경음 느낌 (예: 쁘)'], ['aspirated', '격음 느낌 (예: 프)']];
    const FEEL_SHORT = { soft: '평음 느낌', tense: '경음 느낌', aspirated: '격음 느낌' };
    function buildSyllable(pr) {
        const v = VOWELS.find(x => x[0] === pr.v); if (!v) return '';
        const end = ENDS.includes(pr.end) ? pr.end : '';
        let core = end ? v[2] : v[1];
        const c = (CONS[pr.c] && CONS[pr.c].sp) || '';
        let w = c + core + end;
        // 자음 W 뒤에 w로 시작하는 모음이 오면 겹치지 않게 (W + weh → Weh)
        if (pr.c === 'W' && /^w/.test(core)) w = core + end;
        return w.charAt(0).toUpperCase() + w.slice(1);
    }
    window.vfPron = { SYLLABLES, SYL_LABEL, CONS_GROUPS, CONS, CONS_NOTE, VOWELS, ENDS, FEELS, FEEL_SHORT, buildSyllable };
})();
