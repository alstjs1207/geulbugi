# Design

## Context
1.2.4는 발행 설정의 categoryItemText와 URL만 읽는다. 실제 네이버 GET `RabbitTempPostRead.naver` 응답에는 `result.tempPostFormView.postFormMeta.categoryId`와 `logNo`가 있고, 초기 `PostWriteFormManagerOptions.naver`에는 `result.formView.postFormMeta.categoryId` 또는 `categoryListFormView.defaultCategoryId`가 있다. 현재 요청은 XMLHttpRequest를 사용한다.

## Goals / Non-Goals
- 사용자가 네이버 임시저장 목록에서 원고를 불러오면 발행 설정을 열지 않아도 분류를 반영한다.
- 분류만 연결하고 원고 본문·제목·토큰·쿠키를 메타데이터 통신·백업·저장에 포함하지 않는다. 네이버 요청을 추가·재실행하거나 저장/발행 설정을 열지 않는다.

## Decisions
- 동일 네이버 작성 프레임의 MAIN world document_start 스크립트가 기존 초기 설정·임시저장 복원 GET의 완료만 관찰한다. 허용한 두 경로·현재 블로그·원고 번호를 검사한다. 자동저장 확인·목록 조회·저장·발행 요청은 관찰 대상으로 삼지 않는다.
- MAIN과 isolated content는 문서 head의 전용 meta에 단계·요청 번호·현재 원고 식별자·카테고리만 연결한다. 늦게 시작한 content도 현재 상태를 읽는다. 메타데이터는 작성 경로·blogId·필드 길이/형식을 다시 검사하며 데이터로만 취급하고 본문 내 meta는 무시한다.
- 요청 시작에서 이전 분류를 무효화하고 요청 순서로 늦은 이전 원고의 응답을 차단한다. 현재 초기 설정의 기본 분류를 다른 임시저장 원고의 분류로 오인하지 않는다.
- 복원 분류는 캔버스 교체가 끝나도 같은 요청의 원고에 유지한다. 이후 실제 발행 카테고리 컨트롤의 변경은 우선 반영한다. 오래된 기존 컨트롤을 스냅샷에서 재사용해 복원 분류를 덮어쓰지 않는다.
- 스냅샷 문서 식별에 확인된 원고 번호를 추가해 같은 URL·제목의 다른 임시저장 글을 구분한다. 본문 revision과 undo는 메타데이터 갱신만으로 변경하지 않는다.

## Risks / Trade-offs
- 네이버 응답 구조 변경 → 명확한 실패/미확인 처리, 발행 설정을 사용자가 열었을 때의 DOM 판독 유지.
- 네이티브 요청 동작 간섭 → 원래 open/send의 인수·반환·예외를 유지하고 요청 생성·본문 변경을 하지 않는다.
- 페이지 메타데이터 위조 → 최소 데이터 검증과 현재 블로그 한정. 연결 값을 편집 요청·HTML·코드·원격 URL로 해석하지 않는다.
- 발행 설정 DOM 잔존·복원 중 캔버스 교체 → 요청 세대와 분류 컨트롤 변경을 각각 추적하고 회귀 검증한다.

## Migration Plan
추가 권한 없이 로컬 content script를 하나 포함한다. 기존 1.2.4 ZIP은 보존하고 수정 dist와 별도 수정 ZIP을 제공한다. 설치 갱신 뒤 네이버 탭 새로고침이 필요하다. 스토어 업로드와 버전 상향은 별도 사용자 요청 범위로 유지한다.
