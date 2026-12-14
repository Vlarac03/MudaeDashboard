"""Desktop entry point for MudaeDashboard (pywebview window + local HTTP server)."""
import datetime as dt
import json
import shutil
import socket
import threading
from pathlib import Path

import webview

import mudae


class Api:
    """JS bridge exposed to the webview window."""

    def __init__(self):
        self._window = None

    def _dialog(self, kind):
        fd = getattr(webview, "FileDialog", None)
        if fd is not None:
            return getattr(fd, kind)
        return getattr(webview, f"{kind}_DIALOG")

    def import_dades(self):
        """Lets the user pick an existing dades/ folder (or parent folder) and copies it into mudae.DADES."""
        if not self._window:
            return {"ok": False, "error": ""}
        sel = self._window.create_file_dialog(self._dialog("FOLDER"))
        if not sel:
            return {"ok": False, "error": ""}
        src = Path(sel[0])
        if (src / "dades").is_dir() and not (src / "config.json").is_file():
            src = src / "dades"
        if not (src / "config.json").is_file() and not (src / "series").is_dir():
            return {"ok": False, "error": mudae.t("No ho entenc")}
        mudae.DADES.mkdir(parents=True, exist_ok=True)
        shutil.copytree(src, mudae.DADES, dirs_exist_ok=True)
        mudae.reload_config()
        mudae.run()
        return {"ok": True}

    def export_backup(self):
        """Saves a complete ZIP backup (dades/ including estat.json) via a native Save dialog."""
        if not self._window:
            return {"ok": False, "error": ""}
        default_name = f"mudae-copia-{dt.date.today().isoformat()}.zip"
        sel = self._window.create_file_dialog(
            self._dialog("SAVE"),
            save_filename=default_name,
            file_types=("ZIP (*.zip)",),
        )
        if not sel:
            return {"ok": False, "error": ""}
        dest = Path(sel[0] if isinstance(sel, (list, tuple)) else sel)
        if dest.suffix.lower() != ".zip":
            dest = dest.with_suffix(".zip")
        dest.write_bytes(mudae.make_backup_zip())
        return {"ok": True, "path": str(dest)}

    def import_backup(self):
        """Restores a ZIP backup (full dades/) or legacy JSON state backup via a native Open dialog."""
        if not self._window:
            return {"ok": False, "error": ""}
        sel = self._window.create_file_dialog(
            self._dialog("OPEN"),
            file_types=("Backup (*.zip;*.json)",),
        )
        if not sel:
            return {"ok": False, "error": ""}
        src = Path(sel[0] if isinstance(sel, (list, tuple)) else sel)
        try:
            if src.suffix.lower() == ".json":
                j = json.loads(src.read_text(encoding="utf-8"))
                d = j.get("data") if isinstance(j, dict) and j.get("mudae") == 1 else None
                if not isinstance(d, dict):
                    return {"ok": False, "error": mudae.t("Aquest fitxer no és una còpia d'aquest tauler.")}
                mudae.save_state(d)
                return {"ok": True, "n": len(d)}
            n = mudae.restore_backup_zip(src.read_bytes())
            return {"ok": True, "n": n}
        except (ValueError, OSError) as ex:
            return {"ok": False, "error": str(ex)}

    def focus_app(self):
        """Restores/focuses the desktop window when a notification is clicked."""
        if self._window:
            try:
                self._window.restore()
            except Exception:
                pass

    def close_app(self):
        """Closes the desktop window (used during self-update or /quit)."""
        if self._window:
            try:
                self._window.destroy()
            except Exception:
                pass

    def save_state(self, data, base_rev=None):
        """Saves dashboard state directly via pywebview IPC with stale-revision protection."""
        try:
            ok, rev = mudae.save_state_checked(data, base_rev)
            return {"ok": ok, "stale": not ok, "rev": rev}
        except (ValueError, OSError) as ex:
            return {"ok": False, "error": str(ex)}


def _start_http(on_quit):
    port = mudae.PORT
    httpd = mudae.start_server(port=port, use_watchdog=False, on_quit=on_quit, force_takeover=True)
    if httpd is None:
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            port = probe.getsockname()[1]
        httpd = mudae.start_server(port=port, use_watchdog=False, on_quit=on_quit)

    def _serve():
        try:
            httpd.serve_forever()
        finally:
            httpd.server_close()

    threading.Thread(target=_serve, daemon=True).start()
    return httpd, port


def main():
    mudae.neteja_exe()
    mudae.run()
    api = Api()
    httpd, port = _start_http(api.close_app)
    icon = mudae.DIR / "icones" / "mudae.ico"
    if not icon.exists():
        icon = mudae.APP_DIR / "icones" / "tauler.ico"
    url = f"http://127.0.0.1:{port}/dashboard.html"
    api._window = webview.create_window(
        mudae.TITLE_TEXT,
        url,
        width=1280,
        height=840,
        min_size=(460, 420),
        background_color="#111016",
        js_api=api,
    )

    def _on_closing():
        try:
            res = api._window.evaluate_js("window._snapStateWithRev ? window._snapStateWithRev() : null")
            if isinstance(res, dict) and isinstance(res.get("data"), dict) and res["data"]:
                mudae.save_state_checked(res["data"], res.get("rev"))
        except Exception:
            pass

    try:
        api._window.events.closing += _on_closing
    except Exception:
        pass
    try:
        try:
            webview.start(gui="edgechromium", icon=str(icon))
        except Exception:
            webview.start(icon=str(icon))
    finally:
        httpd.shutdown()


if __name__ == "__main__":
    main()
