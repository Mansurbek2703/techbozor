#!/usr/bin/env bash
# Serverda BIR MARTA, sudo bilan:  sudo bash server-setup-root.sh [foydalanuvchi]
#  1) PostgreSQL o'rnatadi, `iqtisodchi` roli va bazasini yaratadi (parol tasodifiy, ekranga chiqmaydi)
#  2) DATABASE_URL ni ~/iqtisodchi/shared/.env ga yozadi (faqat egasi o'qiy oladi)
#  3) PM2 ni tizim ishga tushganda avtomatik yoqiladigan qiladi (systemd)
# Qayta ishga tushirish xavfsiz (idempotent): mavjud baza saqlanadi, faqat parol yangilanadi.
set -euo pipefail
APP_USER="${1:-boss}"
HOME_DIR="$(getent passwd "$APP_USER" | cut -d: -f6)"
SHARED="$HOME_DIR/iqtisodchi/shared"
[ "$(id -u)" = "0" ] || { echo "sudo bilan ishga tushiring"; exit 1; }

echo "[1/3] PostgreSQL"
if ! command -v psql >/dev/null; then
  apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq postgresql postgresql-client >/dev/null
fi
systemctl enable --now postgresql >/dev/null
PW="$(openssl rand -hex 24)"
sudo -u postgres psql -qv ON_ERROR_STOP=1 -v pw="$PW" <<'SQL'
SELECT format('CREATE ROLE iqtisodchi LOGIN PASSWORD %L', :'pw') WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='iqtisodchi')\gexec
SELECT format('ALTER ROLE iqtisodchi PASSWORD %L', :'pw')\gexec
SELECT 'CREATE DATABASE iqtisodchi OWNER iqtisodchi' WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname='iqtisodchi')\gexec
SQL
sudo -u postgres psql -qd iqtisodchi -c 'ALTER SCHEMA public OWNER TO iqtisodchi' >/dev/null

echo "[2/3] DATABASE_URL → $SHARED/.env"
install -d -o "$APP_USER" -g "$APP_USER" -m 700 "$SHARED"
touch "$SHARED/.env"
sed -i '/^DATABASE_URL=/d' "$SHARED/.env"
echo "DATABASE_URL=postgres://iqtisodchi:$PW@127.0.0.1:5432/iqtisodchi" >> "$SHARED/.env"
chown "$APP_USER:$APP_USER" "$SHARED/.env"; chmod 600 "$SHARED/.env"

echo "[3/3] PM2 avtostart (systemd)"
PM2_BIN="$(sudo -u "$APP_USER" -i bash -lc 'command -v pm2' || true)"
[ -n "$PM2_BIN" ] || PM2_BIN="$(command -v pm2)"
env PATH="$PATH:$(dirname "$(command -v node)")" "$PM2_BIN" startup systemd -u "$APP_USER" --hp "$HOME_DIR" >/dev/null
systemctl is-enabled "pm2-$APP_USER" >/dev/null && echo "  pm2-$APP_USER: enabled"

echo "TAYYOR. Tekshiruv: sudo -u $APP_USER psql \"\$(grep ^DATABASE_URL $SHARED/.env | cut -d= -f2-)\" -c 'select 1'"
