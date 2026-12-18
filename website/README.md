# 글부기 출시 사이트

승인된 아이보리·그린 시안을 구현한 반응형 정적 사이트입니다. Node.js 22 이상을 사용하며 외부 패키지를 설치할 필요가 없습니다.

## 1.3.0 안내 반영 (2026-12-15)

홈 업데이트 섹션·단축키 소개·FAQ와 사용 가이드를 현재 메뉴에 맞췄습니다. 줄바꿈 슬롯 연결/즉시 적용, 실제 키 표시·설정 복귀 갱신, 서식 카드 키 배지, 기본 20자와 선택 범위 사용법을 설명합니다. 내 글 가이드도 5개 등록·10개씩 더 보기·자동 분류·저장 버튼에 맞췄습니다. 스토어 업로드 보고를 공개 승인 완료로 표현하지 않습니다.

예전 단축키 설정 이미지는 최신 메뉴 안내와 달라 해당 위치에서 제거하고 텍스트 설명으로 대체했습니다. 나머지 기존 로컬 캡처는 이전 버전 화면을 포함함을 표시합니다. 캡처 파일의 원본과 해시는 유지합니다.

`npm run check`는 4개 페이지·116개 로컬 참조를 통과했고, 공식 도메인으로 build를 확인했습니다. 로컬 브라우저에서 업데이트 섹션·가이드 연결·375px 홈/가이드 가로 넘침 없음·콘솔 오류 없음을 확인했습니다. 예전 `docs/verification.json`의 10월 검수와 구분합니다.

## 실행과 확인

저장소 루트에서는 `npm --prefix website run dev`로 실행합니다. 아래 명령은 `website/` 안에서 실행하는 기준입니다.

```sh
npm run dev
npm run check
npm run build
npm run preview
```

개발·빌드 미리보기 기본 주소는 `http://127.0.0.1:5187/`입니다. 두 서버를 동시에 실행하려면 한쪽에 `PORT`를 다르게 지정하세요.

## 구성

- `/`: AI 글쓰기를 소개하는 랜딩 페이지. 첫 화면에 글부기 캐릭터와 사용 가이드를 배치한다. 이어지는 AI 기능 소개에서 2.0.0 예시 입력 캡처를 보여 준다. 기능별 미리보기는 AI 글쓰기부터 시작하며 기존 편집 기능 5개 탭도 둘러볼 수 있다.
- 애니메이션: 첫 화면 순차 등장, 한 번만 재생하는 스크롤 등장, 짧은 거북이 인사, 기능 탭 이미지 전환, FAQ 답변 등장. 기기의 ‘동작 줄이기’를 실시간으로 반영하며 JS가 없어도 본문은 표시됩니다.
- `/guide/`: 설치 안내, 서식·인용구, 최대 8개 단축키 슬롯과 Chrome 키 조합 지정 방법, 기능별 안내.
- `/privacy/`: 기존 프로그램에 포함된 개인정보처리방침의 본문을 유지한 페이지.
- `site.config.js`: 공개 Chrome 웹 스토어 설치 URL 설정.
- `docs/captures.json`: 제품 캡처의 출처·원본 해시·크기 기록.
- `docs/verification.json`: 실제 브라우저 검수 결과.

비공개 저장소 https://github.com/alstjs1207/geulbugi 에서 확장 프로그램과 사이트를 함께 관리합니다. 로컬 경로는 `/Users/msyu/study/geulbugi`, 사이트 경로는 `/Users/msyu/study/geulbugi/website`입니다. 기존 사이트 커밋 이력은 유지하며 별도의 clone이나 worktree는 만들지 않았습니다.

## Vercel 배포

GitHub 저장소 `alstjs1207/geulbugi`를 연결하고 Vercel 프로젝트의 **Root Directory를 `website`**로 선택합니다. Framework Preset은 **Other**입니다. 사이트의 `dist/`만 배포하며 확장 프로그램 소스·개인 설정 백업은 배포 산출물에 포함하지 않습니다.

`vercel.json`에 다음 설정이 포함돼 있습니다.

- Build Command: `npm run build`
- Output Directory: `dist`
- HTTPS 사이트용 보안 헤더, clean URL, trailing slash.

Vercel에서는 시스템 환경 변수 `VERCEL_PROJECT_PRODUCTION_URL`을 사용해 실제 프로덕션 도메인을 canonical, 절대 Open Graph 이미지 URL, sitemap과 robots.txt에 자동 반영합니다. 다른 호스팅이나 도메인을 명시하려면 `SITE_URL`에 `https://도메인` 형식으로 입력하세요. 로컬에서 두 값이 없으면 임의의 도메인을 넣지 않습니다.

공식 참고: [Vercel 프로젝트 설정](https://vercel.com/docs/project-configuration), [빌드 설정](https://vercel.com/docs/builds/configure-a-build), [시스템 환경 변수](https://vercel.com/docs/environment-variables/system-environment-variables#vercel_project_production_url).

## 스토어 출시 상태

2026-10-26 공개 스토어에서 글부기 1.0.0이 설치 가능한 상태를 확인하고, `site.config.js`와 HTML의 설치 버튼을 실제 스토어 주소로 연결했습니다. JavaScript가 실행되지 않아도 설치 링크가 작동합니다. 출시 준비 문구를 제거하고 사이트의 검색·공유 제목을 **글부기 - 네이버 블로그 편집 도우미**로 맞췄습니다.

공개 스토어: https://chromewebstore.google.com/detail/gmcaompgkpccmnpcbngeoabbfkgcoabg

스토어의 제목 변경 업데이트 1.0.1은 2026-10-26 현재 검토 대기 중이며 승인 후 자동 게시됩니다. 사이트는 같은 스토어 항목으로 연결하므로 업데이트 후에도 링크가 유지됩니다.

## 이미지와 데이터 처리

편집 기능 이미지는 **v0.1.29를 실행해 찍은 로컬 예시 문서 캡처**입니다. 홈의 AI 쓰기 화면은 **2.0.0 빌드를 Chromium에서 열고 예시 입력을 넣어 캡처**했습니다. 실제 네이버 원고나 AI 계정 자료를 사용하지 않았습니다. 캡처 경로와 해시는 `docs/captures.json`에서 확인할 수 있습니다.

거북이 이미지는 승인된 기존 원본과 제품 아이콘을 사용합니다. 페이지는 외부 분석·광고·쿠키 도구나 원격 폰트 요청 없이 작동합니다. 문의 링크는 메일 앱을 열며, 사이트에서 문의 내용을 수집하지 않습니다. Vercel 등 호스팅 제공자의 접속 로그 처리는 해당 제공자의 정책에 따릅니다.
