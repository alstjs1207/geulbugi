# Panel and Shortcuts Specification

## Purpose
사이드 패널의 연결 상태와 사용자가 지정한 서식 단축키를 일관되게 제공한다. 비동기 조회 또는 창 전환 때문에 완료된 편집 결과가 오래된 상태로 교체되거나 다른 글에 변경이 적용되는 것을 방지한다.

## Requirements

### Requirement: PANEL-001 단축키 슬롯과 실행 대상
시스템은 최대 8개 슬롯의 저장된 프리셋 또는 줄바꿈 연결을 매 실행 시 읽고, 사용자가 Chrome에서 지정한 단축키를 입력한 원래 탭에만 변경을 전달해야 한다(SHALL).

#### Scenario: 저장 조회 중 활성 창 전환
- **WHEN** 단축키 입력 뒤 설정을 읽는 동안 다른 탭이나 창이 활성화된다
- **THEN** 원래 입력 탭을 유지하며 해당 탭이 편집 가능한 네이버 블로그가 아니면 다른 편집기로 우회하지 않는다

### Requirement: PANEL-002 최신 연결 상태 보존
시스템은 최신 연결 조회·편집 완료 결과보다 먼저 시작된 스냅샷 응답으로 패널 상태를 덮어쓰지 않고, 창 정보가 있는 단축키 결과는 해당 창의 패널에만 반영해야 한다(SHALL).

#### Scenario: 단축키 성공 뒤 오래된 연결 실패
- **WHEN** 단축키 성공 결과를 표시한 후 이전 조회의 실패 응답이 도착한다
- **THEN** 성공한 연결 상태를 유지한다. 이후 시작한 새 조회의 실제 실패는 정상적으로 표시한다

### Requirement: PANEL-003 보조키와 실제 편집 구분
시스템은 서식 반영 중 Control·Shift·Alt·Meta·AltGraph만 누른 동작을 직접 편집으로 판정하지 않아야 한다(SHALL). 실제 글자 입력·이동 키·붙여넣기·잘라내기·입력 조합은 보호 대상으로 유지해야 한다(MUST).

#### Scenario: 빠른 단축키 연속 입력
- **WHEN** 이전 서식 반영 중 다음 단축키의 보조키만 먼저 입력된다
- **THEN** 그 이벤트만으로 복구를 요구하지 않으며 실제 입력 중단 보호는 유지한다

### Requirement: PANEL-004 기능 탭 스크롤 초기화
패널은 기능 탭이 바뀔 때 내용 스크롤을 상단으로 이동해야 한다(SHALL).

#### Scenario: 긴 사진 목록에서 다른 기능으로 이동
- **WHEN** 사용자가 목록 아래로 스크롤한 뒤 다른 기능 탭을 선택한다
- **THEN** 새 기능의 상단 안내와 조작부부터 표시한다

### Requirement: PANEL-005 수신 순서와 편집 세션 보존
패널은 비동기 창 확인이 늦은 단축키 결과와 이전 문서의 작업 응답으로 더 최신 문서/작업 상태를 덮어쓰지 않아야 한다(MUST).

#### Scenario: 이전 문서의 성공 응답
- **WHEN** A 문서 작업이 완료되기 전에 B 문서 연결을 확인하고 A 응답이 나중에 도착한다
- **THEN** B의 선택·연결·되돌리기 상태를 유지한다

#### Scenario: 단축키 창 확인의 순서 역전
- **WHEN** 이전 단축키 결과의 창 확인이 최신 결과 또는 새 연결 조회보다 늦게 끝난다
- **THEN** 이전 결과를 반영하지 않는다

### Requirement: PANEL-006 연속 입력 중 선택 표시 갱신
패널은 연속 입력 알림 때문에 선택 표시 갱신을 무기한 미루지 않아야 하며(SHALL), 단축키는 표시 갱신을 기다리지 않고 원래 입력 탭의 최신 설정·선택을 확인해야 한다(MUST).

#### Scenario: 알림이 계속 도착하는 경우
- **WHEN** 100ms 간격으로 편집 변경 알림이 계속 도착한다
- **THEN** 마지막 알림 뒤 500ms가 되기를 기다리지 않고 제한된 주기로 새 상태를 조회하며 조회가 겹쳐 계속 증가하지 않는다

### Requirement: PANEL-007 프로필 글쓰기 자동 연결
시스템은 네이버 프로필의 글쓰기 버튼이 `mainFrame`에 여는 `/<blogId>/postwrite`의 실제 편집기 루트를 인식해야 하며(SHALL), 프레임 등록을 저장한 뒤 패널 갱신을 알려야 한다(MUST). 본문에 직접 `contenteditable`이 없어도 이 글쓰기 경로를 인식하며 공개 글 조회 화면과 편집기 루트가 없는 로딩 화면은 편집 가능으로 판정하지 않아야 한다(MUST).

#### Scenario: 프로필 글쓰기로 진입
- **WHEN** 프로필 글쓰기가 `/<blogId>/postwrite`를 열고 네이티브 입력 프레임을 사용하는 본문 캔버스가 준비된다
- **THEN** 편집 가능한 프레임으로 등록하고 패널이 연결 상태를 자동 갱신한다

#### Scenario: 공개 글 또는 로딩 화면
- **WHEN** 공개 글의 읽기 전용 본문을 조회하거나 글쓰기 루트가 아직 생성되지 않았다
- **THEN** URL 일부나 읽기 전용 본문만으로 편집 가능으로 판정하지 않는다

### Requirement: PANEL-008 줄바꿈 시작 안내와 기본 기준
줄바꿈 화면은 선택 영역의 드래그 필요 여부, 일반 본문의 적용 범위, 미리보기 후 적용 순서를 안내해야 한다(SHALL). 긴 문장 기준의 초기값은 20자여야 하며(SHALL), 최초 설치·업데이트 전환 시 기존 32자를 20자로 한 번만 저장하고 다른 길이와 나머지 자료를 보존해야 한다(MUST). 이후 직접 선택한 길이와 가져온 백업 값은 유지해야 한다(MUST). 문장·구절 우선의 기준은 고정 글자 수가 아니며 안전한 경계가 없으면 긴 문장을 유지한다는 점을 안내해야 한다(SHALL).

#### Scenario: 처음 줄바꿈 사용
- **WHEN** 저장된 설정 없이 줄바꿈 화면을 연다
- **THEN** 긴 문장 기준은 20자이며 선택 영역에서는 본문 드래그가 필요하고 미리보기의 적용 버튼을 눌러야 반영됨을 안내한다

#### Scenario: 기존 32자 전환
- **WHEN** 설치·업데이트 시 아직 전환하지 않은 저장 설정의 긴 문장 기준이 32자다
- **THEN** 20자로 저장하고 전환 완료를 기록하며 다른 설정·프리셋·글 자료를 보존한다. 저장 실패 시 전환 완료로 기록하지 않는다

#### Scenario: 직접 설정과 백업 유지
- **WHEN** 기존 기준이 32자 이외이거나 전환 후 사용자가 길이를 바꾸거나 백업을 복원한다
- **THEN** 해당 길이를 유지하고 재설치 이벤트·재실행 시 전환을 반복하지 않으며 현재 기준에 맞는 안내를 표시한다

### Requirement: PANEL-009 줄바꿈 단축키 즉시 적용
시스템은 기존 단축키 1~8의 선택 목록에서 ‘줄바꿈’을 제공하고, 해당 슬롯의 키를 누르면 현재 저장된 줄바꿈 규칙과 원래 탭의 최신 편집 스냅샷으로 계획을 만들어 미리보기 없이 즉시 적용해야 한다(SHALL). 계획을 읽은 프레임에만 기존 줄바꿈 요청을 전송하고 결과 미확정 변경을 다른 프레임에 재전송하지 않아야 한다(MUST). 패널 미리보기와 기존 서식 단축키 8개는 유지해야 한다(MUST).

#### Scenario: 현재 규칙 즉시 적용
- **WHEN** 사용자가 줄바꿈 단축키를 실행한다
- **THEN** 현재 저장된 범위·길이·모드·빈 줄 설정을 읽고 원래 탭의 확인된 편집 프레임에 즉시 적용하며 패널에서 줄바꿈 결과와 되돌리기 상태를 표시한다

#### Scenario: 선택 없음과 변경 없음
- **WHEN** 선택 영역 모드에서 드래그가 없거나 현재 규칙으로 추가할 줄바꿈이 없다
- **THEN** 선택이 없으면 선택 안내를 표시하고 변경이 없으면 변경 없음으로 안내하며 본문을 변경하거나 다른 프레임에 적용하지 않는다

#### Scenario: 설정 등록과 기존 기능 유지
- **WHEN** 사용자가 설정의 단축키 1~8 중 하나에서 줄바꿈을 선택하고 키 조합 지정을 연다
- **THEN** Chrome에서 같은 번호의 단축키에 키를 지정해 사용하며 별도 줄바꿈 명령·하단 안내 블록은 표시하지 않고 기존 서식 연결·백업과 패널 미리보기를 유지한다

### Requirement: PANEL-010 실제 키 조합 표시와 복귀 갱신
설정의 단축키 화면은 번호·실행 기능·등록된 키를 나란히 표시하고, 키 조합은 Chrome `commands.getAll()`의 현재 값을 사용해야 한다(SHALL). 지정되지 않은 키와 조회 실패·확장 미설치 상태를 구분하고 실제 값이 없는 환경에 예시 키를 표시하지 않아야 한다(MUST). 자주 쓰는 서식 카드에는 해당 프리셋에 연결된 실제 키만 표시하며, 여러 키가 연결되면 함께 표시해야 한다(SHALL). 읽은 키 조합은 저장 설정·백업에 추가하지 않아야 한다(MUST).

#### Scenario: 등록된 키와 기능 연결 상태
- **WHEN** 단축키 화면을 연다
- **THEN** 각 번호의 실제 키를 표시하고 미지정 키는 미지정으로 표시하며 기능 미연결 행은 시각적으로 구분한다. 실행 기능 변경과 기존 연결은 유지한다

#### Scenario: Chrome 설정에서 복귀
- **WHEN** 화면 포커스가 돌아오거나 탭이 활성화되거나 문서가 다시 표시된다
- **THEN** 화면 종료·재시작 없이 현재 키를 다시 읽고 오래된 조회가 새 결과를 덮어쓰지 않으며 해제된 키 표시도 갱신한다

#### Scenario: 조회 실패와 화면 종료
- **WHEN** 조회에 실패하거나 단축키 화면을 떠난다
- **THEN** 실패를 미지정으로 오인하지 않도록 표시하고 재시도를 제공한다. 화면 종료 후 이벤트 구독을 해제하고 지연 결과를 반영하지 않는다

#### Scenario: 자주 쓰는 서식 카드
- **WHEN** 현재 프리셋에 연결된 슬롯에 실제 키 조합이 등록되어 있다
- **THEN** 해당 카드에 키 배지를 표시하고, 기능 연결이나 키가 해제되면 배지를 제거하며 다른 프리셋·줄바꿈에 연결된 키나 미지정 자리표시자를 표시하지 않는다. 복귀 갱신과 카드 클릭 동작을 유지한다

## Evidence
- 구현: `src/background.ts`, `src/ui/App.tsx`, `src/ui/ShortcutPresets.tsx`, `src/editor/native-adapter.ts`.
- 자동 검사: `tests/shortcut-routing.test.ts`, `tests/shortcut-connection.test.tsx`, `tests/shortcut-presets.test.tsx`, `tests/reliability-fixes.test.ts`.
- PANEL-004는 소스 검토 근거다. 무시되는 로컬 `artifacts/`의 과거 브라우저 기록을 재현 가능한 필수 테스트로 사용하지 않는다.

- 2026-11-10 로컬 수정본 검증: `tests/fast-editing-state.test.tsx`, `tests/fast-format-input.test.ts`, `tests/fast-settings-save.test.tsx`, `tests/selection-performance.test.ts`, `tests/panel-refresh-performance.test.tsx`. 공개 스토어 반영과 구분한다.
- PANEL-007: `src/editor/reader.ts`, `src/background.ts`, `tests/reader.test.ts`, `tests/editor-routing.test.ts`, `docs/수정-프로필-글쓰기-자동연결-20261111.md`.
- PANEL-008: `src/ui/App.tsx`, `src/ui/RulesEditor.tsx`, `src/core/defaults.ts`, `src/platform/storage.ts`, `src/background.ts`, `tests/backup-demo.test.ts`, `tests/linebreak-default-migration.test.ts`, `docs/개선-줄바꿈-시작안내-20261215.md`, `docs/릴리스-1.2.5-20261215.md`.
- PANEL-009: `public/manifest.json`, `src/background.ts`, `src/ui/App.tsx`, `tests/shortcut-routing.test.ts`, `tests/shortcut-connection.test.tsx`, `docs/기능-줄바꿈-단축키-20261215.md`.
- PANEL-010: `src/platform/shortcuts.ts`, `src/ui/useShortcutKeys.ts`, `src/ui/ShortcutPresets.tsx`, `src/ui/App.tsx`, `tests/shortcut-key-display.test.tsx`, `tests/preset-shortcut-badges.test.tsx`, `docs/개선-단축키-키표시-20261215.md`.
