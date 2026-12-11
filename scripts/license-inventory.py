"""Record dependency metadata and license files without copying account data."""
from pathlib import Path
import json, re
ROOT = Path(__file__).resolve().parents[1]
rows = []
for rel in ['package-lock.json', 'desktop/package-lock.json']:
    lock = json.loads((ROOT / rel).read_text(encoding='utf-8'))
    for name, info in lock['packages'].items():
        if not name:
            continue
        rows.append(dict(scope=rel, path=name, version=info.get('version'),
                         license=info.get('license'), development=bool(info.get('dev'))))
runtime = ROOT / 'desktop/redist/music-center/node_modules'
music = []
for item in runtime.rglob('package.json'):
    if '.pnpm' in item.relative_to(runtime).parts:
        continue
    try:
        pkg = json.loads(item.read_text(encoding='utf-8'))
    except (ValueError, UnicodeError):
        continue
    if not pkg.get('name') or not pkg.get('version'):
        continue
    notices = [p for p in item.parent.iterdir() if p.is_file() and
               re.match(r'^(licen[cs]e|copying|notice)(\.|$)', p.name, re.I)]
    if not notices:
        for candidate in [item.parent / 'Readme.md', item.parent / 'README.md']:
            if candidate.is_file() and 'Permission is hereby granted' in candidate.read_text(encoding='utf-8', errors='replace'):
                notices.append(candidate)
        if not notices and (item.parent.parent / 'LICENSE').is_file():
            notices.append(item.parent.parent / 'LICENSE')
    license_id = pkg.get('license')
    if not license_id and notices:
        sample = '\n'.join(p.read_text(encoding='utf-8', errors='replace') for p in notices)
        if 'Permission is hereby granted, free of charge' in sample:
            license_id = 'MIT (license file)'
        elif 'ISC License' in sample or 'Permission to use, copy, modify, and/or distribute' in sample:
            license_id = 'ISC (license file)'
        elif 'Redistribution and use in source and binary forms' in sample:
            license_id = 'BSD (see license file for exact terms)'
    music.append(dict(name=pkg['name'], version=pkg['version'], license=license_id,
                      path=item.parent.relative_to(runtime).as_posix(),
                      notices=[p.relative_to(runtime).as_posix() for p in notices]))
music.sort(key=lambda p: (p['name'].lower(), p['version'], p['path']))
output = dict(version='1.0.0', note='Metadata inventory, not a legal opinion. Runtime package notice files control. Root lock includes build tools not distributed in the EXE.',
              locked=rows, optionalMusicRuntime=music)
(ROOT / 'docs/dependency-inventory.json').write_text(json.dumps(output, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
missing = [r for r in music if not r['license'] and not r['notices']]
print(json.dumps(dict(locked=len(rows), music=len(music), missingMusicNotices=missing), ensure_ascii=False))
