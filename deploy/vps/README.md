# VPS deployment (production)

Production runs on the Ubuntu 24.04 VPS (`azureuser@20.217.26.145`) at:

**https://financepro.20.217.26.145.sslip.io**

It runs alongside the existing `gmc-app` service without changing it. The app
listens on `0.0.0.0:8000`; systemd restricts network access to localhost and
nginx terminates HTTPS and proxies to `127.0.0.1:8000`.

## Layout on the VPS

| Path                                     | Purpose                                                                |
| ---------------------------------------- | ---------------------------------------------------------------------- |
| `/opt/financepro/`                       | Root-owned app (`financepro` binary, `web/`, `docs/`, `deploy/`)       |
| `/opt/financepro/data/`                  | Live `state.json` / `state.prev.json` owned by `financepro` (mode 700) |
| `/etc/systemd/system/financepro.service` | App service (user `financepro`)                                        |
| `/etc/nginx/sites-available/financepro`  | HTTPS reverse proxy site                                               |
| `/var/lib/financepro/backup-repo/`       | Clone of the private GitHub backup repo                                |
| `/var/lib/financepro/.ssh/id_ed25519`    | Deploy key (write access only to backup repo)                          |
| `/usr/local/bin/financepro-backup.sh`    | Backup script                                                          |
| `financepro-backup.timer`                | Runs backup every 15 minutes when state changed                        |
| `/home/azureuser/.blood`                 | Blood v0.0.28 compiler toolchain for builds                            |

## Build and deploy a new version

```bash
ssh -i ~/.ssh/Ubuntu_key azureuser@20.217.26.145
export PATH=$HOME/.blood/bin:$PATH
rm -rf ~/financepro-build
git clone -q https://github.com/smithviz/financepro-blood.git ~/financepro-build
cd ~/financepro-build
blood check
blood build --release -o financepro

sudo systemctl stop financepro
sudo install -m755 financepro /opt/financepro/financepro
sudo rm -rf /opt/financepro/web /opt/financepro/docs /opt/financepro/deploy
sudo cp -a web docs deploy /opt/financepro/
sudo chown -R root:root /opt/financepro/financepro /opt/financepro/web /opt/financepro/docs /opt/financepro/deploy
sudo systemctl start financepro
curl -fsS http://127.0.0.1:8000/ >/dev/null && echo ok
```

Never remove or overwrite `/opt/financepro/data/`.

## Backup and restore

The private GitHub repository `smithviz/financepro-blood-backup` holds a copy
of `state.json`; every change is a separate git commit. The timer checks every
15 minutes and pushes only when the SHA-256 changed.

Manual backup:

```bash
sudo systemctl start financepro-backup.service
sudo journalctl -u financepro-backup.service -n 20 --no-pager
```

Restore a previous state:

```bash
# on the VPS
sudo systemctl stop financepro
cd /var/lib/financepro/backup-repo
sudo -u financepro git log --oneline -- state.json       # pick a commit
sudo -u financepro git show <commit>:state.json | sudo tee /opt/financepro/data/state.json >/dev/null
sudo chown financepro:financepro /opt/financepro/data/state.json
sudo chmod 600 /opt/financepro/data/state.json
sudo systemctl start financepro
curl -fsS https://financepro.20.217.26.145.sslip.io/ >/dev/null && echo ok
```

Local VPS backups (before upgrades) go in `/var/backups/financepro/`.
