"""PTY for the authenticated service administrator. No shell strings from HTTP."""
import os, sys, pty, select, signal, fcntl, termios, struct, json, base64
pid, fd = pty.fork()
if pid == 0:
    os.chdir(os.environ['TONGPIN_TERMINAL_CWD'])
    os.environ.update(TERM='xterm-256color', HISTFILE='/dev/null', LANG=os.environ.get('LANG') or 'C.UTF-8')
    os.execv('/bin/bash', ['/bin/bash', '--noprofile', '--norc', '-i'])
def close(*_):
    try: os.killpg(pid, signal.SIGKILL)
    except ProcessLookupError: pass
    try: os.close(fd)
    except OSError: pass
    sys.exit(0)
signal.signal(signal.SIGTERM, close)
signal.signal(signal.SIGINT, close)
buffer = b''
try:
    while True:
        readable, _, _ = select.select([fd, sys.stdin.buffer], [], [], 2)
        if fd in readable:
            try: data = os.read(fd, 16384)
            except OSError: break
            if not data: break
            print(json.dumps({'data': base64.b64encode(data).decode('ascii')}), flush=True)
        if sys.stdin.buffer in readable:
            data = os.read(sys.stdin.fileno(), 16384)
            if not data: break
            buffer += data
            if len(buffer) > 65536: break
            while b'\n' in buffer:
                line, buffer = buffer.split(b'\n', 1)
                value = json.loads(line)
                if value.get('type') == 'input':
                    data = str(value.get('data', '')).encode('utf-8')
                    if len(data) > 8192: break
                    pending = memoryview(data)
                    while pending:
                        count = os.write(fd, pending)
                        if count <= 0: close()
                        pending = pending[count:]
                elif value.get('type') == 'resize':
                    rows = max(5, min(150, int(value['rows'])))
                    cols = max(20, min(400, int(value['cols'])))
                    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack('HHHH', rows, cols, 0, 0))
                elif value.get('type') == 'close': close()
finally: close()
