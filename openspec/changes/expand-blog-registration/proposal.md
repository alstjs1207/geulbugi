# 블로그 5개 등록과 아이디 입력

## Why
사용자가 등록 한도를 3개에서 5개로 늘리고 반복되는 공통 주소 없이 아이디만 입력하는 등록을 요청했다.

## What Changes
- 공통 상한을 5개로 조정하고 저장·동시 병합·백업에도 적용한다.
- 등록 폼에 공통 주소를 표시하고 아이디 또는 기존 전체 HTTPS 주소를 정규화해 저장한다.
- 기존 글·설정·백업 호환성을 유지한다. 후속 요청에 따라 개발자 모드 확인용 1.2.3 ZIP과 dist를 준비한다. 기존 ZIP·스토어 자료를 보존하고 외부 스토어에 반영하지 않는다.

## Capabilities
### Modified Capabilities
- privacy-storage: 5개 상한과 URL 형식 보존.
- blog-discovery: 최대 5개 등록 블로그 선택.
### New Capabilities
- 없음. 아이디 입력은 privacy-storage에 DATA-006 요구사항으로 추가한다.

## Impact
`blog-profiles.ts`, `storage.ts`, `BlogSettings.tsx`, 입력 CSS와 관련 회귀 테스트·빌드 검사·사용 안내·명세.
