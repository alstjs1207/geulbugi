# 글부기 OpenSpec

기준일 2026-12-18. 원본 `/Users/msyu/study/geulbugi`, 브랜치 `main`.
2026-11-23 로컬 코드는 최대 5개 등록·아이디 입력을 지원한다. [변경·검증 기록](../docs/기능-블로그5개-아이디등록-20261123.md). 개발자 모드 확인용 **1.2.3**을 별도 ZIP과 `dist`로 준비한다. [준비 기록](../docs/릴리스-1.2.3-20261123.md). 기존 ZIP·스토어 자료는 보존한다.

2026-12-15에는 사용자 로컬 확인을 마친 줄바꿈·단축키 개선을 **1.3.0** ZIP으로 준비했다. [1.3.0 준비 기록](../docs/릴리스-1.3.0-20261215.md). 사용자 요청으로 방금 만든 1.2.5 ZIP만 제거하고 대체하며, 다른 버전의 기존 ZIP과 스토어 자료는 보존한다. 스토어 업로드·제출·게시와 구분한다. 기존 로컬 스토어 준비 자료는 **1.2.2**다. 사용자가 2026-11-15 공개 버전을 **1.2.1**로 확인했으며, 실제 스토어 CRX와의 독립 비교는 하지 않았다. 기존 로컬 1.2.1 ZIP에는 다중 블로그 기능이 없음을 확인했다. 1.2.2 업로드·심사 제출·공개 게시는 실행하지 않았다. [1.2.2 준비 기록](../docs/릴리스-1.2.2-20261115.md).

2026-11-28 로컬 구현에는 최근 글 10개씩 더 보기·카드 저장·작성 중인 카테고리 자동 선택이 추가됐다. 사용자 후속 요청으로 이 변경을 포함한 **1.2.4** ZIP과 `dist`를 준비했다. 기존 11월 23일 1.2.3 ZIP과 스토어 자료는 보존하며 외부 업로드는 실행하지 않는다. [1.2.4 준비 기록](../docs/릴리스-1.2.4-20261128.md). [변경·검증 기록](../docs/기능-내글-저장-더보기-자동분류-20261128.md).

현재 로컬 `dist`는 사용자 개발자 모드 검수용 **2.0.1**이다. 기존 AI 글쓰기 설치 ZIP은 **2.0.0**이다. [2.0.0 ZIP·사이트 배포 기록](../docs/릴리스-2.0.0-20261218.md) · [AI 명세](specs/ai-writing/spec.md) · [설치와 실제 검수 범위](../docs/AI-글쓰기-설치.md). 실계정 텍스트 생성·공개 검색 검수는 네이버 원고 삽입·사진 검수 및 Chrome 웹 스토어 공개와 구분한다.

## 읽는 순서

루트 `AGENTS.md` → 관련 현재 명세 → active change의 tasks → `known-gaps.md` → 필요한 과거 `docs/` 기록 순서로 읽는다.

| 영역 | 현재 명세 | 주요 보존 사항 |
| --- | --- | --- |
| 편집·되돌리기·복구 | [editor-safety](specs/editor-safety/spec.md) | 원문·사진·직접 입력 보존, 커서 이동과 부분 적용 구분 |
| 최근 글·카테고리·검색 | [blog-discovery](specs/blog-discovery/spec.md) | 10개씩 추가·묶음당 10페이지, 카드 저장·작성 분류 연동, 전체 검색 최신순, 데이터 전용 해석 |
| 패널·단축키·연결 | [panel-shortcuts](specs/panel-shortcuts/spec.md) | 8개 슬롯, 원래 입력 탭, 오래된 응답 차단, 창별 결과 |
| 권한·로컬 저장·백업 | [privacy-storage](specs/privacy-storage/spec.md) | 네이버 두 호스트, 원고 기기 처리, 기존 저장 호환 |
| 버전·출시·운영 | [release-operations](specs/release-operations/spec.md) | 로컬 준비와 외부 반영 구분, 게시 확인 후 문구 반영 |

`specs/`는 현재 구현 또는 사용자가 정한 운영 정책이다. 각 문서의 Evidence가 구현·검증 경로를 연결한다. 이 도입은 기존 기능의 소급 명세이며 새로운 기능을 구현했다는 의미가 아니다. 연결된 테스트가 있다고 모든 시나리오가 실제 브라우저에서 검증된 것은 아니다.

## 변경과 후속 작업

- [단축키 디자인·실제 키 표시](changes/show-registered-shortcut-keys/proposal.md): 현재 Chrome 키를 각 슬롯에 표시하고 설정 복귀 시 재조회한다. 1.2.5 유지. [자동·로컬 UI 검사와 실제 연동 미검수 범위](../docs/개선-단축키-키표시-20261215.md).

- [줄바꿈 단축키 즉시 적용](changes/add-direct-linebreak-shortcut/proposal.md): 현재 설정으로 미리보기 없이 실행하며 기존 되돌리기·복구를 유지한다. 버전은 1.2.5이며 [자동/로컬 UI 검사와 실제 OS 미검수 범위](../docs/기능-줄바꿈-단축키-20261215.md)를 구분한다.

- 2026-12-15 후속 요청으로 기존 저장 32자를 20자로 한 번 전환하는 **1.2.5**을 로컬 dist로 준비한다. 현재 설치본 버전과 검증은 [1.2.5 준비 기록](../docs/릴리스-1.2.5-20261215.md)을 따른다.

- [줄바꿈 시작 안내·20자 기본값](changes/improve-linebreak-onboarding/proposal.md): 2026-12-15 로컬 화면 안내와 새 설정 기본값 개선. 기존 저장·백업 값을 유지한다. [검증 기록](../docs/개선-줄바꿈-시작안내-20261215.md).

- [임시저장 카테고리 인식 수정](changes/fix-draft-category-detection/proposal.md): 발행 설정 전에 초기·복원 분류를 읽는 로컬 수정. [검증 기록](../docs/수정-임시저장-카테고리-20261128.md).

- [내 글 저장·더 보기·자동 분류](changes/improve-own-posts-library/proposal.md): 2026-11-28 로컬 구현과 검수. 기존 패키지·스토어 배포와 구분한다.

- [5개 등록·아이디 입력](changes/expand-blog-registration/proposal.md): 2026-11-23 로컬 코드·명세 변경. 배포와 구분한다.

- [최대 3개 블로그 등록·전환](changes/add-multiple-blog-profiles/proposal.md): 설정 목록과 내 글 선택기, 기존 주소·글·백업 보존. [로컬 검증 기록](../docs/기능-다중블로그-20261114.md).

- [프로필 글쓰기 자동 연결](changes/fix-profile-write-connection/proposal.md): `/<blogId>/postwrite` 경로 인식과 등록 후 패널 갱신. [로컬 검증 기록](../docs/수정-프로필-글쓰기-자동연결-20261111.md). 기존 심사 패키지와 구분한다.
- [스토어 문구 반영·게시 진행의 과거 이력](changes/sync-store-materials-after-publication/proposal.md) · [진행 목록](changes/sync-store-materials-after-publication/tasks.md): 2026-11-11 1.2.0 문구 저장·검토 제출 기록이다. 이후 2026-11-15 사용자가 1.2.1 공개를 보고했다. 1.2.0의 별도 공개 확인은 수행하지 않았으며 해당 과거 task를 완료·archive하지 않는다. 로컬 스토어 자료는 1.2.2이며 현재 개발자 모드 패키지 준비는 1.2.4 기록을 따른다.
- [확인 공백과 유지보수](known-gaps.md): 실제 환경 검증, 개발 도구 보안 업데이트, 배지 운영 기준을 관리한다. 검토만 한 항목을 구현 완료로 취급하지 않는다.
- [개발 의존성 보안 업데이트 완료](../docs/보안-개발의존성-20261111.md): 2026-11-11 audit 0건·739개 테스트·기존 1.2.0 빌드 내용 동일 확인.
- [이번 도입 근거](baseline-audit.md): Git 기준, 포함한 변경과 실행한 검사·한계.

## 일상 작업

OpenSpec **1.15.0**을 devDependency로 고정했다. `npm ci` 후 이 저장소의 CLI를 사용하며 다른 프로젝트나 전역 설치에 의존하지 않는다.

```sh
npm run spec -- list --specs
npm run spec -- show blog-discovery --type spec
npm run spec -- list
npm run spec -- new change describe-the-change
npm run spec -- status --change describe-the-change
npm run spec -- instructions proposal --change describe-the-change
npm run spec:check
```

Codex용 `.agents/skills/openspec-*`에는 explore/propose/apply/update/sync/archive 절차가 있다. 사용자 요청에 이미 구현·검증·커밋이 포함되면 그 범위를 다시 승인받지 않는다. change는 proposal → specs/design → tasks로 관리하고 `#### Scenario:`의 WHEN/THEN과 SHALL/MUST를 사용한다.

순수 문서·운영 작업처럼 기존 계약이 바뀌지 않는 change는 `.openspec.yaml`에 `skip_specs: true`를 명시하고 불필요한 delta를 만들지 않는다. 실제 동작 변경은 ADDED/MODIFIED/REMOVED delta로 현재 명세와 연결한다. 완료한 change만 archive하며 실제 게시·대시보드 저장을 수행하지 않았다면 해당 task를 열어 둔다.

```sh
npm run check
npm test
npm run build
npm run verify
npm run store:verify
npm run spec:check
```

`store:verify`는 공개 처리방침에 익명 HTTPS 요청을 보낸다. 전체 로컬 검증과 실제 네이버 편집·OS 단축키·스토어 운영 확인은 별도다. 기존 설치 ZIP을 재생성하면 해시·자료 링크도 함께 갱신한다.

형식 근거: [OpenSpec 1.15.0](https://github.com/Fission-AI/OpenSpec/blob/v1.15.0/docs/getting-started.md). CLI 검증은 문서 형식을 확인하며 코드의 정책 일치나 원격 게시 성공을 보증하지 않는다.
