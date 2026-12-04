#!/bin/bash
# 원격(GitHub) 변경 확인 — 여러 탭·기기에서 동시에 작업할 때 충돌을 막기 위한 훅
#
#   sync-remote.sh start   : 세션 시작 시 (항상 현재 상태를 한 줄 보고)
#   sync-remote.sh prompt  : 요청을 보낼 때마다 (바뀐 게 있을 때만 보고)
#
# 하는 일
#   1) git fetch 로 GitHub 최신 상태를 받음
#   2) 내 브랜치가 뒤처져 있고, 내 쪽에 새 커밋·수정 중인 파일이 없으면
#      fast-forward 로 자동으로 맞춤 (아무것도 덮어쓰지 않는 안전한 방식만)
#   3) 그 외(수정 중인 파일이 있거나, 양쪽에 서로 다른 커밋이 있으면)는
#      건드리지 않고 경고만 남김 → Claude가 작업 전에 병합하도록 CLAUDE.md에 안내
#
# 출력은 Claude의 컨텍스트로 들어갑니다. 어떤 경우에도 세션을 막지 않도록 항상 0으로 끝냅니다.

set -u
mode="${1:-prompt}"
cd "${CLAUDE_PROJECT_DIR:-.}" 2>/dev/null || exit 0
git rev-parse --is-inside-work-tree >/dev/null 2>&1 || exit 0
git remote get-url origin >/dev/null 2>&1 || exit 0

say() { echo "[원격 확인] $*"; }

# 병합·리베이스가 진행 중이면 손대지 않음
for p in MERGE_HEAD rebase-merge rebase-apply CHERRY_PICK_HEAD; do
  if [ -e "$(git rev-parse --git-path "$p")" ]; then
    [ "$mode" = start ] && say "병합/리베이스가 진행 중이라 원격 확인을 건너뜁니다."
    exit 0
  fi
done

run_timeout() {
  if command -v timeout >/dev/null 2>&1; then timeout "$@"; else shift; "$@"; fi
}

if ! run_timeout 20 git fetch --quiet --prune origin 2>/dev/null; then
  say "GitHub에 연결하지 못해 원격 변경을 확인하지 못했습니다. 작업 전에 git fetch origin 을 다시 시도하세요."
  exit 0
fi

branch="$(git symbolic-ref --short -q HEAD)" || {
  [ "$mode" = start ] && say "브랜치가 아닌 커밋을 보고 있어 자동 동기화를 건너뜁니다."
  exit 0
}
default="$(git symbolic-ref --short -q refs/remotes/origin/HEAD 2>/dev/null)"
default="${default#origin/}"
[ -n "$default" ] || default=main
git rev-parse -q --verify "refs/remotes/origin/$default" >/dev/null || exit 0

dirty=""
[ -n "$(git status --porcelain --untracked-files=no 2>/dev/null)" ] && dirty=1

short() { git rev-parse --short "$1" 2>/dev/null; }
count() { git rev-list --count "$1" 2>/dev/null || echo 0; }

# 따라갈 대상: 같은 브랜치의 원격본, 그리고 기본 브랜치(main)
targets=()
upstream="$(git rev-parse --abbrev-ref -q '@{u}' 2>/dev/null)" && targets+=("$upstream")
[ "$upstream" = "origin/$default" ] || targets+=("origin/$default")

reported=""
for target in "${targets[@]}"; do
  behind="$(count "HEAD..$target")"
  ahead="$(count "$target..HEAD")"
  [ "$behind" -gt 0 ] || continue

  # 이 브랜치의 원격본보다 앞선 내 커밋이 main에 이미 다 있으면 따라가도 안전
  if [ "$ahead" -eq 0 ] && [ -z "$dirty" ]; then
    before="$(short HEAD)"
    if git merge --ff-only --quiet "$target" >/dev/null 2>&1; then
      say "$target 에 새 커밋 ${behind}개가 있어 자동으로 맞췄습니다 ($before → $(short HEAD)). 작업 전에 사용자에게 알리고, 바뀐 파일은 다시 읽은 뒤 작업하세요:"
      git log --format='  - %h %s (%an, %ad)' --date=format:'%m-%d %H:%M' "$before..HEAD" | head -15
      reported=1
      continue
    fi
  fi

  if [ -n "$dirty" ] && [ "$ahead" -eq 0 ]; then
    say "경고: $target 에 새 커밋 ${behind}개가 있지만, 수정 중인 파일이 있어 자동으로 맞추지 않았습니다. 수정하기 전에 사용자에게 알리고, 변경을 커밋한 뒤 'git merge $target' 으로 먼저 합치세요."
  else
    say "경고: $target 에 새 커밋 ${behind}개, 이 브랜치에만 있는 커밋 ${ahead}개가 있습니다(서로 갈라짐). 작업을 이어가기 전에 사용자에게 알리고 'git merge $target' 으로 합친 뒤(충돌은 양쪽 내용을 살려 해결) 빌드를 확인하세요. 강제 푸시나 reset 으로 해결하지 마세요."
  fi
  git log --format='  - %h %s (%an, %ad)' --date=format:'%m-%d %H:%M' "HEAD..$target" | head -10
  reported=1
done

if [ -z "$reported" ] && [ "$mode" = start ]; then
  status="$branch $(short HEAD)"
  ahead_main="$(count "origin/$default..HEAD")"
  if [ "$ahead_main" -gt 0 ]; then
    say "최신 원격 내용이 반영된 상태입니다 ($status). 이 브랜치에 아직 $default 에 없는 커밋 ${ahead_main}개가 있습니다."
  else
    say "원격(origin/$default)과 같은 최신 상태입니다 ($status)."
  fi
fi
exit 0
