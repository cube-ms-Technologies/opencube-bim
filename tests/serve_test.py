# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (C) 2026 CDBE Technologies Private Limited

"""What serve.py serves, and to whom: python tests/serve_test.py

  to whom     every file only to a request made to this computer by its own name (127.0.0.1, localhost):
              a page whose name was pointed at 127.0.0.1 (DNS rebinding) sends its own name, and is refused
  by name     a file that is not served (Python source, a dot-name such as .git, a folder named private) is
              not served by another name either: Windows opens one with dots or spaces after its name or a
              stream after a colon, and by its short name (GIT~1 for .git), as a link names another file
  odd paths   a path with a NUL byte in it is answered 404, not dropped
  waiting     a page's requests can wait while the server is busy: on Windows one that finds no room is
              refused, and the app does not start without the file it was for
  stripping   a stripper that does not answer is stopped after STRIP_SECONDS, the module is answered with an
              error, and the next module starts a new stripper
"""
import importlib.util
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
fails = 0


def ok(cond, msg):
    global fails
    print(("PASS " if cond else "FAIL ") + msg)
    if not cond:
        fails += 1


def start(extra):
    """serve.py on a free port: (process, port), or (process, None) when it stopped."""
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    env = {k: v for k, v in os.environ.items() if not k.startswith("OPENCUBE_")}
    env.update({k: str(v) for k, v in extra.items()})
    proc = subprocess.Popen([sys.executable, str(ROOT / "serve.py"), str(port), "--no-browser"], env=env,
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    for _ in range(100):
        if proc.poll() is not None:
            return proc, None
        try:
            socket.create_connection(("127.0.0.1", port), timeout=0.2).close()
            return proc, port
        except OSError:
            time.sleep(0.1)
    return proc, None


def get(port, path, host=None):
    req = urllib.request.Request(f"http://127.0.0.1:{port}{path}", headers={"Host": host} if host else {})
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()


# ------------------------------------------------------------ by name (the names Windows opens a file by)
sys.dont_write_bytecode = True  # (no __pycache__ left in this folder)
spec = importlib.util.spec_from_file_location("serve_under_test", ROOT / "serve.py")
serve = importlib.util.module_from_spec(spec)
spec.loader.exec_module(serve)
aliases = ["/serve.py.", "/serve.py%20", "/serve.py.%20.", "/serve.py::$DATA", "/.git./config", "/.git%20/config", "/plugins/x/Private./notes.txt"]
ok(all(serve._hidden(p) for p in aliases) and not any(serve._hidden(p) for p in ["/index.html", "/src/main.js", "/docs/PLUGINS.md"]),
   "a file that is not served is not served with dots or spaces after its name, or a stream after it; the app's files are")

# ------------------------------------------------------------ waiting (a server that takes no connection, as a busy one)
room, asked = [], 50
with serve.Server(("127.0.0.1", 0), serve.Handler) as busy:
    try:
        for _ in range(asked):
            room.append(socket.create_connection(busy.server_address, timeout=3))
    except OSError:
        pass
    for s in room:
        s.close()
ok(len(room) == asked, f"{asked} connections can wait while the server is busy ({len(room)} could)")

work = Path(tempfile.mkdtemp(prefix="serve-"))
proc = None
try:
    overlay = work / "overlay"
    (overlay / ".git").mkdir(parents=True)
    (overlay / ".git" / "config").write_text("[remote]\n")
    (overlay / "secret.py").write_text("KEY = 1\n")
    (overlay / "seen.txt").write_text("seen\n")
    links = True
    try:
        os.symlink(overlay / ".git", overlay / "GIT1", target_is_directory=True)  # (as Windows names .git: GIT~1)
        os.symlink(overlay / "secret.py", overlay / "notes.txt")
    except OSError:
        links = False
    proc, port = start({"OPENCUBE_OVERLAY": overlay})
    ok(port is not None, "serve.py starts")
    if port:
        st, body = get(port, "/seen.txt")
        ok(st == 200 and body == b"seen\n", "a file is served to 127.0.0.1")
        st, _ = get(port, "/index.html", f"localhost:{port}")
        ok(st == 200, "and to localhost")
        st, _ = get(port, "/index.html", f"rebound.example:{port}")
        st2, _ = get(port, "/seen.txt", "rebound.example")
        ok(st == 403 and st2 == 403, "a request made by another name, as a page whose name was pointed at this computer makes, is refused")
        if links:
            st, _ = get(port, "/GIT1/config")
            st2, _ = get(port, "/notes.txt")
            ok(st == 404 and st2 == 404, "a dot-folder or Python source asked for by another name (a short name, a link) is not served")
        else:
            print("SKIP links cannot be made here: the other-name cases are left out")
        # a NUL byte in the path (no file's name has one) is answered 404, and the server goes on
        raw = []
        for path in ["/seen%00.txt", "/src/app%00.js"]:
            with socket.create_connection(("127.0.0.1", port), timeout=10) as s:
                s.sendall(f"GET {path} HTTP/1.0\r\nHost: 127.0.0.1:{port}\r\n\r\n".encode())
                raw.append(s.recv(64))
        st, _ = get(port, "/seen.txt")
        ok(all(r.startswith(b"HTTP/1.0 404") for r in raw) and st == 200, f"a path with a NUL byte in it is answered 404, and the server goes on ({[r[:12] for r in raw]})")

    # a stripper that does not answer is stopped after STRIP_SECONDS, and the next module starts a new one
    if shutil.which("node"):
        ts = work / "m.ts"
        ts.write_text("export const a: number = 1;\n")
        serve.STRIP_SECONDS = 1
        serve._stripper = subprocess.Popen([sys.executable, "-c", "import sys, time; sys.stdin.readline(); time.sleep(60)"],
                                           stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        hung, t0 = serve._stripper, time.time()
        try:
            serve.stripped(str(ts))
            err = None
        except ValueError as e:
            err = str(e)
        waited = time.time() - t0
        hung.wait(timeout=5)
        again = serve.stripped(str(ts)).decode()
        ok(err and "more than 1 s" in err and waited < 5 and hung.poll() is not None and "export const a" in again and ": number" not in again,
           f"a stripper that does not answer is stopped after STRIP_SECONDS ({waited:.1f} s), and the next module starts a new one")
        serve._stripper.kill()
    else:
        print("SKIP Node is not installed: the stripper is not tried")
finally:
    if proc:
        proc.kill()
        proc.wait()
    shutil.rmtree(work, ignore_errors=True)

print("\n" + (f"{fails} FAILING" if fails else "ALL PASS"))
sys.exit(1 if fails else 0)
