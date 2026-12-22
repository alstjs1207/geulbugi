# Privacy and Storage Specification

## Purpose
블로그 편집과 공개 글 조회에 필요한 최소 권한과 로컬 저장 범위를 유지한다. 사용자가 원고와 백업의 처리 위치를 이해하고 기존 설정과 저장 자료를 업데이트 이후에도 사용할 수 있도록 한다.

## Requirements

### Requirement: DATA-001 최소 권한과 원고 처리
확장은 Manifest V3와 Chrome 116 이상을 지원하고 storage·sidePanel·nativeMessaging 및 blog.naver.com·m.blog.naver.com의 HTTPS 호스트 권한만 기본으로 요청해야 한다(MUST). 사진 참조에 필요한 pstatic.net HTTPS 권한은 사용자가 AI 생성을 실행할 때 선택 권한으로 요청해야 한다(MUST). 운영자 서버·광고·분석 서비스로 원고를 전송하지 않아야 한다(MUST). AI 작업은 사용자가 명시적으로 실행할 때만 선택한 입력·문체·사진을 로컬 연결 프로그램을 통해 선택한 Codex 또는 Claude Code로 전달해야 한다(MUST).

#### Scenario: 설치 패키지 검사
- **WHEN** 설치 패키지를 준비한다
- **THEN** 권한·실행 리소스·개인정보처리방침·저작권 고지와 개발용 파일 혼입을 검사한다

#### Scenario: AI 실행과 일반 편집
- **WHEN** 일반 편집 기능을 쓰거나 사용자가 AI 작업을 실행한다
- **THEN** 일반 편집은 기기에서 처리하고 AI 실행에 필요한 자료만 전송하며 쿠키·네이버 비밀번호·인증 토큰을 전송 자료에 포함하지 않는다

#### Scenario: AI 공개 정보 검색
- **WHEN** 사용자가 본문 생성을 실행하고 AI가 공개 자료를 검색·조회한다
- **THEN** 선택한 제공자의 검색·조회 도구를 사용하며 검색어·요청 주소가 검색 서비스와 조회 사이트에 전달될 수 있음을 공개하고 개인정보·원고 전체를 검색어로 사용하지 않도록 지시한다

### Requirement: DATA-002 설정과 백업의 범위 및 호환성
시스템은 설정·프리셋·등록한 공개 글을 로컬에 보존하고, 백업에는 사용자 선택에 따른 설정·프리셋·등록 글만 포함해야 한다(SHALL). AI 설정에는 AI 선택·인터뷰 답변·프롬프트·블로그별 문체를 포함하고 본문 전체·입력 초안·사진·쿠키·비밀번호·로그인 세션은 백업에서 제외해야 한다(MUST).

#### Scenario: 업데이트와 백업 가져오기
- **WHEN** 기존 자료를 읽거나 백업을 가져온다
- **THEN** 기존 schemaVersion 1과 백업 version 1 호환성을 유지하고 지원하지 않는 값·손상된 JSON·범위 밖 자료를 거절한다

#### Scenario: AI 설정 백업
- **WHEN** AI 설정을 포함해 백업하고 복원한다
- **THEN** AI 선택·사용자 프롬프트·답변·문체만 복원하며 토큰·원문·임시 입력은 포함하지 않는다

### Requirement: DATA-003 로컬 참조와 외부 기능 공개
시스템은 링크 카드 주소 참조를 최근 최대 1,000개로 제한하고, 네이버 조회·링크 카드·사진 업로드에 필요한 통신과 로컬 자료 삭제 방법을 개인정보처리방침에 공개해야 한다(SHALL).

#### Scenario: 스토어 자료 갱신
- **WHEN** 데이터 처리 설명을 수정한다
- **THEN** 구현·요청 권한·개인정보 입력안·패키지 및 공개 처리방침의 일치 여부를 확인하고 로컬 처리라고 해서 아무 데이터도 처리하지 않는 것으로 표시하지 않는다

### Requirement: DATA-004 지연 저장 중 설정 조작 보존
시스템은 체크박스와 줄바꿈 설정의 조작을 즉시 표시하고 조작 순서를 보존해야 하며(SHALL), 저장 실패를 성공으로 표시하거나 오래된 저장 응답으로 더 최근 조작을 되돌리지 않아야 한다(MUST). 기존 저장/백업 형식은 유지해야 한다(MUST).

#### Scenario: 저장 전에 같은 체크박스 두 번 조작
- **WHEN** 저장 응답이 지연되는 동안 사용자가 같은 체크박스를 해제한 뒤 다시 체크한다
- **THEN** 각 조작이 즉시 표시되고 최종 저장 값은 다시 체크한 값이다

#### Scenario: 저장 실패
- **WHEN** 설정 저장이 실패하고 이후 성공한 조작이 없다
- **THEN** 실패를 안내하고 실제 저장 상태와 화면을 다시 일치시킨다

### Requirement: DATA-005 최대 5개 블로그와 기존 자료 보존
시스템은 정규화한 블로그 주소를 최대 5개와 선택한 주소를 로컬에 저장해야 하며(SHALL), 기존 단일 blogUrl 자료와 schemaVersion 1·백업 version 1을 계속 지원해야 한다(MUST). 등록 삭제와 전환은 글 자료 및 공통 설정을 삭제하지 않아야 한다(MUST).

#### Scenario: 기존 단일 블로그 사용자
- **WHEN** blogUrls 목록이 없는 기존 저장 자료를 읽고 블로그를 추가한다
- **THEN** 원래 blogUrl을 첫 등록으로 유지하고 원래 글·설정·프리셋을 보존한다

#### Scenario: 등록 상한과 동시 저장
- **WHEN** 개별 또는 여러 패널의 동시 등록 결과가 5개를 초과한다
- **THEN** 기존 주소를 덮어쓰지 않고 초과 요청을 거절한다

#### Scenario: 등록 삭제와 백업 복원
- **WHEN** 등록을 삭제하거나 설정을 포함한 전체 백업을 복원한다
- **THEN** 삭제한 블로그의 저장 글도 보존하고 전체 복원은 등록 목록·선택·보관 글을 복원한다. 글만 가져오기는 현재 등록한 블로그로 제한한다

### Requirement: DATA-006 블로그 아이디 간편 등록
시스템은 등록 폼에 공통 주소 `https://blog.naver.com/`을 표시하고 블로그 아이디만 입력해 등록할 수 있어야 한다(SHALL). 기존 HTTPS 네이버 PC·모바일 주소 붙여넣기를 지원하고, 검증한 정규 주소를 저장해야 한다(MUST). 저장 자료·백업 검증은 기존 URL 형식을 유지해야 한다(MUST).

#### Scenario: 아이디와 전체 주소로 같은 블로그 등록
- **WHEN** 앞뒤 공백·대문자가 포함된 아이디 또는 같은 블로그의 전체 주소를 등록한다
- **THEN** 소문자 PC HTTPS 주소 하나로 저장하고 중복 추가 없이 선택한다

#### Scenario: 유효하지 않은 입력
- **WHEN** 빈 입력·잘못된 아이디·외부 호스트·인증 정보 포함 주소를 등록한다
- **THEN** 저장을 거절하고 기존 설정을 보존하며 입력을 수정할 수 있도록 남긴다

### Requirement: DATA-007 현재 편집 분류의 최소 메타데이터 연결
시스템은 현재 네이버 작성 프레임의 기존 초기 설정·임시저장 복원 응답에서 블로그·원고 식별자·카테고리만 로컬 메모리로 연결해야 한다(SHALL). 본문·제목·토큰·쿠키를 연결 메타데이터나 저장 자료에 포함하지 않고 네이버 요청을 추가하거나 수정하지 않아야 한다(MUST). 연결 값은 검증한 데이터로만 사용해야 한다(MUST).

#### Scenario: 기존 원고 응답과 범위 밖 메타데이터
- **WHEN** 네이버 복원 응답 또는 페이지 연결 메타데이터가 도착한다
- **THEN** 현재 블로그·원고·최신 요청에 해당하는 최소 필드만 반영하고 다른 호스트·블로그·이전 응답·범위 밖 필드를 거절하며 편집·저장·발행 요청을 보내지 않는다

## Evidence
- 구현: `public/manifest.json`, `public/privacy.html`, `src/platform/storage.ts`, `src/platform/link-card-cache.ts`, `src/core/backup.ts`, `src/core/merge-database.ts`.
- 등록 자료: `store/privacy-fields-ko.txt`, `store/site/privacy.html`, `website/privacy/index.html`.
- 자동 검사: `tests/backup-demo.test.ts`, `tests/postconditions-storage.test.ts`, `tests/link-card-cache.test.ts`, `tests/release-audit-backup.test.ts`, `scripts/verify-package.mjs`, `scripts/verify-store.mjs`.

- 2026-11-10 로컬 수정본 검증: `tests/fast-editing-state.test.tsx`, `tests/fast-format-input.test.ts`, `tests/fast-settings-save.test.tsx`, `tests/selection-performance.test.ts`, `tests/panel-refresh-performance.test.tsx`. 공개 스토어 반영과 구분한다.

- 다중 블로그: `src/core/blog-profiles.ts`, `src/ui/BlogSwitcher.tsx`, `src/ui/BlogSettings.tsx`, `tests/blog-profiles.test.ts`, `tests/blog-profile-ui.test.tsx`, `tests/blog-search-routing.test.ts`. 로컬 검증 기록: `docs/기능-다중블로그-20261114.md`.

- 2026-11-23 5개 등록·아이디 입력: `tests/blog-profiles.test.ts`, `tests/blog-settings.test.tsx`, `tests/blog-profile-ui.test.tsx`, `docs/기능-블로그5개-아이디등록-20261123.md`.

- 네이버 초기·임시저장 분류 연결: `src/core/native-category.ts`, `src/platform/native-category-observer.ts`, `tests/native-category-observer.test.ts`.

- AI 로컬 1.4.0: `src/core/ai-writing.ts`, `src/platform/ai-inputs.ts`, `src/platform/ai-background.ts`, `native/host.mjs`, `scripts/install-ai-host.mjs`, `tests/ai-writing.test.ts`, `tests/native-host.test.mjs`, `docs/AI-글쓰기-설치.md`. 새 정책의 공개 배포·실계정 검수는 별도이며 스토어 제출하지 않았다.
