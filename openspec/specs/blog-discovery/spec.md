# Blog Discovery Specification

## Purpose
설정한 내 블로그의 최근 공개 글, 실제 카테고리와 키워드 검색을 제공한다. 공개 목록을 로컬 저장 글과 구분하고, 페이지 오류나 변경된 네이버 마크업을 빈 결과로 오인하지 않도록 한다.

## Requirements

### Requirement: BLOG-001 최근 공개 글과 조회 한도
시스템은 내 글 탭 진입·블로그 변경·카테고리 선택·새로고침에 따라 공개 글을 조회하고, 최초 진입과 더 보기마다 최대 10페이지를 조회해 중복을 제거한 최근 공개 글을 추가 10개씩 네이버 순서대로 표시해야 한다(SHALL). 실제 마지막 묶음은 남은 개수만 표시하고 한 응답의 나머지 글을 보존해야 한다(MUST). 주기적 수집과 결과 자동 영구 저장을 하지 않아야 한다(MUST).

#### Scenario: 한 페이지에 한 글인 블로그
- **WHEN** 네이버가 페이지당 한 글과 공개 글 수·페이지 크기 근거를 반환한다
- **THEN** 스크립트를 실행하지 않고 다음 페이지 존재를 판정하며 10개 또는 실제 마지막 페이지에서 중단한다

#### Scenario: 오류와 오래된 응답
- **WHEN** 요청한 다음 페이지 대신 첫 페이지가 반환되거나 블로그·탭·분류 전환 뒤 이전 응답이 도착한다
- **THEN** 잘못된 결과를 섞지 않고 이전 백그라운드 갱신 안내 또는 해당 요청의 오류를 표시한다

#### Scenario: 추가 조회와 재시도
- **WHEN** 사용자가 최근 글 더 보기를 누르고 조회가 실패한다
- **THEN** 기존 목록과 커서를 유지하며 같은 묶음을 재시도하고 블로그·분류 전환 후 오래된 응답을 무시한다

### Requirement: BLOG-002 실제 카테고리별 목록
시스템은 열린 네이버 블로그 탭을 통해 설정한 블로그의 실제 카테고리 이름·순서·하위 분류를 읽고 선택한 분류의 최근 글을 조회해야 한다(SHALL).

#### Scenario: 분류 선택과 앨범형 목록
- **WHEN** 사용자가 하위 분류를 선택하고 네이버가 글 본문형 또는 기본 앨범형 목록을 반환한다
- **THEN** 동일 블로그·카테고리·페이지를 검증한 뒤 해당 목록만 표시하고 본문 속 관련 링크나 다른 블로그를 포함하지 않는다

### Requirement: BLOG-003 전체 카테고리 최신순 검색과 카드
시스템은 키워드 검색을 전체 카테고리의 최근 작성일순으로 요청하고, 공개 검색과 저장한 글 검색을 구분하며, 사용자가 선택한 글을 커서 위치에 링크 카드로 삽입할 수 있어야 한다(SHALL).

#### Scenario: 분류 선택 후 검색과 최근 글 복귀
- **WHEN** 분류가 선택된 상태에서 키워드 검색 후 '최근 글 보기'를 누른다
- **THEN** 검색은 전체 카테고리를 대상으로 하고 복귀 시 검색어를 비워 최근 목록을 표시한다

#### Scenario: 연속 카드 삽입
- **WHEN** 사용자가 카드 삽입 후 본문을 다시 클릭하지 않고 다른 카드를 삽입한다
- **THEN** 앞선 카드 뒤에 이어 넣고 기존 원문·순서·서식을 보존하며 마지막 카드만 되돌릴 수 있다

### Requirement: BLOG-004 공개 응답의 데이터 전용 해석
시스템은 설정한 내 블로그와 검증한 네이버 목적지로 조회를 제한하고, 최근 글·검색·카테고리 요청에는 인증 정보를 첨부하지 않으며 12초·2MiB 한도와 리디렉션 거부를 적용해야 한다(MUST). 원격 위젯과 HTML은 실행하지 않아야 한다(MUST).

#### Scenario: 실행 가능한 위젯 또는 외부 주소
- **WHEN** 위젯이 실행 토큰을 포함하거나 응답 URL이 다른 블로그·호스트·카테고리를 가리킨다
- **THEN** 응답을 거절하고 원격 코드를 실행하거나 편집 변경을 보내지 않는다

### Requirement: BLOG-005 등록 블로그 전환
시스템은 설정에 등록한 최대 5개 블로그 중 하나를 설정 또는 내 글 탭에서 선택할 수 있어야 하며(SHALL), 검색·최근 글·카테고리·저장한 글을 선택한 블로그에 한정해야 한다(MUST). 전환 시 이전 검색어·카테고리·응답을 새 블로그의 결과에 섞지 않아야 한다(MUST).

#### Scenario: 내 글 탭에서 다른 블로그 선택
- **WHEN** 이전 블로그 조회가 진행 중일 때 다른 등록 블로그를 선택한다
- **THEN** 새 블로그의 최근 글과 카테고리를 조회하고 저장 자료를 blogId로 구분하며 이전 응답을 표시하지 않는다

#### Scenario: 등록된 다른 블로그로 조회 요청
- **WHEN** 선택하지 않은 주소 또는 미등록 주소로 공개 조회를 요청한다
- **THEN** 네트워크 조회 전에 거절한다

### Requirement: BLOG-006 공개 글 카드 저장
시스템은 최근 글과 검색 결과의 각 카드에서 사용자가 선택한 글 자료를 로컬 저장한 글에 추가할 수 있어야 한다(SHALL). 같은 정규 URL의 중복을 방지하고 기존 메타데이터를 보존하며 영속화 성공 전에는 저장 완료를 표시하지 않아야 한다(MUST).

#### Scenario: 저장 완료와 실패
- **WHEN** 사용자가 카드의 저장 버튼을 누른다
- **THEN** 저장 중 중복 클릭을 막고 성공 후 저장됨으로 표시하며 저장한 글에서 검색할 수 있다. 실패 시 오류와 재시도를 제공한다

### Requirement: BLOG-007 작성 중인 카테고리 자동 선택
시스템은 같은 블로그의 작성 중인 카테고리를 확인하면 최근 글 필터에 자동 선택해야 한다(SHALL). 직접 필터를 바꾸면 수동 선택을 유지하고 사용자가 따라가기를 다시 켤 수 있어야 한다(SHALL). 블로그가 다르거나 분류를 확인하지 못하면 전체 카테고리를 사용하고 원고·발행 설정을 변경하지 않아야 한다(MUST).

#### Scenario: 분류 변경과 수동 선택
- **WHEN** 따라가기가 켜진 상태에서 현재 글의 분류가 바뀌거나 사용자가 내 글 분류를 직접 선택한다
- **THEN** 자동 모드에서는 같은 분류의 최근 글을 조회하고 직접 선택 후에는 자동 변경하지 않으며 키워드 검색을 중간에 취소하지 않는다

#### Scenario: 알 수 없는 분류와 다른 블로그
- **WHEN** 편집기 분류를 읽지 못하거나 다른 블로그를 선택한다
- **THEN** 전체 카테고리를 사용하고 다른 블로그의 분류 번호를 재사용하지 않는다

#### Scenario: 발행 설정 닫기
- **WHEN** 현재 카테고리를 확인한 뒤 네이버 발행 설정을 닫아 선택 컨트롤이 사라진다
- **THEN** 같은 편집 캔버스·작성 URL에서는 마지막 확인 분류를 유지하고 새 캔버스·URL에서는 재사용하지 않는다

#### Scenario: 네이버 임시저장 원고 복원
- **WHEN** 네이버 임시저장 목록에서 원고를 불러오고 네이버가 현재 원고의 분류를 반환한다
- **THEN** 발행 버튼을 누르거나 발행 설정을 열지 않고 내 글 분류를 현재 원고에 맞추며 이전 원고의 지연 응답과 기본 분류를 섞지 않는다


### Requirement: BLOG-008 글쓰기 화면의 등록 블로그 따라가기
시스템은 활성 탭에서 연결된 PC 네이버 글쓰기 화면의 블로그가 등록 목록에 있으면 해당 블로그를 내 글에 선택해야 한다(SHALL). 자동 선택은 기존 저장과 조회 제한을 적용해야 하며(MUST), 같은 편집기에 머무는 동안 수동으로 바꾼 선택을 반복 갱신으로 덮어쓰지 않아야 한다(MUST).

#### Scenario: 등록한 본블로그와 부블로그를 오갈 때
- **WHEN** 본블로그의 글쓰기에서 등록한 부블로그의 글쓰기로 이동하거나 본블로그로 돌아온다
- **THEN** 글쓰기 화면과 같은 블로그를 선택하고 저장된 선택을 기준으로 최근 글과 카테고리를 불러온다. 늦게 도착한 이전 블로그의 응답은 표시하지 않는다

#### Scenario: 글쓰기 연결을 확인할 수 없는 화면
- **WHEN** 미등록 블로그의 글쓰기를 열거나 공개 글 또는 편집기가 준비되지 않은 화면으로 이동한다
- **THEN** 이전 선택을 유지하며 자동 등록하지 않는다

#### Scenario: 같은 편집기에서 직접 다른 블로그 선택
- **WHEN** 사용자가 내 글에서 다른 등록 블로그를 고르고 현재 편집기를 계속 사용한다
- **THEN** 다음 글쓰기 편집기로 이동할 때까지 직접 고른 블로그를 유지한다

## Evidence
- 구현: `src/core/blog-recent.ts`, `src/core/blog-categories.ts`, `src/core/blog-search.ts`, `src/platform/blog-search-fetch.ts`, `src/platform/bridge.ts`, `src/background.ts`, `src/content.ts`, `src/ui/OwnPostsPanel.tsx`.
- 자동 검사: `tests/blog-recent.test.ts`, `tests/blog-categories.test.ts`, `tests/blog-search-fetch.test.ts`, `tests/blog-search-routing.test.ts`, `tests/blog-search.test.ts`, `tests/category-content.test.ts`, `tests/own-posts-panel.test.tsx`, `tests/link-card.test.ts`.

- 다중 블로그: `src/core/blog-profiles.ts`, `src/ui/BlogSwitcher.tsx`, `src/ui/BlogSettings.tsx`, `tests/blog-profiles.test.ts`, `tests/blog-profile-ui.test.tsx`, `tests/blog-search-routing.test.ts`. 로컬 검증 기록: `docs/기능-다중블로그-20261114.md`.

- 내 글 저장·추가 조회·작성 분류: `src/editor/category.ts`, `tests/editor-category.test.ts`, `tests/own-posts-panel.test.tsx`, `tests/blog-recent.test.ts`, `tests/blog-profile-ui.test.tsx`.

- 임시저장 분류: `src/core/native-category.ts`, `src/platform/native-category-observer.ts`, `src/category-observer.ts`, `tests/native-category-observer.test.ts`.

- 글쓰기 블로그 자동 전환: `src/ui/App.tsx`, `src/core/native-category.ts`, `tests/follow-writing-blog.test.tsx`.
