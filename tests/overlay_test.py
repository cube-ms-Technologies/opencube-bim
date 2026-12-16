# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (C) 2026 CDBE Technologies Private Limited

"""serve.py with an overlay (tools/overlay.mjs says what one is): python tests/overlay_test.py

  serves      a copy of tests/fixtures/overlay named by OPENCUBE_OVERLAY: its files as if they were
              here, this folder's own first (the overlay's README is its own); its plugin's server.py
              is loaded and answers; Python source is still not served
  the page    OPENCUBE_EDITION=overlay-demo: index.html (and /) say that edition in their edition line,
              with the length of what is sent
  refused     an overlay with a file this folder has; an edition that is in neither folder; an overlay
              in this folder
  its copy    an overlay that keeps a copy of this folder (as a submodule): the copy is not served
"""
import json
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
FIXTURE = ROOT / "tests" / "fixtures" / "overlay"
fails = 0


def ok(cond, msg):
    global fails
    print(("PASS " if cond else "FAIL ") + msg)
    if not cond:
        fails += 1


def env(**extra):
    e = {k: v for k, v in os.environ.items() if not k.startswith("OPENCUBE_")}
    e.update({k: str(v) for k, v in extra.items()})
    return e


def start(extra, serve=ROOT / "serve.py"):
    """serve.py on a free port: (process, port), or (process, None) when it stopped."""
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    proc = subprocess.Popen([sys.executable, str(serve), str(port), "--no-browser"], env=env(**extra),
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


def get(port, path, headers=None):
    req = urllib.request.Request(f"http://127.0.0.1:{port}{path}", headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status, dict(r.headers), r.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read()


def stop(proc):
    proc.kill()
    proc.wait()
    return (proc.stderr.read() if proc.stderr else "") or ""


work = Path(tempfile.mkdtemp(prefix="overlay-"))
try:
    overlay = work / "overlay"
    shutil.copytree(FIXTURE, overlay)
    # (with a skip list of its own, as this folder has: tools/run-tests.mjs reads the overlay's in place of this one's)
    (overlay / "tests").mkdir(exist_ok=True)
    (overlay / "tests" / "expected-skips.json").write_text('{ "skips": [] }\n')

    # ------------------------------------------------------------ serves
    proc, port = start({"OPENCUBE_OVERLAY": overlay, "OPENCUBE_EDITION": "overlay-demo"})
    ok(port is not None, "serve.py starts with the overlay and its edition (and the overlay's own tests/expected-skips.json)")
    if port:
        st, _, body = get(port, "/plugins/overlay-demo/index.js")
        ok(st == 200 and body == (FIXTURE / "plugins/overlay-demo/index.js").read_bytes(), "the overlay's plugin is served as if it were here")
        st, _, body = get(port, "/src/main.js")
        # (the module main.js is written as main.ts: it is served with its types stripped, as tools/strip-types.mjs writes it)
        want = subprocess.run(["node", "--disable-warning=ExperimentalWarning", str(ROOT / "tools" / "strip-types.mjs"), str(ROOT / "src" / "main.ts")], capture_output=True).stdout
        ok(st == 200 and len(want) > 0 and body == want, "this folder's modules are served as before: main.ts as the JavaScript main.js, its types stripped")
        st, _, body = get(port, "/README.md")
        ok(st == 200 and body == (ROOT / "README.md").read_bytes(), "the overlay's own README is not served: this folder's is")
        st, _, _ = get(port, "/plugins/overlay-demo/server.py")
        ok(st == 404, "the overlay's Python source is not served")
        st, _, body = get(port, "/api/overlay-demo/hello", {"X-OPENCUBE": "1"})
        ok(st == 200 and json.loads(body) == {"hello": "from the overlay"}, "the overlay's plugin's server.py is loaded and answers its route")
        st, headers, body = get(port, "/index.html")
        text = body.decode("utf-8")
        ok(st == 200 and text.count('<meta name="opencube-edition" content="overlay-demo">') == 1 and text.count("opencube-edition") == 1
           and int(headers.get("Content-Length", -1)) == len(body), "the page says the edition OPENCUBE_EDITION names, once, with its length")
        st, _, body2 = get(port, "/")
        ok(st == 200 and body2 == body, "and so does /")
    stop(proc)

    # ------------------------------------------------------------ refused
    clash = work / "clash"
    shutil.copytree(FIXTURE, clash)
    (clash / "src").mkdir()
    (clash / "src" / "main.js").write_text("// not this folder's\n")
    proc, port = start({"OPENCUBE_OVERLAY": clash})
    err = stop(proc)
    ok(port is None and "src/main.js" in err, "an overlay with a file this folder has is refused, and says which")
    proc, port = start({"OPENCUBE_OVERLAY": overlay, "OPENCUBE_EDITION": "nope"})
    err = stop(proc)
    ok(port is None and "no edition 'nope'" in err, "an edition that is in neither folder is refused")
    proc, port = start({"OPENCUBE_OVERLAY": ROOT / "tests"})
    err = stop(proc)
    ok(port is None and "a folder of its own" in err, "an overlay in this folder is refused")

    # ------------------------------------------------------------ its copy
    mono = work / "mono"
    base = mono / "opencube"
    (base / "src").mkdir(parents=True)
    shutil.copy(ROOT / "serve.py", base / "serve.py")
    shutil.copy(ROOT / "index.html", base / "index.html")
    shutil.copy(ROOT / "src" / "main.ts", base / "src" / "main.ts")
    (mono / "plugins" / "q").mkdir(parents=True)
    (mono / "plugins" / "q" / "index.js").write_text("export default {};\n")
    proc, port = start({"OPENCUBE_OVERLAY": mono}, serve=base / "serve.py")
    if port:
        a, _, _ = get(port, "/plugins/q/index.js")
        b, _, _ = get(port, "/opencube/index.html")
        c, _, page = get(port, "/index.html")
        ok(a == 200 and b == 404 and c == 200 and page == (ROOT / "index.html").read_bytes(),
           "with a copy of this folder in the overlay, the copy is not served; without OPENCUBE_EDITION the page is as it is")
    else:
        ok(False, f"serve.py starts from the overlay's copy ({stop(proc).strip().splitlines()[-1:]})")
    stop(proc)

    # ------------------------------------------------------------ without an overlay
    proc, port = start({})
    if port:
        st, _, _ = get(port, "/plugins/overlay-demo/index.js")
        ok(st == 404, "without the overlay its plugin is not there")
    stop(proc)
finally:
    shutil.rmtree(work, ignore_errors=True)

print("\n" + (f"{fails} FAILING" if fails else "ALL PASS"))
sys.exit(1 if fails else 0)
