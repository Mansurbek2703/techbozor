"""
Iqtisodchi — uzilishsiz deploy (Windows/Linux/macOS dan).

Kod git orqali emas, lokal papkadan arxiv qilib yuboriladi (serverda GitHub tokeni kerak emas).
Serverda scripts/server-deploy.sh ishlaydi:
  prepare  — releases/<vaqt> ga ochish, npm ci, typecheck, test, build, vaqtinchalik portda health
  activate — PM2 canary, pg_dump backup, migratsiya, `current` symlinkni almashtirish, pm2 reload,
             health; xato bo'lsa avtomatik oldingi relizga qaytish
Hech qanday sudo talab qilinmaydi. Sirlar (.env) arxivga kirmaydi — serverda ~/iqtisodchi/shared/.env.

Ishlatish:
  python deploy_vm.py                 # prepare + activate
  python deploy_vm.py --prepare-only  # faqat tayyorlash (sayt o'zgarmaydi)
  python deploy_vm.py --rollback      # oldingi relizga qaytish
  python deploy_vm.py --status
Muhit: VM_IP, VM_USER, SSH_KEY (standart: D:\\claude-ssh\\id_ed25519 yoki ~/.ssh/id_ed25519)
"""
import io
import os
import sys
import tarfile
import time

import paramiko

VM_IP = os.getenv('VM_IP', '192.168.1.37')
VM_USER = os.getenv('VM_USER', 'boss')
ROOT = os.path.dirname(os.path.abspath(__file__))
REMOTE_BASE = f'/home/{VM_USER}/iqtisodchi'
EXCLUDE_DIRS = {'node_modules', '.next', '.git', '.test-build', 'data', '__pycache__'}
EXCLUDE_FILES = {'.env', '.env.local', 'tsconfig.tsbuildinfo', '.smoke.log'}


def find_key():
    for p in [os.getenv('SSH_KEY', ''), r'D:\claude-ssh\id_ed25519', os.path.expanduser('~/.ssh/id_ed25519')]:
        if p and os.path.exists(p):
            return p
    sys.exit("SSH kalit topilmadi: SSH_KEY muhit o'zgaruvchisini bering")


def make_tarball() -> bytes:
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode='w:gz') as tar:
        for dirpath, dirnames, filenames in os.walk(ROOT):
            rel_dir = os.path.relpath(dirpath, ROOT)
            dirnames[:] = [d for d in dirnames if not (rel_dir == '.' and d in EXCLUDE_DIRS) and d not in ('node_modules', '__pycache__')]
            for f in filenames:
                if f in EXCLUDE_FILES or (f.startswith('.env') and not f.endswith('.example')):
                    continue
                full = os.path.join(dirpath, f)
                arc = os.path.normpath(os.path.join(rel_dir, f)).replace('\\', '/')
                info = tar.gettarinfo(full, arcname=arc)
                if arc.endswith('.sh'):
                    info.mode = 0o755
                with open(full, 'rb') as fh:
                    tar.addfile(info, fh)
    data = buf.getvalue()
    with tarfile.open(fileobj=io.BytesIO(data), mode='r:gz') as t:
        names = t.getnames()
    leaked = [n for n in names if n.split('/')[-1] in ('.env', '.env.local')]
    if leaked:
        sys.exit(f"XATO: arxivga sir fayllar tushib qoldi: {leaked}")
    print(f"Arxiv: {len(names)} fayl, {len(data) // 1024} KB")
    return data


def run(ssh, cmd, check=True):
    print(f"\n---> {cmd}")
    chan = ssh.get_transport().open_session()
    chan.set_combine_stderr(True)
    chan.exec_command(f"bash -lc {sh_quote(cmd)}")
    out = []
    while True:
        if chan.recv_ready():
            chunk = chan.recv(4096).decode('utf-8', errors='replace')
            out.append(chunk)
            sys.stdout.write(chunk.encode(sys.stdout.encoding or 'utf-8', errors='replace').decode(sys.stdout.encoding or 'utf-8'))
            sys.stdout.flush()
        elif chan.exit_status_ready() and not chan.recv_ready():
            break
        else:
            time.sleep(0.1)
    code = chan.recv_exit_status()
    if check and code != 0:
        print(f"\n[XATO] exit {code}")
        sys.exit(code)
    return code, ''.join(out)


def sh_quote(s: str) -> str:
    return "'" + s.replace("'", "'\"'\"'") + "'"


def main():
    args = set(sys.argv[1:])
    key = find_key()
    ssh = paramiko.SSHClient()
    ssh.load_system_host_keys()
    ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    ssh.connect(VM_IP, username=VM_USER, key_filename=key, timeout=15)
    print(f"Ulandi: {VM_USER}@{VM_IP}")
    D = f"{REMOTE_BASE}/bin/server-deploy.sh"

    sftp = ssh.open_sftp()
    run(ssh, f"mkdir -p {REMOTE_BASE}/bin {REMOTE_BASE}/incoming")
    sftp.put(os.path.join(ROOT, 'scripts', 'server-deploy.sh'), D)
    sftp.chmod(D, 0o755)

    if '--status' in args:
        run(ssh, f"{D} status")
        return
    if '--rollback' in args:
        run(ssh, f"{D} rollback")
        return

    data = make_tarball()
    remote_tar = f"{REMOTE_BASE}/incoming/release-{time.strftime('%Y%m%d-%H%M%S')}.tar.gz"
    with sftp.open(remote_tar, 'wb') as fh:
        fh.write(data)
    sftp.close()

    _, out = run(ssh, f"{D} prepare {remote_tar} && rm -f {remote_tar}")
    release = next((l.split('=', 1)[1].strip() for l in out.splitlines() if l.startswith('RELEASE=')), None)
    if not release:
        sys.exit("prepare reliz yo'lini qaytarmadi")
    if '--prepare-only' in args:
        print(f"\n[TAYYOR] {release} — faollashtirish: {D} activate {release}")
        return
    run(ssh, f"{D} activate {release}")
    run(ssh, f"curl -s -m 5 http://127.0.0.1:3000/api/health; echo; pm2 ls", check=False)
    print("\n[MUVAFFAQIYAT] Yangi reliz uzilishsiz faollashtirildi.")
    ssh.close()


if __name__ == '__main__':
    main()
