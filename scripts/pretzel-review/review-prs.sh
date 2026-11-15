#!/usr/bin/env bash
# Reviews RolandTeslaru's open pull requests on RolandTeslaru/Quarry against PretzelGraph's patterns, with Claude Code
# on this machine: the user's Claude subscription, not the API. cron runs it every few minutes; each PR gets one review
# per head commit, in a single comment it keeps up to date. In order, per PR:
#
#   1. Only the author's own PRs, filtered here on this machine, where no PR can change the filter.
#   2. The PR's files, checked out to be read, never run, with its diff against its base.
#   3. Claude, with read-only tools (Read, Grep, Glob) and the reviewer's instructions from master
#      (.claude/agents/pretzel-reviewer.md), beside a PretzelGraph checkout. No shell, no GitHub.
#   4. This script posts what Claude wrote, as the PZ Quality GitHub App: `<its slug>[bot]`, not the user.
#
# Once, as this user: install Claude Code and log in (`claude`, then /login), and put the app's ID and private key in
# ~/.config/pz-quality/ as `app-id` and `private-key.pem`, readable by this user only. Then:
#   crontab:  */5 * * * * $HOME/pretzel-review/review-prs.sh >> $HOME/.local/state/pretzel-review/log 2>&1

set -euo pipefail

REPO=RolandTeslaru/Quarry
AUTHOR=RolandTeslaru
QUARRY_URL=https://github.com/RolandTeslaru/Quarry.git
PRETZELGRAPH_URL=https://github.com/RolandTeslaru/Pretzel-Graph.git

WORK=$HOME/pretzel-review
STATE=$HOME/.local/state/pretzel-review
APP=$HOME/.config/pz-quality
MARKER='<!-- pretzel-review -->'

# cron's PATH is bare; Claude Code's installer puts `claude` here.
export PATH="$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin"



log() {
    echo "$(date '+%F %T') $*"
}



# What a JWT wants: base64 without padding, URL-safe.
base64url() {
    openssl base64 -A | tr '+/' '-_' | tr -d '='
}



# The app's own calls take its JWT as a Bearer token, which gh doesn't send.
github_as_app() {

    local jwt=$1 method=$2 path=$3

    curl -fsS -X "$method" \
        -H "Authorization: Bearer $jwt" \
        -H "Accept: application/vnd.github+json" \
        "https://api.github.com/$path"
}



# A JWT signed with the app's private key, good for nine minutes: what GitHub trades for the app's tokens.
get_app_jwt() {

    local now
    now=$(date +%s)

    local header payload signature
    header=$(printf '{"alg":"RS256","typ":"JWT"}' | base64url)
    payload=$(printf '{"iat":%d,"exp":%d,"iss":"%s"}' $((now - 60)) $((now + 540)) "$(cat "$APP/app-id")" | base64url)
    signature=$(printf '%s.%s' "$header" "$payload" | openssl dgst -sha256 -sign "$APP/private-key.pem" | base64url)

    echo "$header.$payload.$signature"
}



# The app's token for Quarry, good for an hour, for every gh call this run; and the login its comments show.
authenticate_as_app() {

    local jwt installation
    jwt=$(get_app_jwt)
    installation=$(github_as_app "$jwt" GET "repos/$REPO/installation" | jq -r .id)

    GH_TOKEN=$(github_as_app "$jwt" POST "app/installations/$installation/access_tokens" | jq -r .token)
    BOT=$(github_as_app "$jwt" GET app | jq -r '.slug + "[bot]"')

    export GH_TOKEN
}



# Both repos, current: Quarry for its PRs and the reviewer's instructions, PretzelGraph to compare against.
update_checkouts() {

    [ -d "$WORK/quarry" ] || git clone -q --filter=blob:none --no-checkout "$QUARRY_URL" "$WORK/quarry"
    [ -d "$WORK/pretzelgraph" ] || git clone -q --depth 1 "$PRETZELGRAPH_URL" "$WORK/pretzelgraph"

    git -C "$WORK/quarry" fetch -q origin
    git -C "$WORK/pretzelgraph" fetch -q --depth 1 origin
    git -C "$WORK/pretzelgraph" reset -q --hard origin/HEAD
}



# The reviewer's instructions as master has them, without their frontmatter: a PR can't rewrite its own review.
write_instructions() {

    git -C "$WORK/quarry" show origin/master:.claude/agents/pretzel-reviewer.md \
        | awk 'BEGIN { fences = 0 } fences >= 2 { print } /^---$/ { fences++ }' \
        > "$STATE/instructions.md"
}



# The PR's files at its head, read-only for Claude, and its diff against its base.
checkout_pr() {

    local number=$1 sha=$2 base=$3
    local dir=$WORK/pr-$number

    git -C "$WORK/quarry" fetch -q origin "pull/$number/head" "$base"
    git -C "$WORK/quarry" worktree remove -f "$dir" 2>/dev/null || true
    git -C "$WORK/quarry" worktree add -q -f --detach "$dir" "$sha"

    git -C "$WORK/quarry" diff "origin/$base...$sha" > "$dir/.pretzel-review.diff"
}



review_pr() {

    local number=$1 title=$2
    local dir=$WORK/pr-$number

    local prompt="Review pull request #$number ($title) against PretzelGraph. Its diff is in .pretzel-review.diff; the \
PR's files at its head are in the current directory. PretzelGraph is checked out at $WORK/pretzelgraph. Write only the \
report, in the format your instructions give."

    (
        cd "$dir"

        claude -p "$prompt" \
            --append-system-prompt-file "$STATE/instructions.md" \
            --allowedTools Read Grep Glob \
            --disallowedTools Bash Edit Write NotebookEdit WebFetch WebSearch Agent \
            --add-dir "$WORK/pretzelgraph" \
            --output-format text \
            < /dev/null
    )
}



# One comment per PR, the app's own, found by its marker and edited in place on each new commit.
post_review() {

    local number=$1 sha=$2 review=$3
    local body=$STATE/pr-$number.md

    {
        echo "$MARKER"
        echo "### PZ Quality review"
        echo "_Automated, with Claude Code on overlord, for \`${sha:0:7}\`. Patterns only: not a bug hunt._"
        echo
        cat "$review"
    } > "$body"

    local existing
    existing=$(gh api "repos/$REPO/issues/$number/comments" --paginate \
        --jq ".[] | select(.user.login == \"$BOT\" and (.body | startswith(\"$MARKER\"))) | .id" | tail -n 1)

    if [ -n "$existing" ]; then
        gh api -X PATCH "repos/$REPO/issues/comments/$existing" -F "body=@$body" > /dev/null
    else
        gh pr comment "$number" -R "$REPO" --body-file "$body" > /dev/null
    fi
}



main() {

    mkdir -p "$WORK" "$STATE"

    # A review takes minutes: the next run skips while one is under way.
    exec 9> "$STATE/lock"
    flock -n 9 || exit 0

    authenticate_as_app
    update_checkouts
    write_instructions

    local prs
    prs=$(gh pr list -R "$REPO" --author "$AUTHOR" --state open \
        --json number,headRefOid,baseRefName,title \
        --jq '.[] | [.number, .headRefOid, .baseRefName, .title] | @tsv')

    while IFS=$'\t' read -r number sha base title; do

        [ -n "$number" ] || continue
        [ "$(cat "$STATE/pr-$number.sha" 2>/dev/null)" != "$sha" ] || continue

        log "reviewing #$number at ${sha:0:7}"

        checkout_pr "$number" "$sha" "$base"

        if review_pr "$number" "$title" > "$STATE/pr-$number.review"; then
            post_review "$number" "$sha" "$STATE/pr-$number.review"
            echo "$sha" > "$STATE/pr-$number.sha"
            log "posted #$number"
        else
            log "review of #$number failed; retrying on the next run"
        fi

        git -C "$WORK/quarry" worktree remove -f "$WORK/pr-$number"

    done <<< "$prs"
}



main "$@"
