"""Allow user namespaces only for this installation's root-owned Chromium binary."""
import hashlib, json, os, pathlib, subprocess, sys
root = pathlib.Path(sys.argv[1]).resolve()
enabled = pathlib.Path('/sys/module/apparmor/parameters/enabled')
if not enabled.exists() or enabled.read_text().strip() != 'Y' or not pathlib.Path('/etc/apparmor.d/abi/4.0').exists():
    sys.exit(0)
for executable in root.glob('chromium-*/chrome-linux*/chrome'):
    executable = executable.resolve()
    if not executable.is_relative_to(root) or not executable.is_file():
        raise RuntimeError('Invalid Chromium path')
    if any(c in str(executable) for c in '\n\r\0'):
        raise RuntimeError('Invalid Chromium path')
    if any(p.stat().st_uid != 0 or p.stat().st_mode & 0o022 for p in [executable, *executable.parents]):
        print('浏览器路径可被普通用户修改，未放宽 AppArmor。请使用 sudo sh start.sh 在 /opt/tongpin 部署。')
        continue
    name = 'tongpin-browser-' + hashlib.sha256(str(executable).encode()).hexdigest()[:16]
    target = pathlib.Path('/etc/apparmor.d') / name
    text = 'abi <abi/4.0>,\ninclude <tunables/global>\nprofile ' + name + ' ' + json.dumps(str(executable)) + ' flags=(unconfined) {\n  userns,\n}\n'
    if target.is_symlink():
        raise RuntimeError('AppArmor profile cannot be a symbolic link')
    target.write_text(text)
    os.chmod(target, 0o644)
    subprocess.run(['apparmor_parser', '-r', str(target)], check=True)
    print('已为此安装目录的 Chromium 配置用户命名空间权限；系统全局限制保持不变。')
