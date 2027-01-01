#!/usr/bin/env bash
# Back up the live financepro data/state.json to a private GitHub repository.
# Commits only when the state changed; git history keeps every previous version.
set -euo pipefail

DATA=${FINANCEPRO_DATA:-/opt/financepro/data/state.json}
REPO=${FINANCEPRO_REPO:-/var/lib/financepro/backup-repo}
BRANCH=${FINANCEPRO_BRANCH:-main}
SSH_KEY=${FINANCEPRO_SSH_KEY:-/var/lib/financepro/.ssh/id_ed25519}
export GIT_SSH_COMMAND="ssh -i $SSH_KEY -o IdentitiesOnly=yes -o BatchMode=yes"
export GIT_TERMINAL_PROMPT=0

[ -r "$DATA" ] || {
	echo "financepro-backup: $DATA is not readable" >&2
	exit 1
}

# Never back up a partially written or corrupted file.
python3 -c 'import json,sys; json.load(open(sys.argv[1], encoding="utf-8"))' "$DATA"

cd "$REPO"
sha=$(sha256sum "$DATA" | awk '{print $1}')
if [ -f state.json ] && [ "$(sha256sum state.json | awk '{print $1}')" = "$sha" ]; then
	exit 0
fi

tmp="state.json.tmp.$$"
cp "$DATA" "$tmp"
mv "$tmp" state.json
chmod 600 state.json
git add state.json

if git diff --cached --quiet; then
	exit 0
fi

ts=$(date -u +%Y-%m-%dT%H:%M:%SZ)
git commit -q -m "Backup state.json $ts sha256=${sha:0:12}"

for attempt in 1 2 3; do
	if git push -q origin "HEAD:$BRANCH"; then
		echo "financepro-backup: pushed $ts sha256=${sha:0:12}"
		exit 0
	fi
	sleep 10
done

echo "financepro-backup: push failed; backup committed locally in $REPO" >&2
exit 1
