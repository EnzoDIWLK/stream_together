#!/usr/bin/env bash
# Run once on the server to let GitHub Actions deploy automatically.
#
# It creates an SSH key that can do one thing only: run deploy.sh. No shell, no port
# forwarding. Then it prints the values to save as GitHub secrets, and deletes the private
# key from the server.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
deploy_script="$(pwd)/deploy.sh"
chmod +x deploy.sh backup.sh

if [ ! -f .env ]; then
	echo "Create deploy/.env and start the site once before setting up automatic deploys." >&2
	exit 1
fi

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
ssh-keygen -q -t ed25519 -N "" -C "github-actions-deploy" -f "$tmp/key"

mkdir -p ~/.ssh
chmod 700 ~/.ssh
touch ~/.ssh/authorized_keys
chmod 600 ~/.ssh/authorized_keys
# Remove an older GitHub deploy key, if this script ran before.
sed -i '/github-actions-deploy$/d' ~/.ssh/authorized_keys
echo "restrict,command=\"$deploy_script\" $(cat "$tmp/key.pub")" >>~/.ssh/authorized_keys

ip=$(curl -4 -s https://ifconfig.me)
host_key=$(cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub)

cat <<EOF

Done. On GitHub, open the repository -> Settings -> Secrets and variables -> Actions ->
New repository secret, and add these four secrets.

----- DEPLOY_HOST -----
$ip

----- DEPLOY_USER -----
$(whoami)

----- DEPLOY_KNOWN_HOSTS -----
$ip $host_key

----- DEPLOY_SSH_KEY (copy every line, BEGIN and END included) -----
$(cat "$tmp/key")

The private key above is now deleted from this server. Don't paste it anywhere but GitHub.
EOF
