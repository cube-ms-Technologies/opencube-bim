# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (C) 2026 CDBE Technologies Private Limited

"""Serve the app locally: python serve.py [port]  ->  http://127.0.0.1:8790

The app runs in the browser; what it needs of a server is its files. This one serves them from this
folder (any other static web server needs them built first: node tools/build.mjs, below), and adds
no-cache headers so a reload always picks up updated files, and the endpoints under /api/ that
plugins with server-side code register: each plugin folder with a server.py (plugins/<id>/server.py)
has its register(routes) called at start, in the order the plugins require each other, and adds
its routes there (routes.get / routes.post, below). Only the plugins that are there are loaded, so
a build of an edition serves the endpoints of its own plugins. The endpoints answer only same-origin
requests carrying the X-OPENCUBE header, made to this computer by its own name (127.0.0.1, localhost
or [::1]), so other web pages open in the browser cannot use them: not even one whose name has been
pointed at 127.0.0.1 (DNS rebinding), which sends its own name as the Host. The files too are served
only to requests made to this computer by its own name, and only the app's: no folder listings, nothing
whose name starts with a dot (.git), no Python source and nothing in a folder named private, by
whatever name a file is asked for (Windows also opens one by its short name, or with dots or spaces
after its name).

The app is TypeScript, run as JavaScript with its types stripped: a request for a module (src/model/doc.js)
that is a .ts file (src/model/doc.ts) is answered with that file's text with its types blanked out, by
Node (22.18 or later: tools/strip-types.mjs, kept running beside the server), worked out again when the
file changes. Any other static web server needs the JavaScript written out first: node tools/build.mjs.

With an overlay (OPENCUBE_OVERLAY names a folder laid out like this one; tools/overlay.mjs says what
one is) its files are served as if they were in this folder, and its plugins' server.py too; a path
both folders have is an error. OPENCUBE_EDITION names the edition the page starts (index.html is
served with that name in its edition line). --overlay DIR and --edition NAME say the same.
"""
import http.server
import importlib.util
import io
import json
import os
import re
import subprocess
import sys
import threading
import traceback
import urllib.parse
import webbrowser
from pathlib import Path

PORT = int(sys.argv[1]) if len(sys.argv) > 1 and sys.argv[1].isdigit() else 8790
ROOT = Path(__file__).resolve().parent

# The page's Content Security Policy, as index.html's meta tag gives it, sent as a header on every response
# too: a meta tag does not reach the workers that read files (pdf.js, web-ifc), whose scripts are answers
# of their own, and cannot say who may show the page in a frame (frame-ancestors: no one). Read again when
# index.html changes.
_POLICY = {"mtime": None, "value": "frame-ancestors 'none'"}


def page_policy():
    try:
        page = ROOT / "index.html"
        mtime = page.stat().st_mtime_ns
        if mtime != _POLICY["mtime"]:
            m = re.search(r'<meta http-equiv="Content-Security-Policy" content="([^"]*)">', page.read_text(encoding="utf-8"))
            _POLICY.update(mtime=mtime, value=(m.group(1) + "; " if m else "") + "frame-ancestors 'none'")
    except OSError:
        pass
    return _POLICY["value"]


def _option(flag, env):
    """--flag VALUE on the command line, else the environment variable."""
    if flag in sys.argv[:-1] and __name__ == "__main__":
        return sys.argv[sys.argv.index(flag) + 1]
    return os.environ.get(env) or None


def _overlay(named):
    """The overlay's folder (resolved), or None; refused when it is not a folder of its own."""
    if not named:
        return None
    folder = Path(named).resolve()
    if not folder.is_dir():
        raise SystemExit(f"The overlay {folder} is not a folder.")
    if folder == ROOT or ROOT in folder.parents:
        raise SystemExit(f"The overlay {folder} is this folder or one in it: an overlay is a folder of its own.")
    return folder


OVERLAY = _overlay(_option("--overlay", "OPENCUBE_OVERLAY"))
# the folder of the overlay that holds a copy of this one, if it keeps one there
MOUNT = ROOT.relative_to(OVERLAY).parts[0] if OVERLAY and OVERLAY in ROOT.parents else None
_OWN_TOP = re.compile(r"^(readme|license|licence)(\..*)?$|^start\.", re.I)


def in_tree(parts):
    """Is this path of the overlay (its parts) part of the joined tree? Its top-level own files (README,
    LICENSE, start scripts, dot-names) and its copy of this folder are not."""
    if not parts:
        return False
    top = parts[0]
    return not (top.startswith(".") or (len(parts) == 1 and _OWN_TOP.match(top)) or top == MOUNT)


def twin(parts):
    """A module's other name: x.ts for x.js and x.js for x.ts (one module, served as x.js either way)."""
    name = parts[-1]
    if name.endswith(".js"):
        return parts[:-1] + (name[:-3] + ".ts",)
    if name.endswith(".ts") and not name.endswith(".d.ts"):
        return parts[:-1] + (name[:-3] + ".js",)
    return parts


def collisions():
    """The overlay's paths (files, and plugin folders) that this folder has too (a module by either name, x.js or x.ts).
    Not tests/expected-skips.json: each edition has its own (tools/run-tests.mjs reads the overlay's in place of this one's)."""
    out = []
    if not OVERLAY:
        return out
    for here, dirs, files in os.walk(OVERLAY):
        rel = Path(here).relative_to(OVERLAY).parts
        keep = []
        for d in sorted(dirs):
            parts = rel + (d,)
            if not in_tree(parts) or d.startswith(".") or d in ("node_modules", "__pycache__", "dist-site") or parts == ("tests", "out"):
                continue
            if len(parts) == 2 and parts[0] == "plugins" and (ROOT / "plugins" / d).exists():
                out.append("plugins/" + d + "/")
                continue
            keep.append(d)
        dirs[:] = keep
        for f in files:
            parts = rel + (f,)
            if parts == ("tests", "expected-skips.json"):
                continue
            if in_tree(parts) and not f.startswith(".") and (ROOT.joinpath(*parts).exists() or ROOT.joinpath(*twin(parts)).exists()):
                out.append("/".join(parts))
    return sorted(out)


_CLASH = collisions()
if _CLASH:
    raise SystemExit(f"The overlay {OVERLAY} has paths this folder has too (an overlay only adds files): {', '.join(_CLASH)}")

EDITION = _option("--edition", "OPENCUBE_EDITION")
if EDITION is not None:
    if not re.fullmatch(r"[a-z][a-z0-9-]*", EDITION) or not any((r / "editions" / f"{EDITION}.json").is_file() for r in (ROOT, OVERLAY) if r):
        raise SystemExit(f"There is no edition '{EDITION}' (editions/{EDITION}.json) here.")


def page(html, edition):
    """The page that starts this edition: its edition line says it (put after the charset line when
    the page has none)."""
    line = f'<meta name="opencube-edition" content="{edition}">'
    if re.search(r'<meta name="opencube-edition" content="[^"]*">', html):
        return re.sub(r'<meta name="opencube-edition" content="[^"]*">', line, html, count=1)
    return html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n' + line, 1)
DEFAULT_MAX_BODY = 2_000_000  # bytes of a request's JSON body, unless its route says otherwise
LOCAL_HOSTS = {"127.0.0.1", "localhost", "[::1]"}  # the names this computer is asked by, for the endpoints


class Routes:
    """The /api/ endpoints the plugins register.

    routes.get(path, handler)                       handler() -> result
    routes.post(path, handler, max_body=2_000_000)  handler(body) -> result   (body: the request's JSON object)
    A result is a JSON-able object (sent with 200), or (status, object). A body that is not a JSON
    object is answered 400 before the handler is called; a handler that raises is answered 500 (the
    traceback goes to the console). routes.plugin(id) is the
    server module of a plugin loaded before (one this plugin requires), for what it offers others.
    """

    def __init__(self):
        self.gets = {}
        self.posts = {}
        self.modules = {}

    def get(self, path, handler):
        self._check(path, self.gets)
        self.gets[path] = handler

    def post(self, path, handler, max_body=DEFAULT_MAX_BODY):
        self._check(path, self.posts)
        self.posts[path] = (handler, max_body)

    def plugin(self, plugin_id):
        return self.modules.get(plugin_id)

    @staticmethod
    def _check(path, table):
        if not path.startswith("/api/"):
            raise ValueError(f"a route goes under /api/, not {path}")
        if path in table:
            raise ValueError(f"the route {path} is registered twice")


def _host_name(host):
    """The name in a Host header, without its port: 'localhost:8790' -> 'localhost', '[::1]:8790' -> '[::1]'."""
    host = (host or "").strip().lower()
    if host.startswith("["):
        return host[: host.find("]") + 1]
    return host.rsplit(":", 1)[0]


def _hidden_parts(parts):
    """Are these the parts of a path the app does not need, which is not served? (dot-names such as .git,
    Python source and its caches, and anything in a folder named private) Each part is taken as Windows
    opens it: without dots or spaces after it, and without a stream after a colon (x.py::$DATA)."""
    parts = [p.split(":")[0].rstrip(". ") for p in parts]
    return (any(p.startswith(".") for p in parts) or "__pycache__" in parts
            or (parts and parts[-1].lower().endswith((".py", ".pyc"))) or any(p.lower() == "private" for p in parts))


def _hidden(url_path):
    """Is this a file the app does not need, which is not served? (_hidden_parts)"""
    return _hidden_parts([p for p in urllib.parse.unquote(urllib.parse.urlsplit(url_path).path).replace("\\", "/").split("/") if p])


def _hidden_file(path):
    """Is the file a request reaches one that is not served, by its real name? (Windows also opens a file by
    its short name, GIT~1 for .git, and a link may name another file.) Its path in this folder or the
    overlay is looked at, else its name."""
    real = Path(os.path.realpath(path))
    for base in (ROOT, OVERLAY):
        if base is not None and (real == base or base in real.parents):
            return _hidden_parts(real.relative_to(base).parts)
    return _hidden_parts(real.parts[-1:])


def _requires(folder):
    try:
        return json.loads((folder / "plugin.json").read_text(encoding="utf-8")).get("requires") or []
    except (OSError, ValueError):
        return []


def load_plugins(routes, *plugins_dirs):
    """Every plugins/<id>/server.py (of this folder, and of the overlay's), a plugin after those it
    requires. Its folder joins the import path, so its other modules are imported by their names (give
    them names of their own). A plugin in two of the folders is an error."""
    if not plugins_dirs:
        plugins_dirs = (ROOT / "plugins",) + ((OVERLAY / "plugins",) if OVERLAY else ())
    found = {}
    for plugins_dir in plugins_dirs:
        for p in sorted(plugins_dir.glob("*/server.py") if plugins_dir.is_dir() else []):
            if p.parent.name in found:
                raise ValueError(f"the plugin {p.parent.name} is in two folders: {found[p.parent.name].parent} and {p.parent}")
            found[p.parent.name] = p
    order, seen = [], set()

    def visit(pid, path=()):
        if pid in seen or pid not in found or pid in path:
            return
        for need in _requires(found[pid].parent):
            visit(need, path + (pid,))
        seen.add(pid)
        order.append(pid)

    for pid in found:
        visit(pid)
    for pid in order:
        folder = str(found[pid].parent)
        if folder not in sys.path:
            sys.path.insert(0, folder)
        spec = importlib.util.spec_from_file_location(f"opencube_server_{pid.replace('-', '_')}", found[pid])
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        routes.modules[pid] = module
        module.register(routes)
    return order


ROUTES = Routes()
LOADED = load_plugins(ROUTES)

NODE_NEEDED = "openCUBE BIM is TypeScript: serving it needs Node 22.18 or later (https://nodejs.org), which strips its types (22.13 or later does too)."
_stripper = None  # the Node process that strips TypeScript's types (tools/strip-types.mjs --serve), started when first needed
_strip_lock = threading.Lock()
STRIP_SECONDS = 30  # how long one module's types may take to strip before the stripper is stopped
_stripped = {}  # .ts path -> (its mtime, the JavaScript)


def stripped(ts_path):
    """The JavaScript a TypeScript module is served as: its text with the types blanked out (by Node)."""
    global _stripper
    mtime = os.stat(ts_path).st_mtime_ns
    hit = _stripped.get(ts_path)
    if hit and hit[0] == mtime:
        return hit[1]
    with _strip_lock:
        if _stripper is None or _stripper.poll() is not None:
            _stripper = subprocess.Popen(
                ["node", "--disable-warning=ExperimentalWarning", str(ROOT / "tools" / "strip-types.mjs"), "--serve"],
                stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding="utf-8", bufsize=1)
        proc = _stripper
        proc.stdin.write(json.dumps(ts_path) + "\n")
        proc.stdin.flush()
        # (its answer is waited for STRIP_SECONDS at most: a stripper that hangs is stopped, and the next
        # module starts a new one, so one bad module does not hold up every request after it)
        got = []
        reader = threading.Thread(target=lambda: got.append(proc.stdout.readline()), daemon=True)
        reader.start()
        reader.join(STRIP_SECONDS)
        if reader.is_alive():
            proc.kill()
            _stripper = None
            raise ValueError(f"stripping its types took more than {STRIP_SECONDS} s; the stripper is started again for the next module")
        reply = json.loads(got[0] or '{"error": "the stripping process stopped"}')
    if "error" in reply:
        raise ValueError(reply["error"])
    code = reply["code"].encode("utf-8")
    _stripped[ts_path] = (mtime, code)
    return code


def node_ready():
    """Can this computer's Node strip TypeScript's types (module.stripTypeScriptTypes: Node 22.13 or later)?"""
    try:
        r = subprocess.run(["node", "-p", "typeof require('node:module').stripTypeScriptTypes"], capture_output=True, text=True, timeout=30)
    except (OSError, subprocess.SubprocessError):
        return False
    return r.returncode == 0 and r.stdout.strip() == "function"


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".mjs": "text/javascript"}

    def __init__(self, *args, directory=None, **kwargs):
        super().__init__(*args, directory=directory or str(ROOT), **kwargs)

    def translate_path(self, path):
        """This folder's file, else the overlay's at the same path (when it is part of the joined tree)."""
        here = super().translate_path(path)
        if OVERLAY and not os.path.exists(here):
            parts = Path(here).relative_to(self.directory).parts
            there = OVERLAY.joinpath(*parts)
            if in_tree(parts) and there.exists():
                return str(there)
        return here

    def typescript(self):
        """The TypeScript module a request for a JavaScript file is served from (x.ts for x.js), here or in the
        overlay, or None when the file asked for is there as it is."""
        if os.path.exists(self.translate_path(self.path)):
            return None
        here = super().translate_path(self.path)
        if not here.endswith(".js"):
            return None
        parts = Path(here).relative_to(self.directory).parts
        for base in (Path(self.directory), OVERLAY):
            if base is None or (base is OVERLAY and not in_tree(parts)):
                continue
            ts = base.joinpath(*parts).with_suffix(".ts")
            if ts.is_file():
                return str(ts)
        return None

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Security-Policy", page_policy())
        super().end_headers()

    def log_message(self, fmt, *args):
        pass

    def _json(self, code, obj):
        body = json.dumps(obj).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _reply(self, handler, *args):
        try:
            result = handler(*args)
        except Exception:  # the handler's error: said to the console, and answered
            traceback.print_exc()
            return self._json(500, {"error": "The server could not answer this request."})
        if isinstance(result, tuple):
            return self._json(result[0], result[1])
        return self._json(200, result)

    def _local(self):
        """Is the request made to this computer by its own name? (A page whose name was pointed at
        127.0.0.1, DNS rebinding, sends its own.)"""
        return _host_name(self.headers.get("Host")) in LOCAL_HOSTS

    def _trusted(self):
        if self.headers.get("X-OPENCUBE") != "1" or not self._local():
            return False
        origin = self.headers.get("Origin")
        return origin is None or origin == f"http://{self.headers.get('Host') or ''}"

    def send_head(self):
        if not self._local():
            self.send_error(403, "Forbidden")
            return None
        try:
            hidden = _hidden(self.path) or _hidden_file(self.typescript() or self.translate_path(self.path))
        except ValueError:  # (a NUL byte in the path, which no file's name has)
            hidden = True
        if hidden:
            self.send_error(404, "File not found")
            return None
        if EDITION is not None and urllib.parse.urlsplit(self.path).path in ("/", "/index.html"):
            body = page((ROOT / "index.html").read_text(encoding="utf-8"), EDITION).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            return io.BytesIO(body)
        ts = self.typescript()
        if ts:
            try:
                body = stripped(ts)
            except FileNotFoundError:
                self.send_error(500, NODE_NEEDED)
                return None
            except ValueError as e:
                self.send_error(500, f"Could not strip the types of {Path(ts).name}: {e}")
                return None
            self.send_response(200)
            self.send_header("Content-Type", "text/javascript; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            return io.BytesIO(body)
        return super().send_head()

    def list_directory(self, path):
        self.send_error(404, "File not found")
        return None

    def do_GET(self):
        if self.path.startswith("/api/"):
            if not self._trusted():
                return self._json(403, {"error": "Forbidden"})
            handler = ROUTES.gets.get(self.path)
            if handler:
                return self._reply(handler)
            return self._json(404, {"error": "Not found"})
        return super().do_GET()

    def do_POST(self):
        if not self.path.startswith("/api/") or not self._trusted():
            return self._json(403, {"error": "Forbidden"})
        handler, cap = ROUTES.posts.get(self.path, (None, DEFAULT_MAX_BODY))
        try:
            n = int(self.headers.get("Content-Length") or 0)
            if n < 0:
                raise ValueError("a negative length")
            if n > cap:
                return self._json(413, {"error": "The request is too large."})
            body = json.loads(self.rfile.read(n) or b"{}")
        except ValueError:
            return self._json(400, {"error": "Bad request"})
        if not isinstance(body, dict):
            return self._json(400, {"error": "The request's body is a JSON object."})
        if handler:
            return self._reply(handler, body)
        return self._json(404, {"error": "Not found"})


class Server(http.server.ThreadingHTTPServer):
    """The server, with room for a page's requests to wait their turn.

    The page asks for some 450 files as it starts, each on a connection of its own. Before Python 3.15 only
    five connections can wait to be taken; Windows refuses the next one at once, and the app does not start
    without the file it was for. (macOS and Linux keep trying, so there it is only slower.)
    """
    request_queue_size = 128


if __name__ == "__main__":
    if not node_ready():
        raise SystemExit(NODE_NEEDED)
    os.chdir(ROOT)
    sys.path.insert(0, str(ROOT))
    with Server(("127.0.0.1", PORT), Handler) as httpd:
        url = f"http://127.0.0.1:{PORT}"
        print(f"Serving at {url}  (Ctrl+C to stop)" + (f", with the overlay {OVERLAY}" if OVERLAY else "") + (f", the {EDITION} edition" if EDITION else ""))
        if "--no-browser" not in sys.argv:
            try:
                webbrowser.open(url)
            except Exception:
                pass
        httpd.serve_forever()
