# 보컬핏 앱 (1차 버전)

홈페이지의 웹앱(`../index.html`)을 그대로 쓰고, 앱에서만 필요한 부분(하단 탭, 88건반, 기기 저장, 오프라인 피아노 소리)을 빌드할 때 덧붙이는 구조입니다. 그래서 홈페이지 웹앱은 이 폴더 때문에 바뀌지 않습니다.

## 들어 있는 것

- **하단 탭 4개:** 루틴 · 연습(발성 연습 / 리프) · 음정(음정 체크 / 분석) · 더보기
- **88건반:** 음정 체크 화면에 위쪽 전체 띠 + 아래 큰 건반(세로 약 2옥타브, 가로 3~4옥타브). 부르는 음을 따라 움직이고, ±10센트 초록 · ±25센트 노랑 · 그 밖은 빨강. 건반을 누르면 소리가 나고 목표 음으로 표시됩니다. 두 손가락으로 넓히고 좁힐 수 있습니다.
- **피아노 소리를 앱 안에 포함:** 인터넷 없이 재생됩니다 (Salamander Grand Piano, CC BY 3.0, 출처는 `CREDITS.md`와 앱 정보 화면에 표시).
- **마이크:** 음정 체크와 분석에서 시작 버튼을 누를 때만 요청합니다. 피아노·반주 재생은 마이크가 필요 없습니다.
- **첫 실행 안내 3장**, 기본 목소리(남/여) 기기 저장, 설정·앱 정보 화면
- iOS · Android 프로젝트 (Capacitor 8), 임시 아이콘과 시작 화면

## Mac에서 실행해 보기

필요한 것: Node 22 이상, Xcode(아이폰), Android Studio(안드로이드)

```sh
cd app
npm install
npm run sync          # www/ 만들고 iOS·Android에 복사
npx cap open ios      # Xcode에서 내 아이폰 선택 후 ▶
npx cap open android  # Android Studio에서 ▶
```

웹앱(`index.html`)이나 `src/` 파일을 고친 뒤에는 `npm run sync`만 다시 하면 됩니다.

## 폰에서 다시 설치 없이 바로 시험하기 (미리보기 모드)

처음 한 번만 Mac에서 케이블로 설치하면, 그 뒤로는 GitHub에 올라간 최신 내용을 앱이 인터넷으로 불러옵니다.

```sh
cd app
npm install
npm run live          # 미리보기 모드로 바꾸고 iOS·Android에 복사
npx cap open ios      # Xcode에서 내 아이폰 선택 후 ▶ (무료 Apple ID로 가능)
```

- 불러오는 주소는 지금 초안 PR 2번의 Netlify 미리보기입니다. 이 브랜치에 새 내용이 올라가면 1~2분 뒤 앱을 닫았다 다시 열면 보입니다. 30초 넘게 나갔다 들어와도 새로 불러오고, 설정 화면의 **지금 다시 불러오기**로도 됩니다.
- 다른 주소를 쓰려면: `node scripts/mode.mjs live https://주소 && npm run sync` (예: PR을 합친 뒤에는 홈페이지 주소)
- 미리보기 모드에서는 피아노 소리와 글꼴도 인터넷에서 받습니다. 인터넷이 없으면 화면이 뜨지 않습니다.
- **스토어에 올릴 때는 꼭** `npm run bundled`로 되돌린 뒤 빌드하세요. 앱 안의 파일만 쓰는 모드입니다.
- 무료 Apple ID로 설치한 앱은 7일 뒤 열리지 않습니다. 그때는 Xcode에서 ▶를 다시 누르면 됩니다.

## 안드로이드 (맥북에서)

1. [Android Studio](https://developer.android.com/studio)를 받아 설치하고, 처음 열 때 **Standard** 설치로 SDK를 받습니다.
2. 터미널:

```sh
cd ~/vocalfit && git checkout app/capacitor-phase1 && git pull
cd app
npm install
npm run bundled        # 앱 안 파일 모드 (코치 피드백·코노대결 화면 포함)
npx cap open android   # Android Studio가 열림 → 아래쪽 진행 막대(Gradle)가 끝날 때까지 기다리기
```

3. 실행: 안드로이드 폰(설정 › 휴대전화 정보 › 빌드 번호 7번 눌러 개발자 옵션 › USB 디버깅 켜기)을 케이블로 연결하거나, Device Manager에서 가상 기기(Pixel)를 만들고 위쪽에서 고른 뒤 ▶.
4. 스토어용 파일: Build › Generate Signed App Bundle or APK › Android App Bundle → 처음이면 **Create new** 로 서명 키(.jks)를 만들고 → release → `app/android/app/release/app-release.aab`.
   - 서명 키 파일과 비밀번호는 저장소 밖(예: 비밀번호 관리 앱)에 따로 보관합니다. 잃어버리면 업데이트를 못 올리고 재설정 요청을 해야 합니다. `.gitignore`가 `*.jks`를 막아 둡니다.
   - 버전: `android/app/build.gradle`의 `versionCode`(올릴 때마다 +1)와 `versionName`.

- 화면 캡처 막기(FLAG_SECURE)는 release(스토어) 빌드에서만 켜집니다. ▶로 설치한 개발용 빌드는 플레이 스토어 스크린샷을 찍을 수 있습니다.
- 마이크 권한 창 문구는 안드로이드가 정하는 고정 문구라 바꿀 수 없습니다. 앱이 권한 창 전에 보여 주는 안내로 이유를 설명합니다.
- 알림 아이콘: `ic_stat_vocalfit` (흰색 V 파형, `python3 scripts/make-icons.py --notif`로 다시 만듦).
- 서버는 안드로이드 출처 `https://localhost`를 이미 허용합니다(`api/_store.js`의 `APP_ORIGINS`). 녹음은 기기에 따라 m4a 또는 webm으로 올라가고, 서버는 audio/*·video/*를 받습니다.

## 웹과 앱이 같은 코드 (2026-12-24)

- 홈페이지(`../index.html`)가 앱과 같은 화면이에요. `index.html`이 `app/src/`의 앱 화면 파일(`app.css`, `app.js`, `piano88.js`, `drums.js`)을 바로 불러요.
- 코치 피드백·코노대결·화음 연습은 저장소 맨 위의 `practice.js`, `kono.js`, `harmony.js`(와 스타일) 하나만 있어요. 한 번 고치면 웹과 앱에 같이 들어가요.
- 웹에서는 `app.js`가 기기 기능(진동·매일 알림·캡처 알림)을 건너뛰고, 로그인은 웹의 `account.js`(사이트 전체 로그인·가입·워터마크)를 그대로 써요. 서버 주소는 같은 사이트(상대 주소)예요.
- 앱 빌드(`npm run sync` / `npm run bundled`)는 같은 `index.html`에서 `account.js`와 루틴 편집(`routine-admin.js`)을 빼고, 피드백·코노대결 서버 주소를 `https://www.vocalfitpro.com`으로 바꿔 넣어요. 발음 목록(`app/pron.js`)은 빌드할 때 `routine-admin.js`에서 잘라 만들어요.
- 앱에서 로그인해야 코치 피드백·코노대결이 열립니다. 결제·이용권·가격 안내는 웹과 앱 모두 보이지 않습니다 (`vf-app` 표시).
- 서버는 앱 출처(`capacitor://localhost`, `https://localhost`)를 허용해요 (`api/_store.js`의 `appCors`). 코노대결 영상 올리기는 Cloudflare R2 버킷 CORS에 앱 출처가 있어야 해요.

## 확인한 것과 직접 확인해야 하는 것

- 확인함: 빌드, 자동 점검(`npm run check`, 탭 이동 · 88건반 표시 · 저장 · 마이크를 미리 요청하지 않는지 등 44개 항목), iOS·Android 프로젝트 생성
- 폰에서 직접 확인해야 함: 실제 마이크 음정 인식, 소리 크기와 무음 스위치, 화면 위아래 여백(노치·홈 바), 가로 화면, 뒤로 가기 버튼(안드로이드)

## 스토어에 올리기 전에 정할 것

- 앱 ID: 지금은 `com.vocalfitstudio.pro` (한 번 올리면 못 바꿉니다)
- 아이콘: 지금은 임시 아이콘. 1024×1024 PNG를 `resources/icon.png`에 넣고 `npm run icons` 대신 디자이너 파일로 교체
- 개인정보처리방침 페이지 주소(홈페이지에 필요)
