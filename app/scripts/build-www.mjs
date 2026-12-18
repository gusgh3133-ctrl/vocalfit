// 웹앱 index.html을 앱용 www/ 폴더로 만든다.
//  - Tone.js와 피아노 샘플을 앱 안에 넣고 외부 서버 주소를 앱 안 경로로 바꿈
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
const pkg = JSON.parse(fs.readFileSync(path.join(appDir, 'package.json'), 'utf8'));

function replaceOnce(src, from, to, label) {
    const n = typeof from === 'string' ? src.split(from).length - 1 : (src.match(from) || []).length;
    if (n !== 1) throw new Error(`[build] "${label}" 자리를 ${n}곳에서 찾음 (1곳이어야 함)`);
    return src.replace(from, to);
}

fs.rmSync(www, { recursive: true, force: true });
fs.mkdirSync(path.join(www, 'vendor'), { recursive: true });
fs.mkdirSync(path.join(www, 'audio', 'piano'), { recursive: true });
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
html = replaceOnce(html,
    "baseUrl: 'https://tonejs.github.io/audio/salamander/'",
    "baseUrl: 'audio/piano/'",
    '피아노 샘플 주소');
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

// 남은 외부 스크립트·스타일이 없어야 오프라인에서 동작
const external = [...html.matchAll(/<(script|link)[^>]+(src|href)="(https?:[^"]+)"/g)].map(m => m[3]);
if (external.length) throw new Error('[build] 외부 파일이 남아 있음: ' + external.join(', '));

fs.writeFileSync(path.join(www, 'index.html'), html);

// Tone.js
fs.copyFileSync(path.join(appDir, 'node_modules/tone/build/Tone.js'), path.join(www, 'vendor/Tone.js'));

// 피아노 샘플: 'D#4v8.mp3' → 'Ds4.mp3' (웹앱 Sampler의 파일 이름과 맞춤)
const sampleDir = path.join(appDir, 'node_modules/@audio-samples/piano-mp3-velocity8/audio');
const wanted = [...html.matchAll(/([A-G]s?\d):'\1\.mp3'/g)].map(m => m[1]);
if (wanted.length < 20) throw new Error('[build] Sampler 파일 목록을 찾지 못함');
for (const name of wanted) {
    const srcName = name.replace('s', '#') + 'v8.mp3';
    const src = path.join(sampleDir, srcName);
    if (!fs.existsSync(src)) throw new Error('[build] 샘플 없음: ' + srcName);
    fs.copyFileSync(src, path.join(www, 'audio/piano', name + '.mp3'));
}

// 앱 전용 파일
for (const f of ['app.css', 'piano88.js']) fs.copyFileSync(path.join(appDir, 'src', f), path.join(www, 'app', f));
const appJs = fs.readFileSync(path.join(appDir, 'src/app.js'), 'utf8').replace('__APP_VERSION__', pkg.version);
fs.writeFileSync(path.join(www, 'app/app.js'), appJs);

// 라이선스
fs.copyFileSync(path.join(appDir, 'CREDITS.md'), path.join(www, 'CREDITS.md'));

console.log(`[build] www/ 완료 · 피아노 샘플 ${wanted.length}개 · 버전 ${pkg.version}`);
