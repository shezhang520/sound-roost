"""Explicit source allowlist; never include AppData, generated profiles or binaries."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import hashlib, json, re, sys
ROOT = Path(__file__).resolve().parents[1]
if len(sys.argv) not in {2, 3}:
    raise SystemExit('Usage: python scripts/package-source.py <version> [output-directory]')
VERSION = sys.argv[1]
if not re.fullmatch(r'\d+\.\d+\.\d+', VERSION):
    raise ValueError('Expected major.minor.patch')
if VERSION != json.loads((ROOT / 'package.json').read_text(encoding='utf-8'))['version']:
    raise ValueError('Requested release does not match package.json')
output = Path(sys.argv[2]).resolve() if len(sys.argv) == 3 else ROOT.parent / 'outputs' / 'GitHub' / VERSION
OUT = output / f'声栖-{VERSION}-源码.zip'
files = set()
def add(path):
    path = path.resolve()
    if not path.is_relative_to(ROOT) or not path.is_file():
        raise ValueError(f'Unsafe source path: {path}')
    rel = path.relative_to(ROOT)
    if any(marker in rel.as_posix().lower() for marker in ('rino', '梨诺', 'quickfox')):
        return
    if rel.as_posix().startswith(('desktop/music-center/', 'extensions/music-center-plugin/',
                                 'desktop/plugin-sdk/history/', 'desktop/plugin-sdk/music-bot/',
                                 'desktop/vendor/ffmpeg-static-source/')) or rel.as_posix() in {
        'desktop/build-music-extension.ps1','desktop/prepare-music-center.ps1','desktop/prepare-managed-services.mjs',
        'desktop/music-runtime-files.mjs','desktop/MusicExtensionWindow.cs','linux/music.mjs',
        'desktop/test-v111-plugin-upgrade.mjs','desktop/test-v112-plugin-upgrade.mjs',
    }:
        return
    catalog_image = rel.parts[:2] == ('docs','screenshots') and path.name in {'voice-room.png','screen-share.png','avatar-crop.png'}
    if rel.parts[0] == 'docs' and not catalog_image and path.name not in {'构建与测试.md','GitHub发布指南.md','许可证核对.md','Linux服务中心.md','机器人开发接口.md','发布说明.md','Windows命令行服务器.md'}:
        return
    if len(rel.parts) == 2 and rel.parts[0] in {'desktop', 'linux', 'scripts'} and (
        path.name.startswith(('test-', 'audit-')) and path.name not in {'test-github-watch.mjs','test-windows-terminal.mjs'}
        or path.name in {'MUSIC-CENTER-BUILD.md','prepare-build.mjs'}):
        return
    if any(p in {'node_modules', 'dist', '.next', '.git', '.openai', '.codex', '.wrangler', '.sites-runtime',
                 'redist', 'server-redist', 'test-state', 'webview-sdk', 'bin-cache'} for p in rel.parts):
        return
    if path.suffix.lower() in {'.exe','.dll','.zip','.gz','.sqlite','.db','.dpapi','.pem','.key','.log','.pdb','.tsbuildinfo'}:
        return
    if path.name=='runtime-integrity.json' or path.name.endswith('.generated.cs') or path.name.startswith('.env'):
        return
    files.add(path)
for name in ['README.md','README.en.md','README.ja.md','SECURITY.md','THIRD_PARTY_NOTICES.md','LICENSE','.gitignore','.npmrc','AGENTS.md',
             'package.json','package-lock.json','tsconfig.json','vite.config.ts','next.config.ts','next-env.d.ts',
             'cloudflare-env.d.ts','components.json','postcss.config.mjs','eslint.config.mjs','drizzle.config.ts']:
    add(ROOT / name)
for directory in ['app','components','db','drizzle','lib','hooks','worker','public','docs','vendor','extensions','tests']:
    for path in (ROOT / directory).rglob('*'):
        if path.is_file() and not re.search(r'(diagnostic|fixture|test-state)',path.as_posix(),re.I):
            add(path)
for name in ['export-desktop.mjs','run-framework.mjs','execution-profile.mjs','build-verified.sh','install-ci.mjs','install-ci.sh','sites-env.sh','sites-env.mjs','tool-environment.mjs','npm-install.mjs','generate-channel-sounds.mjs','make-companion-weather.mjs','local-setup.mjs','license-inventory.py','package-source.py','package-linux.py','audit-v110-release.py','audit-v111-release.py','audit-v112-release.py','audit-v113-server.py','audit-v120-release.py','audit-v130-release.py','audit-v140-release.py','audit-v141-release.py','audit-v150-release.py','audit-v151-release.py','audit-v152-release.py','audit-v160-release.py','audit-v170-release.py','audit-v171-release.py','audit-v172-release.py','audit-v173-release.py','audit-v174-release.py','audit-v175-release.py','audit-v176-release.py','audit-v177-release.py','audit-v178-release.py','audit-v179-release.py','audit-v1710-release.py','audit-v1711-release.py','audit-v1712-release.py']:
    add(ROOT / 'scripts' / name)
for path in (ROOT / 'desktop').iterdir():
    if not path.is_file():
        continue
    # Active production source and current tests, not historical migration/patch scripts.
    if path.suffix in {'.mjs','.tsx','.cs','.ps1','.json','.ico','.config','.manifest','.md','.txt','.tprobot','.yaml','.tsv'}:
        if re.match(r'^(test-|fixture-|prepare-v|patch-|fix-|finish-|update-|harden-|migrate-|trace-)', path.name):
            if not (path.name.startswith(('test-v1-','test-v101-','test-v110-','test-v111-','test-v112-','test-v113-','test-v120-','test-v130-','test-v140-','test-v141-','test-v150-','test-v151-','test-v152-','test-v160-','test-v170-','test-v171-','test-v172-','test-v173-','test-v174-','test-v175-','test-v176-','test-v177-','test-v178-','test-v179-','test-v1710-','test-v1711-','test-v1712-')) or path.name in {'update-login.mjs','test-github-watch.mjs','test-plugin-service-fixture.mjs','test-server-cleanup.mjs','test-plugin-response-8mb.mjs','test-v0263-receiver.mjs','test-v0263-adaptive.mjs','test-v0263-media.mjs','test-v0261-priority.mjs'}):
                continue
        if path.name in {'SOURCE-README.md','SERVER-0.27.0.md'}:
            continue
        add(path)
for name in ['admin-public/index.html','admin-public/admin.css','run.bat','terminal.css','package-terminal-server.py','test-windows-terminal.mjs']:
    add(ROOT / 'desktop' / name)
for path in (ROOT / 'linux').iterdir():
    if path.is_file() and path.suffix in {'.mjs','.tsx','.json','.yaml','.sh','.py','.md'}:
        add(path)
for path in (ROOT / 'linux/public').rglob('*'):
    if path.is_file(): add(path)
for directory in ['public','admin-public','plugin-sdk','licenses','vendor']:
    for path in (ROOT / 'desktop' / directory).rglob('*'):
        if not path.is_file():
            continue
        rel=path.relative_to(ROOT / 'desktop' / directory)
        if any(p.startswith('.') or p in {'node_modules','dist','_next','coverage','data','uploads'} for p in rel.parts):
            continue
        if directory in {'public','admin-public'} and (path.name in {'index.html','admin.js','admin.css','language-admin.js','loading-ring.css','robot-page.js','capture-tab.js'} or 'diagnostic' in path.name):
            continue
        add(path)
OUT.parent.mkdir(parents=True, exist_ok=True)
inventory=[]
with ZipFile(OUT, 'w', ZIP_DEFLATED, compresslevel=9) as archive:
    for path in sorted(files):
        rel=path.relative_to(ROOT).as_posix()
        data=path.read_bytes()
        inventory.append(dict(path=rel,sha256=hashlib.sha256(data).hexdigest(),bytes=len(data)))
        archive.writestr(f'gardener-sound-roost-{VERSION}/'+rel,data)
    archive.writestr(f'gardener-sound-roost-{VERSION}/SOURCE-INVENTORY.json',json.dumps(inventory,ensure_ascii=False,indent=2))
print(json.dumps(dict(output=str(OUT),files=len(files),bytes=OUT.stat().st_size),ensure_ascii=False))
