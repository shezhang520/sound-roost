"""Package only the fresh Linux release stage, never runtime user data."""
from pathlib import Path
import hashlib, io, json, re, stat, sys, tarfile, zipfile

ROOT = Path(__file__).resolve().parents[1]
STAGE = ROOT / '.sites-runtime/linux-release'
VERSION = sys.argv[1] if len(sys.argv)>1 else '2.0.1'
OUT = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else ROOT.parent / 'outputs' / 'GitHub' / VERSION
if not re.fullmatch(r'\d+\.\d+\.\d+', VERSION):
    raise ValueError('Invalid Linux release version')
if not STAGE.is_dir() or STAGE.resolve().parent != (ROOT / '.sites-runtime').resolve():
    raise ValueError('Missing or unsafe Linux release stage')
if json.loads((STAGE / 'runtime/app-version.json').read_text())['version'] != VERSION:
    raise ValueError('Unexpected staged release version')
EMPTY = {'mainserver', 'pindao', 'plugins', 'files', 'logs'}
for name in EMPTY:
    if any((STAGE / name).iterdir()):
        raise ValueError(f'Release contains runtime user data: {name}')
entries = sorted(STAGE.rglob('*'))
for p in entries:
    rel = p.relative_to(STAGE)
    if p.is_symlink(): raise ValueError(f'Symbolic link not allowed in release: {rel}')
    if any(v in {'.run', '.runtime', '.cache', 'test-state'} for v in rel.parts) or rel.as_posix().startswith('music-extension/music-center/data/') or rel.as_posix()=='music-extension/music-center/data':
        raise ValueError(f'Private/runtime directory in release: {rel}')
    if p.name.startswith('.env') or p.name in {'.vault-key','panel-auth.json','connector.dpapi','server-owner.json','.running.json'}:
        raise ValueError(f'Private configuration in release: {rel}')
    if re.search(r'\.(exe|dll|node|sqlite(?:-wal|-shm)?|db|dpapi|pem|key|log|pfx)$', p.name, re.I):
        raise ValueError(f'Binary or private file not allowed: {rel}')
OUT.mkdir(parents=True, exist_ok=True)
zipname = OUT / f'声栖-{VERSION}-Linux服务器.zip'
tarname = OUT / f'声栖-{VERSION}-Linux服务器.tar.gz'
inventory=[]
with zipfile.ZipFile(zipname, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z, tarfile.open(tarname, 'w:gz', compresslevel=9, format=tarfile.PAX_FORMAT) as t:
    for p in [STAGE]+entries:
        rel=p.relative_to(STAGE).as_posix()
        name='gardener-sound-roost-linux'+('' if rel=='.' else '/'+rel)
        isdir=p.is_dir()
        mode=0o700 if rel in EMPTY else 0o755 if isdir or p.suffix=='.sh' else 0o644
        data=b'' if isdir else p.read_bytes()
        if p.suffix in {'.sh','.py'}: data=data.replace(b'\r\n',b'\n')
        info=tarfile.TarInfo(name);info.mode=mode;info.mtime=int(p.stat().st_mtime);info.uid=info.gid=0;info.uname=info.gname=''
        if isdir: info.type=tarfile.DIRTYPE;t.addfile(info)
        else: info.size=len(data);t.addfile(info,io.BytesIO(data));inventory.append({'path':rel,'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()})
        zi=zipfile.ZipInfo(name+('/' if isdir else ''));zi.create_system=3;zi.external_attr=((stat.S_IFDIR if isdir else stat.S_IFREG)|mode)<<16;zi.compress_type=zipfile.ZIP_DEFLATED
        z.writestr(zi,data)
    data=json.dumps(inventory,ensure_ascii=False,indent=2).encode()
    name='gardener-sound-roost-linux/RELEASE-INVENTORY.json';info=tarfile.TarInfo(name);info.size=len(data);info.mode=0o644;t.addfile(info,io.BytesIO(data));z.writestr(name,data)
print(json.dumps({'files':len(inventory),'outputs':[{'path':str(p),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()} for p in [tarname,zipname]]},ensure_ascii=False))
