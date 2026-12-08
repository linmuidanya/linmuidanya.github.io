#!/usr/bin/env python3
"""Edit the site's menu and title in a local Git checkout."""

import argparse
import difflib
import hmac
import json
import secrets
import shutil
import subprocess
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Lock
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
FILES = {"_data/blog.yml", "_data/navigation.yml"}
SCRIPTS = (
    "assets/lib/js-yaml/js-yaml.min.js", "assets/js/site-settings-yaml.js",
    "assets/js/site-settings-patch.js", "assets/js/site-settings.js",
)
STYLES = ("assets/css/style.css", "assets/css/site-settings.css")
ASSETS = {*SCRIPTS, *STYLES, "assets/fonts/inter-latin-wght-normal.woff2"}


class InvalidSettings(ValueError):
    pass


class ChangedOnDisk(Exception):
    pass


def run(args, data=None):
    return subprocess.run(args, cwd=ROOT, input=data, capture_output=True, check=True)


def settings(updates=None):
    args = ["ruby", "scripts/site_settings.rb"]
    if updates is not None:
        args.append("--check-stdin")
    for path in FILES:
        if (ROOT / path).is_symlink() or (ROOT / path).parent.is_symlink():
            raise InvalidSettings("Use regular files in the checkout’s _data directory.")
    try:
        result = run(args, json.dumps(updates).encode() if updates is not None else None)
    except subprocess.CalledProcessError as error:
        raise InvalidSettings(error.stderr.decode(errors="replace").strip() or "Invalid settings.") from error
    data = json.loads(result.stdout)
    data["revision"] = run(["git", "rev-parse", "HEAD"]).stdout.decode().strip()
    return data


def change_patch(path, source, replacement):
    before, after = source.splitlines(keepends=True), replacement.splitlines(keepends=True)
    lines = difflib.unified_diff(before, after, "a/" + path, "b/" + path, n=max(len(before), len(after)))
    return "".join(line if line.endswith("\n") else line + "\n\\ No newline at end of file\n" for line in lines)


def save(files):
    if not isinstance(files, list) or not 1 <= len(files) <= len(FILES):
        raise InvalidSettings("Choose one or both settings files.")
    original = settings()["sources"]
    updates, patches = {}, []
    for item in files:
        if not isinstance(item, dict):
            raise InvalidSettings("Invalid settings file.")
        path, content = item.get("path"), item.get("content")
        if not isinstance(path, str) or path not in FILES or path in updates or not isinstance(content, str):
            raise InvalidSettings("Invalid settings file.")
        if original[path]["sha"] != item.get("baseSha"):
            raise ChangedOnDisk("A settings file changed on disk. Review your draft against the latest copy.")
        updates[path] = content
        patches.append(change_patch(path, original[path]["text"], content))
    settings(updates)
    patch = "".join(patches).encode()
    if patch:
        # git apply checks the full original text and applies both files as one working-tree change.
        try:
            run(["git", "apply", "--whitespace=nowarn", "-"], patch)
        except subprocess.CalledProcessError as error:
            raise ChangedOnDisk("Git could not apply the edit to the current files. Reload to review the checkout.") from error
    return settings()


def page():
    styles = "".join(f'<link rel="stylesheet" href="/{path}">' for path in STYLES)
    scripts = "".join(f'<script defer src="/{path}"></script>' for path in SCRIPTS)
    editor = (ROOT / "_includes/site-settings-editor.html").read_text(encoding="utf-8")
    return (f'<!doctype html><html lang="en"><head><meta charset="utf-8">'
            f'<meta name="viewport" content="width=device-width,initial-scale=1">'
            f'<title>Site settings · Local checkout</title>{styles}{scripts}</head>'
            f'<body class="site-settings-local"><main>{editor}</main></body></html>').encode()


class Handler(BaseHTTPRequestHandler):
    def reply(self, code, mime, body):
        self.send_response(code)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'")
        self.end_headers()
        self.wfile.write(body)

    def respond_json(self, code, obj):
        self.reply(code, "application/json; charset=utf-8", json.dumps(obj, ensure_ascii=False).encode())

    def send_settings(self, result):
        self.respond_json(200, {**result, "localSaveToken": self.server.save_token})

    def local_host(self):
        return self.headers.get("Host") == f"127.0.0.1:{self.server.server_port}"

    def do_GET(self):
        if not self.local_host():
            return self.respond_json(403, {"error": "Use the local checkout address."})
        path = urlsplit(self.path).path
        if path in ("/", "/manage/settings", "/manage/settings/"):
            return self.reply(200, "text/html; charset=utf-8", page())
        if path == "/assets/site-settings.json":
            try:
                with self.server.settings_lock:
                    current = settings()
                return self.send_settings(current)
            except InvalidSettings as error:
                return self.respond_json(422, {"error": str(error)})
        asset = path[1:]
        if asset not in ASSETS:
            return self.respond_json(404, {"error": "Page not found."})
        mime = {".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2"}
        self.reply(200, mime[Path(asset).suffix], (ROOT / asset).read_bytes())

    def do_POST(self):
        if urlsplit(self.path).path != "/manage/settings/save":
            return self.respond_json(404, {"error": "Page not found."})
        token = self.headers.get("X-Settings-Token", "").encode()
        if (not self.local_host() or self.headers.get("Origin") != self.server.origin
                or not hmac.compare_digest(token, self.server.save_token.encode())):
            return self.respond_json(403, {"error": "Open the local settings editor to save changes."})
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 512 * 1024 or self.headers.get_content_type() != "application/json":
                raise InvalidSettings("Invalid settings request.")
            data = json.loads(self.rfile.read(length))
            if not isinstance(data, dict):
                raise InvalidSettings("Invalid settings request.")
            with self.server.settings_lock:
                current = save(data.get("files"))
            self.send_settings(current)
        except ChangedOnDisk as error:
            self.respond_json(409, {"error": str(error)})
        except (ValueError, UnicodeError) as error:
            self.respond_json(422, {"error": str(error)})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8765, help="local port (default 8765)")
    port = parser.parse_args().port
    if not 0 <= port <= 65535:
        parser.error("Choose a port between 0 and 65535.")
    if not all(shutil.which(tool) for tool in ("ruby", "git")):
        parser.exit(1, "Install Ruby and Git to use the local settings editor.\n")
    try:
        with ThreadingHTTPServer(("127.0.0.1", port), Handler) as server:
            server.settings_lock = Lock()
            server.origin = f"http://127.0.0.1:{server.server_port}"
            server.save_token = secrets.token_urlsafe(32)
            print(f"Edit site settings at {server.origin}/manage/settings/", flush=True)
            server.serve_forever()
    except KeyboardInterrupt:
        pass
    except OSError as error:
        parser.exit(1, f"Could not start the local editor: {error}\n")


if __name__ == "__main__":
    main()
