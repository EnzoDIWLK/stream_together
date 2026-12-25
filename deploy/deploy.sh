#!/usr/bin/env bash
# Updates the server to one commit of main: backup, check out the commit, rebuild, restart, and
# check that the site answers.
#
# GitHub Actions runs it after CI passes on main (.github/workflows/deploy.yml), through an SSH
# key that may run nothing but this script (see setup-github-deploy.sh). It can also be run by
# hand on the server:
#   ~/lamplight/deploy/deploy.sh deploy "$(git -C ~/lamplight rev-parse origin/main)"
#
# The whole script is one block, so bash reads all of it before running: `git reset` below
# replaces this file, and bash must not read the new version halfway through.
{
	set -euo pipefail
	cd "$(dirname "$(readlink -f "$0")")"
	repo=$(git rev-parse --show-toplevel)

	# Through the restricted key, the requested command arrives in SSH_ORIGINAL_COMMAND.
	request=${SSH_ORIGINAL_COMMAND:-$*}
	case "$request" in
		'deploy '*) sha=${request#deploy } ;;
		*)
			echo "Usage: deploy.sh deploy <full commit SHA on main>" >&2
			exit 2
			;;
	esac
	if ! [[ $sha =~ ^[0-9a-f]{40}$ ]]; then
		echo "Not a full commit SHA: $sha" >&2
		exit 2
	fi

	# One deploy at a time.
	exec 9>"$HOME/.lamplight-deploy.lock"
	if ! flock -w 1800 9; then
		echo "Another deploy is still running after 30 minutes; giving up." >&2
		exit 1
	fi

	git -C "$repo" fetch --quiet origin main
	if ! git -C "$repo" merge-base --is-ancestor "$sha" origin/main; then
		echo "$sha is not on main; refusing to deploy it." >&2
		exit 1
	fi
	current=$(git -C "$repo" rev-parse HEAD)
	if [ "$current" != "$sha" ] && git -C "$repo" merge-base --is-ancestor "$sha" "$current"; then
		echo "The server already runs a newer commit ($current); nothing to do."
		exit 0
	fi

	echo "==> Backup"
	# A broken site can't always be backed up; don't let that block the fix from deploying.
	./backup.sh || echo "Warning: the backup failed; deploying anyway." >&2

	echo "==> Update the code: $current -> $sha"
	git -C "$repo" checkout --quiet main
	git -C "$repo" reset --hard --quiet "$sha"

	echo "==> Build and restart"
	# The film inbox (see docs/server-guide.md): the site runs as another user, which must be
	# able to move films out of it.
	mkdir -p inbox
	chmod a+rwx inbox
	docker compose --env-file .env up -d --build --remove-orphans
	docker image prune -f >/dev/null

	echo "==> Check that the site answers"
	domain=$(sed -n 's/^DOMAIN=//p' .env | tr -d "\"' \r")
	for _ in $(seq 1 60); do
		if curl -fsS -o /dev/null "https://$domain/" && curl -fsS -o /dev/null "https://$domain/rt/health"; then
			echo "Deployed $sha to https://$domain"
			exit 0
		fi
		sleep 2
	done
	echo "The site didn't answer within 2 minutes after the update." >&2
	docker compose --env-file .env ps >&2
	docker compose --env-file .env logs --tail=40 web realtime >&2
	exit 1
}
