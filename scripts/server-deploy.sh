#!/usr/bin/env bash
# Serverda ishlaydi. Ikki bosqich:
#   prepare <tarball>  — yangi relizni ochadi, npm ci, typecheck, test, build, vaqtinchalik portda health-check.
#                        Ishlab turgan saytga TEGMAYDI. Muvaffaqiyatli bo'lsa reliz yo'lini chiqaradi.
#   activate <release> — pg_dump backup, migratsiya, current symlinkni atomar almashtirish, pm2 reload,
#                        health-check; xato bo'lsa avtomatik oldingi relizga qaytadi.
#   rollback           — oldingi relizga qaytish.
#   start              — joriy relizni PM2 da ishga tushirish (server qayta yonganda).
#   status             — joriy va mavjud relizlar.
set -euo pipefail

BASE="${IQ_BASE:-$HOME/iqtisodchi}"
PORT="${IQ_PORT:-3000}"
SMOKE_PORT="${IQ_SMOKE_PORT:-3999}"
KEEP_RELEASES="${IQ_KEEP_RELEASES:-5}"
KEEP_BACKUPS="${IQ_KEEP_BACKUPS:-14}"
SKIP_TESTS="${IQ_SKIP_TESTS:-0}"
REL="$BASE/releases"; SHARED="$BASE/shared"; BACKUPS="$BASE/backups"
export IQ_BASE="$BASE" IQ_PORT="$PORT"

log() { printf '[%s] %s\n' "$(date '+%H:%M:%S')" "$*"; }
die() { log "XATO: $*"; exit 1; }

health() { # health <port> <urinishlar>
  local port="$1" tries="${2:-30}" code
  for _ in $(seq 1 "$tries"); do
    code=$(curl -s -o /dev/null -m 3 -w '%{http_code}' "http://127.0.0.1:$port/api/health" || true)
    [ "$code" = "200" ] && return 0
    sleep 1
  done
  log "health :$port → $code"; curl -s -m 5 "http://127.0.0.1:$port/api/health" || true; echo
  return 1
}

link_shared() {
  local dir="$1"
  for f in .env .env.local; do
    [ -f "$SHARED/$f" ] && ln -sfn "$SHARED/$f" "$dir/$f"
  done
  return 0
}

cmd_prepare() {
  local tarball="$1"; [ -f "$tarball" ] || die "arxiv topilmadi: $tarball"
  mkdir -p "$REL" "$SHARED" "$BACKUPS"
  [ -f "$SHARED/.env" ] || die "$SHARED/.env yo'q (DATABASE_URL, TELEGRAM_BOT_TOKEN, ...)"
  local id; id="$(date +%Y%m%d-%H%M%S)"
  local dir="$REL/$id"
  mkdir -p "$dir"
  tar -xzf "$tarball" -C "$dir"
  link_shared "$dir"
  log "reliz: $dir"
  cd "$dir"
  log "npm ci"; npm ci --no-audit --no-fund --loglevel=error
  log "typecheck"; npm run -s typecheck
  if [ "$SKIP_TESTS" != "1" ]; then log "test:core"; npm run -s test:core; fi
  log "build"; npm run -s build
  log "smoke: vaqtinchalik :$SMOKE_PORT"
  ( set -a; . "$SHARED/.env"; set +a; exec node node_modules/next/dist/bin/next start -p "$SMOKE_PORT" ) >"$dir/.smoke.log" 2>&1 &
  local pid=$!
  if ! health "$SMOKE_PORT" 40; then kill "$pid" 2>/dev/null || true; tail -20 "$dir/.smoke.log"; die "yangi reliz health-check dan o'tmadi — current o'zgartirilmadi"; fi
  kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true
  echo "$dir" > "$dir/.prepared"
  log "TAYYOR: $dir"
  echo "RELEASE=$dir"
}

pg_backup() {
  local url; url="$(set -a; . "$SHARED/.env"; set +a; printf '%s' "${DATABASE_URL:-}")"
  [ -n "$url" ] || die "DATABASE_URL yo'q"
  local f="$BACKUPS/db-$(date +%Y%m%d-%H%M%S).sql.gz"
  pg_dump --no-owner --no-privileges "$url" | gzip > "$f"
  [ -s "$f" ] || die "pg_dump bo'sh fayl berdi"
  log "backup: $f ($(du -h "$f" | cut -f1))"
  ls -1t "$BACKUPS"/db-*.sql.gz 2>/dev/null | tail -n +$((KEEP_BACKUPS + 1)) | xargs -r rm -f
}

switch_to() { # atomar symlink almashtirish
  ln -sfn "$1" "$BASE/current.tmp" && mv -Tf "$BASE/current.tmp" "$BASE/current"
}

pm2_apply() {
  local eco="$BASE/current/ecosystem.config.js"
  if pm2 describe iq-web >/dev/null 2>&1; then
    pm2 reload "$eco" --only iq-web --update-env
  else
    pm2 start "$eco" --only iq-web
  fi
  if pm2 describe iq-bot >/dev/null 2>&1; then
    pm2 restart "$eco" --only iq-bot --update-env
  else
    pm2 start "$eco" --only iq-bot
  fi
  pm2 save >/dev/null
}

web_crashlooping() {
  local a b
  a=$(pm2 jlist 2>/dev/null | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{try{console.log(JSON.parse(d).filter(p=>p.name==="iq-web").reduce((s,p)=>s+p.pm2_env.restart_time,0))}catch{console.log(0)}})')
  sleep 3
  b=$(pm2 jlist 2>/dev/null | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{try{console.log(JSON.parse(d).filter(p=>p.name==="iq-web").reduce((s,p)=>s+p.pm2_env.restart_time,0))}catch{console.log(0)}})')
  [ "$b" -gt "$a" ]
}

canary() { # yangi relizni PM2 ostida vaqtinchalik portda sinash — ishlab turgan saytga tegmaydi
  local dir="$1" ok=1 r
  pm2 delete iq-canary >/dev/null 2>&1 || true
  pm2 start "$dir/node_modules/next/dist/bin/next" --name iq-canary --cwd "$dir" -i 1 \
    --max-restarts 3 --restart-delay 1000 -- start -p "$SMOKE_PORT" >/dev/null
  if health "$SMOKE_PORT" 20; then
    sleep 3
    r=$(pm2 jlist 2>/dev/null | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{try{const p=JSON.parse(d).find(p=>p.name==="iq-canary");console.log(p&&p.pm2_env.status==="online"?p.pm2_env.restart_time:99)}catch{console.log(99)}})')
    [ "$r" = "0" ] && ok=0 || log "canary qayta ishga tushdi ($r marta)"
  fi
  pm2 delete iq-canary >/dev/null 2>&1 || true
  return $ok
}

cmd_activate() {
  local dir="$1"
  [ -f "$dir/.prepared" ] || die "$dir prepare bosqichidan o'tmagan"
  local prev=""; [ -L "$BASE/current" ] && prev="$(readlink -f "$BASE/current")"
  [ "$prev" = "$(readlink -f "$dir")" ] && die "bu reliz allaqachon faol"
  log "canary: PM2 ostida :$SMOKE_PORT"
  canary "$dir" || die "canary muvaffaqiyatsiz — current o'zgartirilmadi, ishlab turgan reliz joyida"
  pg_backup
  log "migratsiya"; ( cd "$dir" && set -a && . "$SHARED/.env" && set +a && node scripts/migrate.js )
  switch_to "$dir"
  log "pm2 reload (current → $(basename "$dir"))"
  pm2_apply
  # Yangi workerlar yiqilayotgan bo'lsa (restart soni o'smoqda) uzoq kutmasdan rollback
  if health "$PORT" 20 && ! web_crashlooping; then
    log "FAOL: $(basename "$dir")"
    ls -1dt "$REL"/*/ | tail -n +$((KEEP_RELEASES + 1)) | while read -r old; do
      [ "$(readlink -f "$old")" = "$(readlink -f "$BASE/current")" ] || rm -rf "$old"
    done
  else
    if [ -n "$prev" ]; then
      log "ROLLBACK → $(basename "$prev")"
      switch_to "$prev"; pm2_apply
      health "$PORT" 40 && log "rollback muvaffaqiyatli" || log "rollback ham health-check dan o'tmadi!"
    fi
    die "yangi reliz ishga tushmadi"
  fi
}

cmd_rollback() {
  local cur; cur="$(readlink -f "$BASE/current")"
  local prev; prev="$(ls -1dt "$REL"/*/ | sed 's:/$::' | while read -r d; do [ -f "$d/.prepared" ] && [ "$(readlink -f "$d")" != "$cur" ] && [ "$d" \< "$cur" ] && echo "$d"; done | head -1)"
  [ -n "$prev" ] || die "qaytish uchun oldingi reliz yo'q"
  log "rollback: $(basename "$cur") → $(basename "$prev")"
  switch_to "$prev"; pm2_apply
  health "$PORT" 40 || die "rollbackdan keyin health xato"
  log "FAOL: $(basename "$prev")"
}

cmd_start() { # joriy relizni ishga tushirish (masalan, server qayta yonganidan keyin)
  [ -L "$BASE/current" ] || die "current reliz yo'q"
  pm2_apply
  health "$PORT" 30 || die "health xato"
  log "FAOL: $(basename "$(readlink -f "$BASE/current")")"
}

cmd_status() {
  echo "current → $(readlink -f "$BASE/current" 2>/dev/null || echo 'yo‘q')"
  ls -1dt "$REL"/*/ 2>/dev/null | head -10
  pm2 ls 2>/dev/null || true
}

mkdir -p "$BASE"
exec 9>"$BASE/.deploy.lock"
flock -n 9 || die "boshqa deploy ishlayapti"
case "${1:-}" in
  prepare)  cmd_prepare "${2:?arxiv yo‘li}";;
  activate) cmd_activate "${2:?reliz yo‘li}";;
  rollback) cmd_rollback;;
  start)    cmd_start;;
  status)   cmd_status;;
  *) echo "Foydalanish: $0 prepare <tar.gz> | activate <reliz> | rollback | start | status"; exit 2;;
esac
