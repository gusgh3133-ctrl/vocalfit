// 앱이 무엇을 불러올지 정합니다.
//   node scripts/mode.mjs live [주소]  → 온라인 주소를 불러옴 (미리보기 모드, 폰에서 다시 설치 없이 시험)
//   node scripts/mode.mjs bundled      → 앱 안에 넣은 파일을 씀 (스토어에 올릴 때는 꼭 이 모드)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_LIVE_URL = 'https://deploy-preview-2--spectacular-boba-97863e.netlify.app';
const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'capacitor.config.json');
const [mode, url] = process.argv.slice(2);
const cfg = JSON.parse(fs.readFileSync(file, 'utf8'));

if (mode === 'live') {
    const target = (url || DEFAULT_LIVE_URL).replace(/\/+$/, '');
    if (!/^https:\/\/[a-z0-9.-]+$/i.test(target)) {
        console.error('주소는 https://로 시작하는 사이트 주소여야 해요 (경로 없이): ' + target);
        process.exit(1);
    }
    cfg.server = { url: target, cleartext: false };
    console.log('[mode] 미리보기 모드 → ' + target);
} else if (mode === 'bundled') {
    delete cfg.server;
    console.log('[mode] 앱 안의 파일 사용 (스토어용)');
} else {
    console.error('사용법: node scripts/mode.mjs live [https://주소] | bundled');
    process.exit(1);
}
fs.writeFileSync(file, JSON.stringify(cfg, null, 2) + '\n');
