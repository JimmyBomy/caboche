#!/usr/bin/env bash
# Met Caboche à jour sur le serveur : git pull, npm ci, build, redémarrage.
# À lancer en root : sudo /srv/caboche/app/deploy/mettre-a-jour.sh
set -euo pipefail
APP=/srv/caboche/app
export PATH=/opt/node22/bin:$PATH

run() { runuser -u caboche -- env PATH="$PATH" HOME=/srv/caboche NODE_ENV= "$@"; }

cd "$APP"
run git pull --ff-only
run npm ci --no-audit --no-fund
run npm run build
# Le fichier du service a changé dans le dépôt : on le réinstalle.
if ! cmp -s deploy/caboche.service /etc/systemd/system/caboche.service; then
  install -m 644 deploy/caboche.service /etc/systemd/system/caboche.service
  systemctl daemon-reload
fi
systemctl restart caboche

for i in $(seq 1 20); do
  if curl -fsS -o /dev/null http://127.0.0.1:3200/; then
    echo "Caboche tourne : $(run git log -1 --oneline)"
    exit 0
  fi
  sleep 1
done
echo "Caboche ne répond pas après le redémarrage" >&2
journalctl -u caboche -n 30 --no-pager >&2
exit 1
