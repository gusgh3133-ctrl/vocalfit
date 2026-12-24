// 웹(main 브랜치)의 코치 피드백·코노대결·화음 연습 화면을 앱에 가져온다.
//   node scripts/sync-web-screens.mjs <main 브랜치를 받아 둔 폴더>
// 가져온 파일은 app/src/web/ 에 그대로 두고, 빌드(build-www.mjs)할 때 서버 주소만 바꿔 넣는다.
// 서버(vocalfitpro.com)는 웹과 앱이 같이 써요. 계정·글·영상이 같아요.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(here, '../src/web');
const src = process.argv[2] && path.resolve(process.argv[2]);
if (!src || !fs.existsSync(path.join(src, 'practice.js'))) {
    console.error('사용법: node scripts/sync-web-screens.mjs <main 브랜치 폴더>');
    process.exit(1);
}
// 앱에서 직접 고친 부분([앱] 표시)이 있으면 덮어쓰지 않음: 웹 쪽에도 같은 변경을 넣은 뒤 --force로
const force = process.argv.includes('--force');
for (const f of ['practice.js', 'kono.js', 'practice.css', 'kono.css', 'harmony.js', 'harmony.css']) {
    const p = path.join(out, f);
    if (!force && fs.existsSync(p) && fs.readFileSync(p, 'utf8').includes('[앱]')) {
        console.error(`[sync] app/src/web/${f}에 앱에서 고친 부분([앱])이 있어요. 웹에도 반영한 뒤 --force로 다시 실행하세요.`);
        process.exit(1);
    }
}
fs.mkdirSync(path.join(out, 'vendor'), { recursive: true });
for (const f of ['practice.js', 'practice.css', 'kono.js', 'kono.css', 'harmony.js', 'harmony.css']) fs.copyFileSync(path.join(src, f), path.join(out, f));
fs.copyFileSync(path.join(src, 'vendor/blob-client.js'), path.join(out, 'vendor/blob-client.js'));

// 코치가 연습 플랜을 적을 때 쓰는 발음 목록(window.vfPron). 웹에서는 루틴 편집 파일 안에 있는데,
// 앱은 루틴 편집을 넣지 않으니 목록 부분만 잘라 온다.
const ra = fs.readFileSync(path.join(src, 'routine-admin.js'), 'utf8');
const a = ra.indexOf('    const SYLLABLES = ');
const fnAt = ra.indexOf('    function buildSyllable(pr) {');
const b = fnAt < 0 ? -1 : ra.indexOf('\n    }\n', fnAt);
if (a < 0 || b < 0 || b < a) throw new Error('[sync] routine-admin.js에서 발음 목록을 찾지 못함');
const exp = ra.match(/window\.vfPron = \{[^}]+\};/);
if (!exp) throw new Error('[sync] window.vfPron 줄을 찾지 못함');
fs.writeFileSync(path.join(out, 'pron.js'),
    '// routine-admin.js(웹)에서 잘라 온 발음 목록 — scripts/sync-web-screens.mjs가 만들어요. 직접 고치지 마세요.\n(function () {\n'
    + ra.slice(a, b + 7) + '    ' + exp[0] + '\n})();\n');

let rev = '';
try { rev = execFileSync('git', ['-C', src, 'log', '-1', '--format=%h %ci %s'], { encoding: 'utf8' }).trim(); } catch {}
fs.writeFileSync(path.join(out, 'SOURCE.txt'), `웹 main 브랜치에서 가져온 파일 (scripts/sync-web-screens.mjs)\n${rev}\n`);
console.log('[sync] app/src/web 갱신 · ' + (rev || '버전 모름'));
