"""Actualitza el tauler de Mudae a partir del que enganxes a la carpeta dades/.

Ús: python mudae.py   (o doble clic a Actualitza.bat)

- dades/series/<Sèrie>.txt  -> el que respon `$ima <sèrie>` (una sèrie per fitxer)
- dades/harem.txt           -> el teu harem (el desa el `$mma+s` de «Posar al dia»)
- dades/wishlist.txt        -> el teu `$wl`
Pots enganxar-ho tal qual de Discord: les capçaleres i la numeració s'ignoren.
"""
import csv
import base64
import datetime as dt
import html
import io
import json
import os
import re
import shutil
import sys
import threading
import time
from pathlib import Path

APP_VERSION = "2.0.11"
EXE_NAME = "MudaeDashboard.exe"
SETUP_NAME = "MudaeDashboard-Setup.exe"
FROZEN = bool(getattr(sys, "frozen", False))
APP_DIR = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent)) if FROZEN else Path(__file__).resolve().parent
DIR = Path(sys.executable).resolve().parent if FROZEN else APP_DIR
IS_INSTALLED = FROZEN and (DIR / "_internal").is_dir()


def default_appdata_dades():
    return Path(os.environ.get("APPDATA") or Path.home()) / "MudaeDashboard" / "dades"


def _web(nom):
    """El JavaScript i l'estil del tauler viuen a web/: aquí es llegeixen tal qual (els __MARCADORS__ els omple cada pàgina)."""
    return (APP_DIR / "web" / nom).read_text(encoding="utf-8")


if IS_INSTALLED:
    DADES = default_appdata_dades()
    DASH = DADES.parent / "dashboard.html"
elif FROZEN:
    _local_dades = DIR / "dades"
    DADES = _local_dades if _local_dades.is_dir() else default_appdata_dades()
    DASH = (DIR / "dashboard.html") if _local_dades.is_dir() else (DADES.parent / "dashboard.html")
else:
    DADES = DIR / "dades"
    DASH = DIR / "dashboard.html"
DADES.mkdir(parents=True, exist_ok=True)  # si falta (còpia nova), que no peti

_LOG_LOCK = threading.Lock()
LOG_MAX_BYTES = 512 * 1024


def log_event(event, level="INFO", **info):
    """Afegeix una línia curta al fitxer de registre (dades/mudae.log) amb rotació per mida."""
    try:
        path = DADES / "mudae.log"
        path.parent.mkdir(parents=True, exist_ok=True)
        ts = dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        parts = [f"{ts} [{level}] {event}"]
        for k, v in info.items():
            s = str(v).replace("\r", " ").replace("\n", " ")
            if len(s) > 200:
                s = s[:197] + "..."
            parts.append(f"{k}={s}")
        line = " ".join(parts) + "\n"
        with _LOG_LOCK:
            if path.exists() and path.stat().st_size > LOG_MAX_BYTES:
                tail = path.read_bytes()[-(LOG_MAX_BYTES // 2):]
                nl = tail.find(b"\n")
                path.write_bytes(tail[nl + 1:] if nl != -1 else tail)
            with path.open("a", encoding="utf-8") as f:
                f.write(line)
    except OSError:
        pass


def save(path, text):
    """Desa sense deixar mai un fitxer a mitges: primer en un de provisional i després el canvia d'una vegada.
    Si es tallés (es penja, s'apaga l'ordinador), queda el d'abans sencer, no un JSON trencat que esborraria les dades en tornar-lo a desar."""
    tmp = path.with_name(path.name + ".nou")
    tmp.write_text(text, encoding="utf-8")
    for intent in range(6):  # l'antivirus o l'indexador de Windows bloquegen el fitxer un instant
        try:
            return os.replace(tmp, path)
        except PermissionError:
            if intent == 5:
                tmp.unlink(missing_ok=True)
                raise
            time.sleep(0.3)


def save_json(path, data):
    save(path, json.dumps(data, ensure_ascii=False, indent=1))


XLSX = DIR / "Mudae - estrategia.xlsx"  # l'Excel d'abans: només se'n llegeix el que hi havies escrit, un sol cop
PREV = DADES / "anterior.json"  # com estava tot l'última vegada: per als avisos de canvis i les prioritats
HIST = DADES / "historial.csv"
CONFIG_FILE = DADES / "config.json"
from i18n import STRINGS  # noqa: E402  (castellà i anglès; el text en català fa de clau)


def _read_config():
    try:
        return json.loads((DADES / "config.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


CONFIG = _read_config()
ME = CONFIG.get("usuari", "")  # el teu nom a Mudae (el que surt a «Pertenece a …»)
DISCORD_ID = CONFIG.get("discord_id", "")  # opcional, de $myid: les ordres copiades et mencionen bé
LANG = CONFIG.get("idioma", "en")  # ca, es o en (el tria Configura.bat)


def t(text, **kw):
    """Text en l'idioma de config.json. Les dades internes (Meu, Alta, Pendent…) es guarden sempre en català."""
    s = STRINGS.get(LANG, {}).get(text, text)
    return s.format(**kw) if kw else s


CANON = {STRINGS[lang].get(k, k): k for lang in STRINGS for k in
         ("Alta", "Mitjana", "Baixa", "Pendent", "Enviat", "Acceptat", "Rebutjat", "Guardar", "Per intercanviar", "Divorciar")}


def canon(v):
    """Valor escrit a l'Excel (en qualsevol idioma) -> la clau interna en català."""
    return CANON.get(v, v)


TITLE_TEXT = f"Mudae · {CONFIG['servidor']}" if CONFIG.get("servidor") else t("Tauler de Mudae")
ALTRES = "Altres (no la sé: mira-la amb $im)"
# Personatges que vols que el tauler et proposi primer quan s'allibera un lloc a la wishlist (després, la resta de prioritat Alta)
PREFERITS = CONFIG.get("preferits", [])


def reload_config():
    """Torna a llegir config.json i actualitza les rutes derivades de DADES."""
    global CONFIG_FILE, PREV, HIST, CONFIG, ME, DISCORD_ID, LANG, TITLE_TEXT, PREFERITS
    CONFIG_FILE = DADES / "config.json"
    PREV = DADES / "anterior.json"
    HIST = DADES / "historial.csv"
    CONFIG = _read_config()
    ME = CONFIG.get("usuari", "")
    DISCORD_ID = CONFIG.get("discord_id", "")
    LANG = CONFIG.get("idioma", "en")
    TITLE_TEXT = f"Mudae · {CONFIG['servidor']}" if CONFIG.get("servidor") else t("Tauler de Mudae")
    PREFERITS = CONFIG.get("preferits", [])


STATE_REV_KEY = "_rev"
_STATE_LOCK = threading.Lock()


def read_state():
    """Llegeix l'estat desat del tauler (dades/estat.json): només claus «mudae-*» amb valor de text."""
    try:
        data = json.loads((DADES / "estat.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    if not isinstance(data, dict):
        return {}
    return {k: v for k, v in data.items() if isinstance(k, str) and k.startswith("mudae-") and isinstance(v, str)}


def read_state_rev():
    """Retorna la revisió actual de dades/estat.json (0 si encara no en té)."""
    try:
        data = json.loads((DADES / "estat.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return 0
    if not isinstance(data, dict):
        return 0
    try:
        return max(0, int(data.get(STATE_REV_KEY) or 0))
    except (ValueError, TypeError):
        return 0


def save_state(data):
    """Desa l'estat del tauler a dades/estat.json de forma atòmica i incrementa la revisió."""
    if not isinstance(data, dict):
        raise ValueError(t("No ho entenc"))
    with _STATE_LOCK:
        new_rev = read_state_rev() + 1
        clean = {k: v for k, v in data.items() if isinstance(k, str) and k.startswith("mudae-") and isinstance(v, str)}
        clean[STATE_REV_KEY] = new_rev
        save_json(DADES / "estat.json", clean)
        return new_rev


def save_state_checked(data, base_rev=None):
    """Desa l'estat només si base_rev no és anterior a la revisió actual al disc."""
    if not isinstance(data, dict):
        raise ValueError(t("No ho entenc"))
    with _STATE_LOCK:
        cur_rev = read_state_rev()
        if base_rev is not None:
            try:
                if int(base_rev) < cur_rev:
                    return (False, cur_rev)
            except (ValueError, TypeError):
                pass
        new_rev = cur_rev + 1
        clean = {k: v for k, v in data.items() if isinstance(k, str) and k.startswith("mudae-") and isinstance(v, str)}
        clean[STATE_REV_KEY] = new_rev
        save_json(DADES / "estat.json", clean)
        return (True, new_rev)

GRUPS = {
    "reclam": "POTS RECLAMAR",
    "hora": "CADA HORA: no les perdis",
    "dia": "UN COP AL DIA",
    "comodi": "COMODINS: guarda'ls per quan calguin",
    "aconseguit": "UN COP PER SETMANA (o quan aconsegueixis algú)",
    "temps": "QUAN TINGUIS TEMPS",
}
# (grup, què, ordre, com, quan es torna a poder fer): surt al full Rutina i al tauler, per ordre d'importància.
# «hora» = al reinici de tirades · «reclam» = al pròxim reclam · «rt» = les hores del $rt · «utc» = a mitjanit UTC · un número = hores des que la fas
# Les hores que depenen del servidor o de tu (reinicis, $rt) surten del que enganxes ($tu, $settings, $bonus), mai d'aquí.
RUTINA = [
    ("reclam", "Reclamar", "clic al cor", "El millor que surti: wishlist > les teves sèries > molta kakera. Si no surt res bo, espera't: a l'última hora abans del reinici, reclama el millor que hi hagi", "reclam"),
    ("hora", "Tirades", "$m", "Fes-les totes: les que no fas es perden", "hora"),
    ("hora", "Kakera", "clic al botó", "Cada reacció gasta poder: enganxa el $tu per saber quant", "hora"),
    ("hora", "Pokéslot", "$p", "Tirada de Pokémon: cada 2 h, per a tots els servidors", 2),
    ("hora", "Mirar què tens", "$tu", "Enganxa'l a la casella de dalt: marca sol el que ja has fet", "hora"),
    ("dia", "Votar", "$vote", "Et guarda un reinici de tirades: el gastes amb $rolls. Cada 12 h", 12),
    ("dia", "Reinici de tirades", "$daily", "Et guarda un reinici de tirades, com el $vote: el gastes amb $rolls. Cada 20 h (cal tenir 5 personatges al $ll)", 20),
    ("dia", "Esferes", "$oh (×4)", "Primer blaves (destapen 3), als últims clics les millors. 2 minuts!", "utc"),
    ("dia", "Trobar la vermella", "$oc", "Si en tens. Fes servir l'ajudant: et diu on clicar", "utc"),
    ("comodi", "Un altre reclam", "$rt", "Ja has reclamat i en surt un de la wishlist o de les teves sèries? Torna a reclamar", "rt"),
    ("comodi", "Recarregar el poder", "$dk", "Quan no et quedi poder per a la kakera: el torna tot i dona kakera. Cada 20 h", 20),
    ("aconseguit", "Treure'l de la wishlist", "$wishremove <nom>", "I posa-hi el primer de «Per omplir» (full Wishlist)", None),
    ("aconseguit", "Posar al dia les dades", "$mma+s · $wls · $imaso <sèrie>", "Per privat i sense pàgines. Enganxa-ho a la casella d'Avui", None),
    ("aconseguit", "Obrir el tauler", "Mudae", "Accés directe de l'escriptori: posa al dia el tauler i l'obre", None),
    ("temps", "Intercanvis", "$trade @persona", "Full Intercanvis: a qui demanar què. Ofereix dels Sobrants", None),
    ("temps", "Kakera estalviada", "$kt", "A la pestanya Millores et diu en què gastar-la: insígnies, torre o kakeraloots", None),
]

SKIP = re.compile(r"Harem de|Wishlist|^Page\b|^P[aàá]gina\b|\bAPP\b|—\s*\d{1,2}:\d{2}|^\$|^Mudae$|^\d+\s*/\s*\d+$", re.I)
HEART_ONLY = re.compile(r"^(.*?)\s*(?:💞|💖|💗|❤️|❤|♥️|♥)\s*$")  # «Nom 💞» del $imas (sense la «o»): reclamat, propietari desconegut
CLAIM = re.compile(r"^(.*?)\s*(?:💞|💖|💗|❤️|❤|♥️|♥)?\s*=>\s*(\S+)\s*$")
IMASO_TITLE = re.compile(r"^(?:\d+\.\s+)?\S.*\s\d+\s*/\s*\d+$")  # «1. Harry Potter 49/94»: el títol del $imaso


def drop_header(text, check=True):
    """El $imaso comença amb el títol de la sèrie («1. Harry Potter 49/94») i un bloc amb els àlies: ho traiem.

    El bloc d'àlies acaba amb «… $ima? …», amb la línia separadora de Mudae (un espai) o, si no, és àlies quan sense
    ell queden just els personatges que diu el títol. Si al final no en queden tants, no es desa res.
    """
    rows = text.splitlines()
    count = lambda rs: len(parse_owners("\n".join(rs)))
    for i, raw in enumerate(rows[:6]):
        if IMASO_TITLE.match(raw.strip()):
            total = int(re.search(r"(\d+)\s*$", raw).group(1))
            k = next((j for j in range(i + 1, len(rows)) if rows[j].strip()), len(rows))   # primera línia del bloc
            end = next((j for j in range(k, len(rows)) if not rows[j].strip()), len(rows))  # línia buida que el tanca
            block = rows[k:end]
            aliases = block and not any("=>" in r for r in block) and (
                "$ima?" in block[-1] or (end < len(rows) and rows[end] != "") or count(rows[end + 1:]) == total)
            body = rows[end + 1 if aliases else k:]
            if check and count(body) != total:  # a les especials n'hi ha prou amb un tros (els Eevee dels 1.025 Pokémon)
                raise ValueError(t("Mudae diu que la sèrie té {total} personatges i n'he llegit {n}. Copia el $imaso sencer, per privat i sense pàgines.",
                                   total=total, n=count(body)))
            return "\n".join(rows[:i] + body)
    return text


def from_imaa(text, check=True):
    """$imaa+os <sèrie> («Castle 3/8» i «Kate Beckett 💞 => pep - Castle»): torna el $imaso de sempre, sense el títol ni « - Castle».
    Els de sota «Pers. sin serie principal…» porten una altra sèrie: fora. Si no és aquest format, torna el text tal qual.
    """
    rows = [re.sub(r"^\d+\.\s+", "", r.replace("⭐", "").strip()) for r in text.splitlines()]
    title = next((r for r in rows[:6] if IMASO_TITLE.match(r)), None)
    s = title and re.sub(r"\s+\d+\s*/\s*\d+$", "", title).strip().casefold()
    tail = lambda r: r.rsplit(" - ", 1)[1].strip().casefold()
    if not s or not any(" - " in r and tail(r) == s for r in rows):
        return text
    main = [r.rsplit(" - ", 1)[0].strip() for r in rows if " - " in r and tail(r) == s]
    foot = sum(1 for r in rows if " - " in r and tail(r) != s)
    total = int(re.search(r"(\d+)$", title).group(1))
    if check and len(main) + foot < total:  # no sabem si el total de Mudae compta els de sota
        raise ValueError(t("Mudae diu que la sèrie té {total} personatges i n'he llegit {n}. Copia el $imaso sencer, per privat i sense pàgines.",
                           total=total, n=len(main)))
    return "\n".join(main)


def lines(path):
    """Línies útils d'un fitxer enganxat de Discord, amb la marca ⭐ si n'hi havia."""
    out = []
    if not path.exists():
        return out
    for raw in path.read_text(encoding="utf-8-sig").splitlines():
        star = "⭐" in raw
        line = re.sub(r"^\d+\.\s+", "", raw.replace("⭐", "").strip())  # numeració de Discord: "2. Remus Lupin"
        line = re.sub(r"\s+\|\s.*$", "", line)  # nota de Mudae ($note): "Ginger Torte | RANDOM"
        line = re.sub(r"(?:\s*(?:✅|❌|✔️?|☑️?)|\s+\+\d+\s*%)+\s*$", "", line)  # marques del $wl: "Albedo ✅ +100%"
        if line and not SKIP.search(line):
            out.append((line.strip(), star))
    return out


def specials():
    """Col·leccions especials: grups de personatges triats per tu (p. ex. els Eevee de la Pokédex), no sèries de Mudae."""
    f = DADES / "especials.json"
    return json.loads(f.read_text(encoding="utf-8")) if f.exists() else []


def special_sources():
    """Sèries d'on surten les especials, per a «Totes les teves sèries»: {especial: {sèrie: personatges (0: no ho sabem)}}.
    Les diu el harem ($mma+s) i el $imaso que hi enganxes (dades/especials-fonts.json). Una especial tota teva no hi va
    (els Eevee dels 1.025 Pokémon: el harem ja ho diu), ni una sèrie que ja col·lecciones."""
    load = lambda p: json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}
    saved = load(DADES / "especials-fonts.json")
    by_name = {n: s for s, ns in load(DADES / "series-sobrants.json").items() if s != ALTRES for n in ns}
    harem = {n for n, _ in lines(DADES / "harem.txt")}
    out = {}
    for sp in specials():
        p = series_path(sp)
        names = list(parse_owners(p.read_text(encoding="utf-8-sig"))) if p.exists() else []
        if all(n in harem for n in names):
            continue
        srcs = dict.fromkeys(by_name[n] for n in names if n in by_name)
        srcs.update(saved.get(sp, {}))
        out[sp] = {s: n or 0 for s, n in srcs.items() if not series_path(s).exists()}
    return out


def save_sources(learned):
    """Desa d'on surt cada especial i quants personatges té la sèrie ({especial: {sèrie: personatges}})."""
    f = DADES / "especials-fonts.json"
    m = json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}
    for sp, d in learned.items():
        m.setdefault(sp, {}).update(d)
    save_json(f, m)


def parse_owners(text):
    """Nom -> propietari d'un text de Mudae ($imaso, $imas o una llista): "" lliure, None «💞» sense saber de qui."""
    out = {}
    for raw in text.splitlines():
        line = re.sub(r"^\d+\.\s+", "", raw.replace("⭐", "").strip())
        if not line or SKIP.search(line):
            continue
        m, h = CLAIM.match(line), HEART_ONLY.match(line)
        name, owner = (m.group(1), m.group(2)) if m else (h.group(1), None) if h else (line, "")
        if out.get(name.strip(), "") == "":  # repetit: mana la línia que diu de qui és
            out[name.strip()] = owner
    return out


def read_series():
    rows = []
    spec = set(specials())
    hp, sp = DADES / "harem.txt", DADES / "series-sobrants.json"
    harem, ht = {n for n, _ in lines(hp)}, hp.stat().st_mtime if hp.exists() else 0
    try:  # la sèrie de cada personatge del harem (del $mma+s): un altre «Link» d'una altra sèrie no és el teu
        h_serie = {n: s.casefold() for s, ns in json.loads(sp.read_text(encoding="utf-8")).items() if s != ALTRES for n in ns}
    except (OSError, ValueError):
        h_serie = {}
    for f in sorted((DADES / "series").glob("*.txt")):
        seen, serie = {}, f.stem.translate(FROM_FILE)
        fresh = ht >= f.stat().st_mtime  # harem més nou que la sèrie: hi mana ell (has reclamat algú i no has tornat a fer el $imaso)
        for line, _ in lines(f):
            m = CLAIM.match(line)
            h = HEART_ONLY.match(line)
            name, owner = (m.group(1).strip(), m.group(2)) if m else (h.group(1).strip(), "algú") if h else (line, "")
            if owner.casefold() == ME.casefold():  # Mudae escriu els noms en minúscula («pep»), tu pots haver posat «Pep»
                owner = ME
            # el harem et diu que el teu és d'una altra sèrie i aquest és d'un altre jugador: és un altre amb el mateix nom.
            # shortcut: un de lliure amb el mateix nom encara surt com a teu; no es pot saber sense el $imaso (TBBT porta els de Young Sheldon)
            other = owner not in ("", "algú", ME) and h_serie.get(name, serie.casefold()) != serie.casefold()
            if name in harem and (serie in spec or fresh and not other):  # a les especials, sempre (no hi ha cap $imaso que ho digui)
                owner = ME
            if name not in seen:
                seen[name] = len(rows)
                rows.append({"serie": serie, "name": name, "owner": owner})
            elif rows[seen[name]]["owner"] == "":  # repetit: mana la línia que diu de qui és
                rows[seen[name]]["owner"] = owner
    return rows


def old_inputs():
    """Com estava tot l'última vegada: propietari i prioritat de cada personatge i estat dels intercanvis."""
    old = {"col": {}, "col_name": {}, "trade": {}}
    try:
        m = json.loads(PREV.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return excel_inputs(old)
    except ValueError:
        return old
    for serie, name, owner, prio in m.get("col", []):
        old["col"][(serie, name)] = old["col_name"][name] = {"owner": owner, "prio": prio}
    for owner, name, status in m.get("trade", []):
        old["trade"][(owner, name)] = status
    return old


def save_prev(d):
    save(PREV, json.dumps({"col": [[r["serie"], r["name"], r["owner"], r["prio"]] for r in d["rows"]],
                           "trade": [[x["owner"], x["name"], x["status"]] for x in d["trades"] if x["status"] != "Pendent"]},
                          ensure_ascii=False))


def excel_inputs(old):
    """Un sol cop, en passar d'una versió amb Excel: les prioritats i els intercanvis que hi havies escrit.
    shortcut: fa servir l'openpyxl que hagi quedat a lib/ (ja no ve amb el programa); sense, o amb l'Excel malmès, es comença de zero."""
    def rows(name, first):
        ws = sheet(wb, name)
        return (tuple(r) + (None,) * 7 for r in ws.iter_rows(min_row=first, values_only=True)) if ws else ()
    try:
        sys.path.insert(0, str(DIR / "lib"))
        from openpyxl import load_workbook
        wb = load_workbook(XLSX, read_only=True)
    except Exception:
        return old
    try:
        for r in rows("Col·lecció", 2):  # (+ None: una fila pot venir més curta si les últimes cel·les són buides)
            if r[1]:
                old["col"][(r[0], r[1])] = old["col_name"][r[1]] = {"owner": r[2] or "", "prio": canon(r[4])}
        for r in rows("Intercanvis", 5):
            if r[0] and r[1]:
                old["trade"][(r[0], r[1])] = canon(r[5])
    except Exception:
        pass  # un full a mitges: el que s'hagi llegit
    finally:
        wb.close()
    return old


def sheet(wb, name):
    """Full de l'Excel anterior pel seu nom en qualsevol idioma (si has canviat d'idioma, no es perd res)."""
    for n in (name, *(STRINGS[lang].get(name, name) for lang in STRINGS)):
        if n in wb.sheetnames:
            return wb[n]
    return None


def state(owner):
    return "Meu" if owner == ME else ("Lliure" if not owner else "D'algú altre")


def build_data():
    rows = read_series()
    old = old_inputs()
    changes = []
    for r in rows:
        prev = old["col"].get((r["serie"], r["name"])) or old["col_name"].get(r["name"])  # per nom: si la sèrie s'ha reanomenat
        r["prio"] = (prev or {}).get("prio") or "Mitjana"
        r["state"] = state(r["owner"])
        if prev is None:
            if old["col"]:
                changes.append(("nou", r, ""))
        elif prev["owner"] != r["owner"]:
            changes.append(("canvi", r, prev["owner"]))

    by_name = {r["name"]: r for r in rows}
    wl_raw = lines(DADES / "wishlist.txt")
    wishlist = []
    for name, star in wl_raw:
        r = by_name.get(name)
        st = r["state"] if r else "?"
        if st == "Meu":
            todo = t("Ja és teu: treu-lo")
        elif st == "D'algú altre":
            todo = t("L'ha reclamat {owner}: treu-lo (intercanvi)", owner=r["owner"])
        elif st == "Lliure":
            todo = t("Bé")
        else:
            todo = t("No és a cap sèrie teva: mira-ho amb $im")
        wishlist.append({"name": name, "star": star, "serie": r["serie"] if r else "", "state": st, "ok": st == "Lliure", "todo": todo})
    wl_names = {w["name"] for w in wishlist}
    free_alta = [r for r in rows if r["state"] == "Lliure" and r["prio"] == "Alta" and r["name"] not in wl_names]
    rank = {n: i for i, n in enumerate(PREFERITS)}
    free_alta.sort(key=lambda r: (rank.get(r["name"], len(rank)), r["serie"], r["name"]))

    trades, seen = [], set()
    for r in sorted((r for r in rows if r["state"] == "D'algú altre"), key=lambda r: (r["owner"], r["serie"], r["name"])):
        if r["name"] in seen:
            continue
        seen.add(r["name"])
        trades.append({**r, "status": old["trade"].get((r["owner"], r["name"])) or "Pendent"})

    sob_file = DADES / "series-sobrants.json"
    sob_map = json.loads(sob_file.read_text(encoding="utf-8")) if sob_file.exists() else {}
    sob_serie = {n: s for s, ns in sob_map.items() for n in ns}
    mine = {r["name"] for r in rows if r["state"] == "Meu"}
    harem = [n for n, _ in lines(DADES / "harem.txt")]
    sobrants = [{"name": h, "serie": sob_serie.get(h, ALTRES)} for h in harem if h not in mine]
    size = {}
    for s in sobrants:
        size[s["serie"]] = size.get(s["serie"], 0) + 1
    sobrants.sort(key=lambda s: (s["serie"] == ALTRES, -size[s["serie"]], s["serie"], s["name"]))
    missing = sorted(mine - set(harem))  # teus segons $ima però no al $mm: sol voler dir que el harem és vell

    series = {}
    for r in rows:
        s = series.setdefault(r["serie"], {"name": r["serie"], "total": 0, "Meu": 0, "D'algú altre": 0, "Lliure": 0})
        s["total"] += 1
        s[r["state"]] += 1
    series = sorted(series.values(), key=lambda s: (-s["Meu"], s["name"]))
    return {"rows": rows, "series": series, "wishlist": wishlist, "free_alta": free_alta, "trades": trades,
            "sobrants": sobrants, "sob_size": size, "changes": changes, "harem": harem, "missing": missing}


# ---------------------------------------------------------------- historial
def update_history(d):
    today = dt.date.today().isoformat()
    rows = []
    if HIST.exists():
        with HIST.open(encoding="utf-8", newline="") as f:
            rows = [r for r in csv.DictReader(f) if r["data"] != today]
    rows += [{"data": today, "serie": s["name"], "meus": s["Meu"], "total": s["total"]} for s in d["series"]]
    out = io.StringIO(newline="")
    w = csv.DictWriter(out, fieldnames=["data", "serie", "meus", "total"], lineterminator="\n")  # save() ja posa el salt de Windows
    w.writeheader()
    w.writerows(rows)
    save(HIST, out.getvalue())
    totals = {}
    for r in rows:
        tot = totals.setdefault(r["data"], [0, 0])  # no «t»: taparia la traducció t()
        tot[0] += int(r["meus"])
        tot[1] += int(r["total"])
    return sorted(totals.items())


def hist_html(hist):
    """Com has avançat: els teus i el total de les teves sèries, dia a dia (de historial.csv). Amb un sol dia, res."""
    if len(hist) < 2:
        return ""
    W, H, top = 600, 150, max(b for _, (_, b) in hist)
    pts = lambda k: " ".join(f"{i * W / (len(hist) - 1):.1f},{H - 2 - v[k] * (H - 4) / top:.1f}" for i, (_, v) in enumerate(hist))
    day = lambda d: f"{d[8:10]}/{d[5:7]}/{d[:4]}"
    (d0, (a0, _)), (d1, (a1, b1)) = hist[0], hist[-1]
    text = t("De {a} a {b} teus des del {date}", a=a0, b=a1, date=day(d0))
    line = 'fill="none" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"'
    return (f'<details class="panel fold" data-fold="hist"><summary><h2>{e(t("Com has avançat"))}</h2><span class="muted">{e(text)}</span></summary>'
            f'<div class="fold-body"><div class="legend"><span><i style="background:var(--accent)"></i>{e(t("Teus"))} · {a1}</span>'
            f'<span><i style="background:var(--muted)"></i>{e(t("Total de les teves sèries"))} · {b1}</span></div>'
            f'<svg viewBox="0 0 {W} {H}" preserveAspectRatio="none" style="width:100%;height:{H}px" role="img" aria-label="{e(text)}">'
            f'<polyline points="{pts(1)}" stroke="var(--muted)" stroke-dasharray="4 4" {line}/>'
            f'<polyline points="{pts(0)}" stroke="var(--accent)" {line}/></svg>'
            f'<div class="muted" style="display:flex;justify-content:space-between;font-size:12px"><span>{day(d0)}</span><span>{day(d1)}</span></div></div></details>')


# ---------------------------------------------------------------- tauler
def e(x):
    return html.escape(str(x))


JS_HEAD = _web("head.js")


# Tasques de RUTINA amb hora: el seu nom al tauler (data-id) i la línia del $tu que la marca (les mateixes claus que readTu)
TU_KEY = {"$tu": "tu", "$vote": "vote", "$daily": "daily", "$oh (×4)": "oh", "$oc": "oc", "$m": "rolls",
          "clic al botó": "kakera", "clic al cor": "claim", "$rt": "rt", "$dk": "dk", "$p": "p"}

JS_TODAY = _web("today.js")


JS_REC = _web("rec.js")


JS_COLL = _web("coll.js")


STYLE = _web("estil.css")


# Pestanya Millores. Insígnies ($kakerareward): (nom, preu inicial, què dona). Cada nivell costa preu inicial × nivell.
BADGES = [
    ("Bronze", 1000, "+1 lloc a la wishlist per nivell"),
    ("Silver", 2000, "+25 % de sortir personatges de la wishlist per nivell"),
    ("Gold", 3000, "−10 % del poder que gastes en clicar kakera, per nivell"),
    ("Sapphire", 5000, "+1 tirada per nivell"),
    ("Ruby", 7000, "Wishlist, tirades i menys poder; al IV, totes les insígnies costen −25 %"),
    ("Emerald", 9000, "Desbloqueja el $rt (tornar a reclamar); cada nivell, 10 h menys d'espera"),
    ("Diamond", 12000, "+1 $oh cada dia; al IV, +1 $oc"),
]
# Ordre recomanat (wiki de Mudae, «Kakera Badges», 01/11/2026):
# 1. Gold fins al IV: cada nivell, −10 % del poder per reacció (més kakera de cada tirada), i el IV fa que el $dk et torni tot el poder.
# 2. Bronze II i Silver II (barats) desbloquegen el Ruby. 3. Ruby I-IV: −20 % de poder, +2 tirades, +2 llocs i +50 % de wishlist,
#    i el IV abaixa un 25 % totes les insígnies que queden (la ruta més barata de la wiki: B II, S II, G II i Ruby IV).
# 4. Sapphire (tirades), Emerald ($rt i, al IV, la kakera de cada personatge que reclames), Bronze i Silver al IV, Diamond (esferes).
# Respecta els desbloquejos: Sapphire, B, S i G a I; Ruby, a II; Emerald, a III o dues insígnies al IV.
BADGE_PLAN = [("Bronze", 1), ("Silver", 1), ("Gold", 1), ("Gold", 2), ("Gold", 3), ("Gold", 4), ("Bronze", 2), ("Silver", 2),
              *(("Ruby", n) for n in range(1, 5)), *(("Sapphire", n) for n in range(1, 5)), *(("Emerald", n) for n in range(1, 5)),
              ("Bronze", 3), ("Silver", 3), ("Bronze", 4), ("Silver", 4), *(("Diamond", n) for n in range(1, 5))]
# Pisos de la torre ($kt), de més a menys recomanat (basat en la wiki, «Kakera Tower/Perks»). Cada pis costa més que l'anterior,
# triïs el que triïs. El 8 i el 7 junts: amb el Gold IV i el Ruby III, el poder ple (110 %) dona 3 reaccions de 36 % en lloc de 2 de 40 %.
TOWER = [(8, "Clicar kakera gasta un 4 % menys de poder"), (7, "Poder màxim de kakera al 110 %"), (11, "+1 tirada per hora"),
         (6, "+30 esferes cada vegada que reclames"), (1, "+2 llocs a la wishlist"), (5, "El $oh et destapa 2 botons"),
         (4, "+10 % de segona clau si el personatge és a la wishlist"), (2, "El teu $starwish surt un 50 % més"),
         (9, "+500 de kakera cada 3 h a les claus daurades ($bku)"), (10, "La kakera de llum dona +1 kakera"),
         (3, "Menys límit de $limroul (depèn del servidor)"), (12, "Colors per al $mm i el $profile")]
# Millores d'esferes d'un personatge ($opp), pel número que té a Mudae, agrupades de més a menys recomanades
PERKS = {1: "Més probabilitat que surtin els personatges del costat a la teva wishlist", 2: "+20 de kakera base",
         3: "Probabilitat de +1 botó de kakera", 4: "Probabilitat de +1 clau",
         5: "Esferes per cada botó de kakera que hi cliques", 6: "Pot fer sortir un personatge de la teva wishlist",
         7: "Els botons de kakera poden passar a kakera del caos",
         8: "El primer cop del dia: 4 botons de kakera a meitat de poder, només per a tu",
         9: "El primer cop del dia: un botó d'esferes", 10: "El primer $oh del dia dona +20 esferes"}
PERK_GROUPS = [("Funciona cada dia, encara que no et surti el personatge, i se suma: +20 esferes per cada personatge que la té, fins a 100; del 101 al 200, +8; del 201 al 300, +4; després, +2. Les 100 primeres es paguen en 50 dies", [10]),
               ("Només quan et surt aquest personatge: posa-les al que et surt més (mira el $mmy)", [4, 5, 2, 3]),
               ("Només el primer cop del dia que te'l treus", [8, 9]),
               ("Les menys útils", [1, 6, 7])]
# Botiga d'esferes ($os): bonus per a tots els personatges, 10 nivells (4.000 esferes el primer, +4.000 cada nivell)
SHOP = {1: "Part del bonus d'aparició de la millora 1 també val per al personatge millorat",
        2: "Megaesferes: 1/50 en tirar qualsevol personatge teu (1 al dia), amb més premis per nivell",
        3: "El botó de més de la millora 3 pot no ser de kakera blava",
        4: "Les claus de la millora 4 poden ser claus Omega, per a qualsevol personatge ($ok)",
        5: "Les esferes de la millora 5 poden donar +1 $ot",
        6: "El desig de la millora 6 pot ser un de la teva wishlist sense reclamar, i reclamar-lo és gratis",
        7: "La kakera del caos de la millora 7 pot donar el doble",
        8: "Els botons de la millora 8 donen més kakera als personatges millorats del tot",
        9: "Més botons d'esferes de la millora 9 al dia, i donen més esferes",
        10: "El primer $oh del dia pot donar $ot per cada personatge millorat del tot"}
# Ordre recomanat: la 2 és l'única que no depèn d'haver millorat personatges; la 10 en demana de millorats del tot
SHOP_ORDER = [2, 4, 9, 5, 3, 1, 8, 6, 7, 10]


ORDRES = [  # (grup, [(ordre, què fa)]): requadre «Ordres d'ús habitual» del tauler
    # el primer és el resum (obert d'entrada): les de cada dia i les que entén el tauler, repetides del seu grup
    ("Les més útils", [("$tu", "Tot el que tens disponible"), ("$m", "Tirada: personatge qualsevol"),
                       ("$daily", "Guarda un reinici de tirades (cada 20 h)"), ("$vote", "Vota i guanya un reinici"),
                       ("$rt", "Torna a poder reclamar"), ("$dk", "Recarrega el poder i dona kakera"),
                       ("$oh", "Esferes (4 al dia)"), ("$oc", "Troba la vermella: fes servir l'ajudant"),
                       ("$p", "Tirada de Pokémon: cada 2 h, per a tots els servidors"), ("$k", "La teva kakera i com guanyar-ne"),
                       ("$kt", "Pisos, beneficis i preu del següent"), ("$mmz10+s", "Els personatges amb la millora 10 (+20 esferes/dia), per privat"),
                       ("$mmy=s", "Els teus personatges amb claus de més a menys, per privat"), ("$mmk=s", "El teu harem ordenat per kakera, per privat"),
                       ("$opp <personatge>", "Millora un personatge amb esferes"), ("$or <personatge>", "Et torna les esferes d'un personatge (perds el 10 %)"),
                       ("$os", "Botiga d'esferes: millores per a tots"), ("$shoprefund", "Et torna les esferes de la botiga (cada 15 dies)"),
                       ("$wls", "La teva wishlist sencera, per privat"), ("$mma+s", "El teu harem sencer amb la sèrie de cada un, per privat"),
                       ("$imaso <sèrie>", "Una sèrie sencera amb propietaris, per privat"), ("$bonus", "Els bonus que tens"),
                       ("$settings", "Com té configurat Mudae el servidor: cada quant hi ha reclam")]),
    ("Tirades", [("$m", "Tirada: personatge qualsevol"), ("$w", "Tirada: només noies"), ("$h", "Tirada: només nois"),
                 ("$ma", "Tirada: qualsevol, d'anime"), ("$wa", "Tirada: noies d'anime"), ("$ha", "Tirada: nois d'anime"),
                 ("$mg", "Tirada: qualsevol, de videojocs"), ("$wg", "Tirada: noies de videojocs"), ("$hg", "Tirada: nois de videojocs"),
                 ("$us", "Gasta tirades guardades"), ("$rolls", "Gasta un reinici guardat del $vote o el $daily"),
                 ("$daily", "Guarda un reinici de tirades (cada 20 h)"), ("$vote", "Vota i guanya un reinici")]),
    ("Reclamar i kakera", [("$tu", "Tot el que tens disponible"), ("$rt", "Torna a poder reclamar"), ("$dk", "Recarrega el poder i dona kakera"),
                           ("$mu", "Quan podràs reclamar"), ("$k", "La teva kakera i com guanyar-ne")]),
    ("La teva col·lecció", [("$mma+s", "El teu harem sencer amb la sèrie de cada un, per privat"), ("$mmbs", "El harem amb la sèrie de cada un, per privat"),
                            ("$mmk=s", "El teu harem ordenat per kakera, per privat"),
                            ("$imaso <sèrie>", "Una sèrie sencera amb propietaris, per privat"), ("$im <personatge>", "Fitxa d'un personatge"),
                            ("$mmi", "El teu harem amb fotos, en targetes"), ("$mmai", "El teu harem amb fotos, agrupat per sèrie"),
                            ("$mmi <sèrie>", "Els teus personatges d'una sèrie, amb fotos"), ("$imai <sèrie>", "Una sèrie sencera amb fotos, també els que no són teus"),
                            ("$wls", "La teva wishlist sencera, per privat"), ("$wish <nom>", "Afegeix a la wishlist (diversos: separa'ls amb $)"),
                            ("$wishremove <nom>", "Treu de la wishlist"), ("$sw <nom>", "Desig estrella")]),
    # de la wiki de Mudae («List of Commands»), 31/10/2026
    ("Harem i perfil", [("$mm", "El teu harem"), ("$fm <personatge>", "El teu preferit: surt primer al $mm i al $pr"),
                        ("$sm <personatge>", "Ordena el harem: $sm Nom 1 $ Nom 2…"), ("$note <personatge>", "Una nota al harem: $note Nom $ text"),
                        ("$fn <text>", "Busca les teves notes"), ("$c <personatge>", "Tria quina imatge surt primer: $c Nom $ número"),
                        ("$a <personatge>", "Canvia el nom pel d'un àlies"), ("$pr", "El teu perfil"),
                        ("$divorce <personatge>", "Te'n divorcies i et dona la seva kakera"), ("$like <personatge>", "L'afegeix a la llista de m'agrada"),
                        ("$ll", "La llista de m'agrada: amb 5, desbloqueges el $daily"), ("$left", "Quants personatges queden per reclamar al servidor"),
                        ("$top", "Els 1.000 personatges més reclamats"), ("$ts", "Rànquing del servidor")]),
    ("Wishlist i tirades", [("$wishl <nom>", "Desig bloquejat: el $wishpurge no el treu"), ("$wishpurge", "Treu de la wishlist els reclamats i els repetits"),
                            ("$wishsort", "Ordena la wishlist per ordre alfabètic"), ("$wishdm y y y", "Wishlist privada i avís per privat"),
                            ("$ru", "Tirades que et queden"), ("$ku", "Quan pots tornar a reaccionar a kakera"),
                            ("$d <sèrie>", "Treu una sèrie de les teves tirades"), ("$dl", "Les sèries que has tret de les tirades"),
                            ("$ad <sèrie>", "Torna a les teves tirades una sèrie que havies tret"), ("$qs full", "Desa una còpia de la wishlist i de les llistes")]),
    ("Intercanvis", [("$give @persona", "Regala personatges (separa'ls amb $)"), ("$trade @persona", "Intercanvi amb confirmació dels dos")]),
    ("Esferes", [("$oh", "Esferes (4 al dia)"), ("$oc", "Troba la vermella: fes servir l'ajudant"), ("$oq", "Troba 3 porpres: fes servir l'ajudant"), ("$ot", "Joc d'esferes"),
                 ("$opp <personatge>", "Millora un personatge amb esferes"),
                 ("$mmz10+s", "Els personatges amb la millora 10 (+20 esferes/dia), per privat"), ("$mmz-s", "Els teus personatges sense esferes, per privat"),
                 ("$opz-10", "Menú d'esferes només dels que encara no tenen la millora 10"),
                 ("$or <personatge>", "Et torna les esferes d'un personatge (perds el 10 %)"), ("$os", "Botiga d'esferes: millores per a tots"),
                 ("$shoprefund", "Et torna les esferes de la botiga (cada 15 dies)"), ("$ohu", "Quan tornen les esferes i les millores")]),
    ("Torre (kakeratower)", [("$kt", "Pisos, beneficis i preu del següent"), ("$towervalue", "Quant costa cada pis"),
                             ("$build 8", "Pis: reaccions a kakera −4 % de poder"), ("$build 11", "Pis: +1 tirada per hora"),
                             ("$build <número>", "Construeix el pis que triïs"), ("$destroy", "Desfà la torre i et torna la kakera")]),
    ("Kakeraloots", [("$kl", "Un kakeraloot (500 de kakera)"), ("$kl <número>", "Diversos alhora"), ("$lk", "Les teves estadístiques i inventari"),
                     ("$infokl", "Què donen els kakeraloots"), ("$quantity <número>", "Puja nivells de quantitat"), ("$quality <número>", "Puja nivells de qualitat")]),
    ("Kakera, insígnies i claus", [("$kakerareward", "Recompenses de la kakera"), ("$badges", "Les teves insígnies"), ("$bronze", "Insígnia de bronze (i $silver, $gold…)"),
                                   ("$mmy=s", "Els teus personatges amb claus de més a menys, per privat"),
                                   ("$bku", "Bonus de les claus daurades"), ("$infokeys", "Com funcionen les claus"), ("$givekakera @persona <número>", "Regala kakera")]),
    ("Pokéslot", [("$p", "Tirada de Pokémon: cada 2 h, per a tots els servidors"), ("$pd", "La teva Pokédex"),
                  ("$arl", "Allibera els repetits i et dona tirades"), ("$r <pokémon>", "N'allibera un i et dona tirades"),
                  ("$sh <pokémon>", "Cacera de shiny d'aquest Pokémon"), ("$pl <pokémon>", "El protegeix perquè l'$arl no l'alliberi")]),
    ("Jocs i ajuda", [("$quiz", "Preguntes per a tothom"), ("$jankenpon @persona", "Pedra, paper, tisora"),
                      ("$greentea", "Joc de paraules: troba'n una, ràpid"), ("$blacktea", "Joc de paraules per torns"),
                      ("$s <paraula>", "Busca qualsevol ordre de Mudae"), ("$overview", "La teva configuració de Mudae"), ("$bonus", "Els bonus que tens"),
                      ("$sl", "Ànimes bessones: personatges amb 10 claus o més"), ("$me @persona <personatge>", "Intercanvi: pots afegir-hi kakera ($ número)")]),
    ("Admin del servidor", [("$forcedivorce <nom>", "Allibera un personatge"), ("$restorelist", "Personatges alliberats per admins"),
                            ("$restore <nom>", "Torna un personatge alliberat")]),
]


JS_MINE = _web("mine.js")


JS_UPD = _web("upd.js")


JS_MILL = _web("mill.js")


JS_BACKUP = _web("backup.js")


JS_ESP = _web("esp.js")


JS_CLS = _web("cls.js")


JS_ORD = _web("ord.js")


JS_PD = _web("pd.js")


JS_PASTE = _web("paste.js")


JS_WL = _web("wl.js")


PLACEHOLDER = re.compile(r"<([^>]+)>|@persona")


def cmd_text(ordre):
    """Ordre per mostrar: tradueix «<nom>», «@persona» i el que no és una ordre («clic al cor»)."""
    return " · ".join(
        PLACEHOLDER.sub(lambda m: f"<{t(m.group(1))}>" if m.group(1) else "@" + t("persona"), p) if p.startswith("$") else t(p)
        for p in ordre.split(" · "))


def cmd_html(ordre):
    """`$us · $rolls` -> un botó de copiar per ordre; el que no és ordre queda com a text."""
    out = []
    for part, shown in zip(ordre.split(" · "), cmd_text(ordre).split(" · ")):
        if part.startswith("$"):
            text = re.sub(r"\s*\(.*?\)", "", part)            # "$oh (×4)" -> "$oh"
            hole = re.search(r"<[^>]*>|@\S*", text)               # "$wishremove <nom>" -> "$wishremove " (hi escrius el nom)
            text = re.sub(r"<[^>]*>|@\S*", "", text).rstrip() + (" " if hole else "")
            out.append(f'<button class="cmd" data-copy="{e(text)}" data-tip="{e(t("Copiar"))}">{e(shown)}</button>')
        else:
            out.append(f"<code>{e(shown)}</code>")
    return " ".join(out)


def group_title(g):
    return t(GRUPS[g])


def give_cmd(ts):
    me = f"<@{DISCORD_ID}>" if DISCORD_ID else f"@{ME}"
    return f"$give {me} " + " $ ".join(tr["name"] for tr in ts)


def wish_candidates(d):
    """Lliures de les teves col·leccions per posar a la wishlist: preferits, la col·lecció més a prop d'acabar i prioritat alta primer."""
    pct = {s["name"]: s["Meu"] / s["total"] for s in d["series"]}
    rank = {n: i for i, n in enumerate(PREFERITS)}
    wl, seen, out = {w["name"] for w in d["wishlist"]}, set(), []
    for r in sorted((r for r in d["rows"] if r["state"] == "Lliure" and r["name"] not in wl),
                    key=lambda r: (rank.get(r["name"], len(rank)), -pct[r["serie"]], r["prio"] != "Alta", r["serie"], r["name"])):
        if r["name"] not in seen:
            seen.add(r["name"])
            out.append({"n": r["name"], "s": r["serie"]})
    return out


def _logo_svg():
    return (
        '<svg class="logo" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" aria-hidden="true">'
        '<defs>'
        '<linearGradient id="lg_bg" x1="0" y1="0" x2="1" y2="1">'
        '<stop offset="0" stop-color="#251d40"/><stop offset="1" stop-color="#141122"/>'
        '</linearGradient>'
        '<linearGradient id="lg_tbl" x1="0" y1="0" x2="0" y2="1">'
        '<stop offset="0" stop-color="#ede9fe"/><stop offset="1" stop-color="#a78bfa"/>'
        '</linearGradient>'
        '</defs>'
        '<rect width="48" height="48" rx="12" fill="url(#lg_bg)"/>'
        '<rect x=".75" y=".75" width="46.5" height="46.5" rx="11.25" fill="none" stroke="#8b5cf6" stroke-opacity=".45" stroke-width="1.5"/>'
        '<polygon points="24,9 13,18 18,20 24,15.5" fill="#f5f0ff"/>'
        '<polygon points="24,9 35,18 30,20 24,15.5" fill="#ddd6fe"/>'
        '<polygon points="13,18 13,30 18,28 18,20" fill="#c4b5fd"/>'
        '<polygon points="35,18 35,30 30,28 30,20" fill="#8b5cf6"/>'
        '<polygon points="13,30 24,39 24,32.5 18,28" fill="#7c5cff"/>'
        '<polygon points="35,30 24,39 24,32.5 30,28" fill="#5b21b6"/>'
        '<polygon points="24,15.5 18,20 18,28 24,32.5" fill="url(#lg_tbl)"/>'
        '<polygon points="24,15.5 30,20 30,28 24,32.5" fill="#9b7bff"/>'
        '<path d="M24 9 L35 18 V30 L24 39 L13 30 V18 Z" fill="none" stroke="#f5f0ff" stroke-opacity=".42" stroke-width=".8" stroke-linejoin="round"/>'
        '<path d="M24 15.5 V32.5 M18 20 L30 20 M18 28 L30 28" fill="none" stroke="#141122" stroke-opacity=".22" stroke-width=".6"/>'
        '<path d="M37.5 8 L38.4 10.6 L41 11.5 L38.4 12.4 L37.5 15 L36.6 12.4 L34 11.5 L36.6 10.6 Z" fill="#f5f0ff" fill-opacity=".95"/>'
        '</svg>'
    )


def _logo_html():
    avatar = next((p for p in (DIR / "icones" / "mudae_rodo.png", APP_DIR / "icones" / "mudae_rodo.png") if p.exists()), None)  # no va al repo ni al .zip (no és nostre): qui no el té veu el logo propi
    if avatar:
        src = "data:image/png;base64," + base64.b64encode(avatar.read_bytes()).decode()
        return f'<img class="logo round" src="{src}" alt="" width="42" height="42">', f'<link rel="icon" href="{src}">'
    from urllib.parse import quote
    svg = _logo_svg()
    return svg, f'<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,{quote(svg)}">'


def _default_setup_lang():
    if (DADES / "config.json").exists():
        return LANG
    import locale
    loc = ((locale.getlocale()[0] or "") or "").lower()
    if loc.startswith(("ca", "catalan")):
        return "ca"
    if loc.startswith(("es", "spanish")):
        return "es"
    return "en"


def write_setup_page():
    """Pantalla de benvinguda dins de l'app quan encara no hi ha config.json."""
    logo, favicon = _logo_html()
    init_lang = _default_setup_lang()
    T_ = lambda s, **kw: e(STRINGS.get(init_lang, {}).get(s, s).format(**kw) if kw else STRINGS.get(init_lang, {}).get(s, s))
    keys = [
        "Tauler de Mudae",
        "Tria l'idioma i escriu el teu nom d'usuari de Mudae per començar.",
        "Idioma",
        "El teu nom d'usuari a Mudae (el de «Pertenece a …»)",
        "Nom del servidor (opcional)",
        "Començar",
        "Si ja el feies servir abans, pots importar directament la carpeta dades/ que ja tenies:",
        "Importar carpeta dades/ existent",
        "Importació cancel·lada.",
        "Creant el tauler…",
        "Cal el teu nom d'usuari de Mudae.",
        "Projecte de fans, no afiliat amb Mudae",
        "Sense connexió",
        "Obre Mudae a l'escriptori.",
    ]
    all_i18n = {lang: {k: STRINGS.get(lang, {}).get(k, k) for k in keys} for lang in ("en", "ca", "es")}
    js_i18n = json.dumps(all_i18n, ensure_ascii=False).replace("</", r"<\/")
    page = f"""<!doctype html>
<html lang="{init_lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark"><meta name="theme-color" content="#0e0f15">
<title>{T_("Tauler de Mudae")}</title>{favicon}
<style>{STYLE}</style></head><body><main style="max-width:560px;padding-top:42px">
<header class="hdr fu"><div class="hdr-l">{logo}<div><h1 class="logo-name" data-k="Tauler de Mudae">{T_("Tauler de Mudae")}</h1></div></div></header>
<section class="panel fu">
 <p class="muted" style="margin:0" data-k="Tria l'idioma i escriu el teu nom d'usuari de Mudae per començar.">{T_("Tria l'idioma i escriu el teu nom d'usuari de Mudae per començar.")}</p>
 <label class="give-row"><span style="min-width:120px" data-k="Idioma">{T_("Idioma")}</span>
  <select id="setupLang" style="flex:1"><option value="en">English</option><option value="ca">Català</option><option value="es">Español</option></select></label>
 <label class="give-row"><span style="min-width:120px" data-k="El teu nom d'usuari a Mudae (el de «Pertenece a …»)">{T_("El teu nom d'usuari a Mudae (el de «Pertenece a …»)")}</span>
  <input type="text" id="setupUser" spellcheck="false" autocomplete="off" style="flex:1" placeholder="vlarac"></label>
 <label class="give-row"><span style="min-width:120px" data-k="Nom del servidor (opcional)">{T_("Nom del servidor (opcional)")}</span>
  <input type="text" id="setupServer" spellcheck="false" autocomplete="off" style="flex:1"></label>
 <div class="give-row"><button type="button" class="primary" id="setupBtn" data-k="Començar">{T_("Començar")}</button><span id="setupMsg" role="status"></span></div>
 <div id="importBox" hidden style="border-top:1px solid var(--line);padding-top:12px;display:grid;gap:8px">
  <p class="muted" style="margin:0;font-size:13px" data-k="Si ja el feies servir abans, pots importar directament la carpeta dades/ que ja tenies:">{T_("Si ja el feies servir abans, pots importar directament la carpeta dades/ que ja tenies:")}</p>
  <div class="give-row"><button type="button" class="tab" id="importBtn" data-k="Importar carpeta dades/ existent">{T_("Importar carpeta dades/ existent")}</button></div>
 </div>
</section>
<footer class="foot glass">Developed by <a href="https://github.com/Vlarac03" target="_blank" rel="noopener">Vlarac</a> · <span data-k="Tauler de Mudae">{T_("Tauler de Mudae")}</span> v{e(APP_VERSION)} · <span data-k="Projecte de fans, no afiliat amb Mudae">{T_("Projecte de fans, no afiliat amb Mudae")}</span></footer>
</main>
<script>
const I18N_ALL = {js_i18n};
const langSel = document.getElementById('setupLang'), userIn = document.getElementById('setupUser'), srvIn = document.getElementById('setupServer');
const btn = document.getElementById('setupBtn'), msg = document.getElementById('setupMsg'), impBox = document.getElementById('importBox'), impBtn = document.getElementById('importBtn');
langSel.value = {json.dumps(init_lang)};
const T = s => (I18N_ALL[langSel.value] || I18N_ALL.en || {{}})[s] || s;
function applyLang() {{
  document.documentElement.lang = langSel.value;
  document.title = T('Tauler de Mudae');
  document.querySelectorAll('[data-k]').forEach(el => {{ el.textContent = T(el.dataset.k); }});
}}
langSel.addEventListener('change', applyLang);
applyLang();
function checkApi() {{ if (window.pywebview && window.pywebview.api && window.pywebview.api.import_dades) impBox.hidden = false; }}
checkApi(); window.addEventListener('pywebviewready', checkApi);
btn.onclick = async () => {{
  const user = userIn.value.trim().replace(/^@+/, '');
  if (!user) {{ msg.innerHTML = '<span class="tag bad">' + T("Cal el teu nom d'usuari de Mudae.") + '</span>'; userIn.focus(); return; }}
  btn.disabled = true; msg.textContent = T('Creant el tauler…');
  try {{
    const r = await fetch('/configura', {{ method: 'POST', headers: {{ 'Content-Type': 'application/json' }}, body: JSON.stringify({{ user, server: srvIn.value.trim(), lang: langSel.value }}) }});
    const j = await r.json();
    if (j.ok) return location.reload();
    msg.innerHTML = '<span class="tag bad">' + (j.error || '') + '</span>';
  }} catch (e) {{ msg.innerHTML = '<span class="tag bad">' + T('Sense connexió') + '</span>'; }}
  btn.disabled = false;
}};
impBtn.onclick = async () => {{
  impBtn.disabled = true; msg.textContent = T('Creant el tauler…');
  try {{
    const j = await window.pywebview.api.import_dades();
    if (j && j.ok) return location.reload();
    msg.textContent = (j && j.error) ? j.error : T('Importació cancel·lada.');
  }} catch (e) {{ msg.innerHTML = '<span class="tag bad">' + (e.message || e) + '</span>'; }}
  impBtn.disabled = false;
}};
</script></body></html>"""
    save(DASH, page)


def write_dashboard(d, hist):
    rows, series = d["rows"], d["series"]
    owned = sum(s["Meu"] for s in series)
    total = sum(s["total"] for s in series)
    pct = round(100 * owned / total) if total else 0
    wl_bad = [w for w in d["wishlist"] if not w["ok"]]
    pend = sum(tr["status"] in ("Pendent", "Enviat") for tr in d["trades"])

    # pestanyes, per ordre d'ús: el que fas cada hora primer, el que fas de tant en tant al final
    tabs = {"avui": t("Avui"), "coll": t("Col·leccions"), "wl": t("Wishlist"), "trades": t("Intercanvis"),
            "mill": t("Millores"), "eines": t("Posar al dia")}

    def alert(tag, cls, text, go=None, serie=None, cmd=None):  # cada avís porta a la pestanya on s'arregla o copia l'ordre
        copy_btn = f'<button class="cmd" data-copy="{e(cmd)}">{e(cmd)}</button>' if cmd else ""
        nav_btn = ""
        if go:
            nav_btn = (f'<button type="button" class="go" data-open-serie="{e(serie)}">{e(tabs[go])} →</button>'
                       if serie else f'<button type="button" class="go" data-goto="{go}">{e(tabs[go])} →</button>')
        return f'<li><span class="tag {cls}">{e(tag)}</span><span>{text}</span>{copy_btn}{nav_btn}</li>'
    alerts = [alert(t("Wishlist"), "bad", f'<b>{e(w["name"])}</b>: {e(w["todo"])}', "wl") for w in wl_bad]
    for kind, r, prev in d["changes"]:
        if kind == "nou":
            continue
        if r["owner"] == ME:
            alerts.append(alert(t("Aconseguit"), "good", f'<b>{e(r["name"])}</b> · {e(r["serie"])}', "coll", r.get("serie")))
        elif not r["owner"]:
            alerts.append(alert(t("Lliure"), "accent", e(t("{name} ha quedat lliure (era de {prev}): posa'l a la wishlist", name=r["name"], prev=prev)), "wl", cmd=f'$wish {r["name"]}'))
        else:
            alerts.append(alert(t("Canvi"), "", e(t("{name} ara és de {owner} (abans: {prev})", name=r["name"], owner=r["owner"], prev=prev or t("lliure"))), "coll", r.get("serie")))
    news = sum(k == "nou" for k, _, _ in d["changes"])
    if news:
        alerts.append(alert(t("Nous"), "", e(t("{n} personatges nous a les teves sèries", n=news)), "coll"))
    if d["missing"]:
        alerts.append(alert(t("Harem"), "", e(t("{n} personatges teus no surten al harem: torna a enganxar el $mma+s", n=len(d["missing"]))), go=None, cmd="$mma+s"))

    spec = specials()
    gstats = gender_stats(rows)
    esp_tag = f' <span class="tag accent">{e(t("especial"))}</span>'
    done_series = sum(1 for s in series if s["Meu"] >= s["total"] and s["total"] > 0)
    closest = min((s for s in series if s["Meu"] < s["total"]), key=lambda s: (s["total"] - s["Meu"], -s["Meu"]), default=None)
    ring_off = 94.25 * (1 - (owned / total if total else 0))
    bars = []
    for s in series:
        p = s["Meu"] / s["total"] * 100
        o = s["D'algú altre"] / s["total"] * 100
        tip = t("{serie}: {mine} teus · {other} d'algú altre · {free} lliures", serie=s["name"], mine=s["Meu"], other=s["D'algú altre"], free=s["Lliure"])
        sp_attr = ' data-spec="1"' if s["name"] in spec else ""
        bars.append(
            f'<div class="row" data-serie="{e(s["name"])}" data-mine="{s["Meu"]}" data-total="{s["total"]}"{sp_attr} data-tip="{e(tip)}" role="button" tabindex="0">'
            f'<div class="lbl">{e(s["name"])}{esp_tag if s["name"] in spec else ""}</div>'
            f'<div class="track"><div class="seg mine" style="width:{p:.2f}%"></div>'
            f'<div class="seg other" style="width:{o:.2f}%"></div></div>'
            f'<div class="val">{s["Meu"]}/{s["total"]} · <b>{round(p)}%</b></div></div>')

    wl = "".join(
        f'<tr><td>{"<span class=star>★</span> " if w["star"] else ""}{e(w["name"])}</td><td class="sub">{e(w["serie"])}</td>'
        f'<td style="text-align:right"><span class="tag {"good" if w["ok"] else "bad"}">'
        f'{e(t("Lliure")) if w["ok"] else e(w["todo"])}</span></td></tr>'
        for w in d["wishlist"])
    wl_json = json.dumps({"wl": [{"n": w["name"], "star": w["star"], "ok": w["ok"]} for w in d["wishlist"]],
                          "cand": wish_candidates(d)}, ensure_ascii=False).replace("</", r"<\/")

    by_owner = {}
    for tr in d["trades"]:
        by_owner.setdefault(tr["owner"], []).append(tr)
    trades = "".join(
        f'<div class="owner"><h3>{e(o)} <span class="muted">· {len(ts)}</span>'
        f'<button class="copybtn" data-copy="{e(give_cmd(ts))}" data-tip="{e(t("Ordre perquè {o} te la passi", o=o))}">{e(t("Copiar ordre"))}</button></h3><ul>'
        + "".join(f'<li><label><input type="checkbox" class="recv" value="{e(tr["name"])}">'
                  f'<span>{e(tr["name"])} <span class="muted">· {e(tr["serie"])}</span></span></label>'
                  f'<span class="status">{e(t(tr["status"]))}</span></li>' for tr in ts)
        + "</ul></div>"
        for o, ts in sorted(by_owner.items(), key=lambda kv: -len(kv[1])))

    sizes = sorted(d["sob_size"].items(), key=lambda kv: (kv[0] == ALTRES, -kv[1], kv[0]))
    by_sob = {}
    for s in d["sobrants"]:
        by_sob.setdefault(s["serie"], []).append(s["name"])
    sob = [f'<details class="og fold"><summary><h3>{e(t(s))}</h3><span class="muted">{n}</span></summary>'  # clica la sèrie: quins tens
           f'<div class="fold-body">{" · ".join(e(x) for x in by_sob[s])}</div></details>' for s, n in sizes]
    sob_n = len(sob)
    sob = "".join(sob)

    # «Què toca ara», una cua: a «Ara», el que pots fer, per grups i per ordre d'importància; a «Fets» (plegat), el que has fet, per l'hora
    # que torna. Cada tasca marcada hi queda fins que es pot tornar a fer (data-torna); el JavaScript la mou (data-home: el seu grup).
    groups, foot = {}, {"reclam": f'<p class="tip">{e(t("Abans, fes totes les tirades. Si en vols més:"))} {cmd_html("$us · $rolls")}</p>'}
    for g, que, ordre, com, torna in RUTINA:
        if g not in groups:
            title = group_title(g)  # a «Cada hora» i «Pots reclamar», el JavaScript hi posa a sota el minut de les tirades i fins quan pots reclamar
            groups[g] = [f'<div class="grp{" claim" if g == "reclam" else ""}" data-period="{g}"><h3>{e(title[:1] + title[1:].lower())}'
                         + ('<small></small>' if g in ("hora", "reclam") else "") + '</h3><div class="tl">']
        key = TU_KEY[ordre] if torna is not None else None  # el seu nom i la línia del $tu que la marca
        box = f'<input type="checkbox" data-id="{key}" data-torna="{torna}" data-tu="{key}">' if key else '<span class="bullet">·</span>'
        home = f' data-home="{g}"' if key else ""
        groups[g].append(f'<label class="task"{home}>{box}<span><b>{e(t(que))}</b> {cmd_html(ordre)}'
                         f'<span class="desc">{e(t(com))}</span><span class="when"></span></span></label>')
    card = lambda g: "".join(groups[g]) + "</div>" + foot.get(g, "") + "</div>"
    now_g = [g for g, *_, torna in RUTINA if torna is not None]
    checklist = ('<div class="plan"><div class="now-col">' + "".join(card(g) for g in dict.fromkeys(now_g))
                 + f'<div class="grp" id="doneCard" hidden><p class="muted none" id="nowNone" hidden>{e(t("Res a fer ara: a «Fets» tens quan torna cada cosa."))}</p></div></div>'
                 + f'<div class="grp later-col"><h3>{e(t("Estat"))}<small id="laterInfo"></small></h3><div id="state"></div>'
                 + f'<details class="fold done-fold" data-fold="fets" hidden><summary><h3>{e(t("Fets"))}</h3><span class="muted" id="laterN"></span></summary><div class="fold-body" id="later"></div></details>'
                 + f'<p class="muted none" id="laterNone">{e(t("Quan facis una cosa, marca-la: s’amagarà fins que la puguis tornar a fer. El $tu enganxat les marca soles."))}</p></div></div>'
                 + f'<details class="fold" data-fold="altres"><summary><h3>{e(t("Altres moments"))}</h3></summary><div class="groups fold-body">'
                 + "".join(card(g) for g in groups if g not in now_g) + "</div></details>")

    wl_names = {w["name"] for w in d["wishlist"]}
    coll = {s["name"]: [] for s in series}
    for r in rows:
        coll[r["serie"]].append({"n": r["name"], "o": r["owner"], "st": r["state"], "prio": r["prio"], "wl": r["name"] in wl_names})
    js = lambda v: json.dumps(v, ensure_ascii=False).replace("</", r"<\/")  # que un nom no pugui tancar el <script>
    meus = {r["name"]: r["serie"] for r in rows if r["state"] == "Meu"}
    serie_of = {**meus, **{x["name"]: x["serie"] for x in d["sobrants"]}}
    mine = [{"n": n, "s": serie_of.get(n, ALTRES)} for n in d["harem"]]
    unknown = [x["name"] for x in d["sobrants"] if x["serie"] == ALTRES]
    all_series = sorted({x["serie"] for x in d["sobrants"] if x["serie"] != ALTRES})
    cls_rows = "".join(
        f'<li><button class="cmd" data-copy="$im {e(n)}" data-fill="{e(n)}" data-tip="{e(t("Copia l’ordre i posa el nom al formulari"))}">$im {e(n)}</button></li>'
        for n in unknown)
    cls_html = (f'<p class="muted" style="margin:0;font-size:14px">{e(t("{n} personatges teus sense sèrie. Copia el $im, mira a Discord de quina sèrie és i desa-la aquí sota.", n=len(unknown)))}</p>'
                f'<ul class="unk">{cls_rows}</ul>' if unknown
                else f'<p class="muted" style="margin:0;font-size:14px">{e(t("Tots els teus personatges tenen sèrie."))}</p>')
    datalists = ('<datalist id="dlNames">' + "".join(f'<option value="{e(x["name"])}">' for x in d["sobrants"]) + '</datalist>'
                 + '<datalist id="dlSeries">' + "".join(f'<option value="{e(x)}">' for x in all_series) + '</datalist>')
    serie_opts = "".join(f'<option value="{e(x["name"])}">{e(x["name"])}</option>' for x in series)
    ordres = "".join(  # un grup plegable per tema: tancats d'entrada, el cercador els obre
        f'<details class="og fold" data-fold="ord-{e(g)}"{" data-open" if i == 0 else ""}><summary><h3>{e(t(g))}</h3><span class="muted">{len(items)}</span></summary><div class="fold-body">'
        + "".join(f'<div class="oline">{cmd_html(c)}<span>{e(t(desc))}</span></div>' for c, desc in items) + "</div></details>"
        for i, (g, items) in enumerate(ORDRES))
    oc, oq = f"oc.html?lang={LANG}", f"oq.html?lang={LANG}"
    need = ([["$mma+s", t("el teu harem, amb la sèrie de cada personatge")]] if not (DADES / "harem.txt").exists() else []) \
        + ([["$wls", t("la teva wishlist")]] if not (DADES / "wishlist.txt").exists() else []) \
        + ([["$imaso ", t("una sèrie que col·leccionis (o, a «Posar al dia», «Totes les teves sèries»)")]] if not series else [])
    sources = {s: [n, sp] for sp, ss in special_sources().items() for s, n in ss.items()}  # les especials, per la sèrie d'on surten
    # «Pendent!»: un botó per cada gènere que alguna sèrie teva encara no té (una sèrie nova, per exemple); porta a «Posar al dia»
    # amb aquell gènere triat, i l'ordre només porta aquestes sèries
    gpend = gender_pending(gstats)
    why = t("el gènere dels personatges, per saber si tirar $h, $w o $m: un sol cop")
    labels = {"h": t("Homes de les sèries ($imaa+osh=)"), "w": t("Dones de les sèries ($imaa+osw=)"), "x": t("Tots dos gèneres ($imaa+oswh)")}
    for c in GENDER_CODES:
        if gpend[c]:
            need.append(["", why + " · " + ", ".join(gpend[c][:4]) + (" …" if len(gpend[c]) > 4 else ""), labels[c], "genere-" + c])
    mill_cmds = " ".join(cmd_html(c) for c in ("$k", "$kt", "$mmz10+s", "$opp <personatge>", "$os", "$mmy=s", "$mmk=s", "$bonus", "$tu"))  # el que llegeix Millores
    roman = ["0", "I", "II", "III", "IV"]
    badge_rows = "".join(
        f'<tr><td><b>{n}</b><br><span class="muted" style="font-size:12.5px">{e(t(desc))}</span></td>'
        f'<td style="text-align:right"><select data-badge="{n}" aria-label="{n}">'
        + "".join(f'<option value="{i}">{r}</option>' for i, r in enumerate(roman)) + "</select></td></tr>"
        for n, _, desc in BADGES)
    tower_rows = "".join(
        f'<li><label><input type="checkbox" data-floor="{n}"> <span>[{n}] {e(t(desc))}</span></label></li>' for n, desc in TOWER)
    perk_rows = "".join(
        f'<div class="og"><h3>{e(t(g))}</h3>' + "".join(
            f'<div class="oline"><code>{n}</code><span>{e(t(PERKS[n]))}</span><span data-perk="{n}"></span></div>' for n in ns) + "</div>"
        for g, ns in PERK_GROUPS)
    shop_rows = "".join(
        f'<div class="oline"><code>{n}</code><span>{e(t(SHOP[n]))}</span><span data-shop="{n}"></span></div>' for n in SHOP_ORDER)
    logo, favicon = _logo_html()
    T_ = lambda _s, **kw: e(t(_s, **kw))  # text traduït i escapat, per a l'HTML
    migra_btn = "" if FROZEN or sys.platform != "win32" else f'<button type="button" class="pill" id="migraBtn">{T_("Passar a l\'app (.exe)")}</button>'
    open_data_btn = f'<button type="button" id="openDataBtn">{T_("Obrir carpeta de dades")}</button>' if FROZEN else ""
    hide_web = " hidden" if FROZEN else ""
    miles_parts = []
    if done_series:
        miles_parts.append(f'<span class="mile good">{T_("{n} completades", n=done_series)}</span>')
    if closest:
        miles_parts.append(f'<button type="button" class="mile" data-open-serie="{e(closest["name"])}">{T_("Més a prop: {s} ({a}/{b})", s=closest["name"], a=closest["Meu"], b=closest["total"])}</button>')
    miles_html = f'<div class="miles">{"".join(miles_parts)}</div>' if miles_parts else ""
    tab_icons = {
        "avui": '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="3" width="6" height="6" rx="1.5"/><rect x="11" y="3" width="6" height="6" rx="1.5"/><rect x="3" y="11" width="6" height="6" rx="1.5"/><rect x="11" y="11" width="6" height="6" rx="1.5"/></svg>',
        "coll": '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h9A1.5 1.5 0 0 1 16 5.5v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 4 14.5v-9Z"/><path d="M8 8h4M8 12h4"/></svg>',
        "wl": '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m10 3.2 2.1 4.3 4.7.7-3.4 3.3.8 4.7L10 14l-4.2 2.2.8-4.7-3.4-3.3 4.7-.7L10 3.2Z"/></svg>',
        "trades": '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M4 7h11l-3-3m4 9H5l3 3"/></svg>',
        "mill": '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m10 3 2.5 5 5.5.8-4 3.9.9 5.5L10 15.6l-4.9 2.6.9-5.5-4-3.9L7.5 8 10 3Z"/></svg>',
        "eines": '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M12.5 4.5a4 4 0 0 0-4.9 5.9L4 14l2 2 3.6-3.6a4 4 0 0 0 5.9-4.9l-2.3 2.3-2-2 2.3-2.3Z"/></svg>',
    }

    page = f"""<!doctype html>
<html lang="{LANG}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark"><meta name="theme-color" content="#0b0d12">
<title>{e(TITLE_TEXT)}</title>{favicon}
<style>{STYLE}</style></head><body><main class="app-shell">
<aside class="sb">
 <header class="hdr fu">
  <div class="hdr-l">
   {logo}
   <div><h1 class="logo-name">{e(TITLE_TEXT)}</h1><div class="logo-sub">v{e(APP_VERSION)} · {T_("Dades del {date}", date=f"{dt.datetime.now():%d/%m/%Y %H:%M}")}</div></div>
  </div>
 </header>
 <nav class="nav" role="tablist" aria-label="{T_("Seccions")}">{"".join(
     f'<button type="button" role="tab" data-go="{k}" aria-controls="v-{k}">{tab_icons.get(k, "")}<span>{e(v)}</span>'
     + (f'<span class="n">{len(wl_bad)}</span>' if k == "wl" and wl_bad else "") + '</button>' for k, v in tabs.items())}</nav>
 <div class="sb-clock"><p id="clock" class="clock"></p></div>
 <div class="hdr-r">
  <span class="pill" id="toolMsg" role="status"></span>
  <button type="button" class="pill" id="notiBtn" aria-pressed="false" hidden><span class="dot"></span><span>{T_("Notificacions: no")}</span></button>
  {migra_btn}
  <button type="button" class="pill" id="refaBtn">{T_("Actualitzar el tauler")}</button>
  <details class="more" id="more"><summary class="pill" aria-label="{T_("Més opcions")}" title="{T_("Més opcions")}">···</summary>
   <div class="menu">
    <button type="button" id="bkMenuBtn">{T_("Baixar còpia de seguretat")}</button>
    {open_data_btn}
    <button type="button" id="lnkBtn"{hide_web}>{T_("Crear accés directe a l'escriptori")}</button>
    <button type="button" id="stopBtn"{hide_web}><span class="dot ok"></span>{T_("Tancar el servidor")}</button>
   </div></details>
 </div>
</aside>
<div class="ws">
 <section class="gpaste glass" id="gpaste" aria-label="{T_("Enganxa un missatge de Mudae")}">
 <div class="paste"><textarea id="tuText" rows="1" spellcheck="false" aria-label="{T_("Enganxa un missatge de Mudae")}" placeholder="{T_("Enganxa aquí la resposta de Mudae a qualsevol ordre (o Ctrl+V a qualsevol lloc, o arrossega-hi un text)")}"></textarea>
  <span id="tuMsg" role="status"></span>
 <div class="ask pend" id="pasteAsk" role="group" aria-label="{T_("Desar i actualitzar")}" hidden><span id="askText"></span>
  <input type="text" id="askName" spellcheck="false" autocomplete="off" aria-label="{T_("Nom de la sèrie")}" hidden>
  <button class="primary" id="askOk" type="button">{T_("Desar i actualitzar")}</button><button class="tab" id="askNo" type="button">{T_("Cancel·lar")}</button></div>
 </div>
 <details class="pend" id="pend" data-fold="pend" hidden><summary><b>{T_("Pendent!")}</b> <span class="muted" id="pendN"></span></summary>
  <span class="muted">{T_("El tauler encara no sap això del teu servidor ni de tu. Copia cada ordre, envia-la a Mudae i enganxa'n la resposta a dalt:")}</span><ul id="pendList"></ul></details>
</section>
<div class="view" id="v-avui" role="tabpanel">
<section class="resum glass" aria-labelledby="hola">
 <div class="hero-l">
  <h2 class="hola" id="hola">{T_("Hola, {name}", name=ME) if ME else T_("Hola")}</h2>
  {miles_html}
 </div>
 <div class="fets">
  <button type="button" class="fet" data-goto="coll"><span class="fet-l">{T_("Col·lecció")}</span><div class="fet-ring"><svg class="ring" viewBox="0 0 36 36" aria-hidden="true"><circle class="ring-bg" cx="18" cy="18" r="15"/><circle class="ring-fg" cx="18" cy="18" r="15" stroke-dasharray="94.25" stroke-dashoffset="{ring_off:.2f}"/></svg><span class="fet-v">{pct}%</span></div><span class="fet-s">{T_("{a} de {b}", a=owned, b=total)}</span></button>
  <button type="button" class="fet" data-goto="trades"><span class="fet-l">{T_("Harem")}</span><span class="fet-v">{len(d["harem"])}</span><span class="fet-s">{T_("{n} sobrants", n=len(d["sobrants"]))}<span id="haremKa"></span></span></button>
  <button type="button" class="fet" data-goto="wl"><span class="fet-l">{T_("Wishlist")}</span><span class="fet-v">{len(d["wishlist"])}<span id="wlMax"></span></span><span class="fet-s">{T_("tot bé") if not wl_bad else T_("{n} per arreglar", n=len(wl_bad))}</span></button>
  <button type="button" class="fet" data-goto="trades"><span class="fet-l">{T_("Intercanvis")}</span><span class="fet-v">{len(d["trades"])}</span><span class="fet-s">{T_("{n} oberts", n=pend)}</span></button>
 </div>
 <div class="pend avisos" id="alertsBox"{"" if alerts else " hidden"}><b>{T_("Avisos")}</b> <span class="muted" id="alertsN">{len(alerts)}</span><ul class="alerts" id="alertsList">{"".join(alerts)}</ul></div>
</section>
<section class="panel today">
 <div class="today-head"><h2>{T_("Què toca ara")}</h2></div>
 {checklist}
</section>
<section class="panel" id="rollRec">
 <div class="panel-head"><h2>{T_("Què tirar")}</h2>
  <span class="give-row" style="margin:0"><select id="recGoal" aria-label="{T_("Què vols aconseguir")}"><option value="complete">{T_("Completar sèries")}</option><option value="keys">{T_("Aconseguir claus")}</option><option value="top">{T_("Les que tinc amb més claus")}</option></select>
   <input type="number" id="recTop" min="1" max="999" value="10" aria-label="{T_("Quantes")}" style="width:5.5em" hidden>
   <select id="recScope" aria-label="{T_("Sèrie:")}"></select></span></div>
 <div id="recOut"></div>
</section>
<div class="g2">
 <details class="panel fold ocbox" id="ocFold" data-fold="oc"><summary><h2>{T_("Ajudant del $oc")}</h2><span class="muted" style="font-size:13px">{T_("Troba la vermella: fes servir l'ajudant")}</span></summary>
  <div class="fold-body"><a href="{oc}" style="font-size:13px">{T_("Obrir a part")}</a><iframe src="{oc}" title="{T_("Ajudant del $oc")}"></iframe></div></details>
 <details class="panel fold ocbox" id="oqFold" data-fold="oq"><summary><h2>{T_("Ajudant del $oq")}</h2><span class="muted" style="font-size:13px">{T_("Troba 3 porpres: fes servir l'ajudant")}</span></summary>
  <div class="fold-body"><a href="{oq}" style="font-size:13px">{T_("Obrir a part")}</a><iframe src="{oq}" title="{T_("Ajudant del $oq")}"></iframe></div></details>
</div>
</div>
<div class="view" id="v-coll" role="tabpanel" hidden>
<section class="panel" id="coll">
 <div class="panel-head"><h2>{T_("Col·leccions")}</h2>
  <label class="give-row" style="margin:0">{T_("Ordena:")} <select id="collSort"><option value="mine">{T_("Més teus")}</option><option value="pct">{T_("% completat")}</option>
   <option value="left">{T_("Et falten menys")}</option><option value="size">{T_("Més personatges")}</option><option value="az">{T_("Alfabètic")}</option></select>
   <input type="search" id="collQ" spellcheck="false" autocomplete="off" aria-label="{T_("Busca una col·lecció")}" placeholder="{T_("Busca una col·lecció")}" style="width:auto;min-width:160px"></label>
  <div class="legend"><span><i style="background:var(--accent)"></i>{T_("Teus")}</span><span><i style="background:var(--warm)"></i>{T_("D'algú altre")}</span><span><i style="background:var(--sunk)"></i>{T_("Lliures")}</span></div></div>
 <div class="fpills" id="collFilters">
  <button type="button" class="fpill" data-filter="all" aria-pressed="true">{T_("Totes")}</button>
  <button type="button" class="fpill" data-filter="inc" aria-pressed="false">{T_("Incompletes")}</button>
  <button type="button" class="fpill" data-filter="near" aria-pressed="false">{T_("A punt (≥75%)")}</button>
  <button type="button" class="fpill" data-filter="done" aria-pressed="false">{T_("Completades")}</button>
  <button type="button" class="fpill" data-filter="spec" aria-pressed="false">{T_("Especials")}</button>
  <span class="muted" id="collShown" style="margin-left:auto;font-size:12.5px"></span>
 </div>
 <div class="bars">{"".join(bars)}</div>
 <div class="album" hidden>
  <div class="album-head"><h3 id="albumTitle"></h3>
   <span class="give-row" style="margin:0"><label class="toggle"><input type="checkbox" id="hideMine"> {T_("Amaga els que ja tinc")}</label>
    <button type="button" class="tab" id="collWishBtn" hidden>{T_("Copiar lliures ($wish)")}</button>
    <button type="button" class="tab" id="collDel">{T_("Deixar de fer-la")}</button></span></div>
  <div class="muted" id="albumGen" style="font-size:13px;margin:6px 0"></div>
  <div class="legend">
   <span class="ch wish"><span class="star">★</span> {T_("A la wishlist")}</span><span class="ch alta">{T_("Lliure · prioritat alta")}</span>
   <span class="ch other">{T_("D'algú altre")}<small>{T_("qui el té")}</small></span><span class="ch free">{T_("Lliure")}</span><span class="ch mine">{T_("Teu")}</span></div>
  <div id="chips" class="chips"></div>
  <div class="give-row" id="gotBar" hidden><b id="gotCount"></b><button class="primary" id="gotBtn">{T_("Ja són meus")}</button>
   <button type="button" class="tab" id="gotClear">{T_("Desmarca")}</button><span id="gotMsg" role="status"></span></div>
 </div>
</section>
{hist_html(hist)}
<details class="panel fold" id="esp" data-fold="esp">
 <summary><h2>{T_("Col·lecció especial")}</h2><span class="muted" style="font-size:13px">{T_("Un grup triat per tu: per exemple, els Eevee de la Pokédex")}</span></summary>
 <div class="fold-body"><div class="give-row"><input type="text" id="espName" list="dlEsp" spellcheck="false" autocomplete="off" placeholder="{T_("Nom del grup")}" aria-label="{T_("Nom del grup")}">
  <datalist id="dlEsp">{"".join(f'<option value="{e(x)}">' for x in spec)}</datalist></div>
 <textarea id="espText" rows="5" spellcheck="false" aria-label="{T_("Personatges")}" placeholder="{T_("Un personatge per línia, com surt a Mudae")}"></textarea>
 <div class="give-row"><button class="primary" id="espBtn" disabled>{T_("Desar la col·lecció")}</button><span id="espMsg" role="status"></span></div>
 <p class="muted" style="margin:0;font-size:13px">{T_("Els teus es marquen sols. Per saber de qui són els altres, ves a «Posar al dia», tria la col·lecció i enganxa el $imaso de la sèrie d'on surten. Per canviar-la, escriu el nom d'una que ja tens: s'hi carreguen els seus personatges.")}</p>
</div></details>
<details class="panel fold" id="pd" data-fold="pokedex">
 <summary><h2>{T_("Pokédex")}</h2><span class="muted" id="pdHead" style="font-size:13px">$pd sumrare</span></summary>
 <div class="fold-body">
  <span class="give-row" style="margin:0">{T_("Ordre:")} <button class="cmd" data-copy="$pd sumrare">$pd sumrare</button></span>
  <span class="muted" style="font-size:13px">{T_("Enganxa la resposta a la casella de dalt.")}</span>
  <div id="pdSum"></div>
 </div></details>
</div>
<div class="view g2" id="v-wl" role="tabpanel" hidden>
 <section class="panel" id="wlp"><div class="panel-head"><h2>{T_("Wishlist")}</h2><span class="muted" id="wlHead" style="font-size:13px">{T_("{n} a la llista (l'estrella també compta)", n=len(d["wishlist"]))}</span></div>
  <table>{wl}</table>
 </section>
 <section class="panel"><div class="panel-head"><h2>{T_("Què has de fer")}</h2></div><div id="wlBuild"></div></section>
</div>
<div class="view" id="v-trades" role="tabpanel" hidden>
<section class="panel">
 <div class="panel-head"><h2>{T_("A qui demanar")}</h2>
  <p class="recvbar"><button id="recvBtn" class="primary" disabled>{T_("Ja són meus")}</button><button id="freeBtn" class="tab" disabled title="{T_("Algú se n'ha divorciat: ara són lliures")}">{T_("Alliberar")}</button><span id="recvMsg" role="status">{T_("Marca els que t'han donat o els que algú ha alliberat.")}</span></p></div>
 <div class="owners">{trades}</div>
</section>
<section class="panel" id="mine">
 <div class="panel-head"><h2>{T_("Buscar entre els meus")}</h2><span class="muted" style="font-size:13px">{T_("{n} personatges al teu harem", n=len(d["harem"]))}</span></div>
 <div class="give-row" style="margin:0 0 6px">{T_("Llista d'un amic:")}
  <select id="friendSel" aria-label="{T_("Llista d'un amic:")}"><option value="">{T_("Cap")}</option><option value="__new__">{T_("Amic nou…")}</option></select>
  <input type="text" id="friendNew" spellcheck="false" autocomplete="off" aria-label="{T_("Nom de l'amic")}" placeholder="{T_("Nom de l'amic")}" hidden>
  <button class="primary" id="friendSave" hidden>{T_("Desar")}</button><button class="tab" id="friendDel" hidden>{T_("Esborrar")}</button><span id="friendMsg" role="status" class="muted" style="font-size:13px"></span></div>
 <label for="mineQ" class="muted" style="font-size:14px">{T_("Enganxa sèries o noms, un per línia (com la llista que t'envia un amic). No cal escriure-les bé del tot.")}</label>
 <textarea id="mineQ" rows="3" spellcheck="false" placeholder="Naruto&#10;South Park&#10;full metal alchimist"></textarea>
 <div id="mineOut"></div>
</section>
<details class="panel fold" id="topSob" data-fold="topsob"><summary><h2>{T_("Sobrants més valuosos")}</h2><span class="muted" id="topSobHead" style="font-size:13px">$mmk=s</span></summary><div class="fold-body" id="topSobBody"></div></details>
<div class="g2">
<details class="panel fold" id="sob" data-fold="sob"><summary><h2>{T_("Sobrants per sèrie")}</h2><span class="muted" style="font-size:13px">{T_("{n} sèries", n=sob_n)}</span></summary><div class="fold-body">{sob}</div></details>
<section class="panel" id="cls">
 <div class="panel-head"><h2>{T_("Sèrie dels teus personatges")}</h2><span class="muted" style="font-size:13px">{T_("dels que no col·lecciones")}</span></div>
 {cls_html}
 <div class="give-row"><input type="text" id="clsName" list="dlNames" spellcheck="false" autocomplete="off" placeholder="{T_("Personatge")}" aria-label="{T_("Personatge")}">
  <span>{T_("és de")}</span><input type="text" id="clsSerie" list="dlSeries" spellcheck="false" autocomplete="off" placeholder="{T_("Sèrie")}" aria-label="{T_("Sèrie")}">
  <button class="primary" id="clsBtn" disabled>{T_("Desar")}</button><span id="clsMsg" role="status"></span></div>
 {datalists}
</section>
</div>
</div>
<div class="view" id="v-mill" role="tabpanel" hidden>
<section class="panel">
 <div class="panel-head"><h2>{T_("Què tens")}</h2><span class="muted" id="millSum" style="font-size:13px"></span></div>
 <div class="paste"><span id="millMsg" role="status"></span>
  <div class="paste-cmds"><span class="muted">{T_("Copia l'ordre i enganxa'n la resposta a la casella de dalt:")}</span> {mill_cmds}</div></div>
 <p class="muted" id="millMiss" style="margin:0;font-size:13px"></p>
</section>
<section class="panel"><div class="panel-head"><h2>{T_("Els teus bonus")}</h2><span class="muted" style="font-size:13px">$bonus</span></div>
 <ul class="steps" id="bonusNext"></ul>
 <details class="fold" data-fold="bonus" id="bonusFold" hidden><summary><h3 class="og-h">{T_("Tots els bonus")}</h3></summary><div class="fold-body"><table id="bonusAll"></table></div></details>
</section>
<div class="g2" id="millG2">
 <details class="panel fold" id="badgeBox" open><summary><h2>{T_("Insígnies")}</h2><span class="muted" style="font-size:13px">$kakerareward</span> <span class="tag good" id="badgeMax" hidden>{T_("Totes al màxim")}</span></summary><div class="fold-body">
  <h3 class="og-h">{T_("Les següents que et recomano")}</h3><ul class="steps" id="badgeNext"></ul>
  <table>{badge_rows}</table>
  <p class="muted" style="margin:0;font-size:13px">{T_("Primer, gastar menys poder per reacció (Gold IV) i el Ruby IV, que abaixa un 25 % el preu de totes les que queden; després, més tirades (Sapphire).")}</p>
 </div></details>
 <section class="panel" id="towerBox"><div class="panel-head"><h2>{T_("Torre")}</h2><span class="muted" style="font-size:13px">$kt</span></div>
  <p class="clock" id="towerNext" style="margin:0"></p>
  <p class="muted" id="kakeraNext" style="margin:0;font-size:13px" hidden></p>
  <ul class="steps">{tower_rows}</ul>
  <p class="muted" style="margin:0;font-size:13px">{T_("Marca els pisos que ja tens de la torre on ets. Cada torre té 12 pisos, un de cada: quan l'acabes, comença la següent, amb els mateixos pisos però amb menys efecte (la llista mostra els efectes de la torre on ets). Cada pis costa més que l'anterior, triïs el que triïs: construeix primer els de dalt. Amb $destroy et torna la kakera.")}
   <label style="white-space:nowrap">{T_("Torre núm.:")} <input type="text" id="towerNum" inputmode="numeric" style="width:56px"></label>
   <label style="white-space:nowrap">{T_("Preu base ($towervalue):")} <input type="text" id="towerValue" inputmode="numeric" style="width:90px" aria-label="$towervalue"></label></p>
 </section>
</div>
<section class="panel" id="perkBox"><div class="panel-head"><h2>{T_("Esferes")}</h2><span class="tag good" id="perk10Tag" hidden></span><span class="muted" id="perkWho" style="font-size:13px"></span></div>
 <h3 class="og-h">{T_("Les següents que et recomano")}</h3>
 <p class="muted" style="margin:0 0 8px;font-size:13px">{T_("La 10, a qualsevol personatge que guardis (fins a 100). Les 1-9, només als que et surten més: només actuen quan surt el personatge.")}</p>
 <label class="give-row" style="margin:0 0 8px">{T_("Què vols fer amb les esferes:")} <select id="perkMode"><option value="auto">{T_("Recomanat (la 10 fins a 100 → claus → botiga)")}</option><option value="p10">{T_("Seguir posant la millora 10 (més de 100)")}</option><option value="keys">{T_("Millores 1-9 als que tenen més claus")}</option><option value="shop">{T_("Botiga d'esferes ($os)")}</option></select></label>
 <label class="give-row" id="perkOrdWrap" style="margin:0 0 8px">{T_("La millora 10, per on començo:")} <select id="perkOrd"><option value="">{T_("Els que tenen més claus")}</option></select></label>
 <ul class="steps" id="perkNext"></ul>
 <div class="g2">
  <div><h3 class="og-h">{T_("Els que et surten més (claus, $mmy=s)")}</h3><p id="perkKeys" style="margin:0;font-size:14px;line-height:1.9"></p></div>
  <div><h3 class="og-h">{T_("Personatges que has millorat")}</h3><p id="perkList" style="margin:0;font-size:14px;line-height:1.9"></p>
   <p class="muted" style="margin:6px 0 0;font-size:13px">{T_("El $mmz10+s et llista tots els personatges amb la millora 10 d'un sol cop (per privat i sense pàgines): enganxa'l a la casella de dalt i el tauler els apunta tots.")}</p></div>
 </div>
 <details class="fold" data-fold="perks"><summary><h3 class="og-h">{T_("Totes les millores")}</h3></summary><div class="fold-body">
 <div class="ogrid">{perk_rows}</div>
 <p class="muted" style="margin:0;font-size:13px">{T_("Les 5 primeres tenen 6 nivells i les altres 5, un. Si millores un personatge del tot, les 5 primeres pugen un nivell més. Fes-les servir en personatges que no regalaràs: si te'n divorcies, perds el 10 %. Amb $or <personatge> et tornen les esferes d'un personatge, també amb un 10 % menys.")}</p></div></details>
</section>
<section class="panel" id="shopBox"><div class="panel-head"><h2>{T_("Botiga d'esferes")}</h2><span class="muted" style="font-size:13px">$os</span></div>
 <h3 class="og-h">{T_("Les següents que et recomano")}</h3><ul class="steps" id="shopNext"></ul>
 <details class="fold" data-fold="shop"><summary><h3 class="og-h">{T_("Totes les millores")}</h3></summary><div class="fold-body">
 <div class="og">{shop_rows}</div>
 <p class="muted" style="margin:0;font-size:13px">{T_("Valen per a tots els personatges, però gairebé totes fan més forta una millora dels personatges: primer gasta les esferes amb el $opp. Cada nivell costa 4.000 més que l'anterior, i amb $shoprefund et tornen les esferes (un cop cada 15 dies).")}</p></div></details>
</section>
</div>
<div class="view" id="v-eines" role="tabpanel" hidden>
<section class="panel" id="upd">
 <div class="panel-head"><h2>{T_("Posar al dia")}</h2><span id="updAge" class="muted" style="font-size:13px"></span></div>
 <div class="give-row">{T_("Què enganxes:")}
  <select id="updKind" aria-label="{T_("Què enganxes:")}"><option value="harem">{T_("El teu harem ($mma+s)")}</option><option value="wishlist">{T_("La wishlist ($wls)")}</option><option value="totes">{T_("Totes les teves sèries")}</option><option value="serie">{T_("Una sèrie ($imaso)")}</option><option value="genere-h">{T_("Homes de les sèries ($imaa+osh=)")}</option><option value="genere-w">{T_("Dones de les sèries ($imaa+osw=)")}</option><option value="genere-x">{T_("Tots dos gèneres ($imaa+oswh)")}</option></select>
  <span id="updSerieBox" hidden>{T_("Sèrie:")} <select id="updSerie" aria-label="{T_("Sèrie:")}">{serie_opts}<option value="__new__">{T_("Sèrie nova…")}</option></select>
  <input type="text" id="updNew" spellcheck="false" autocomplete="off" aria-label="{T_("Nom de la sèrie, com surt a Mudae")}" placeholder="{T_("Nom de la sèrie, com surt a Mudae")}" hidden></span>
  <span>{T_("Ordre:")} <button class="cmd" id="updCmd" data-copy="$mma+s">$mma+s</button></span></div>
 <p class="muted" id="updEsp" style="margin:0;font-size:13px" hidden>{T_("Col·lecció especial: enganxa el $imaso de la sèrie d'on surten els personatges (totes les pàgines). Només se n'agafaran els d'aquesta col·lecció.")}</p>
 <p class="muted" id="updGen" style="margin:0;font-size:13px" hidden>{T_("Gènere: envia l'ordre, enganxa la resposta i repeteix-ho amb els altres dos (homes, dones i tots dos). L'ordre només porta les sèries que encara no el tenen: el gènere d'un personatge no canvia.")}</p>
 <div class="give" id="updAll" hidden><div class="give-row"><b>{T_("Ordre amb totes les teves sèries")}</b><button class="copybtn" id="updAllCopy" data-copy="">{T_("Copiar ordre")}</button></div><div id="updAllCmd"></div>
  <span class="muted" style="font-size:13px">{T_("1. Copia l'ordre: són les teves sèries separades amb $. 2. Envia-la a Mudae. 3. Enganxa a sota tot el que et contesti per privat (tots els missatges).")}</span>
  <label class="give-row">{T_("Sèries noves:")} <input type="text" id="updAllNew" spellcheck="false" autocomplete="off" style="flex:1;min-width:220px;width:auto" placeholder="{T_("Harry Potter $ Pingu $ ABBA")}"></label>
  <span class="muted" style="font-size:13px">{T_("Escriu les que vulguis afegir, separades amb $ i com surten a Mudae: entren a l'ordre i es creen soles quan enganxes la resposta.")}</span>
  <span class="muted" style="font-size:13px">{T_("Les col·leccions especials hi entren amb la sèrie d'on surten (la del teu harem). Si en falta una, enganxa'n el $imaso a «Una sèrie» triant la col·lecció especial.")}</span></div>
 <div class="give" id="updAd" hidden><div class="give-row"><b>{T_("Desbloqueja-les a les teves tirades")}</b><button class="copybtn" id="updAdCopy" data-copy="">{T_("Copiar ordre")}</button></div><code id="updAdCmd"></code>
  <span class="muted" style="font-size:13px">{T_("Perquè et surtin tots els seus personatges, encara que hagis tret la sèrie ($d) o els amagui el $limroul. Al $adl tens els que ja has desbloquejat.")}</span></div>
 <textarea id="updText" rows="4" spellcheck="false" aria-label="{T_("Posar al dia")}" placeholder="{T_("Enganxa aquí el missatge sencer que t'ha enviat Mudae per privat")}"></textarea>
 <div class="give-row"><button class="primary" id="updBtn" disabled>{T_("Desar i actualitzar")}</button><span id="updMsg" role="status"></span></div>
</section>
<details class="panel fold" id="bk" data-fold="bk">
 <summary><h2>{T_("Còpia de seguretat")}</h2><span class="muted" style="font-size:13px">{T_("Totes les teves dades en un sol fitxer")}</span></summary>
 <div class="fold-body"><p class="muted" style="margin:0 0 8px;font-size:13px">{T_("Baixa un ZIP amb totes les dades de dades/ (sèries, harem, wishlist, llista d'amics, Millores, rellotge i Pokédex) per guardar-lo o passar-lo a un altre PC. També accepta còpies antigues en JSON.")}</p>
  <div class="give-row"><button type="button" class="tab" id="bkExport">{T_("Baixar còpia")}</button>
   <label class="tab" style="cursor:pointer">{T_("Restaurar còpia")}<input type="file" id="bkImport" accept=".zip,application/zip,application/json,.json" hidden></label><span id="bkMsg" role="status"></span></div></div>
</details>
<section class="panel" id="ordres"><div class="panel-head"><h2>{T_("Ordres d'ús habitual")}</h2>
 <input type="search" id="ordQ" spellcheck="false" autocomplete="off" aria-label="{T_("Busca una ordre")}" placeholder="{T_("Busca una ordre: wish, kakera, $tu…")}"></div>
 <div class="ogrid">{ordres}</div><p class="muted" id="ordNone" style="margin:0;font-size:14px" hidden>{T_("Cap ordre amb aquest text.")}</p></section>
</div>
<footer class="foot glass">Developed by <a href="https://github.com/Vlarac03" target="_blank" rel="noopener">Vlarac</a> · {T_("Tauler de Mudae")} v{e(APP_VERSION)} · {T_("Projecte de fans, no afiliat amb Mudae")}</footer>
</div></main><div id="tip"></div><div class="toast" id="toast" role="status" aria-live="polite" hidden></div>
<script>{JS_HEAD.replace("__I18N__", js(STRINGS.get(LANG, {}))).replace("__STATE__", js(read_state())).replace("__REV__", str(read_state_rev()))}
// Botons «Ja són meus» i «Alliberar» (algú se n'ha divorciat) dels intercanvis: només funcionen amb el servidor local engegat
const recvBtn = document.getElementById('recvBtn'), freeBtn = document.getElementById('freeBtn'), recvMsg = document.getElementById('recvMsg');
const picked = () => [...document.querySelectorAll('.recv:checked')].map(i => i.value);
if (location.protocol === 'file:') {{
  // obert com a fitxer: si el servidor està engegat, hi saltem; si no, avisem
  document.querySelectorAll('.recv').forEach(i => i.disabled = true);
  fetch('http://127.0.0.1:{PORT}/ping').then(r => r.json()).then(() => location.replace('http://127.0.0.1:{PORT}/dashboard.html'))
    .catch(() => {{ recvMsg.innerHTML = OFF_MSG(); }});
}} else {{
  document.addEventListener('change', ev => {{ if (ev.target.classList.contains('recv')) recvBtn.disabled = freeBtn.disabled = !picked().length; }});
  const send = path => async () => {{
    recvBtn.disabled = freeBtn.disabled = true; recvMsg.textContent = T('Desant…');
    try {{
      const j = await postJSON(path, {{ names: picked() }});
      if (j.ok) location.reload(); else {{ recvMsg.innerHTML = ERR_MSG(j.error); recvBtn.disabled = freeBtn.disabled = false; }}
    }} catch (err) {{ recvMsg.innerHTML = NET_MSG(); recvBtn.disabled = freeBtn.disabled = false; }}
  }};
  recvBtn.onclick = send('/rebut');
  freeBtn.onclick = send('/lliure');
}}
// Botons de copiar: copien el text de data-copy i diuen «Copiat» (i un avís breu a baix)
const toastEl = document.getElementById('toast');
let toastTimer = null;
document.addEventListener('click', async ev => {{
  const b = ev.target.closest('[data-copy]'); if (!b) return;
  ev.preventDefault();
  const text = b.dataset.copy;
  try {{ await navigator.clipboard.writeText(text); }}
  catch (err) {{ const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }}
  const old = b.textContent; b.classList.add('done'); b.textContent = T('Copiat');
  setTimeout(() => {{ b.classList.remove('done'); b.textContent = old; }}, 1400);
  if (toastEl) {{
    toastEl.textContent = T('Copiat') + ': ' + (text.length > 44 ? text.slice(0, 44) + '…' : text);
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {{ toastEl.hidden = true; }}, 1800);
  }}
}});
// Capçalera: accés directe, migració i tancar el servidor
const toolMsg = document.getElementById('toolMsg'), lnkBtn = document.getElementById('lnkBtn'), stopBtn = document.getElementById('stopBtn');
const refaBtn = document.getElementById('refaBtn'), migraBtn = document.getElementById('migraBtn'), openDataBtn = document.getElementById('openDataBtn');
if (location.protocol === 'file:') {{
  lnkBtn.disabled = stopBtn.disabled = refaBtn.disabled = true;
  if (migraBtn) migraBtn.disabled = true;
  if (openDataBtn) openDataBtn.disabled = true;
}}
// Torna a fer el tauler, com l'Actualitza.bat, i mira si hi ha una versió nova a GitHub: si n'hi ha, pregunta i la posa
const wait = ms => new Promise(r => setTimeout(r, ms));
refaBtn.onclick = async () => {{
  refaBtn.disabled = true; toolMsg.textContent = T('Actualitzant…');
  try {{
    const j = await postJSON('/novetats'); if (!j.ok) throw j.error;
    const u = j.warn && confirm(T('Hi ha una versió nova del tauler a GitHub. La poso ara? Les teves dades no es toquen.'))
      ? (toolMsg.textContent = T('Posant la versió nova…'), await postJSON('/actualitza')) : j;
    if (!u.ok) throw u.error;
    if (u.restart_exe) {{
      toolMsg.innerHTML = '<span class="tag good">' + esc(T('Reiniciant…')) + '</span>';
      return;
    }}
    if (u.restart) {{
      await wait(3000);  // el servidor nou substitueix el vell: esperem que respongui
      for (let k = 0; k < 15; k++) try {{ await fetch('/ping', {{ cache: 'no-store' }}); break; }} catch (e) {{ await wait(1000); }}
    }}
    return location.reload();
  }} catch (err) {{ toolMsg.innerHTML = typeof err === 'string' ? ERR_MSG(err) : NET_MSG(); }}
  refaBtn.disabled = false;
}};
if (migraBtn) {{
  migraBtn.onclick = async () => {{
    if (!confirm(T("Es baixarà MudaeDashboard.exe a l'escriptori, s'hi copiaran les teves dades (sense esborrar les d'aquí) i s'obrirà l'app. Continues?"))) return;
    migraBtn.disabled = refaBtn.disabled = true; toolMsg.textContent = T("Preparant l'app…");
    try {{
      if (window.syncStateNow) await window.syncStateNow();
      const j = await postJSON('/migra-exe');
      if (!j.ok) throw j.error;
      toolMsg.innerHTML = '<span class="tag good">' + esc(T("Fet: MudaeDashboard.exe a l'escriptori")) + '</span> ' + esc(T("Ja s'ha obert l'app nova. Pots tancar aquesta pestanya."));
      stopBtn.disabled = lnkBtn.disabled = true;
      return;
    }} catch (err) {{ toolMsg.innerHTML = typeof err === 'string' ? ERR_MSG(err) : NET_MSG(); }}
    migraBtn.disabled = refaBtn.disabled = false;
  }};
}}
if (openDataBtn) {{
  openDataBtn.onclick = async () => {{
    try {{ await postJSON('/obrir-dades'); }} catch (err) {{ toolMsg.innerHTML = NET_MSG(); }}
  }};
}}
lnkBtn.onclick = async () => {{
  lnkBtn.disabled = true; toolMsg.textContent = T('Creant…');
  try {{ const j = await postJSON('/dressera'); toolMsg.innerHTML = j.ok ? '<span class="tag good">' + esc(T("Fet: «Mudae» a l'escriptori")) + '</span>' : ERR_MSG(j.error); }}
  catch (err) {{ toolMsg.innerHTML = NET_MSG(); }}
  lnkBtn.disabled = false;
}};
stopBtn.onclick = async () => {{
  stopBtn.disabled = lnkBtn.disabled = true;
  try {{ await postJSON('/quit'); }} catch (err) {{}}
  toolMsg.innerHTML = '<span class="tag">' + esc(T('Servidor tancat')) + '</span> ' + esc(T("Ja pots tancar la pestanya. Per tornar-lo a obrir, fes servir l'accés directe Mudae."));
}};
const tip = document.getElementById('tip');
document.addEventListener('mousemove', ev => {{
  const el = ev.target.closest('[data-tip]');
  if (!el) {{ tip.style.display = 'none'; return; }}
  tip.textContent = el.dataset.tip; tip.style.display = 'block';
  tip.style.left = Math.min(ev.clientX + 12, innerWidth - tip.offsetWidth - 8) + 'px';
  tip.style.top = (ev.clientY + 14) + 'px';
  const g = ev.target.closest('.panel, .resum');  // la llum que segueix el ratolí
  if (g) {{ const r = g.getBoundingClientRect(); g.style.setProperty('--mx', ev.clientX - r.left + 'px'); g.style.setProperty('--my', ev.clientY - r.top + 'px'); }}
}});
// Pestanyes: una vista cada vegada; es recorda l'última (també després de desar, que recarrega la pàgina)
const tabs = [...document.querySelectorAll('.nav [data-go]')];
function go(v, focus) {{
  if (!document.getElementById('v-' + v)) v = 'avui';
  tabs.forEach(b => {{
    const on = b.dataset.go === v;
    b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1;
    document.getElementById('v-' + b.dataset.go).hidden = !on;
    if (on && focus) b.focus();
  }});
  try {{ localStorage.setItem('mudae-vista', v); }} catch (err) {{}}
  if (window.onVista) onVista(v);
  if (v === 'avui') alignHelpers();
}}
tabs.forEach((b, i) => {{
  b.onclick = () => go(b.dataset.go);
  b.onkeydown = ev => {{
    const k = {{ ArrowRight: 1, ArrowLeft: -1 }}[ev.key];
    if (k) {{ ev.preventDefault(); go(tabs[(i + k + tabs.length) % tabs.length].dataset.go, true); }}
  }};
}});
let first = 'avui'; try {{ first = localStorage.getItem('mudae-vista') || 'avui'; }} catch (err) {{}}
go(first);
// els avisos i les xifres del resum porten a la pestanya on es fa la feina
document.addEventListener('click', ev => {{
  const b = ev.target.closest('[data-goto]'); if (!b) return;
  const pd = b.closest('#pend'); if (pd) pd.open = false;
  go(b.dataset.goto);
  const at = b.dataset.at && document.getElementById(b.dataset.at);  // p. ex. la targeta de Millores que toca
  if (at && at.tagName === 'DETAILS') at.open = true;
  requestAnimationFrame(() => {{ at ? at.scrollIntoView({{ block: 'start' }}) : scrollTo({{ top: 0 }}); }});
}});
// Ajudants del $oc i del $oq de costat: les dues taules a la mateixa altura, encara que el text o els colors de dalt facin més línies en un
function alignHelpers() {{
  const fr = ['ocFold', 'oqFold'].map(id => document.querySelector('#' + id + ' iframe'));
  let gs; try {{ gs = fr.map(f => f.contentDocument && f.contentDocument.getElementById('grid')); }} catch (err) {{ return; }}
  if (gs.some(g => !g)) return;
  gs.forEach(g => {{ g.style.marginTop = ''; }});
  const r = fr.map(f => f.getBoundingClientRect());
  if (r.some(x => !x.height) || Math.abs(r[0].top - r[1].top) > 2) return;  // un de plegat, o l'un sota l'altre
  const top = gs.map((g, i) => r[i].top + g.getBoundingClientRect().top), d = top[0] - top[1];
  if (Math.abs(d) > 1) gs[d > 0 ? 1 : 0].style.marginTop = Math.abs(d) + 'px';
}}
document.querySelectorAll('#ocFold iframe, #oqFold iframe').forEach(f => f.addEventListener('load', alignHelpers));
document.querySelectorAll('#ocFold, #oqFold').forEach(x => x.addEventListener('toggle', alignHelpers));
addEventListener('resize', alignHelpers);
alignHelpers();
// menú «···» de la capçalera i dreceres de teclat (1-6 pestanyes, / cerca)
const more = document.getElementById('more');
document.addEventListener('click', ev => {{
  if (more.open && (!more.contains(ev.target) || ev.target.closest('.menu button'))) more.open = false;
  const os = ev.target.closest('[data-open-serie]');
  if (os) {{ go('coll'); if (window.openSerie) window.openSerie(os.dataset.openSerie); }}
}});
document.addEventListener('keydown', ev => {{
  if (ev.key === 'Escape' && more.open) {{ more.open = false; more.querySelector('summary').focus(); return; }}
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
  const ae = document.activeElement;
  if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT' || ae.isContentEditable)) return;
  if (ev.key >= '1' && ev.key <= String(tabs.length)) {{ go(tabs[+ev.key - 1].dataset.go); }}
  else if (ev.key === '/') {{
    const curTab = (tabs.find(b => b.getAttribute('aria-selected') === 'true') || {{}}).dataset?.go;
    const inp = document.getElementById({{ coll: 'collQ', trades: 'mineQ', eines: 'ordQ' }}[curTab] || '');
    if (inp) {{ ev.preventDefault(); inp.focus(); }}
  }}
}});

</script><script>{JS_TODAY}</script>
<script>{JS_REC.replace("__GEN__", js(gstats)).replace("__GENCHAR__", js({k: v for k, v in read_gender().items() if k in gstats}))}</script>
<script>{JS_COLL.replace("__DATA__", js(coll))}</script>
<script>{JS_BACKUP}</script>
<script>{JS_UPD.replace("__META__", js(read_meta())).replace("__SPECIALS__", js(spec)).replace("__SIZES__", js({x["name"]: x["total"] for x in series})).replace("__HAREM_N__", str(len(d["harem"]))).replace("__SOURCES__", js(sources)).replace("__GENPEND__", js(gpend))}</script>
<script>{JS_ESP}</script>
<script>{JS_MILL.replace("__BADGES__", js([[n, p] for n, p, _ in BADGES])).replace("__PLAN__", js(BADGE_PLAN)).replace("__TOWER__", js([n for n, _ in TOWER])).replace("__PORD__", js([n for _, ns in PERK_GROUPS for n in ns])).replace("__SORD__", js(SHOP_ORDER)).replace("__PDESC__", js({n: t(x) for n, x in PERKS.items()})).replace("__SDESC__", js({n: t(x) for n, x in SHOP.items()}))}</script>
<script>{JS_CLS}</script>
<script>{JS_ORD}</script>
<script>{JS_PD}</script>
<script>{JS_PASTE.replace("__NEED__", js(need))}</script>
<script>{JS_WL.replace("__WL__", wl_json)}</script>
<script>{JS_MINE.replace("__MINE__", js(mine)).replace("__COLLS__", js([x["name"] for x in series])).replace("__ALTRES__", js(ALTRES))}</script></body></html>"""
    save(DASH, page)


def run():
    if FROZEN and (not (DADES / "config.json").exists() or not ME):
        return write_setup_page()
    d = build_data()
    save_prev(d)
    hist = update_history(d)
    write_dashboard(d, hist)
    owned = sum(s["Meu"] for s in d["series"])
    total = sum(s["total"] for s in d["series"])
    print(t("Fet: {owned}/{total} personatges de les teves sèries · {trades} per intercanviar · {sob} sobrants · {changes} canvis",
            owned=owned, total=total, trades=len(d["trades"]), sob=len(d["sobrants"]), changes=sum(k != "nou" for k, _, _ in d["changes"])))
    for w in d["wishlist"]:
        if not w["ok"]:
            print(f"  Wishlist: {w['name']} -> {w['todo']}")




def read_meta():
    try:
        return json.loads((DADES / "actualitzat.json").read_text(encoding="utf-8"))  # quan vas enganxar cada cosa (avís setmanal)
    except (OSError, ValueError):
        return {}


def merge_owners(text, old):
    """El $imas (sense la «o») diu «Nom 💞» però no de qui és: hi posem el propietari que ja teníem apuntat."""
    prev = {}
    for raw in old.splitlines():
        m = CLAIM.match(re.sub(r"^\d+\.\s+", "", raw.strip()))
        if m:
            prev[m.group(1).strip()] = m.group(2)
    harem = {n for n, _ in lines(DADES / "harem.txt")}
    out = []
    for raw in text.splitlines():
        line = re.sub(r"^\d+\.\s+", "", raw.strip())
        h = HEART_ONLY.match(line)
        if h and not CLAIM.match(line):
            name = h.group(1).strip()
            out.append(f"{name} 💞 => {prev.get(name) or (ME if name in harem else 'algú')}")  # algú = reclamat, no sabem per qui
        else:
            out.append(raw)
    return "\n".join(out)


# Windows no deixa posar \ / : * ? " < > | als noms de fitxer: es desen amb els signes d'amplada completa (：) i es llegeixen tal qual
TO_FILE = str.maketrans('\\/:*?"<>|', '＼／：＊？＂＜＞｜')
FROM_FILE = {v: k for k, v in TO_FILE.items()}


def series_path(serie):
    if not serie or serie.startswith("."):
        raise ValueError(t("Posa el nom de la sèrie."))
    return DADES / "series" / f"{serie.translate(TO_FILE)}.txt"


def touch_meta(serie):
    meta = read_meta()
    meta.setdefault("series", {})[serie] = dt.date.today().isoformat()
    save_json(DADES / "actualitzat.json", meta)


def owner_line(name, owner):
    return f"{name} 💞 => {owner}" if owner else name


def save_special(name, text):
    """Crea o canvia una col·lecció especial: el nom del grup i els seus personatges, un per línia (o separats per $).

    Els teus surten del harem; dels altres, es manté el propietari que ja sabíem (d'aquesta o d'una altra col·lecció).
    """
    name = name.strip()
    path = series_path(name)
    if path.exists() and name not in specials():
        raise ValueError(t("Ja tens una sèrie que es diu «{name}»: tria un altre nom.", name=name))
    names = list(parse_owners("\n".join(re.split(r"\s+\$\s+", text))))
    if not names:
        raise ValueError(t("Escriu almenys un personatge, un per línia."))
    known = {}
    for r in read_series():
        if r["owner"] and (r["serie"] == name or r["name"] not in known):
            known[r["name"]] = r["owner"]  # el d'aquesta mateixa col·lecció mana
    harem = {n for n, _ in lines(DADES / "harem.txt")}
    rows = [owner_line(n, ME if n in harem else "" if known.get(n) == ME else known.get(n, "")) for n in names]
    save(path, "\n".join(rows) + "\n")
    spec = specials()
    if name not in spec:
        save_json(DADES / "especials.json", spec + [name])
    touch_meta(name)


def update_special(name, text):
    """«Posar al dia» d'una especial: enganxes el $imaso de la sèrie d'on surten i només se n'agafen els seus personatges."""
    found = {n.casefold(): o for n, o in parse_owners(drop_header(text, check=False)).items()}
    path = series_path(name)
    harem = {n for n, _ in lines(DADES / "harem.txt")}
    rows, hits = [], 0
    for n, old in parse_owners(path.read_text(encoding="utf-8-sig")).items():
        new = found.get(n.casefold(), old)
        if n.casefold() in found:
            hits += 1
        if new is None:  # «Nom 💞» sense propietari: el que sabíem, o teu si és al harem
            new = old or (ME if n in harem else "algú")
        rows.append(owner_line(n, new))
    if not hits:
        raise ValueError(t("Cap personatge de «{name}» al text enganxat. Enganxa el $imaso de la sèrie d'on surten.", name=name))
    save(path, "\n".join(rows) + "\n")
    touch_meta(name)


def update_all(text, new=()):
    """$imaa+os S1 $ S2 $ …: totes les teves sèries d'una vegada. Cada línia és com al $imaso amb la sèrie al final:
    «Kate Beckett  💞 => pep - Castle» o «Kevin Ryan - Castle». El títol («Castle + Pingu + ABBA   12/19») diu quants n'hi ha.

    Una sèrie de la qual surten menys personatges dels que ja tenies no es toca (falta un tros del missatge).
    Les col·leccions especials s'agafen pel nom dels seus personatges, siguin de la sèrie que siguin.
    new: sèries noves escrites al tauler; es creen amb el nom que surt a Mudae (si hi surten).
    Torna un avís amb el que no s'ha posat al dia, o "".
    """
    spec = specials()
    files = {f.stem.translate(FROM_FILE): f for f in (DADES / "series").glob("*.txt")}
    known = {x.casefold() for x in files}
    new = list(dict.fromkeys(n.strip() for n in new if n.strip() and n.strip().casefold() not in known))
    normal = sorted([s for s in files if s not in spec] + new, key=len, reverse=True)  # la més llarga primer: «Castle» no es menja «Richard Castle»
    spec_names = sorted({n.casefold() for s in spec if s in files for n in parse_owners(files[s].read_text(encoding="utf-8-sig"))},
                        key=len, reverse=True)
    # «Pers. sin serie principal en este paquete»: Mudae hi posa una altra sèrie («Meemaw - Young Sheldon»), però ja és a la teva
    name_of = lambda body: re.split(r"\s*(?:💞|=>)", body)[0].strip().casefold()
    member = {}  # nom -> les teves sèries que el tenen (Hiccup: How To Train Your Dragon i la 2)
    for s in files:
        if s not in spec:
            for n in parse_owners(files[s].read_text(encoding="utf-8-sig")):
                member.setdefault(n.casefold(), []).append(s)
    srcs = special_sources()
    src = {s.casefold(): s for d in srcs.values() for s in d}  # «Howl's Moving Castle»: només hi compten els de l'especial
    count, other = {}, 0
    rows = text.splitlines()
    # les sèries de cada bloc (el títol, «Castle + Pingu   3/7»): els de «sin serie principal» compten per a una d'aquestes,
    # no per a la sèrie que diu la línia, que és d'un altre grup i semblaria que li falten personatges
    block_here, all_here = set(), set()
    total, has_title = 0, False
    owner_of = lambda k: next((s for s in member.get(k, []) if not block_here or s.casefold() in block_here), None)
    got, extra, real, lost, renamed, read_keys = {}, [], {}, [], [], set()
    foot = False  # a partir de «Pers. sin serie principal en este paquete:», personatges d'altres sèries
    for raw in rows:
        stripped = raw.strip()
        stripped_low = stripped.casefold()
        if (IMASO_TITLE.match(stripped) and " => " not in stripped and "💞" not in stripped
                and not any(stripped_low.endswith(" - " + s.casefold()) for s in normal)):
            foot = False
            has_title = True
            block_here = {p.strip().casefold() for p in re.sub(r"^\d+\.\s+|\s+\d+\s*/\s*\d+$", "", stripped).split(" + ")}
            all_here |= block_here
            total += int(re.search(r"(\d+)\s*$", stripped).group(1))
            continue
        line = re.sub(r"^\d+\.\s+", "", raw.replace("⭐", "").strip())
        low = line.casefold()
        if (got or extra or lost) and " - " not in line and line.endswith(":") and not line.startswith(":"):
            foot = True
        tail = low.rsplit(" - ", 1)[1].strip() if " - " in line else ""
        if tail in src and not foot:
            count[src[tail]] = count.get(src[tail], 0) + 1
        s = None if foot else next((s for s in normal if low.endswith(" - " + s.casefold())), None)
        if s:
            body = line[:-len(s) - 3].strip()  # el que queda és una línia del $imaso de sempre
            if s in new:  # el nom com el diu Mudae, no com l'has escrit
                real.setdefault(s, line[-len(s):])
            got.setdefault(s, []).append(body)
            k = name_of(body)
            read_keys.add((s, k))
            # un personatge compartit entre sèries del mateix bloc (HTTYD i HTTYD 2) només surt sota la principal: el propaguem
            for ms in member.get(k, ()):
                if ms != s and ms.casefold() in block_here:
                    got.setdefault(ms, []).append(body)
        elif " - " in line and (body := line.rsplit(" - ", 1)[0].strip()) and (ms := owner_of(name_of(body))):
            k = name_of(body)
            got.setdefault(ms, []).append(body)
            read_keys.add((ms, k))
            for other_ms in member.get(k, ()):
                if other_ms != ms and other_ms.casefold() in block_here:
                    got.setdefault(other_ms, []).append(body)
        elif " - " in line and any(low.startswith(n + " ") for n in spec_names):
            extra.append(line.rsplit(" - ", 1)[0].strip())
        elif tail in src:  # de la sèrie d'on surt una especial, però no és de l'especial
            other += 1
        elif " - " in line and new and not foot:  # sèrie nova que Mudae anomena d'una altra manera («Código Lyoko» → «Code Lyoko»)
            body, s = (x.strip() for x in line.rsplit(" - ", 1))
            if s not in got:
                renamed.append(s)
            got.setdefault(s, []).append(body)
            read_keys.add((s, name_of(body)))
        elif " - " in line:  # de la llista «sin serie principal» i encara no és a cap sèrie teva: no sabem de quina és
            lost.append(re.split(r"\s*(?:💞|=>)", line.rsplit(" - ", 1)[0])[0].strip())
    # un nom repetit (p. ex. el $mma+s enganxat amb la resposta: «Agnetha - ABBA»): un cop, i mana la línia amb propietari
    for s, found in got.items():
        best = {}
        for body in found:
            k = name_of(body)
            if k not in best or (body.casefold() != k and best[k].casefold() == k):
                best[k] = body
        got[s] = list(best.values())
    read = len(read_keys) + len(extra) + other
    if count:  # la mida de cada sèrie d'on surten les especials, per fer els grups de 1.000
        save_sources({sp: {s: count[s] for s in d if s in count} for sp, d in srcs.items()})
    done, short, mine = 0, [], []
    for s, found in got.items():
        old = len(parse_owners(files[s].read_text(encoding="utf-8-sig"))) if s in files else 0  # sense repetits
        if len(found) < old:
            if all_here and s.casefold() not in all_here:  # no l'has demanat: una pel·lícula sense personatges propis («Candace Against the Universe» → Phineas and Ferb)
                mine.append(s)
                continue
            short.append(t("{serie} ({n} de {old})", serie=s, n=len(found), old=old))
            continue
        save_paste("serie", real.get(s, s), "\n".join(found))
        done += 1
    for s in spec:
        if s in files and extra:
            try:
                update_special(s, "\n".join(extra))
                done += 1
            except ValueError:  # cap personatge d'aquesta especial al text: no la toquem
                pass
    if not done and not short and mine and new:
        return t("{series} no té personatges propis a Mudae: tots són de {other}. No l'he creada.", series=", ".join(new), other=", ".join(mine))
    if not done and not short:
        log_event("update_all", level="WARN", done=0, short=0, lost=len(lost), read=read, total=total, error="cap_personatge")
        raise ValueError(t("No he trobat cap personatge de les teves sèries. Copia tots els missatges que t'ha enviat Mudae."))
    # sense «No hi surten»: amb l'ordre per grups, les sèries dels altres grups no hi surten mai
    warn = []
    if has_title and read < total:
        warn.append(t("Mudae diu {total} personatges i n'he llegit {n}.", total=total, n=read))
    if lost:
        warn.append(t("No sé de quina de les teves sèries són {names}: posa al dia aquella sèrie amb «Una sèrie ($imaso)».", names=", ".join(lost[:10])))
    if short:
        warn.append(t("No he tocat {series}: en falten. Copia tots els missatges de Mudae.", series=", ".join(short)))
        warn.append(t("Si l'ordre tenia h, w o wh (gènere), tria Homes, Dones o Tots dos a «Posar al dia»."))
    if renamed:
        warn.append(t("Desades amb el nom de Mudae: {series}. Si a «Sèries noves» les havies escrit d'una altra manera, esborra-les d'allà.", series=", ".join(renamed)))
    log_event("update_all", done=done, short=",".join(short) or "-", lost=len(lost), read=read, total=total, has_title=has_title)
    return " ".join(warn)


GENDER_CODES = {"h": "homes", "w": "dones", "x": "tots dos"}  # h=: només homes, w=: només dones, wh: «tots dos» (Mudae)


def read_gender():
    """El gènere de cada personatge, {sèrie: {nom: "h"|"w"|"x"}}. No canvia mai: s'enganxa un sol cop per sèrie."""
    f = DADES / "genere.json"
    try:
        return json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}
    except ValueError:
        return {}


def gender_legacy(v):
    """Gèneres que una sèrie sense «genere-fet» (d'abans) ja té fets: els que hi tenen algú, o tots si no en queda cap sense gènere."""
    return [c for c in GENDER_CODES if v[c][0] or not v["u"]]


def gender_pending(stats=None):
    """Per a cada gènere, les teves sèries de les quals encara no l'has enganxat: {"h": [...], "w": [...], "x": [...]}.
    Una sèrie nova hi surt sola; les que ja el tenen, no (encara que hi quedin personatges sense gènere, com un objecte)."""
    stats = gender_stats(read_series()) if stats is None else stats
    fet = read_meta().get("genere-fet", {})
    return {c: sorted(s for s, v in stats.items() if c not in fet.get(s, gender_legacy(v))) for c in GENDER_CODES}


def save_gender(code, text, serie="", groups=()):
    """$imaa+osh= / $imaa+osw= / $imaa+oswh d'una o moltes sèries: desa quins personatges són homes, dones o de tots dos.

    Format de moltes sèries: «Kate Beckett 💞 => pep - Castle». D'una sola: com el $imaso (amb el títol i els àlies).
    Només compten les sèries que ja tens; el que es desa se suma al que ja hi havia.
    groups: els grups de sèries de l'ordre que mostrava el tauler. Les sèries del grup de la resposta queden fetes per a aquest
    gènere encara que no en surti cap (Forrest Gump no té cap dona): així no tornen a sortir a l'ordre.
    """
    if code not in GENDER_CODES:
        raise ValueError(t("No sé què és «{kind}».", kind=code))
    files = {f.stem.translate(FROM_FILE): f for f in (DADES / "series").glob("*.txt")}
    spec = set(specials())
    normal = sorted((s for s in files if s not in spec), key=len, reverse=True)  # la més llarga primer
    found = {}
    clean = lambda raw: re.sub(r"^\d+\.\s+", "", raw.replace("⭐", "").strip())
    for raw in text.splitlines():
        line = clean(raw)
        if not line or SKIP.search(line) or re.fullmatch(r"-{3,}", line):
            continue
        low = line.casefold()
        s = next((s for s in normal if low.endswith(" - " + s.casefold())), None)
        if s:
            name = re.split(r"\s*(?:💞|=>)", line[:-len(s) - 3])[0].strip()
            if name:
                found.setdefault(s, set()).add(name)
    if not found:  # una sola sèrie, sense « - Sèrie» a les línies: com el $imaso
        serie = serie.strip()
        if serie in normal:
            body = parse_owners(drop_header(text, check=False))
            known = {n.casefold(): n for n in parse_owners(files[serie].read_text(encoding="utf-8-sig"))}
            names = {known[n.casefold()] for n in body if n.casefold() in known}  # els àlies del títol no són personatges
            if names:
                found[serie] = names
    done = set(found)
    if not found:  # cap personatge d'aquest gènere («… 0/0», «No hay resultados»): les sèries del títol queden fetes igualment
        title = next((m.group(1) for r in text.splitlines()[:6] if (m := re.match(r"^(.*?)\s+0\s*/\s*0$", clean(r)))), "")
        parts = {p.strip().casefold() for p in [title, *title.split(" + ")]}
        done = {s for s in normal if s.casefold() in parts}
    if not done:
        raise ValueError(t("No he trobat cap personatge de les teves sèries. Tria Homes, Dones o Tots dos segons l'ordre que has enviat i copia tots els missatges."))
    if found:
        data = read_gender()
        for s, names in found.items():
            data.setdefault(s, {}).update(dict.fromkeys(names, code))
        save_json(DADES / "genere.json", data)
    for g in groups:
        if done & set(g):
            done |= set(g) & set(normal)
    stats, meta = gender_stats(read_series()), read_meta()  # per a «Pendent!» i l'ordre: quines sèries ja tenen aquest gènere
    fet = meta.setdefault("genere-fet", {})
    for s in done & set(stats):
        fet[s] = sorted(set(fet.get(s, gender_legacy(stats[s]))) | {code})
    save_json(DADES / "actualitzat.json", meta)


def gender_stats(rows):
    """Per sèrie i gènere: [total, teus, lliures] de homes (h), dones (w) i tots dos (x), i quants no tenen gènere (u)."""
    gender, spec, out = read_gender(), set(specials()), {}
    for r in rows:
        if r["serie"] in spec:
            continue
        d = out.setdefault(r["serie"], {"h": [0, 0, 0], "w": [0, 0, 0], "x": [0, 0, 0], "u": 0})
        code = gender.get(r["serie"], {}).get(r["name"])
        if code not in GENDER_CODES:
            d["u"] += 1
            continue
        a = d[code]
        a[0] += 1
        a[1] += r["owner"] == ME
        a[2] += r["owner"] == ""
    return out


def save_paste(kind, serie, text, new=(), groups=()):
    """Desa el que has enganxat al tauler al fitxer de dades/ que toca. Si no s'hi troba cap nom, no toca res."""
    if kind == "harem":
        classify_harem(text)  # els que no s'han pogut llegir surten a «Sèrie dels teus personatges»
        return
    elif kind == "totes":
        return update_all(text, new)
    elif kind.startswith("genere-"):
        return save_gender(kind[7:], text, serie, groups)
    elif kind == "wishlist":
        path = DADES / "wishlist.txt"
    elif kind == "serie":
        serie = serie.strip()
        path = series_path(serie)
        title = next((r for r in text.splitlines()[:6] if IMASO_TITLE.match(r.strip())), None)
        text = from_imaa(text, check=serie not in specials())  # també el $imaa+os d'una sola sèrie
        if serie in specials():
            update_special(serie, text)
            if title:  # «Howl's Moving Castle 3/40»: d'aquí surt l'especial, per a «Totes les teves sèries»
                m = re.match(r"^(?:\d+\.\s+)?(.*?)\s+\d+\s*/\s*(\d+)$", title.replace("⭐", "").strip())
                save_sources({serie: {m.group(1): int(m.group(2))}})
            return
    else:
        raise ValueError(t("No sé què és «{kind}».", kind=kind))
    old = path.read_text(encoding="utf-8-sig") if path.exists() else None
    if kind == "serie":
        text = drop_header(text)
    if kind == "serie" and any(HEART_ONLY.match(l.strip()) for l in text.splitlines()):
        text = merge_owners(text, old or "")
    save(path, text.strip() + "\n")
    if not lines(path):
        if old is None:
            path.unlink()
        else:
            save(path, old)
        raise ValueError(t("No he trobat cap nom al text enganxat. Copia el missatge de Mudae sencer."))
    if kind == "wishlist":  # el $wl marca amb ✅ els que ja són teus: s'apunta a la sèrie, i no es perd si després el treus
        mine = {r["name"] for r in read_series() if r["owner"] == ME}
        for l in text.splitlines():
            name = re.sub(r"^\d+\.\s+", "", l.split("✅")[0].replace("⭐", "")).strip() if "✅" in l else ""
            if name and name not in mine:
                try:
                    mark_received(name)
                except ValueError:
                    pass  # no és a cap sèrie teva
    meta = read_meta()
    today = dt.date.today().isoformat()
    if kind == "serie":
        meta.setdefault("series", {})[serie] = today
    else:
        meta[kind] = today
    save_json(DADES / "actualitzat.json", meta)


def classify_harem(text):
    """$mma+s: el harem sencer, «Personatge - Sèrie» per línia. Desa els noms a harem.txt i la sèrie de cada un a series-sobrants.json.

    Algunes sèries porten un guionet al nom («Vigilante - Boku no Hero Academia: Illegals»): es talla pel primer
    « - » que deixa a l'esquerra un nom del teu harem (o pel primer, si el harem no el té).
    """
    harem = {n for n, _ in lines(DADES / "harem.txt")}
    got, bad = {}, []
    for raw in text.splitlines():
        line = re.sub(r"^\d+\.\s+", "", raw.replace("⭐", "").strip())
        if not line or SKIP.search(line):
            continue
        parts = line.split(" - ")
        if len(parts) < 2:
            bad.append(line)
            continue
        cut = next((k for k in range(1, len(parts)) if " - ".join(parts[:k]).strip() in harem), 1)
        name, serie = " - ".join(parts[:cut]).strip(), " - ".join(parts[cut:]).strip()
        if name and serie:
            got[name] = serie
    if not got:
        raise ValueError(t("No he trobat cap «Personatge - Sèrie». Copia el missatge del $mma+s sencer."))
    set_harem(list(got))
    path = DADES / "series-sobrants.json"
    old = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    by_name = {n: sr for sr, ns in old.items() for n in ns if sr != ALTRES}  # el que ja sabíem i ara no surt, es queda
    by_name.update(got)
    m = {}
    for n, sr in sorted(by_name.items(), key=lambda kv: (kv[1], kv[0])):
        m.setdefault(sr, []).append(n)
    save_json(path, m)
    return len(got), bad


def set_harem(names):
    """Desa els noms del harem: els que eren teus a les col·leccions i ja no hi són passen a «algú» (donats o divorciats)."""
    keep = set(names)
    for f in (DADES / "series").glob("*.txt"):
        rows = f.read_text(encoding="utf-8-sig").splitlines()
        new = []
        for r in rows:
            m = CLAIM.match(re.sub(r"^\d+\.\s+", "", r.strip()))
            gone = m and m.group(2).casefold() == ME.casefold() and m.group(1).strip() not in keep
            new.append(f"{m.group(1).strip()} 💞 => algú" if gone else r)  # de qui és ara, ho dirà el pròxim $imaso
        if new != rows:
            save(f, "\n".join(new) + "\n")
    save(DADES / "harem.txt", "\n".join(names) + "\n")  # després de les sèries, perquè sigui el més nou
    meta = read_meta()
    meta["harem"] = dt.date.today().isoformat()
    save_json(DADES / "actualitzat.json", meta)


def harem_names(names):
    """$mmk=s: el harem sencer (sense sèrie). Posa al dia els noms; la sèrie dels nous la dirà el pròxim $mma+s."""
    names = list(dict.fromkeys(n.strip() for n in names if n.strip()))
    have = [n for n, _ in lines(DADES / "harem.txt")]
    if len(have) >= 20 and len(names) < len(have) / 2:  # una pàgina sola: desar-la faria «d'algú» tots els altres
        return t("El harem no s'ha tocat: hi ha {n} personatges i el teu harem en té {h}.", n=len(names), h=len(have))
    set_harem(names)


def classify(name, serie):
    """Posa `name` (un personatge teu que no col·lecciones) a la sèrie `serie` de dades/series-sobrants.json."""
    name, serie = name.strip(), serie.strip()
    if not name or not serie:
        raise ValueError(t("Falta el nom del personatge o la sèrie."))
    if name not in [n for n, _ in lines(DADES / "harem.txt")]:
        raise ValueError(t("«{name}» no és al teu harem. Revisa com està escrit.", name=name))
    path = DADES / "series-sobrants.json"
    m = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    for k in list(m):
        m[k] = [n for n in m[k] if n != name]
        if not m[k]:
            del m[k]
    m.setdefault(serie, []).append(name)
    save_json(path, m)


def mark_given(names, to=""):
    """Has regalat `names`: fora del harem; si algun era d'una col·lecció teva, passa a nom de qui l'ha rebut."""
    names = [n.strip() for n in names if n.strip()]
    if not names:
        raise ValueError(t("No hi ha cap personatge per marcar."))
    to = to.strip().lstrip("@") or "algú"
    harem = DADES / "harem.txt"
    have = [n for n, _ in lines(harem)]
    missing = [n for n in names if n not in have]
    if missing:
        raise ValueError(t("No són al teu harem: {names}", names=", ".join(missing)))
    kept = [raw for raw in harem.read_text(encoding="utf-8-sig").splitlines()
            if re.sub(r"^\d+\.\s+", "", raw.replace("⭐", "").strip()) not in names]
    save(harem, "\n".join(kept) + "\n")
    for f in (DADES / "series").glob("*.txt"):
        text = f.read_text(encoding="utf-8-sig").splitlines()
        changed = False
        for k, raw in enumerate(text):
            m = CLAIM.match(re.sub(r"^\d+\.\s+", "", raw.strip()))
            if m and m.group(1).strip() in names and m.group(2).casefold() == ME.casefold():
                text[k] = f"{m.group(1).strip()} 💞 => {to}"
                changed = True
        if changed:
            save(f, "\n".join(text) + "\n")


def mark_received(name):
    """Posa `name` com a teu al fitxer de la seva sèrie (i al harem), com si ho hagués dit el $imaso."""
    found = False
    for f in sorted((DADES / "series").glob("*.txt")):
        text = f.read_text(encoding="utf-8-sig").splitlines()
        for k, raw in enumerate(text):
            line = re.sub(r"^\d+\.\s+", "", raw.strip())
            m = CLAIM.match(line) or HEART_ONLY.match(line)  # «Nom 💞» (sense saber de qui) també
            if (m.group(1).strip() if m else line) == name:
                text[k] = f"{name} 💞 => {ME}"
                save(f, "\n".join(text) + "\n")
                found = True
    if found:
        harem = DADES / "harem.txt"
        if name not in [n for n, _ in lines(harem)]:
            save(harem, harem.read_text(encoding="utf-8-sig").rstrip("\n") + f"\n{name}\n")
        return
    raise ValueError(t("No trobo «{name}» a cap de les teves sèries.", name=name))


def delete_series(name):
    """Ja no fas aquesta col·lecció: fora el seu fitxer (i de les especials). Els personatges del harem no es toquen."""
    path = series_path(name)
    if not path.exists():
        raise ValueError(t("No trobo la col·lecció «{name}».", name=name))
    path.unlink()
    spec = specials()
    if name in spec:
        save_json(DADES / "especials.json", [s for s in spec if s != name])
    meta = read_meta()
    if meta.get("series", {}).pop(name, None):
        save_json(DADES / "actualitzat.json", meta)


def mark_free(name):
    """Algú s'ha divorciat de `name`: queda lliure al fitxer de la seva sèrie, com si ho hagués dit el $imaso."""
    found = False
    for f in sorted((DADES / "series").glob("*.txt")):
        text = f.read_text(encoding="utf-8-sig").splitlines()
        for k, raw in enumerate(text):
            line = re.sub(r"^\d+\.\s+", "", raw.strip())
            m = CLAIM.match(line) or HEART_ONLY.match(line)
            if m and m.group(1).strip() == name:
                text[k] = name
                save(f, "\n".join(text) + "\n")
                found = True
    if not found:
        raise ValueError(t("No trobo «{name}» a cap de les teves sèries.", name=name))


PUBLIC = {"/dashboard.html", "/oc.html", "/oq.html"}  # l'únic que el servidor deixa veure
MAX_POST = 5_000_000  # bytes: el que enganxes de Mudae són uns pocs KB
PORT = 8766  # (el 8765 l'ocupaven servidors vells que no es podien tancar sols)
def _versio():
    """Canvia cada vegada que es modifica aquest fitxer o qualsevol de web/: un servidor amb codi vell sap que s'ha de reiniciar."""
    if FROZEN:
        return APP_VERSION
    return str(max(f.stat().st_mtime_ns for f in [Path(__file__), *(APP_DIR / "web").glob("*")]))


VERSION = _versio()
IDLE_SECONDS = 150  # el tauler avisa cada 20 s; amb la pestanya en segon pla el navegador pot espaiar-ho fins a 1 min


def configure(user, server="", lang="", shortcut=True):
    """Primera vegada: desa l'usuari, prepara dades/ i posa l'accés directe «Mudae» a l'escriptori."""
    global LANG
    LANG = {"1": "en", "2": "es", "3": "ca"}.get(lang.strip(), lang.strip()) if lang.strip() in ("1", "2", "3", "ca", "es", "en") else "en"
    user = user.strip().lstrip("@")
    if not user:
        raise ValueError(t("Cal el teu nom d'usuari de Mudae."))
    (DADES / "series").mkdir(parents=True, exist_ok=True)
    for f in ("harem.txt", "wishlist.txt"):
        (DADES / f).touch()
    if not (DADES / "series-sobrants.json").exists():
        save(DADES / "series-sobrants.json", "{}")
    cur = _read_config()
    cfg = {**cur, "usuari": user, "idioma": LANG}
    if server.strip():
        cfg["servidor"] = server.strip()
    elif "servidor" in cfg and not server.strip():
        cfg.pop("servidor", None)
    save_json(DADES / "config.json", cfg)
    reload_config()
    print(t("Usuari desat: {user}", user=user))
    if shortcut:
        try:
            make_shortcut()
            print(t("Accés directe «Mudae» creat a l'escriptori."))
        except RuntimeError:
            print(t("No he pogut crear l'accés directe: obre Actualitza.bat."))


def make_shortcut():
    """Accés directe «Mudae» a l'escriptori: obre Actualitza.bat (posa al dia i obre el tauler)."""
    import subprocess
    mudae_ico = DIR / "icones" / "mudae.ico"
    icon = mudae_ico if mudae_ico.exists() else (APP_DIR / "icones" / "tauler.ico")  # mudae.ico no va al repo: no és nostra
    q = lambda v: "'" + str(v).replace("'", "''") + "'"  # cometes simples: PowerShell no hi expandeix $ ni `
    ps = ('$s = (New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath("Desktop") + "\\Mudae.lnk");'
          f'$s.TargetPath = {q(DIR / "Actualitza.bat")}; $s.WorkingDirectory = {q(DIR)};'
          f'$s.IconLocation = {q(f"{icon},0")}; $s.WindowStyle = 7; $s.Save()')
    r = subprocess.run(["powershell", "-NoProfile", "-Command", ps], capture_output=True, text=True,
                       creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    if r.returncode != 0:
        raise RuntimeError(t("No he pogut crear l'accés directe a l'escriptori."))


RELEASE = "https://api.github.com/repos/Vlarac03/MudaeDashboard/releases/latest"
RELEASE_ZIP = "Mudae-dashboard.zip"


def github_files():
    """La darrera versió publicada (release) de GitHub: {camí: bytes}. Mai res de dades/ ni camins que surtin de la carpeta.
    Només les versions publicades, no el codi a mig fer de main. Sense cap versió publicada, {} (res de nou)."""
    import urllib.request
    get = lambda url: urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "MudaeDashboard"}), timeout=30)
    with get(RELEASE) as r:
        asset = next((a for a in json.load(r).get("assets", []) if a.get("name") == RELEASE_ZIP), None)
    if not asset:
        return {}
    with get(asset["browser_download_url"]) as r:
        return release_files(r.read(), asset.get("digest") or "")


def release_files(data, digest):
    """Comprova que el ZIP baixat és el que GitHub diu que es va publicar (la seva empremta sha256) abans de fer-ne res."""
    import hashlib
    import io
    import zipfile
    if digest != "sha256:" + hashlib.sha256(data).hexdigest():
        raise ValueError(t("La versió baixada no coincideix amb la publicada: no he canviat res. Torna-ho a provar més tard."))
    return zip_files(zipfile.ZipFile(io.BytesIO(data)))


def zip_files(z):
    out = {}
    for n in z.namelist():
        p = n.split("/", 1)[1] if "/" in n else ""  # treu la carpeta «mudae-dashboard-main/»
        if not p or p.endswith("/") or p.startswith("/") or p.split("/")[0].rstrip(". ").lower() == "dades" or ".." in p.split("/") or ":" in p or "\\" in p:
            continue
        data = z.read(n)
        if p.endswith(".bat"):  # cmd llegeix malament els .bat sense CRLF
            data = data.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")
        out[p] = data
    return out


def changed_files(files):
    """Els fitxers de GitHub que aquí falten o són diferents (sense comptar els salts de línia: el ZIP i Git els poden canviar)."""
    norm = lambda b: b.replace(b"\r\n", b"\n")
    return [p for p, data in files.items() if not (DIR / p).is_file() or norm((DIR / p).read_bytes()) != norm(data)]


def git_pull(carpeta):
    """git pull --ff-only (sense barrejar res). Si el bloquegen fitxers que només tenen diferències de salts de línia (CRLF de Windows),
    els torna a deixar com al repositori i ho prova un cop més; si hi ha canvis de debò, diu quins fitxers són. True si ha baixat codi nou."""
    import subprocess
    git = lambda *a: subprocess.run(["git", "-C", str(carpeta), *a], capture_output=True, text=True, encoding="utf-8")
    abans = git("rev-parse", "HEAD").stdout
    p = git("pull", "--ff-only")
    if p.returncode:
        tocats = [l[3:].strip().strip('"') for l in git("status", "--porcelain", "--untracked-files=no").stdout.splitlines() if l.strip()]
        reals = [f for f in tocats if git("diff", "--ignore-cr-at-eol", "--quiet", "--", f).returncode]
        if tocats and not reals:
            git("checkout", "--", *tocats)  # només format: no es perd res de teu
            p = git("pull", "--ff-only")
        if p.returncode:
            if reals:
                raise ValueError(t("No he pogut fer git pull: tens canvis teus a {files}. Desa'ls o descarta'ls i torna-ho a provar.", files=", ".join(reals)))
            raise ValueError(t("No he pogut fer git pull (canvis teus sense desar?): fes-lo a mà."))
    return git("rev-parse", "HEAD").stdout != abans


def _ver_tuple(v):
    """'v2.10.1' -> (2, 10, 1) per comparar versions."""
    return tuple(int(x) for x in v.lstrip("v").split(".") if x.isdigit())


def neteja_exe():
    """Esborra l'exe antic que va deixar l'última actualització (i una baixada a mitges, si n'hi ha)."""
    if FROZEN:
        for suf in (".old", ".new"):
            try:
                os.remove(sys.executable + suf)
            except OSError:
                pass


def latest_exe_asset(prefer_setup=None):
    """Retorna (tag, url, sha256, nom_asset) de l'instal·lador o executable a la darrera release de GitHub."""
    import urllib.request
    req = urllib.request.Request(RELEASE, headers={"User-Agent": "MudaeDashboard"})
    with urllib.request.urlopen(req, timeout=15) as r:
        dades = json.load(r)
    tag = (dades.get("tag_name") or "").lstrip("v")
    assets = {a.get("name"): a for a in dades.get("assets", []) if a.get("name")}
    want_setup = IS_INSTALLED if prefer_setup is None else bool(prefer_setup)
    order = (SETUP_NAME, EXE_NAME) if want_setup else (EXE_NAME, SETUP_NAME)
    for name in order:
        a = assets.get(name)
        if a:
            return tag, a["browser_download_url"], (a.get("digest") or "").removeprefix("sha256:"), name
    raise ValueError(t("No hi ha {exe} a la versió {v} de GitHub.", exe=order[0], v=tag or "?"))


def release_exe_info(prefer_setup=None):
    """(tag, url, sha256, nom_asset) de la darrera release si és més nova que APP_VERSION; None si ja la tens."""
    tag, url, sha256, name = latest_exe_asset(prefer_setup=prefer_setup)
    if _ver_tuple(tag) <= _ver_tuple(APP_VERSION):
        return None
    return tag, url, sha256, name


def baixa_exe(url, dest, sha256=""):
    """Baixa l'exe a `dest` i comprova el SHA-256 oficial de la release."""
    import hashlib
    import urllib.request
    if not url.startswith("https://github.com/Vlarac03/MudaeDashboard/releases/download/"):
        raise ValueError(t("La versió baixada no coincideix amb la publicada: no he canviat res. Torna-ho a provar més tard."))
    dest = Path(dest)
    resum = hashlib.sha256()
    req = urllib.request.Request(url, headers={"User-Agent": "MudaeDashboard"})
    try:
        with urllib.request.urlopen(req, timeout=45) as r, dest.open("wb") as f:
            while bloc := r.read(1 << 20):
                f.write(bloc)
                resum.update(bloc)
        if not sha256 or resum.hexdigest() != sha256:
            raise ValueError(t("La versió baixada no coincideix amb la publicada: no he canviat res. Torna-ho a provar més tard."))
    except BaseException:
        dest.unlink(missing_ok=True)
        raise


def canvia_exe(nou, actual):
    """Substitueix `actual` per `nou`. A Windows un exe en marxa es pot reanomenar a `.old`, no esborrar."""
    nou, actual = Path(nou), Path(actual)
    vell = actual.with_name(actual.name + ".old")
    if vell.exists():
        vell.unlink()
    had_old = actual.exists()
    if had_old:
        os.replace(actual, vell)
    try:
        os.replace(nou, actual)
    except OSError:
        if had_old and vell.exists():
            os.replace(vell, actual)
        raise


def reobre_exe(exe_path):
    """Engega l'executable en un procés nou net (sense variables temporals de PyInstaller)."""
    import subprocess
    entorn = {k: v for k, v in os.environ.items() if not k.startswith(("_PYI", "_MEIPASS2"))}
    entorn["PYINSTALLER_RESET_ENVIRONMENT"] = "1"
    subprocess.Popen([str(exe_path)], env=entorn, close_fds=True, creationflags=0x00000008 | 0x00000200)


def desktop_dir():
    """Carpeta d'escriptori de l'usuari a Windows (respecta OneDrive)."""
    import subprocess
    try:
        r = subprocess.run(["powershell", "-NoProfile", "-Command", "[Environment]::GetFolderPath('Desktop')"],
                           capture_output=True, text=True, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        out = r.stdout.strip()
        if r.returncode == 0 and out:
            return Path(out)
    except OSError:
        pass
    return Path.home() / "Desktop"


def actualitza_exe():
    """Baixa l'última versió (instal·lador o executable). Retorna ('setup'|'exe', ruta) o None si ja està al dia."""
    if not FROZEN:
        raise ValueError(t("Només funciona amb l'aplicació (.exe)."))
    info = release_exe_info()
    if not info:
        log_event("actualitza_exe", status="up_to_date", current=APP_VERSION)
        return None
    tag, url, sha256, name = info
    if name == SETUP_NAME:
        import tempfile
        dest = Path(tempfile.gettempdir()) / SETUP_NAME
        baixa_exe(url, dest, sha256)
        log_event("actualitza_exe", status="downloaded", kind="setup", tag=tag)
        return "setup", str(dest)
    actual = Path(sys.executable)
    nou = actual.with_name(actual.name + ".new")
    baixa_exe(url, nou, sha256)
    canvia_exe(nou, actual)
    log_event("actualitza_exe", status="downloaded", kind="exe", tag=tag)
    return "exe", str(actual)


def migrate_to_exe(target_dades=None, target_exe=None):
    """Copia totes les dades a %APPDATA%\\MudaeDashboard\\dades i posa MudaeDashboard.exe a l'escriptori."""
    src_dades = DADES.resolve()
    dst_dades = (Path(target_dades) if target_dades else default_appdata_dades()).resolve()
    if dst_dades == src_dades or dst_dades.is_relative_to(src_dades):
        raise ValueError(t("No ho entenc"))
    dst_exe = Path(target_exe) if target_exe else (desktop_dir() / EXE_NAME)
    dst_dades.mkdir(parents=True, exist_ok=True)
    shutil.copytree(src_dades, dst_dades, dirs_exist_ok=True)
    dst_exe.parent.mkdir(parents=True, exist_ok=True)
    local_exe = DIR / EXE_NAME
    if (DIR / ".git").exists() and local_exe.is_file():
        nou = dst_exe.with_name(dst_exe.name + ".new")
        shutil.copy2(local_exe, nou)
        canvia_exe(nou, dst_exe)
    else:
        _, url, sha256, _ = latest_exe_asset(prefer_setup=False)
        nou = dst_exe.with_name(dst_exe.name + ".new")
        baixa_exe(url, nou, sha256)
        canvia_exe(nou, dst_exe)
    return str(dst_exe)


def make_backup_zip():
    """Empaqueta tota la carpeta dades/ (inclòs estat.json) en un ZIP per fer-ne còpia de seguretat."""
    import zipfile
    buf = io.BytesIO()
    src = DADES.resolve()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        if src.is_dir():
            for f in sorted(src.rglob("*")):
                if f.is_file() and not f.name.endswith((".nou", ".log")):
                    rel = f.relative_to(src).as_posix()
                    z.write(f, "dades/" + rel)
    return buf.getvalue()


def restore_backup_zip(raw):
    """Restaura una còpia de seguretat (.zip) dins de dades/ validant rutes i contingut."""
    import tempfile
    import zipfile
    try:
        z = zipfile.ZipFile(io.BytesIO(raw))
    except (zipfile.BadZipFile, OSError):
        raise ValueError(t("Aquest fitxer no és una còpia d'aquest tauler."))
    files = []
    with z:
        for info in z.infolist():
            name = info.filename
            if info.is_dir() or name.endswith("/"):
                continue
            if name.startswith("/") or "\\" in name or ":" in name or ".." in name.split("/"):
                raise ValueError(t("Aquest fitxer no és una còpia d'aquest tauler."))
            if not name.startswith("dades/"):
                raise ValueError(t("Aquest fitxer no és una còpia d'aquest tauler."))
            rel = name[6:].strip("/")
            if not rel or rel.endswith(".nou") or any(p in ("", ".", "..") for p in rel.split("/")):
                raise ValueError(t("Aquest fitxer no és una còpia d'aquest tauler."))
            files.append((rel, z.read(info)))
    recognized = any(
        r in ("config.json", "estat.json", "harem.txt", "wishlist.txt", "series-sobrants.json", "actualitzat.json", "anterior.json")
        or (r.startswith("series/") and r.endswith(".txt"))
        for r, _ in files
    )
    if not recognized:
        raise ValueError(t("Aquest fitxer no és una còpia d'aquest tauler."))
    DADES.mkdir(parents=True, exist_ok=True)
    tmp_dir = Path(tempfile.mkdtemp(dir=DADES.parent))
    try:
        tmp_root = tmp_dir.resolve()
        for rel, data in files:
            stage = (tmp_dir / rel).resolve()
            if not stage.is_relative_to(tmp_root):
                raise ValueError(t("Aquest fitxer no és una còpia d'aquest tauler."))
            stage.parent.mkdir(parents=True, exist_ok=True)
            stage.write_bytes(data)
        series_dir = DADES / "series"
        if series_dir.is_dir():
            for old_f in series_dir.glob("*.txt"):
                old_f.unlink()
        for rel, _ in files:
            dst = DADES / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            os.replace(tmp_dir / rel, dst)
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)
    reload_config()
    run()
    return len(files)


def do_action(action, body):
    """El que fan els botons del tauler. S'executa en un procés nou, sempre amb la versió actual del codi."""
    if action == "rebut":
        for n in body["names"]:
            mark_received(str(n))
    elif action == "esborra":
        delete_series(str(body["name"]))
    elif action == "lliure":
        for n in body["names"]:
            mark_free(str(n))
    elif action == "donat":
        mark_given([str(n) for n in body["names"]], str(body.get("to") or ""))
    elif action == "harem-noms":
        return harem_names([str(n) for n in body["names"]])
    elif action == "classifica":
        classify(str(body["name"]), str(body["serie"]))
    elif action == "dressera":
        make_shortcut()
    elif action == "dades":
        return save_paste(str(body["kind"]), str(body.get("serie") or ""), str(body["text"]), [str(n) for n in body.get("noves") or []],
                          [[str(s) for s in g] for g in body.get("grups") or [] if isinstance(g, list)])
    elif action == "especial":
        save_special(str(body["name"]), str(body["text"]))
    elif action == "refa":
        pass  # només tornar a fer el tauler (main() ho fa després de cada acció)
    elif action == "novetats":  # «Actualitzar el tauler»: quants fitxers han canviat a GitHub ("" si cap); el tauler es refà igualment
        if FROZEN:
            try:
                info = release_exe_info()
                return info[0] if info else ""
            except (OSError, ValueError):
                return ""
        if (DIR / ".git").exists():  # repositori git local: git pull sense barrejar res (--ff-only), i si ha baixat codi, el tauler es refà amb el nou
            import subprocess
            try:
                nou = git_pull(DIR)
            except OSError:
                return ""  # sense git instal·lat, es tracta com si no hi hagués novetats
            if nou:
                raise SystemExit(subprocess.run([sys.executable, str(DIR / "mudae.py")]).returncode)
            return ""
        try:
            n = len(changed_files(github_files()))
        except OSError:
            return ""  # sense connexió a internet, es tracta com si no hi hagués novetats
        return str(n) if n else ""
    elif action == "actualitza":  # posa la darrera versió publicada; dades/ no es toca mai, i no s'esborra res
        if FROZEN:
            actualitza_exe()
            return ""
        if (DIR / ".git").exists():
            raise ValueError(t("Aquesta carpeta és una còpia de git: posa-la al dia amb git pull."))
        files = github_files()
        for p in changed_files(files):
            (DIR / p).parent.mkdir(parents=True, exist_ok=True)
            (DIR / p).write_bytes(files[p])
        import subprocess
        # aquest procés encara té el codi vell carregat: el tauler el fa el nou
        raise SystemExit(subprocess.run([sys.executable, str(DIR / "mudae.py")]).returncode)
    else:
        raise ValueError(t("No sé fer «{action}».", action=action))


def start_server(port=PORT, use_watchdog=True, on_quit=None, force_takeover=False):
    """Engega el servidor HTTP a 127.0.0.1:<port> en segon pla i el retorna (None si el port ja té un servidor igual)."""
    import socket
    import subprocess
    import threading
    import urllib.request
    from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

    class Server(ThreadingHTTPServer):
        allow_reuse_address = False  # a Windows deixaria engegar-ne diversos al mateix port
        daemon_threads = True

        def server_bind(self):
            if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
                self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
            super().server_bind()

    class Handler(SimpleHTTPRequestHandler):
        def __init__(self, *a, **k):
            super().__init__(*a, directory=str(DIR), **k)

        def log_message(self, *a):
            pass

        def end_headers(self):
            self.send_header("Cache-Control", "no-store")  # sempre la darrera versió del tauler
            super().end_headers()

        def cors_origin(self):
            """Només el mateix servidor o el fitxer local (Origin: null) poden llegir /ping des del navegador."""
            origin = self.headers.get("Origin")
            allowed = ("null", f"http://127.0.0.1:{port}", f"http://localhost:{port}", "http://127.0.0.1", "http://localhost")
            return origin if origin in allowed else None

        def reply(self, res, cors=False):
            body = json.dumps(res).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            if cors:
                origin = self.cors_origin()
                if origin:
                    self.send_header("Access-Control-Allow-Origin", origin)
                    self.send_header("Vary", "Origin")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def _send_html(self, body):
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def host_ok(self):
            """Una web de fora que fes «DNS rebinding» arribaria aquí amb el seu nom al Host: la rebutgem."""
            if self.headers.get("Host") in (f"127.0.0.1:{port}", f"localhost:{port}"):
                return True
            self.send_error(403)
            return False

        def do_OPTIONS(self):  # Chrome pregunta abans de deixar que un fitxer local parli amb el servidor
            if not self.host_ok():
                return
            origin = self.cors_origin()
            if origin is None:
                return self.send_error(403)
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "GET")
            self.send_header("Access-Control-Allow-Private-Network", "true")
            self.end_headers()

        def do_HEAD(self):  # el de la classe base no mira ni el Host ni PUBLIC: no el necessitem
            self.send_error(405)

        def do_GET(self):
            if not self.host_ok():
                return
            last_seen[0] = time.monotonic()
            path = self.path.split("?")[0]
            if path == "/ping":  # el tauler obert (cada 20 s), o un servidor nou, pregunta si n'hi ha un
                return self.reply({"ok": True, "v": VERSION, "d": str(DASH.stat().st_mtime_ns) if DASH.exists() else ""}, cors=True)
            if path == "/estat":
                return self.reply({"ok": True, "data": read_state(), "rev": read_state_rev()})
            if path == "/copia":
                with busy:
                    body = make_backup_zip()
                fname = f"mudae-copia-{dt.date.today().isoformat()}.zip"
                self.send_response(200)
                self.send_header("Content-Type", "application/zip")
                self.send_header("Content-Disposition", f'attachment; filename="{fname}"')
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
            if path not in PUBLIC:  # res de dades/ ni el codi: només el tauler i l'ajudant
                return self.send_error(404)
            if path == "/dashboard.html":
                with busy:
                    if not DASH.exists():
                        run()
                    html_text = DASH.read_text(encoding="utf-8")
                state_js = json.dumps(read_state(), ensure_ascii=False).replace("</", r"<\/")
                state_rev = read_state_rev()
                html_text = re.sub(
                    r"/\*STATE_START\*/.*?/\*STATE_END\*/",
                    lambda _: f"/*STATE_START*/{state_js}/*STATE_END*/",
                    html_text, count=1, flags=re.S,
                )
                html_text = re.sub(
                    r"/\*REV_START\*/.*?/\*REV_END\*/",
                    lambda _: f"/*REV_START*/{state_rev}/*REV_END*/",
                    html_text, count=1, flags=re.S,
                )
                return self._send_html(html_text.encode("utf-8"))
            return self._send_html((APP_DIR / path.lstrip("/")).read_bytes())

        def do_POST(self):
            if not self.host_ok():
                return
            # Només JSON: així una web de fora no pot fer clic als botons per tu (el navegador ho bloqueja)
            if not (self.headers.get("Content-Type") or "").startswith("application/json"):
                return self.send_error(415)
            try:
                size = int(self.headers.get("Content-Length") or "")
            except ValueError:
                size = -1  # absent o no numèric
            if size < 0 or size > MAX_POST:
                return self.send_error(413 if size > MAX_POST else 400)
            try:
                raw = self.rfile.read(size).decode("utf-8")
            except UnicodeDecodeError:
                return self.send_error(400)
            if self.path == "/quit":  # un servidor més nou vol el port
                self.reply({"ok": True})
                def _stop():
                    httpd.shutdown()
                    if on_quit:
                        on_quit()
                return threading.Thread(target=_stop, daemon=True).start()
            if self.path == "/estat":
                try:
                    data = json.loads(raw or "{}")
                    base_rev = data.get("base_rev")
                    with busy:
                        ok, rev = save_state_checked(data.get("data"), base_rev)
                    if ok:
                        return self.reply({"ok": True, "rev": rev})
                    return self.reply({"ok": False, "stale": True, "rev": rev})
                except (ValueError, OSError) as ex:
                    return self.reply({"ok": False, "error": str(ex)})
            if self.path == "/restaura":
                try:
                    data = json.loads(raw or "{}")
                    zip_bytes = base64.b64decode(str(data.get("zip_b64") or ""), validate=True)
                    with busy:
                        n = restore_backup_zip(zip_bytes)
                    return self.reply({"ok": True, "n": n})
                except (ValueError, OSError) as ex:
                    return self.reply({"ok": False, "error": str(ex)})
            if self.path == "/configura":
                try:
                    data = json.loads(raw or "{}")
                    with busy:
                        configure(str(data.get("user") or ""), str(data.get("server") or ""), str(data.get("lang") or "en"), shortcut=False)
                        run()
                    return self.reply({"ok": True})
                except (ValueError, OSError) as ex:
                    return self.reply({"ok": False, "error": str(ex)})
            if self.path == "/obrir-dades":
                try:
                    DADES.mkdir(parents=True, exist_ok=True)
                    if sys.platform == "win32":
                        os.startfile(str(DADES))
                    return self.reply({"ok": True})
                except OSError as ex:
                    return self.reply({"ok": False, "error": str(ex)})
            if self.path == "/migra-exe":
                try:
                    with busy:
                        exe_path = migrate_to_exe()
                    self.reply({"ok": True, "path": exe_path})
                    def _launch_and_quit():
                        time.sleep(0.4)
                        reobre_exe(Path(exe_path))
                        httpd.shutdown()
                        if on_quit:
                            on_quit()
                    return threading.Thread(target=_launch_and_quit, daemon=True).start()
                except (OSError, ValueError) as ex:
                    return self.reply({"ok": False, "error": str(ex)})
            action = self.path.strip("/")
            if FROZEN and action == "actualitza":
                try:
                    with busy:
                        upd = actualitza_exe()
                    log_event("actualitza", kind=upd[0] if upd else "none")
                    self.reply({"ok": True, "warn": "", "restart_exe": bool(upd)})
                    if upd:
                        kind, target = upd
                        def _restart():
                            import subprocess
                            time.sleep(0.4)
                            log_event("actualitza_spawn", kind=kind, pid=os.getpid())
                            if kind == "setup":
                                entorn = {k: v for k, v in os.environ.items() if not k.startswith(("_PYI", "_MEIPASS2"))}
                                entorn["PYINSTALLER_RESET_ENVIRONMENT"] = "1"
                                entorn["MUDAE_PID"] = str(os.getpid())
                                entorn["MUDAE_SETUP"] = target
                                entorn["MUDAE_EXE"] = str(sys.executable)
                                ps = (
                                    "Wait-Process -Id $env:MUDAE_PID -Timeout 15 -ErrorAction SilentlyContinue; "
                                    "$p = Start-Process -FilePath $env:MUDAE_SETUP -ArgumentList '/VERYSILENT','/NORESTART','/CLOSEAPPLICATIONS' -Wait -PassThru; "
                                    "Remove-Item -LiteralPath $env:MUDAE_SETUP -Force -ErrorAction SilentlyContinue; "
                                    "if ($p.ExitCode -eq 0) { Start-Process -FilePath $env:MUDAE_EXE }"
                                )
                                subprocess.Popen(["powershell", "-NoProfile", "-WindowStyle", "Hidden", "-Command", ps],
                                                 env=entorn, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                                 close_fds=True, creationflags=0x08000000 | 0x00000200)
                            else:
                                reobre_exe(Path(target))
                            httpd.shutdown()
                            if on_quit:
                                on_quit()
                        threading.Thread(target=_restart, daemon=True).start()
                    return
                except (OSError, ValueError) as ex:
                    log_event("actualitza_error", level="ERROR", error=ex)
                    return self.reply({"ok": False, "error": str(ex)})
            if FROZEN:
                try:
                    body = json.loads(raw or "{}")
                    with busy:
                        warn = do_action(action, body) or ""
                        run()
                    if warn or action in ("dades", "actualitza", "novetats", "esborra"):
                        log_event("accio", action=action, ok=True, warn=warn or "-")
                    return self.reply({"ok": True, "warn": warn})
                except (RuntimeError, ValueError, KeyError, OSError) as ex:
                    log_event("accio_error", level="ERROR", action=action, error=ex)
                    return self.reply({"ok": False, "error": str(ex)})
            try:
                py = Path(sys.executable).with_name("python.exe")
                with busy:  # una acció cada vegada: dues alhora (dues pestanyes, desar sol + un clic) es trepitjarien els fitxers de dades/
                    r = subprocess.run([str(py if py.exists() else sys.executable), str(APP_DIR / "mudae.py"), "accio", action],
                                       input=raw, capture_output=True, text=True, encoding="utf-8",
                                       env={**os.environ, "PYTHONIOENCODING": "utf-8"}, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
                err = (r.stderr.strip().splitlines() or ["Error desconegut"])[-1]
                warn = next((l[6:] for l in r.stdout.splitlines() if l.startswith("AVIS: ")), "")
                res = {"ok": True, "warn": warn} if r.returncode == 0 else {"ok": False, "error": err}
                if r.returncode != 0 or warn:
                    log_event("accio", level="ERROR" if r.returncode != 0 else "INFO", action=action, ok=(r.returncode == 0), warn=warn or "-", error=err if r.returncode != 0 else "-")
            except Exception as ex:
                log_event("accio_error", level="ERROR", action=action, error=ex)
                res = {"ok": False, "error": str(ex)}
            # aquest servidor és codi vell (versió nova o git pull): n'engega un de nou, que li demanarà que plegui (com fa Actualitza.bat)
            res["restart"] = (res["ok"] and _versio() != VERSION
                              and (self.path == "/actualitza" or self.path == "/novetats" and not res["warn"]))
            self.reply(res)
            if res["restart"]:
                subprocess.Popen([sys.executable, str(APP_DIR / "mudae.py"), "tauler"], env={**os.environ, "MUDAE_SENSE_NAVEGADOR": "1"},
                                 creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))

    base = f"http://127.0.0.1:{port}"
    local_open = urllib.request.build_opener(urllib.request.ProxyHandler({})).open
    busy = threading.Lock()
    last_seen = [time.monotonic()]
    httpd = None
    attempts = 5 if force_takeover else 2
    for _ in range(attempts):
        try:
            httpd = Server(("127.0.0.1", port), Handler)  # només aquest ordinador
            break
        except OSError:  # ja n'hi ha un: si és d'una versió anterior (o force_takeover), li demanem que plegui
            try:
                v = json.loads(local_open(base + "/ping", timeout=3).read()).get("v")
                if v == VERSION and not force_takeover:
                    break
                local_open(urllib.request.Request(base + "/quit", data=b"{}", headers={"Content-Type": "application/json"}), timeout=3)
                time.sleep(0.5 if force_takeover else 1.5)
            except OSError:
                time.sleep(0.5 if force_takeover else 1.5)
    if httpd and use_watchdog:
        def watchdog():  # sense notícies del tauler (pestanya tancada), el servidor plega sol
            while True:
                time.sleep(10)
                if time.monotonic() - last_seen[0] > IDLE_SECONDS:
                    return httpd.shutdown()
        threading.Thread(target=watchdog, daemon=True).start()
    return httpd


def serve(port=PORT, open_browser=True, use_watchdog=True, on_quit=None):
    """Servidor del tauler a http://127.0.0.1:<port> per als botons. Es queda engegat en segon pla.
    Només n'hi pot haver un; si n'hi ha un de vell (codi anterior), el tanca i en posa un de nou."""
    import webbrowser
    httpd = start_server(port=port, use_watchdog=use_watchdog, on_quit=on_quit)
    if open_browser and not os.environ.pop("MUDAE_SENSE_NAVEGADOR", None):  # el servidor nou d'una actualització: el tauler ja és obert
        webbrowser.open(f"http://127.0.0.1:{port}/dashboard.html")
    if httpd:
        httpd.serve_forever()
        httpd.server_close()


def main():
    if sys.stdout:  # amb pythonw no hi ha consola
        sys.stdout.reconfigure(encoding="utf-8")
    args = sys.argv[1:]
    if args[:1] == ["configura"]:  # Configura.bat: python mudae.py configura <usuari> [servidor] [idioma]
        try:
            return configure(*(args[1:4] or [""]))
        except ValueError as ex:
            sys.exit(str(ex))
    if args[:1] == ["tauler"]:  # només el servidor (Actualitza.bat el llança en segon pla)
        return serve()
    try:
        warn = None
        if args[:1] == ["accio"]:  # el servidor: python mudae.py accio <nom> < JSON
            if sys.stdin and hasattr(sys.stdin, "reconfigure"):
                sys.stdin.reconfigure(encoding="utf-8")
            warn = do_action(args[1], json.loads(sys.stdin.read() or "{}"))
        if args[:1] == ["rebut"]:  # python mudae.py rebut "Nom 1" "Nom 2"
            for n in args[1:]:
                mark_received(n)
        if args[:1] == ["donat"]:  # python mudae.py donat "@persona" "Nom 1" "Nom 2"
            mark_given(args[2:], args[1])
        if args[:1] == ["classifica"]:  # python mudae.py classifica "Personatge" "Sèrie"
            classify(args[1], args[2])
        run()
        if warn:
            print("AVIS: " + warn)  # el servidor el passa al tauler
    except (RuntimeError, ValueError, KeyError) as ex:
        sys.exit(str(ex))
    if args[:1] == ["serve"]:
        serve()


if __name__ == "__main__":
    main()
