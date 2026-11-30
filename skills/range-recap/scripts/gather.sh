#!/usr/bin/env bash
# Collects the raw facts for a range-recap page from one git repository: your PRs in
# the range (opened or merged in it) and your commits per month, matched by EMAIL.
#
#   bash scripts/gather.sh <from YYYY-MM-DD> <to YYYY-MM-DD> [repo dir] [email]
#
# Prints JSON to stdout: {repo, email, from, to, prs:[{n,created,merged,add,del,title,base,head,state}],
# commits_by_month:{...}, other_authors_matching_name:[...]}.
# Needs git, gh (logged in) and jq.
set -euo pipefail

from=${1:?from date YYYY-MM-DD}
to=${2:?to date YYYY-MM-DD}
dir=${3:-.}
cd "$dir"
email=${4:-$(git config user.email)}
name=$(git config user.name || true)
repo=$(gh repo view --json nameWithOwner --jq .nameWithOwner)

# A PR belongs to the range if it was opened or merged in it; query both and merge.
fields=number,title,state,createdAt,mergedAt,additions,deletions,baseRefName,headRefName
opened=$(gh pr list --author "@me" --state all --limit 1000 --search "created:${from}..${to}" --json "$fields")
merged=$(gh pr list --author "@me" --state merged --limit 1000 --search "merged:${from}..${to}" --json "$fields")
prs=$(jq -s 'add | unique_by(.number) | map(select(.state != "CLOSED" or .mergedAt != null)) | sort_by(.number) | map({
  n: .number, title: .title, state: .state,
  created: .createdAt[:10], merged: ((.mergedAt // "")[:10]),
  add: .additions, del: .deletions, base: .baseRefName, head: .headRefName })' <(echo "$opened") <(echo "$merged"))

# Commits by email, never by name: a name filter also matches colleagues with the same first name.
by_month=$(git log --all --no-merges --since="$from" --until="$to 23:59" --author="$email" --date=format:%Y-%m --pretty=format:%ad \
  | sort | uniq -c | awk '{printf "%s\"%s\":%s", (NR>1?",":""), $2, $1}')

# Other people whose first name matches yours: a warning for anyone using a name filter.
# The first name is cut at a space, hyphen, dot or underscore ("youssef-mostafa25" -> "youssef");
# your own addresses (this email and your GitHub noreply) are left out.
login=$(gh api user --jq .login 2>/dev/null || true)
first=$(printf '%s' "$name" | sed -E 's/[ ._-].*//')
others=$( { [ -n "$first" ] && git log --all --no-merges --since="$from" --until="$to 23:59" --author="$first" -i --pretty='%an <%ae>' || true; } \
  | sort -u | grep -v -F "<$email>" | { [ -n "$login" ] && grep -v -F "+$login@users.noreply.github.com>" || cat; } | jq -R . | jq -s . )

jq -n --arg repo "$repo" --arg email "$email" --arg from "$from" --arg to "$to" \
  --argjson prs "$prs" --argjson bym "{${by_month}}" --argjson others "${others:-[]}" \
  '{repo:$repo, email:$email, from:$from, to:$to, prs:$prs, commits_by_month:$bym, other_authors_matching_name:$others}'
