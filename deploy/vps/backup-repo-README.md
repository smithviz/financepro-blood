# financepro-blood data backups

Private automated backups of the production `data/state.json` for
**GMC FinancePro**. Keep this repository private: `state.json` contains all
application data, including user accounts and password hashes.

- Source: `/opt/financepro/data/state.json` on the VPS
- Schedule: systemd timer `financepro-backup.timer` every 15 minutes; pushes
  only when the SHA-256 changed
- Every change is its own commit in git history; `state.json` always holds the
  latest backed-up state

## Restore on the VPS

```bash
sudo systemctl stop financepro
cd /var/lib/financepro/backup-repo

# latest
sudo -u financepro git pull --ff-only
sudo cp state.json /opt/financepro/data/state.json

# or an older version: pick a commit, then extract it
# sudo -u financepro git log --oneline -- state.json
# sudo -u financepro git show <commit>:state.json | sudo tee /opt/financepro/data/state.json >/dev/null

sudo chown financepro:financepro /opt/financepro/data/state.json
sudo chmod 600 /opt/financepro/data/state.json
sudo systemctl start financepro
curl -fsS https://financepro.20.217.26.145.sslip.io/ >/dev/null && echo ok
```

## Restore to a brand-new server

Install the app per `deploy/vps/README.md` in `smithviz/financepro-blood`, then
place a chosen `state.json` at `/opt/financepro/data/state.json` before starting
the service for the first time. Never start the app on an empty `data/`
directory if you want this history preserved.

## Verify a backup

```bash
sha256sum state.json
# matches the sha256= prefix in the latest commit message
git log -1 --format='%h %ci %s' -- state.json
```
