// 웹앱 index.html을 앱용 www/ 폴더로 만든다.
//  - Tone.js를 앱 안에 넣고, 웹앱의 스타일·스크립트와 assets/(피아노 샘플)를 함께 복사
//  - 외부 글꼴 링크를 빼고 기기 글꼴을 씀 (오프라인 동작)
//  - 앱 전용 화면 구성(app.css, app.js, piano88.js)을 붙임
// 바꿀 자리를 찾지 못하면 빌드를 멈춘다 (웹앱 코드가 바뀌었을 때 조용히 깨지지 않게).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(here, '..');
const repoDir = path.resolve(appDir, '..');
const www = path.join(appDir, 'www');
// A clean source copy can use a previously installed Tone.js and sample library.
const modules = process.argv[2] ? path.resolve(process.argv[2]) : path.join(appDir, 'node_modules');
const pkg = JSON.parse(fs.readFileSync(path.join(appDir, 'package.json'), 'utf8'));
// 빌드한 커밋 (앱 정보 맨 아래에 표시). 고친 파일이 있으면 +를 붙임
let build = '';
try {
    build = execFileSync('git', ['-C', repoDir, 'log', '-1', '--format=%h %cd', '--date=format-local:%m/%d %H:%M'], { encoding: 'utf8' }).trim();
    if (execFileSync('git', ['-C', repoDir, 'status', '--porcelain', '--', 'index.html', 'vf-plus.js', 'app/src'], { encoding: 'utf8' }).trim()) build += '+';
} catch (e) { build = ''; }
if (!/^[0-9a-f]{6,12} [0-9/: ]+\+?$/.test(build)) build = '';

function replaceOnce(src, from, to, label) {
    const n = typeof from === 'string' ? src.split(from).length - 1 : (src.match(from) || []).length;
    if (n !== 1) throw new Error(`[build] "${label}" 자리를 ${n}곳에서 찾음 (1곳이어야 함)`);
    return src.replace(from, to);
}

if (fs.existsSync(www) && (fs.lstatSync(www).isSymbolicLink() || !fs.existsSync(path.join(www, 'app/app.js')))) {
    throw new Error('[build] 기존 출력 폴더를 확인해 주세요.');
}
fs.rmSync(www, { recursive: true, force: true });
fs.mkdirSync(path.join(www, 'vendor'), { recursive: true });
fs.mkdirSync(path.join(www, 'app'), { recursive: true });

let html = fs.readFileSync(path.join(repoDir, 'index.html'), 'utf8');

html = replaceOnce(html, '<html lang="ko">', '<html lang="ko" class="vf-app">', 'html 태그');
html = replaceOnce(html,
    /<meta name="viewport" content="[^"]*">/,
    '<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover, user-scalable=no">',
    'viewport');
html = replaceOnce(html,
    /<script src="https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/tone\/[^"]+\/Tone\.js"><\/script>/,
    '<script src="vendor/Tone.js"></script>',
    'Tone.js CDN');
// 피아노 샘플은 웹앱과 같은 assets/grand-piano/를 그대로 씀 (상대 주소라 앱 안에서도 열림)
replaceOnce(html, "new URL('./assets/grand-piano/', document.baseURI)", '', '피아노 샘플 주소');
// 외부 글꼴 (preconnect 2줄 + 스타일시트 1줄)
html = html.replace(/\s*<link rel="preconnect" href="https:\/\/fonts\.(googleapis|gstatic)\.com"[^>]*>/g, '');
html = replaceOnce(html, /\s*<link [^>]*href="https:\/\/fonts\.googleapis\.com\/css2[^"]*"[^>]*>/, '', '구글 글꼴');
// 웹과 앱이 같은 index.html을 써요. 앱 화면 파일은 웹에서 app/src/에 있고, 앱 안에서는 app/에 둬요.
html = replaceOnce(html, '<link rel="stylesheet" href="app/src/app.css">', '<link rel="stylesheet" href="app/app.css">', '앱 스타일');
for (const f of ['piano88', 'drums', 'app']) html = replaceOnce(html, `<script src="app/src/${f}.js"></script>`, `<script src="app/${f}.js"></script>`, f + '.js');
// 웹 로그인(account.js, 사이트 전체 로그인·워터마크)은 앱에 넣지 않음. 앱은 설정에서 따로 로그인해요 (app.js)
html = replaceOnce(html, /\s*<link rel="stylesheet" href="account\.css">/, '', 'account.css');
html = replaceOnce(html, /<script src="account\.js"><\/script>\n?/, '', 'account.js');
// 루틴 편집(routine-admin)은 앱에 넣지 않음 (루틴은 기본 순서). 코치가 연습 플랜을 적을 때 쓰는 발음 목록만 잘라서 넣어요.
html = replaceOnce(html, /\s*<link rel="stylesheet" href="routine-admin\.css">/, '', 'routine-admin.css');
html = replaceOnce(html, /<script src="routine-admin\.js"><\/script>\n?/, '', 'routine-admin.js');
html = replaceOnce(html, '<script src="practice.js"></script>', '<script src="app/pron.js"></script>\n<script src="practice.js"></script>', '발음 목록');

// 남은 외부 스크립트·스타일이 없어야 오프라인에서 동작
const external = [...html.matchAll(/<(script|link)[^>]+(src|href)="(https?:[^"]+)"/g)].map(m => m[3]);
if (external.length) throw new Error('[build] 외부 파일이 남아 있음: ' + external.join(', '));

fs.writeFileSync(path.join(www, 'index.html'), html);

// Tone.js
fs.copyFileSync(path.join(modules, 'tone/build/Tone.js'), path.join(www, 'vendor/Tone.js'));

// 웹앱이 쓰는 같은 폴더의 스타일·스크립트 (vf-plus, practice, routine-admin, first-warmup, pitch-piano 등)
const local = [...html.matchAll(/<(?:script|link)[^>]+(?:src|href)="([^"#?]+\.(?:js|css))"/g)].map(m => m[1])
    .filter(f => !/^(?:https?:|app\/|vendor\/Tone\.js$)/.test(f));
for (const f of local) {
    const src = path.join(repoDir, f);
    if (!fs.existsSync(src) || path.relative(repoDir, src).startsWith('..')) throw new Error('[build] 웹앱 파일 없음: ' + f);
    fs.mkdirSync(path.dirname(path.join(www, f)), { recursive: true });
    fs.copyFileSync(src, path.join(www, f));
}

// 피아노 샘플과 첫 워밍업 예시 소리 (웹앱 assets/ 폴더 그대로)
fs.cpSync(path.join(repoDir, 'assets'), path.join(www, 'assets'), { recursive: true });
const wanted = fs.readdirSync(path.join(www, 'assets/grand-piano')).filter(f => f.endsWith('.mp3'));
for (const m of html.matchAll(/([A-G]s?\d):\s*'([A-G]s?\d)\.mp3'/g)) {
    if (!wanted.includes(m[2] + '.mp3')) throw new Error('[build] 샘플 없음: ' + m[2]);
}
if (wanted.length < 10) throw new Error('[build] 피아노 샘플을 찾지 못함');

// 앱 전용 파일 (웹에서도 같은 파일을 app/src/에서 씀)
for (const f of ['app.css', 'piano88.js', 'drums.js']) fs.copyFileSync(path.join(appDir, 'src', f), path.join(www, 'app', f));
const policy = fs.readFileSync(path.join(appDir, 'src/privacy.html'), 'utf8').trim();
if (!policy.includes('mailto:vocalfit@naver.com') || /<(?:script|iframe|form)\b/i.test(policy)) {
    throw new Error('[build] 앱에 포함할 개인정보처리방침을 확인해 주세요.');
}
const appJs = replaceOnce(fs.readFileSync(path.join(appDir, 'src/app.js'), 'utf8'),
    "'__VF_LOCAL_PRIVACY__'", () => JSON.stringify(policy), '개인정보처리방침').replaceAll('__APP_VERSION__', pkg.version).replaceAll('__APP_BUILD__', build);
fs.writeFileSync(path.join(www, 'app/app.js'), appJs);

// 발음 목록 (window.vfPron): 웹은 routine-admin.js 안에 있어요. 그 부분만 잘라 옴
{
    const ra = fs.readFileSync(path.join(repoDir, 'routine-admin.js'), 'utf8');
    const a = ra.indexOf('    const SYLLABLES = ');
    const fnAt = ra.indexOf('    function buildSyllable(pr) {');
    const b = fnAt < 0 ? -1 : ra.indexOf('\n    }\n', fnAt);
    const exp = ra.match(/window\.vfPron = \{[^}]+\};/);
    if (a < 0 || b < 0 || b < a || !exp) throw new Error('[build] routine-admin.js에서 발음 목록을 찾지 못함');
    fs.writeFileSync(path.join(www, 'app/pron.js'), '// routine-admin.js(웹)에서 잘라 온 발음 목록 (빌드할 때 만듦)\n(function () {\n' + ra.slice(a, b + 7) + '    ' + exp[0] + '\n})();\n');
}

// 코치 피드백·코노대결: 웹과 같은 파일, 서버 주소만 앱용으로 (앱 안에서는 상대 주소가 앱 자신을 가리킴)
const SERVER = 'https://www.vocalfitpro.com';
let practiceJs = fs.readFileSync(path.join(repoDir, 'practice.js'), 'utf8');
practiceJs = replaceOnce(practiceJs, "const API = '/api/practice';", `const API = '${SERVER}/api/practice';`, '피드백 서버 주소');
practiceJs = replaceOnce(practiceJs, "import('/vendor/blob-client.js')", "import('./vendor/blob-client.js')", '파일 올리기 모듈');
practiceJs = replaceOnce(practiceJs, "handleUploadUrl: '/api/upload'", `handleUploadUrl: '${SERVER}/api/upload'`, '파일 올리기 서버 주소');
fs.writeFileSync(path.join(www, 'practice.js'), practiceJs);
let konoJs = fs.readFileSync(path.join(repoDir, 'kono.js'), 'utf8');
konoJs = replaceOnce(konoJs, "(window.VF_KONO_API || '/api/kono')", `'${SERVER}/api/kono'`, '코노대결 서버 주소');
fs.writeFileSync(path.join(www, 'kono.js'), konoJs);
fs.mkdirSync(path.join(www, 'vendor'), { recursive: true });
fs.copyFileSync(path.join(repoDir, 'vendor/blob-client.js'), path.join(www, 'vendor/blob-client.js'));
if (/['"`]\/(?:api|vendor)\//.test(practiceJs + konoJs)) throw new Error('[build] 피드백·코노대결에 상대 서버 주소가 남아 있음');

// 라이선스
fs.copyFileSync(path.join(appDir, 'CREDITS.md'), path.join(www, 'CREDITS.md'));

console.log(`[build] www/ 완료 · 웹앱 파일 ${local.length}개 · 피아노 샘플 ${wanted.length}개 · 버전 ${pkg.version}`);
