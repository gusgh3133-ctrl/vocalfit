// 웹앱 index.html을 앱용 www/ 폴더로 만든다.
//  - Tone.js를 앱 안에 넣고, 웹앱의 스타일·스크립트와 assets/(피아노 샘플)를 함께 복사
//  - 외부 글꼴 링크를 빼고 기기 글꼴을 씀 (오프라인 동작)
//  - 앱 전용 화면 구성(app.css, app.js, piano88.js)을 붙임
// 바꿀 자리를 찾지 못하면 빌드를 멈춘다 (웹앱 코드가 바뀌었을 때 조용히 깨지지 않게).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(here, '..');
const repoDir = path.resolve(appDir, '..');
const www = path.join(appDir, 'www');
// A clean source copy can use a previously installed Tone.js and sample library.
const modules = process.argv[2] ? path.resolve(process.argv[2]) : path.join(appDir, 'node_modules');
const pkg = JSON.parse(fs.readFileSync(path.join(appDir, 'package.json'), 'utf8'));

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
html = replaceOnce(html, '</head>',
    '    <meta name="theme-color" content="#07162b">\n    <meta name="format-detection" content="telephone=no">\n    <link rel="stylesheet" href="app/app.css">\n</head>',
    'head 끝');
html = replaceOnce(html, /<!-- vf-app-loader:[\s\S]*?<!-- \/vf-app-loader -->\n?/, '', '미리보기 모드 로더');
html = replaceOnce(html, '</body>',
    '<script src="app/piano88.js"></script>\n<script src="app/app.js"></script>\n</body>',
    'body 끝');

// 서버(/api)가 필요한 웹 전용 기능은 앱에 넣지 않음: 개인 피드백 게시판(practice)과 루틴 편집(routine-admin).
// 앱의 코치 피드백은 웹 개인 피드백 주소로 열고, 루틴은 기본 순서를 씀. 앱 안에서는 서버로 아무것도 보내지 않음.
for (const f of ['practice', 'routine-admin']) {
    html = replaceOnce(html, new RegExp(`\\s*<link rel="stylesheet" href="${f}\\.css">`), '', f + '.css');
    html = replaceOnce(html, new RegExp(`<script src="${f}\\.js"></script>\\n?`), '', f + '.js');
}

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

// 앱 전용 파일
for (const f of ['app.css', 'piano88.js']) fs.copyFileSync(path.join(appDir, 'src', f), path.join(www, 'app', f));
const policy = fs.readFileSync(path.join(appDir, 'src/privacy.html'), 'utf8').trim();
if (!policy.includes('mailto:vocalfit@naver.com') || /<(?:script|iframe|form)\b/i.test(policy)) {
    throw new Error('[build] 앱에 포함할 개인정보처리방침을 확인해 주세요.');
}
const appJs = replaceOnce(fs.readFileSync(path.join(appDir, 'src/app.js'), 'utf8'),
    "'__VF_LOCAL_PRIVACY__'", () => JSON.stringify(policy), '개인정보처리방침').replaceAll('__APP_VERSION__', pkg.version);
fs.writeFileSync(path.join(www, 'app/app.js'), appJs);

// 라이선스
fs.copyFileSync(path.join(appDir, 'CREDITS.md'), path.join(www, 'CREDITS.md'));

console.log(`[build] www/ 완료 · 웹앱 파일 ${local.length}개 · 피아노 샘플 ${wanted.length}개 · 버전 ${pkg.version}`);
