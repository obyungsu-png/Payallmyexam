# 작업 규칙 (모든 Claude 세션 공통)

이 저장소는 여러 탭·기기(웹, 데스크톱, PC)에서 동시에 작업합니다.
충돌을 막기 위해 아래 규칙을 항상 지킵니다.

## 1. 작업 전에 원격(GitHub) 확인

- `.claude/hooks/sync-remote.sh` 가 세션 시작 때와 사용자가 요청을 보낼 때마다
  `git fetch` 를 하고, 안전할 때(수정 중인 파일·내 커밋이 없을 때)는 자동으로 최신 상태로 맞춥니다.
  결과는 `[원격 확인]` 으로 시작하는 메시지로 들어옵니다.
- `[원격 확인]` 메시지에 **자동으로 맞췄다 / 경고** 가 있으면, 파일을 고치기 전에
  사용자에게 한 줄로 알립니다 (몇 개의 커밋이 들어왔는지, 무엇이 바뀌었는지).
- 경고가 있으면 작업 전에 먼저 합칩니다:
  `git fetch origin` → (수정 중인 것은 커밋) → `git merge origin/main` → 충돌은 양쪽 내용을 살려 해결 → 빌드 확인.
- 훅 메시지가 없더라도, 긴 작업을 시작하기 전에는 `git fetch origin` 후
  `git status -sb` 와 `git log --oneline HEAD..origin/main` 으로 뒤처졌는지 확인합니다.
- 자동으로 맞춰진 뒤에는 바뀐 파일을 다시 읽고 작업합니다 (예전 내용 기준으로 덮어쓰지 않기).

## 2. 푸시 전에 다시 확인

- 커밋·푸시 직전에 `git fetch origin` 을 다시 하고, `origin/main` 에 새 커밋이 있으면
  `git merge origin/main` 으로 합치고 `npx vite build` 가 통과하는지 확인한 뒤 푸시합니다.
- 푸시가 거절되면 강제 푸시(`--force`)나 `git reset --hard` 로 해결하지 않습니다.
  가져와서 합친 뒤 다시 푸시합니다.
- `main` 에 올릴 때는 fast-forward 또는 일반 merge 만 사용합니다 (기록을 다시 쓰지 않음).

## 3. 프로젝트 메모

- React 18 + Vite 6 + Tailwind v4 (Figma Make 기반). 빌드: `npx vite build`. main 에 올리면 Vercel 이 자동 배포합니다.
- 백엔드는 Supabase Edge Function(`supabase/functions/make-server-a8a911aa`)의 KV 저장소이며
  **재배포하지 않는 것을 전제**로 합니다. 새 데이터는 학생 객체 안(`events`, `months`, `schedules`, `rateHistory` 등)에 저장하고,
  공통 설정은 `PUT /schedules/__app_settings__` 에 저장합니다.
- 단위: 금액은 원(정수), 시간은 분(정수), 날짜는 로컬 `yyyy-MM-dd` 문자열 (`new Date('yyyy-MM-dd')` 사용 금지).
- 수업료 계산 엔진: `src/app/lib/tuition.ts` (순수 함수). 명세서 내용: `src/app/lib/statement.ts`.
- 테스트할 때 실제 Supabase 백엔드에 쓰지 않습니다 (API를 가짜로 대체해서 확인).
