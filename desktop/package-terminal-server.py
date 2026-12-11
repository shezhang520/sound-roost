"""Build the portable Windows console edition from the current server build payload."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZIP_DEFLATED
import hashlib
import json
import re
import shutil
import subprocess
import sys

desktop = Path(__file__).resolve().parent
repo = desktop.parent
version, brand, output_directory = sys.argv[1:]
if not re.fullmatch(r'\d+\.\d+\.\d+', version) or brand != '声栖':
    raise ValueError('Invalid release name')
output = Path(output_directory).resolve() / f'{brand}-{version}-Windows命令行服务器.zip'
output.parent.mkdir(parents=True, exist_ok=True)
stage_root = repo / '.sites-runtime'
stage_root.mkdir(exist_ok=True)
excluded = {'server.cjs', 'ServerWindow.exe', 'ServerWindow.exe.config', 'public/index.html', 'public/admin.js'}
required = {'node.exe', 'app-version.json', 'public/admin.css', 'public/workspace.css', 'public/loading-ring.css', 'public/favicon.svg', 'public/license.txt'}
with TemporaryDirectory(prefix='windows-terminal-', dir=stage_root) as directory:
    stage = Path(directory).resolve()
    if stage.parent != stage_root.resolve():
        raise ValueError('Invalid staging directory')
    subprocess.run(['node', str(desktop / 'prepare-terminal.mjs'), str(stage), brand], cwd=desktop, check=True)
    temporary = output.with_suffix('.zip.part')
    try:
        with ZipFile(desktop / 'server-payload.zip') as payload, ZipFile(temporary, 'w', ZIP_DEFLATED, compresslevel=5) as archive:
            names = set(payload.namelist())
            if not required <= names or json.loads(payload.read('app-version.json'))['version'] != version:
                raise ValueError('Build the matching Windows server runtime first')
            for member in payload.infolist():
                name = member.filename
                if member.is_dir() or name in excluded:
                    continue
                parts = Path(name).parts
                if any(part.lower() in {'data','mainserver','.cache','test-state'} for part in parts) or (
                    re.search(r'\.(?:db|sqlite(?:-wal|-shm)?|pem|dpapi|key|log)$', name, re.I)
                ):
                    raise ValueError(f'Unexpected private runtime entry: {name}')
                with payload.open(member) as source, archive.open('runtime/' + name, 'w') as target:
                    shutil.copyfileobj(source, target)
            archive.write(stage / 'windows-server.cjs', 'runtime/windows-server.cjs')
            for name in ('terminal.html','terminal.js','terminal.css','linux.css'):
                archive.write(stage / name, 'runtime/public/' + name)
            launcher = (desktop / 'run.bat').read_text(encoding='ascii')
            archive.writestr('run.bat', launcher.replace('\n','\r\n').encode('ascii'))
            archive.write(repo / 'docs/Windows命令行服务器.md', '使用说明.md')
            for name in ('LICENSE','THIRD_PARTY_NOTICES.md'):
                archive.write(repo / name, name)
        with ZipFile(temporary) as archive:
            if archive.testzip():
                raise ValueError('Windows command-line package failed CRC validation')
        temporary.replace(output)
    finally:
        temporary.unlink(missing_ok=True)

with output.open('rb') as file:
    digest = hashlib.file_digest(file,'sha256').hexdigest()
print(json.dumps({'output':str(output),'bytes':output.stat().st_size,'sha256':digest},ensure_ascii=False))
