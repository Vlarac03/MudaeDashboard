"""Proves del que llegeix i desa mudae.py. Executa: python -m unittest discover tests"""
import json
import os
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import mudae  # noqa: E402


class Base(unittest.TestCase):
    """Cada prova té la seva carpeta dades/ buida, i l'usuari és «jo»."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.old = (mudae.DADES, mudae.ME, mudae.LANG, mudae.PREV, mudae.XLSX)
        mudae.DADES, mudae.ME, mudae.LANG = self.tmp, "jo", "ca"
        mudae.PREV, mudae.XLSX = self.tmp / "anterior.json", self.tmp / "no-hi-es.xlsx"  # mai les dades de debò  # els missatges d'algunes proves surten en català
        (self.tmp / "series").mkdir()
        (self.tmp / "series-sobrants.json").write_text("{}", encoding="utf-8")

    def tearDown(self):
        mudae.DADES, mudae.ME, mudae.LANG, mudae.PREV, mudae.XLSX = self.old
        shutil.rmtree(self.tmp, onexc=lambda f, p, _: (os.chmod(p, 0o700), f(p)))

    def write(self, rel, text):
        (self.tmp / rel).write_text(text, encoding="utf-8")


class Llegir(Base):
    def test_ignora_capcaleres_i_numeracio(self):
        self.write("harem.txt", "1. MudaeAPP — 18:02\nHarem de jo\n2. Remus Lupin\nPage 1 / 21\n$mms\nHedwig ⭐\nGinger Torte | RANDOM\n")
        self.assertEqual(mudae.lines(self.tmp / "harem.txt"), [("Remus Lupin", False), ("Hedwig", True), ("Ginger Torte", False)])

    def test_wishlist_amb_marques(self):
        self.write("wishlist.txt", "ggezw's Wishlist - 15/15 $wl, 1/1 $sw\nAlbedo ✅ ⭐ +100%\nNero ✅ +200%\nRukia Kuchiki ✅\n"
                                   "Yoruichi Shihōin ✅ +30%\nRemus Lupin\n")
        self.assertEqual(mudae.lines(self.tmp / "wishlist.txt"), [("Albedo", True), ("Nero", False), ("Rukia Kuchiki", False),
                                                                  ("Yoruichi Shihōin", False), ("Remus Lupin", False)])

    def test_wishlist_marca_els_teus(self):  # ✅ al $wl: ja és teu, i ho continua sent quan el treus de la wishlist
        self.write("harem.txt", "Kiki\n")
        self.write("series/ABBA.txt", "Björn Ulvaeus\nBenny Andersson\n")
        mudae.save_paste("wishlist", "", "jo's Wishlist - 2/15\nBenny Andersson\nBjörn Ulvaeus ✅\nGoku ✅\n")
        mudae.save_paste("wishlist", "", "jo's Wishlist - 1/15\nBenny Andersson\n")
        self.assertEqual([(r["name"], r["owner"]) for r in mudae.read_series()], [("Björn Ulvaeus", "jo"), ("Benny Andersson", "")])

    def test_harem_del_mmk(self):  # el $mmk=s porta tot el harem: posa al dia els noms i la data; una pàgina sola no toca res
        self.write("harem.txt", "\n".join(f"P{i}" for i in range(30)) + "\n")
        self.write("series/S.txt", "P0 💞 => jo\nP1 💞 => jo\n")
        self.assertIn("no s'ha tocat", mudae.harem_names(["P0", "P1"]))
        self.assertEqual(len(mudae.lines(self.tmp / "harem.txt")), 30)
        self.assertIsNone(mudae.harem_names([f"P{i}" for i in range(1, 31)]))
        self.assertIn("P30", [n for n, _ in mudae.lines(self.tmp / "harem.txt")])
        self.assertIn("P0 💞 => algú", (self.tmp / "series/S.txt").read_text(encoding="utf-8"))
        self.assertEqual(mudae.read_meta()["harem"], mudae.dt.date.today().isoformat())

    def test_fitxer_que_no_existeix(self):
        self.assertEqual(mudae.lines(self.tmp / "no.txt"), [])

    def test_propietaris(self):
        self.write("series/HP.txt", "Aragog 💞 => jo\nDobby\nSan  💞\nAragog 💞 => jo\n")
        got = [(r["name"], r["owner"]) for r in mudae.read_series()]
        self.assertEqual(got, [("Aragog", "jo"), ("Dobby", ""), ("San", "algú")])  # sense duplicats


class Majuscules(Base):
    def test_nom_amb_majuscula(self):
        mudae.ME = "Jo"  # a Configura.bat amb majúscula; Mudae escriu «jo»
        self.write("harem.txt", "Aragog\n")
        self.write("series/HP.txt", "Aragog => jo\nDobby => pep\n")
        self.assertEqual([r["owner"] for r in mudae.read_series()], ["Jo", "pep"])
        self.assertEqual(mudae.state(mudae.read_series()[0]["owner"]), "Meu")
        mudae.mark_given(["Aragog"], "@anna")
        self.assertEqual((self.tmp / "series/HP.txt").read_text(encoding="utf-8"), "Aragog 💞 => anna\nDobby => pep\n")


class Desar(Base):
    def test_privat_conserva_propietaris(self):
        self.write("harem.txt", "Kiki\n")
        old = "Aragog 💞 => jo\nDudley 💞 => pep\nDobby\nNorris 💞 => anna\n"
        new = "1. Aragog  💞\nDudley 💞\nDobby 💞\nNorris\nKiki 💞\n"
        self.assertEqual(mudae.merge_owners(new, old).splitlines(),
                         ["Aragog 💞 => jo", "Dudley 💞 => pep", "Dobby 💞 => algú", "Norris", "Kiki 💞 => jo"])

    def test_imaso_sense_capcalera(self):
        paste = ("1. Harry Potter 2/4\n\nHP\nHarry Potter and the Philosopher's Stone\n"
                 "4 más - Escriba $ima? para mostrar todos los alias.\n \n\n"
                 "Aberforth Dumbledore\nAragog => jo\n2. Dudley Dursley => pep\nWinky (HP)\n")
        mudae.save_paste("serie", "Harry Potter", paste)
        got = [(r["name"], r["owner"]) for r in mudae.read_series()]
        self.assertEqual(got, [("Aberforth Dumbledore", ""), ("Aragog", "jo"), ("Dudley Dursley", "pep"), ("Winky (HP)", "")])

    def test_imaso_sense_alies_no_perd_personatges(self):
        mudae.save_paste("serie", "ABBA", "1. ABBA 1/4\n\nAgnetha\nAnni-Frid => jo\nBenny\nBjörn\n")
        self.assertEqual([r["name"] for r in mudae.read_series()], ["Agnetha", "Anni-Frid", "Benny", "Björn"])

    def test_imaso_alies_sense_separador(self):  # àlies en altres idiomes i només una línia buida: el títol diu quants n'hi ha
        mudae.save_paste("serie", "Meme", "🤔   1/3\n\nMeme\nthinking\n🤨\n\nBingus\nDoge  💞 => pep\nWojak\n")
        self.assertEqual([r["name"] for r in mudae.read_series()], ["Bingus", "Doge", "Wojak"])

    def test_imaso_incomplet_no_es_desa(self):
        with self.assertRaises(ValueError):
            mudae.save_paste("serie", "Meme", "🤔   1/5\n\nBingus\nDoge  💞 => pep\nWojak\n")
        self.assertFalse(mudae.series_path("Meme").exists())

    def test_text_sense_noms_no_toca_res(self):
        self.write("harem.txt", "Kiki\n")
        with self.assertRaises(ValueError):
            mudae.save_paste("harem", "", "MudaeAPP — 18:02\nPage 1 / 2\n")
        self.assertEqual((self.tmp / "harem.txt").read_text(encoding="utf-8"), "Kiki\n")

    def test_desa_i_apunta_la_data(self):
        mudae.save_paste("wishlist", "", "jo's Wishlist - 2/15\nSnape ⭐\nDobby\n")
        self.assertEqual([n for n, _ in mudae.lines(self.tmp / "wishlist.txt")], ["Snape", "Dobby"])
        self.assertIn("wishlist", json.loads((self.tmp / "actualitzat.json").read_text(encoding="utf-8")))

    def test_nom_de_serie_perillos(self):
        with self.assertRaises(ValueError):
            mudae.save_paste("serie", "../fora", "Dobby\n")

    def test_nom_de_serie_amb_dos_punts(self):
        mudae.save_paste("serie", "Re:Zero / Hyouketsu?", "Emilia\n")
        self.assertEqual([(r["serie"], r["name"]) for r in mudae.read_series()], [("Re:Zero / Hyouketsu?", "Emilia")])
        self.assertEqual([f.parent for f in (self.tmp / "series").glob("*.txt")], [self.tmp / "series"])  # el / no fa carpetes

    def test_series_del_harem(self):
        self.write("harem.txt", "Agnetha\nOboro Shirakumo\nAloe\n")
        self.write("series-sobrants.json", '{"Vella": ["Aloe"]}')
        paste = ("1. Agnetha - ABBA\nOboro Shirakumo - Vigilante - Boku no Hero Academia: Illegals\n"
                 "2. Endeavor - Boku no Hero Academia\nlinia sense guionet\n")
        mudae.save_paste("harem", "", paste)
        got = json.loads((self.tmp / "series-sobrants.json").read_text(encoding="utf-8"))
        self.assertEqual(got, {"ABBA": ["Agnetha"], "Boku no Hero Academia": ["Endeavor"], "Vella": ["Aloe"],
                               "Vigilante - Boku no Hero Academia: Illegals": ["Oboro Shirakumo"]})
        self.assertEqual([n for n, _ in mudae.lines(self.tmp / "harem.txt")], ["Agnetha", "Oboro Shirakumo", "Endeavor"])
        self.assertIn("harem", json.loads((self.tmp / "actualitzat.json").read_text(encoding="utf-8")))
        with self.assertRaises(ValueError):
            mudae.save_paste("harem", "", "res de Mudae aquí\n")

    def test_classifica(self):
        self.write("harem.txt", "Aloe\n")
        mudae.classify("Aloe", "Ishuzoku Reviewers")
        mudae.classify("Aloe", "Una altra")
        self.assertEqual(json.loads((self.tmp / "series-sobrants.json").read_text(encoding="utf-8")), {"Una altra": ["Aloe"]})
        with self.assertRaises(ValueError):
            mudae.classify("Goku", "Dragon Ball")

    def test_rebut_i_donat(self):
        self.write("harem.txt", "Hedwig\n")
        self.write("series/HP.txt", "Hedwig 💞 => jo\nDobby 💞 => pep\n")
        mudae.mark_received("Dobby")
        mudae.mark_given(["Hedwig"], "@anna")
        self.assertEqual((self.tmp / "series/HP.txt").read_text(encoding="utf-8"), "Hedwig 💞 => anna\nDobby 💞 => jo\n")
        self.assertEqual([n for n, _ in mudae.lines(self.tmp / "harem.txt")], ["Dobby"])

    def test_rebut_amb_cor_sense_propietari(self):  # «San 💞» (no sabem de qui): «Ja són meus» també el troba
        self.write("harem.txt", "")
        self.write("series/HP.txt", "San  💞\n")
        mudae.mark_received("San")
        self.assertEqual((self.tmp / "series/HP.txt").read_text(encoding="utf-8"), "San 💞 => jo\n")

    def test_desar_no_deixa_res_a_mitges(self):  # es desa en un provisional i es canvia d'una vegada: no en queda cap
        mudae.save_json(self.tmp / "genere.json", {"Pingu": {"Pingu": "h"}})
        mudae.save_json(self.tmp / "genere.json", {"Pingu": {"Pinga": "w"}})
        self.assertEqual(mudae.read_gender(), {"Pingu": {"Pinga": "w"}})
        self.assertEqual(list(self.tmp.glob("*.nou")), [])

    def test_classifica_sense_fitxer_de_sobrants(self):
        (self.tmp / "series-sobrants.json").unlink()
        self.write("harem.txt", "Aloe\n")
        mudae.classify("Aloe", "Una altra")
        self.assertEqual(json.loads((self.tmp / "series-sobrants.json").read_text(encoding="utf-8")), {"Una altra": ["Aloe"]})

    def test_totes_les_series(self):  # $imaa+os Castle $ Pingu $ Eevees: el propietari va abans de la sèrie
        self.write("series/Castle.txt", "Kate Beckett\nKevin Ryan\n")
        self.write("series/Pingu.txt", "Pingu\nPinga\nRobby the Seal\n")
        self.write("series/Eevees.txt", "Vaporeon\n")
        self.write("especials.json", '["Eevees"]')
        paste = ("-----\nCastle + Pingu + Pokémon   3/7\n(bundle)\n\n:western_anim: :IRL:\n\n"
                 "Kate Beckett  💞 => jo - Castle\nKevin Ryan - Castle\nRichard Castle - Castle\n"
                 "Pinga  💞 => pep - Pingu\nPingu - Pingu\nVaporeon  💞 => anna - Pokémon\nJolteon - Pokémon\n")
        warn = mudae.save_paste("totes", "", paste)
        got = {(r["serie"], r["name"]): r["owner"] for r in mudae.read_series()}
        self.assertEqual(got[("Castle", "Kate Beckett")], "jo")
        self.assertEqual(got[("Castle", "Richard Castle")], "")
        self.assertEqual(got[("Eevees", "Vaporeon")], "anna")
        self.assertNotIn(("Eevees", "Jolteon"), got)  # de les especials, només els seus
        self.assertEqual(got[("Pingu", "Pinga")], "")  # Pingu: n'hi havia 3 i n'han sortit 2, no es toca
        self.assertIn("Pingu (2 de 3)", warn)

    def test_serie_sense_personatges_propis(self):  # tots porten «- Phineas and Ferb», que no és al títol: sense avís
        self.write("series/Phineas and Ferb.txt", "Candace\nPhineas\nFerb\n")
        paste = "Phineas and Ferb the Movie: Candace Against the Universe   1/2\n\nCandace  💞 => jo - Phineas and Ferb\nPhineas - Phineas and Ferb\n"
        self.assertEqual(mudae.save_paste("totes", "", paste, ["Phineas and Ferb the Movie: Candace Against the Universe"]),
                         "Phineas and Ferb the Movie: Candace Against the Universe no té personatges propis a Mudae: tots són de Phineas and Ferb. No l'he creada.")
        self.assertEqual((self.tmp / "series/Phineas and Ferb.txt").read_text(encoding="utf-8"), "Candace\nPhineas\nFerb\n")

    def test_totes_les_series_amb_el_harem_barrejat(self):  # el $mma+s dins la resposta no ha de duplicar els propis
        self.write("series/ABBA.txt", "Agnetha\nAgnetha 💞 => jo\nBenny\n")  # fitxer ja duplicat d'abans: compta 2, no 3
        self.assertEqual([(r["name"], r["owner"]) for r in mudae.read_series()], [("Agnetha", "jo"), ("Benny", "")])
        paste = "ABBA 1/2\n\nAgnetha - ABBA\nAgnetha  💞 => jo - ABBA\nBenny - ABBA\n"
        self.assertEqual(mudae.save_paste("totes", "", paste), "")
        self.assertEqual((self.tmp / "series/ABBA.txt").read_text(encoding="utf-8"), "Agnetha  💞 => jo\nBenny\n")

    def test_especials_a_totes_les_series(self):  # les col·leccions especials s'actualitzen per fonts sense crear sèries noves
        self.write("especials.json", '["Ghibli", "Eevee"]')
        self.write("series/Ghibli.txt", "Ponyo\nCalcifer 💞 => algú\n")
        self.write("series/Eevee.txt", "Eevee\n")  # tota teva: no hi va (Pokédex en té 1.025)
        self.write("series/ABBA.txt", "Benny\n")
        self.write("harem.txt", "Ponyo\nEevee\n")
        self.write("series-sobrants.json", '{"Ponyo": ["Ponyo"], "Pokédex": ["Eevee"]}')
        self.assertEqual(mudae.special_sources(), {"Ghibli": {"Ponyo": 0}})
        mudae.save_paste("serie", "Ghibli", "Howl's Moving Castle 1/2\n\nCalcifer 💞 => pep\nHowl\n")  # se n'aprèn la sèrie
        self.assertEqual(mudae.special_sources(), {"Ghibli": {"Ponyo": 0, "Howl's Moving Castle": 2}})
        paste = ("ABBA + Ponyo + Howl's Moving Castle 4/5\n\nBenny => pep - ABBA\nPonyo 💞 => jo - Ponyo\nFujimoto - Ponyo\n"
                 "Calcifer 💞 => pep - Howl's Moving Castle\nHowl - Howl's Moving Castle\n")
        self.assertEqual(mudae.save_paste("totes", "", paste, ["Pingu"]), "")  # ni «no sé de quina sèrie», ni sèries noves
        self.assertEqual(sorted(p.stem for p in (self.tmp / "series").glob("*.txt")), ["ABBA", "Eevee", "Ghibli"])
        self.assertIn("Calcifer 💞 => pep", (self.tmp / "series/Ghibli.txt").read_text(encoding="utf-8"))
        self.assertEqual(mudae.special_sources()["Ghibli"]["Ponyo"], 2)  # la mida, per fer els grups

    def test_totes_les_series_de_zero(self):  # mostra de $imaa+os sense sèries desades prèviament
        paste = ("-----\nThe Big Bang Theory + ABBA 3/6\n(bundle)\n\nAgnetha Fältskog => jo - ABBA\nBenny Andersson - ABBA\n"
                 "2. Sheldon Cooper - The Big Bang Theory\n\nPers. sin serie principal en este paquete:\n\n"
                 "Gellert Grindelwald - Fantastic Beasts\nMeemaw => pep - Young Sheldon\n")
        warn = mudae.save_paste("totes", "", paste, ["abba", "The Big Bang Theory", "Pingu"])  # sense cap sèrie desada abans
        got = {(r["serie"], r["name"]): r["owner"] for r in mudae.read_series()}
        self.assertEqual(got[("ABBA", "Agnetha Fältskog")], "jo")  # amb el nom de Mudae, no «abba»
        self.assertIn(("The Big Bang Theory", "Sheldon Cooper"), got)
        self.assertIn("Gellert Grindelwald, Meemaw", warn)  # no sabem de quina sèrie són
        self.assertNotIn("Pingu", warn)  # amb l'ordre per grups, no surt a cada resposta
        # la segona vegada, el Meemaw ja és a la teva sèrie (l'has posat amb el $imaso) i hi compta
        self.write("series/The Big Bang Theory.txt", "Sheldon Cooper\nMeemaw\n")
        mudae.save_paste("totes", "", paste)
        got = {(r["serie"], r["name"]): r["owner"] for r in mudae.read_series()}
        self.assertEqual(got[("The Big Bang Theory", "Meemaw")], "pep")

    def test_totes_les_series_amb_un_altre_nom(self):  # nom local diferent del de Mudae («Código Lyoko» vs «Code Lyoko»)
        paste = ("-----\nCode Lyoko + Detective Conan 3/9\n(bundle)\n\nAelita => pep - Code Lyoko\nAnthéa Hopper - Code Lyoko\n"
                 "Conan Edogawa - Detective Conan\n\nPers. sin serie principal en este paquete:\n\nKaito Kuroba - Magic Kaito\n")
        warn = mudae.save_paste("totes", "", paste, ["Código Lyoko", "Detective Conan"])
        got = {(r["serie"], r["name"]): r["owner"] for r in mudae.read_series()}
        self.assertEqual(got[("Code Lyoko", "Aelita")], "pep")
        self.assertIn(("Code Lyoko", "Anthéa Hopper"), got)
        self.assertIn(("Detective Conan", "Conan Edogawa"), got)
        self.assertNotIn("Magic Kaito", {s for s, _ in got})  # el de sota de «sin serie principal» no crea cap sèrie
        self.assertIn("Code Lyoko", warn)
        self.assertIn("Kaito Kuroba", warn)

    def test_totes_les_series_diversos_grups_junts(self):  # diversos grups enganxats de cop amb «Pers. sin serie principal» entremig
        self.write("series/Castle.txt", "Kate Beckett\nRichard Castle\n")
        self.write("series/Pingu.txt", "Pingu\n")
        self.write("series/ABBA.txt", "Agnetha\n")
        self.write("series/Ranma 1／2.txt", "Ranma Saotome\n")
        paste = (
            "Castle + Pingu 2/3\n\n"
            "Kate Beckett  💞 => jo - Castle\n"
            "Pingu - Pingu\n\n"
            "Pers. sin serie principal en este paquete:\n\n"
            "Richard Castle - SpinOff\n\n"
            "ABBA + Ranma 1/2 1/2\n\n"
            "Agnetha  💞 => pep - ABBA\n"
            "Ranma Saotome - Ranma 1/2\n"
        )
        warn = mudae.save_paste("totes", "", paste)
        self.assertEqual(warn, "")
        got = {(r["serie"], r["name"]): r["owner"] for r in mudae.read_series()}
        self.assertEqual(got[("Castle", "Kate Beckett")], "jo")
        self.assertEqual(got[("Castle", "Richard Castle")], "")
        self.assertEqual(got[("ABBA", "Agnetha")], "pep")
        self.assertEqual(got[("Ranma 1/2", "Ranma Saotome")], "")
        meta_series = json.loads((self.tmp / "actualitzat.json").read_text(encoding="utf-8")).get("series", {})
        for s in ("Castle", "Pingu", "ABBA", "Ranma 1/2"):
            self.assertIn(s, meta_series)

    def test_totes_les_series_personatges_compartits_al_mateix_grup(self):
        self.write("series/How To Train Your Dragon.txt", "Hiccup\nAstrid\n")
        self.write("series/How to Train Your Dragon 2.txt", "Hiccup\nAstrid\nValka\n")
        paste = (
            "How To Train Your Dragon + How to Train Your Dragon 2 2/3\n\n"
            "Hiccup  💞 => jo - How To Train Your Dragon\n"
            "Astrid - How To Train Your Dragon\n"
            "Valka  💞 => pep - How to Train Your Dragon 2\n"
        )
        warn = mudae.save_paste("totes", "", paste)
        self.assertEqual(warn, "")
        got = {(r["serie"], r["name"]): r["owner"] for r in mudae.read_series()}
        self.assertEqual(got[("How To Train Your Dragon", "Hiccup")], "jo")
        self.assertEqual(got[("How to Train Your Dragon 2", "Hiccup")], "jo")
        self.assertEqual(got[("How to Train Your Dragon 2", "Valka")], "pep")
        meta_series = json.loads((self.tmp / "actualitzat.json").read_text(encoding="utf-8")).get("series", {})
        self.assertIn("How To Train Your Dragon", meta_series)
        self.assertIn("How to Train Your Dragon 2", meta_series)

    def test_log_event_escriu_i_rota(self):
        from unittest.mock import patch
        mudae.log_event("prova", ok=True, info="hola\nmón")
        log_path = self.tmp / "mudae.log"
        self.assertTrue(log_path.is_file())
        txt = log_path.read_text(encoding="utf-8")
        self.assertIn("[INFO] prova ok=True info=hola món", txt)
        with patch.object(mudae, "LOG_MAX_BYTES", 80):
            for i in range(10):
                mudae.log_event("iter", n=i, extra="x" * 20)
        self.assertLessEqual(log_path.stat().st_size, 150)

    def test_sin_serie_principal_compta_per_a_la_serie_del_grup(self):  # Hiccup surt a la 2 amb la sèrie de la 1, d'un altre grup
        self.write("series/How To Train Your Dragon.txt", "Hiccup\nAstrid\nStoick\n")
        self.write("series/How To Train Your Dragon 2.txt", "Hiccup\nValka\n")
        paste = ("How To Train Your Dragon 2 1/2\n\nValka 💞 => jo - How To Train Your Dragon 2\n\n"
                 "Pers. sin serie principal en este paquete:\n\nHiccup - How To Train Your Dragon\n")
        self.assertEqual(mudae.save_paste("totes", "", paste), "")  # cap «No he tocat How To Train Your Dragon (1 de 3)»
        got = {(r["serie"], r["name"]): r["owner"] for r in mudae.read_series()}
        self.assertEqual(got[("How To Train Your Dragon 2", "Valka")], "jo")
        self.assertEqual(got[("How To Train Your Dragon", "Astrid")], "")

    def test_mateix_nom_en_una_altra_serie(self):  # el teu Link és de Zelda: el Link d'una col·lecció teva que és d'un altre no és teu
        self.write("series/A.txt", "Link 💞 => pep\n")
        self.write("series/HP.txt", "Hedwig 💞 => pep\n")
        mudae.save_paste("harem", "", "Link - The Legend of Zelda\nHedwig - HP\n")
        got = {(r["serie"], r["name"]): r["owner"] for r in mudae.read_series()}
        self.assertEqual(got[("A", "Link")], "pep")
        self.assertEqual(got[("HP", "Hedwig")], "jo")  # el de la mateixa sèrie, sí (l'has aconseguit de pep)

    def test_pagina_no_es_un_personatge(self):  # una llista paginada en castellà o català
        self.write("wishlist.txt", "Hedwig\nPágina 1/2\nPàgina 2 / 2\nPage 1/2\n")
        self.assertEqual([n for n, _ in mudae.lines(self.tmp / "wishlist.txt")], ["Hedwig"])

    def test_una_serie_amb_imaa(self):  # a «Una sèrie» també s'accepta el format $imaa+os <sèrie>
        paste = ("Castle   2/4\n\nKate Beckett  💞 => vlarac - Castle\nKevin Ryan - Castle\nRichard Castle => pep - Castle\n\n"
                 "Pers. sin serie principal en este paquete:\n\nMartha Rodgers - Castle (2009)\n")
        mudae.save_paste("serie", "Castle", paste)
        self.assertEqual([(r["name"], r["owner"]) for r in mudae.read_series()],
                         [("Kate Beckett", "vlarac"), ("Kevin Ryan", ""), ("Richard Castle", "pep")])
        with self.assertRaises(ValueError):  # en falten: no es desa
            mudae.save_paste("serie", "Castle", "Castle 1/9\nKevin Ryan - Castle\n")
        self.assertEqual(mudae.from_imaa("Harry Potter 49/94\nHedwig 💞 => pep\n"), "Harry Potter 49/94\nHedwig 💞 => pep\n")  # el $imaso, tal qual

    def test_harem_treu_els_que_ja_no_tens(self):
        self.write("harem.txt", "Hedwig\nDobby\n")
        self.write("series/HP.txt", "Hedwig 💞 => jo\nDobby 💞 => jo\nWinky 💞 => pep\n")
        mudae.save_paste("harem", "", "Hedwig - HP\n")
        self.assertEqual([(r["name"], r["owner"]) for r in mudae.read_series()], [("Hedwig", "jo"), ("Dobby", "algú"), ("Winky", "pep")])

    def test_harem_nou_mana_sobre_la_serie(self):  # reclamar un personatge de la wishlist i enganxar només el harem
        self.write("series/HP.txt", "Hedwig\nDobby 💞 => pep\n")
        self.write("wishlist.txt", "Hedwig\n")
        mudae.save_paste("harem", "", "Hedwig - HP\n")
        self.assertEqual([(r["name"], r["owner"]) for r in mudae.read_series()], [("Hedwig", "jo"), ("Dobby", "pep")])
        self.assertEqual(mudae.build_data()["wishlist"][0]["state"], "Meu")
        # després, un $imaso diu que l'has donat: mana la sèrie, que és més nova
        self.write("series/HP.txt", "Hedwig 💞 => anna\n")
        later = (self.tmp / "harem.txt").stat().st_mtime + 5
        os.utime(self.tmp / "series/HP.txt", (later, later))
        self.assertEqual([(r["name"], r["owner"]) for r in mudae.read_series()], [("Hedwig", "anna")])

    def test_esborrar_colleccio(self):
        self.write("series/Eevees.txt", "Vaporeon\n")
        self.write("especials.json", '["Eevees"]')
        mudae.delete_series("Eevees")
        self.assertEqual((mudae.read_series(), mudae.specials()), ([], []))
        with self.assertRaises(ValueError):
            mudae.delete_series("../harem")

    def test_alliberar(self):  # algú se n'ha divorciat: queda lliure
        self.write("series/HP.txt", "Hedwig 💞 => anna\n2. Dobby 💞\nWinky\n")
        mudae.mark_free("Hedwig")
        mudae.mark_free("Dobby")
        self.assertEqual([(r["name"], r["owner"]) for r in mudae.read_series()], [("Hedwig", ""), ("Dobby", ""), ("Winky", "")])
        with self.assertRaises(ValueError):
            mudae.mark_free("Goku")


class Especials(Base):
    def test_crear_amb_el_que_ja_sabem(self):
        self.write("harem.txt", "Eevee\n")
        self.write("series/Pokedex.txt", "Vaporeon 💞 => pep\nJolteon\n")
        mudae.save_special("Eevees", "Eevee\nVaporeon $ Jolteon\n")
        self.assertEqual(mudae.specials(), ["Eevees"])
        got = [(r["name"], r["owner"]) for r in mudae.read_series() if r["serie"] == "Eevees"]
        self.assertEqual(got, [("Eevee", "jo"), ("Vaporeon", "pep"), ("Jolteon", "")])

    def test_posar_al_dia_nomes_agafa_els_del_grup(self):
        mudae.save_special("Eevees", "Eevee\nVaporeon\nJolteon\n")
        paste = "1. Pokédex 3/1025\n\nPokémon\n2 más - Escriba $ima? para mostrar todos los alias.\n \n\nBulbasaur => anna\nEevee => pep\nVaporeon => jo\n"
        mudae.save_paste("serie", "Eevees", paste)
        got = [(r["name"], r["owner"]) for r in mudae.read_series()]
        self.assertEqual(got, [("Eevee", "pep"), ("Vaporeon", "jo"), ("Jolteon", "")])  # sense Bulbasaur
        with self.assertRaises(ValueError):
            mudae.save_paste("serie", "Eevees", "Pikachu => anna\n")

    def test_no_trepitja_una_serie(self):
        self.write("series/Pingu.txt", "Pingu\n")
        with self.assertRaises(ValueError):
            mudae.save_special("Pingu", "Pinga\n")
        self.assertEqual(mudae.specials(), [])


class Idiomes(unittest.TestCase):
    def test_tots_els_textos_traduits(self):
        sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "tools"))
        import re
        import textos
        from i18n import STRINGS
        for lang, table in STRINGS.items():
            self.assertEqual(sorted(k for k in textos.keys() if k not in table), [], f"falten textos en {lang}")
            for k, v in table.items():  # les variables {n}, {name}… han de ser les mateixes
                self.assertEqual(set(re.findall(r"\{\w+\}", k)), set(re.findall(r"\{\w+\}", v)), f"{lang}: {k}")

    def test_excel_en_qualsevol_idioma(self):
        self.assertEqual(mudae.canon("High"), "Alta")
        self.assertEqual(mudae.canon("Pendiente"), "Pendent")
        self.assertEqual(mudae.canon("Alta"), "Alta")


class Seguretat(unittest.TestCase):
    def test_servidor_nomes_serveix_el_tauler_i_a_127(self):
        import threading
        import urllib.error
        import urllib.request
        import webbrowser
        webbrowser.open = lambda *a, **k: None
        import socket
        with socket.socket() as probe:  # un port lliure cada vegada: el del cop anterior queda en TIME_WAIT i el servidor no el reutilitza
            probe.bind(("127.0.0.1", 0))
            port = probe.getsockname()[1]
        threading.Thread(target=mudae.serve, kwargs={"port": port}, daemon=True).start()
        base = f"http://127.0.0.1:{port}"
        for _ in range(50):
            try:
                urllib.request.urlopen(base + "/ping", timeout=1)
                break
            except OSError:
                import time
                time.sleep(0.1)

        def status(path, host=None):
            req = urllib.request.Request(base + path, headers={"Host": host} if host else {})
            try:
                return urllib.request.urlopen(req, timeout=3).status
            except urllib.error.HTTPError as err:
                return err.code
        self.assertEqual(status("/ping"), 200)
        self.assertEqual(status("/dades/config.json"), 404)       # les dades no es serveixen
        self.assertEqual(status("/mudae.py"), 404)
        self.assertEqual(status("/"), 404)                        # sense llistat de la carpeta
        self.assertEqual(status("/ping", host=f"evil.example:{port}"), 403)  # DNS rebinding

        def cors(method, origin):
            req = urllib.request.Request(base + "/ping", method=method, headers={"Origin": origin})
            try:
                with urllib.request.urlopen(req, timeout=3) as r:
                    return r.status, r.headers.get("Access-Control-Allow-Origin")
            except urllib.error.HTTPError as err:
                return err.code, err.headers.get("Access-Control-Allow-Origin")
        self.assertEqual(cors("GET", "null"), (200, "null"))
        self.assertEqual(cors("GET", base), (200, base))
        self.assertEqual(cors("GET", "https://evil.example"), (200, None))
        self.assertEqual(cors("OPTIONS", "https://evil.example"), (403, None))
        self.assertEqual(cors("OPTIONS", "null"), (204, "null"))
        head = urllib.request.Request(base + "/mudae.py", method="HEAD")  # HEAD no es salta les restriccions del GET
        with self.assertRaises(urllib.error.HTTPError) as cm:
            urllib.request.urlopen(head, timeout=3)
        self.assertEqual(cm.exception.code, 405)
        import http.client

        def post(length):  # POST amb un Content-Length que no és de fiar (o cap)
            c = http.client.HTTPConnection("127.0.0.1", port, timeout=3)
            c.putrequest("POST", "/refa")
            c.putheader("Content-Type", "application/json")
            if length is not None:
                c.putheader("Content-Length", length)
            c.endheaders()
            code = c.getresponse().status
            c.close()
            return code
        self.assertEqual(post(None), 400)
        self.assertEqual(post("-5"), 400)
        self.assertEqual(post("abc"), 400)
        self.assertEqual(post(str(mudae.MAX_POST + 1)), 413)
        bad = urllib.request.Request(base + "/esborra", data=b'{"name": "\xff"}', headers={"Content-Type": "application/json"})
        with self.assertRaises(urllib.error.HTTPError) as cm:  # text mal codificat: un error, no la connexió tallada
            urllib.request.urlopen(bad, timeout=3)
        self.assertEqual(cm.exception.code, 400)
        quit_req = urllib.request.Request(base + "/quit", data=b"{}", headers={"Content-Type": "application/json"})
        urllib.request.urlopen(quit_req, timeout=3)

    def test_actualitzar_no_surt_de_la_carpeta_ni_toca_dades(self):
        import io
        import zipfile
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            for n in ("mudae-dashboard-main/", "mudae-dashboard-main/mudae.py", "mudae-dashboard-main/lib/x.py", "mudae-dashboard-main/web/x.js",
                      "mudae-dashboard-main/dades/config.json", "mudae-dashboard-main/Dades/config.json",
                      "mudae-dashboard-main/DADES./config.json", "mudae-dashboard-main/../fora.py", "mudae-dashboard-main/C:/x.py"):
                z.writestr(n, "")
            z.writestr("mudae-dashboard-main/Actualitza.bat", "@echo off\necho hola\n")
        files = mudae.zip_files(zipfile.ZipFile(buf))
        self.assertEqual(sorted(files), ["Actualitza.bat", "lib/x.py", "mudae.py", "web/x.js"])
        self.assertEqual(files["Actualitza.bat"], b"@echo off\r\necho hola\r\n")  # cmd vol CRLF

    def test_actualitzar_nomes_amb_l_empremta_bona(self):
        import hashlib
        import io
        import zipfile
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr("Mudae/mudae.py", "x")
        data = buf.getvalue()
        self.assertEqual(sorted(mudae.release_files(data, "sha256:" + hashlib.sha256(data).hexdigest())), ["mudae.py"])
        for dolent in ("", "sha256:" + "0" * 64, "sha256:" + hashlib.sha256(data + b"!").hexdigest()):
            with self.assertRaises(ValueError):
                mudae.release_files(data, dolent)


class GitPull(Base):
    """El botó «Actualitzar el tauler» a una còpia de git: no es bloqueja per salts de línia, i diu quin fitxer és teu si és un canvi de debò."""

    def setUp(self):
        super().setUp()
        import subprocess
        if not shutil.which("git"):
            self.skipTest("sense git")
        self.sh = lambda cwd, *a: subprocess.run(["git", "-C", str(cwd), "-c", "user.email=a@b.c", "-c", "user.name=t", "-c", "core.autocrlf=false", *a],
                                                 capture_output=True, text=True, check=True)
        self.origin, self.clone = self.tmp / "origin", self.tmp / "clone"
        self.origin.mkdir()
        self.sh(self.origin, "init", "-q", "-b", "main")
        (self.origin / "a.txt").write_bytes(b"u\ndos\n")
        (self.origin / "b.txt").write_bytes(b"b\n")
        self.sh(self.origin, "add", "."); self.sh(self.origin, "commit", "-qm", "1")
        self.sh(self.tmp, "clone", "-q", str(self.origin), str(self.clone))
        self.sh(self.clone, "config", "core.autocrlf", "false")

    def nou(self):  # algú puja un canvi a a.txt i b.txt
        (self.origin / "a.txt").write_bytes(b"u\ndos\ntres\n")
        (self.origin / "b.txt").write_bytes(b"b2\n")
        self.sh(self.origin, "commit", "-qam", "2")

    def test_net_baixa_el_codi_nou(self):
        self.nou()
        self.assertTrue(mudae.git_pull(self.clone))
        self.assertEqual((self.clone / "a.txt").read_bytes(), b"u\ndos\ntres\n")
        self.assertFalse(mudae.git_pull(self.clone))  # ja al dia

    def test_nomes_salts_de_linia_no_bloqueja(self):
        self.nou()
        (self.clone / "a.txt").write_bytes(b"u\r\ndos\r\n")  # el mateix text amb CRLF, i git ho veu com a modificat
        self.assertTrue(mudae.git_pull(self.clone))
        self.assertEqual((self.clone / "a.txt").read_bytes(), b"u\ndos\ntres\n")

    def test_un_canvi_teu_de_debo_diu_quin_fitxer(self):
        self.nou()
        (self.clone / "a.txt").write_bytes(b"u\nMEU\n")
        with self.assertRaises(ValueError) as r:
            mudae.git_pull(self.clone)
        self.assertIn("a.txt", str(r.exception))
        self.assertEqual((self.clone / "a.txt").read_bytes(), b"u\nMEU\n")  # no s'ha tocat res del que és teu


class Anterior(Base):
    """dades/anterior.json: com estava tot l'última vegada (abans ho guardava l'Excel)."""

    def test_avisa_dels_canvis_i_conserva_la_prioritat(self):
        self.write("series/ABBA.txt", "Agnetha\nBenny\n")
        d = mudae.build_data()
        self.assertEqual(d["changes"], [])  # la primera vegada no hi ha res a comparar
        d["rows"][0]["prio"] = "Alta"
        mudae.save_prev(d)
        self.write("series/ABBA.txt", "Agnetha 💞 => pep\nBenny\nBjörn\n")
        d = mudae.build_data()
        self.assertEqual([(k, r["name"], prev) for k, r, prev in d["changes"]], [("canvi", "Agnetha", ""), ("nou", "Björn", "")])
        self.assertEqual(d["rows"][0]["prio"], "Alta")

    def test_un_anterior_malmes_no_peta(self):
        self.write("anterior.json", "{trencat")
        self.write("series/ABBA.txt", "Agnetha\n")
        self.assertEqual(mudae.build_data()["changes"], [])


class Genere(Base):
    """$imaa+osh= / $imaa+osw= / $imaa+oswh: extracció del gènere de cada personatge."""

    def setUp(self):
        super().setUp()
        self.write("series/Harry Potter.txt", "Harry Potter 💞 => jo\nRon Weasley 💞 => jo\nDobby\nHermione Granger 💞 => jo\nLuna Lovegood\nNagini 💞 => pep\nThestral\nThe Sorting Hat 💞 => jo\n")
        self.write("series/Howl's Moving Castle.txt", "Howl\nSophie Hatter\nCalcifer 💞 => jo\n")

    def test_diverses_series(self):
        men = ("-----\nHarry Potter + Howl's Moving Castle 4/6\n(bundle)\n\n:western_anim: \n\n"
               "Dobby - Harry Potter\nHarry Potter 💞 => jo - Harry Potter\nRon Weasley 💞 => jo - Harry Potter\nCalcifer 💞 => jo - Howl's Moving Castle\nHowl - Howl's Moving Castle\n"
               "\nPers. sin serie principal en este paquete:\n\nGellert Grindelwald - Fantastic Beasts\n")
        mudae.save_paste("genere-h", "", "1. " + men)
        mudae.save_paste("genere-w", "", "2. -----\nHarry Potter + Howl's Moving Castle 4/5\n(bundle)\n\nHermione Granger 💞 => jo - Harry Potter\nLuna Lovegood - Harry Potter\nNagini 💞 => pep - Harry Potter\nSophie Hatter - Howl's Moving Castle\n")
        mudae.save_paste("genere-x", "", "-----\nHarry Potter + Howl's Moving Castle 2/2\n(bundle)\n\nThestral - Harry Potter\nThe Sorting Hat 💞 => jo - Harry Potter\n")
        g = mudae.read_gender()
        self.assertEqual(g["Harry Potter"]["Dobby"], "h")
        self.assertEqual(g["Harry Potter"]["Luna Lovegood"], "w")
        self.assertEqual(g["Harry Potter"]["Thestral"], "x")
        self.assertEqual(g["Howl's Moving Castle"]["Sophie Hatter"], "w")
        self.assertNotIn("Fantastic Beasts", g)  # una sèrie que no col·lecciones no es desa
        st = mudae.gender_stats(mudae.read_series())
        self.assertEqual(st["Harry Potter"], {"h": [3, 2, 1], "w": [3, 1, 1], "x": [2, 1, 1], "u": 0})  # [total, teus, lliures]
        self.assertEqual(st["Howl's Moving Castle"], {"h": [2, 1, 1], "w": [1, 0, 1], "x": [0, 0, 0], "u": 0})

    def test_una_serie(self):  # $imah=so Harry Potter: com el $imaso, amb títol i àlies
        mudae.save_paste("genere-w", "Harry Potter", "Harry Potter 3/62\n\nHP\nHarry Potter and the Sorcerer's Stone\n4 más - Escriba $ima? para mostrar todos los alias.\n:western_anim: \n\nHermione Granger 💞 => jo\nNagini 💞 => pep\nLuna Lovegood\n")
        self.assertEqual(mudae.read_gender()["Harry Potter"], {"Hermione Granger": "w", "Nagini": "w", "Luna Lovegood": "w"})  # sense els àlies

    def test_apunta_quins_generes_has_enganxat(self):  # per a «Pendent!» i l'ordre: només les sèries que encara no el tenen
        self.assertEqual(mudae.gender_pending()["h"], ["Harry Potter", "Howl's Moving Castle"])
        mudae.save_paste("genere-h", "Harry Potter", "Harry Potter 3/9\n\nHP\n:western_anim: \n\nDobby\nHarry Potter 💞 => jo\n")
        p = mudae.gender_pending()
        self.assertEqual(p["h"], ["Howl's Moving Castle"])
        self.assertEqual(p["w"], ["Harry Potter", "Howl's Moving Castle"])

    def test_serie_nova_no_torna_a_demanar_les_altres(self):  # una sèrie nova: només es demana aquella
        for c, who in (("h", "Dobby - Harry Potter\nHowl - Howl's Moving Castle"), ("w", "Luna Lovegood - Harry Potter\nSophie Hatter - Howl's Moving Castle"),
                       ("x", "Thestral - Harry Potter")):  # Howl no té cap «tots dos»: era al grup de l'ordre, i compta com a fet
            mudae.save_paste("genere-" + c, "", who + "\n", groups=[["Harry Potter", "Howl's Moving Castle"]])
        self.assertEqual(mudae.gender_pending(), {"h": [], "w": [], "x": []})  # encara que quedin personatges sense gènere
        self.write("series/Castle.txt", "Kate Beckett\nRichard Castle 💞 => jo\n")
        self.assertEqual(mudae.gender_pending(), {"h": ["Castle"], "w": ["Castle"], "x": ["Castle"]})

    def test_series_amb_genere_d_abans(self):  # sense «genere-fet»: si ja en té d'aquell gènere, o cap sense, ja està fet
        self.write("genere.json", json.dumps({"Harry Potter": {"Dobby": "h", "Luna Lovegood": "w"}}))
        p = mudae.gender_pending()
        self.assertNotIn("Harry Potter", p["h"] + p["w"])
        self.assertIn("Harry Potter", p["x"])

    def test_cap_resultat_compta_com_a_fet(self):  # cap «tots dos» a cap de les sèries de l'ordre
        mudae.save_paste("genere-x", "", "-----\nHarry Potter + Howl's Moving Castle   0/0\n(bundle)\n\n\n:western_anim: \n\n(No hay resultados)\n")
        self.assertEqual(mudae.gender_pending()["x"], [])
        self.assertEqual(mudae.gender_pending()["h"], ["Harry Potter", "Howl's Moving Castle"])
        self.assertFalse((self.tmp / "genere.json").exists())

    def test_sense_res_no_es_desa(self):
        with self.assertRaises(ValueError):
            mudae.save_paste("genere-h", "", "Aixo no es de Mudae\n")
        self.assertFalse((self.tmp / "genere.json").exists())

    def test_sense_genere(self):
        st = mudae.gender_stats(mudae.read_series())
        self.assertEqual(st["Harry Potter"]["u"], 8)


class Ordres(unittest.TestCase):
    def test_botons_de_copiar(self):
        self.assertIn('data-copy="$oh"', mudae.cmd_html("$oh (×4)"))
        self.assertIn('data-copy="$wishremove "', mudae.cmd_html("$wishremove <nom>"))
        self.assertIn('data-copy="$build 8"', mudae.cmd_html("$build 8"))
        self.assertNotIn("data-copy", mudae.cmd_html("clic al cor"))


class EstatApp(Base):
    def test_read_save_state_filtra_i_tolera_corrupcio(self):
        mudae.save_state({"mudae-friends": '{"Pep":["Castle"]}', "mudae-tu": "{}", "altre": "x", "mudae-num": 123})
        self.assertEqual(mudae.read_state(), {"mudae-friends": '{"Pep":["Castle"]}', "mudae-tu": "{}"})
        self.write("estat.json", "{trencat")
        self.assertEqual(mudae.read_state(), {})
        self.write("estat.json", "[]")
        self.assertEqual(mudae.read_state(), {})

    def test_post_estat_i_injeccio_dashboard(self):
        import socket
        import threading
        import urllib.request
        old_dash, old_hist, old_cfg = mudae.DASH, mudae.HIST, mudae.CONFIG_FILE
        mudae.DASH = self.tmp / "dashboard.html"
        mudae.HIST = self.tmp / "historial.csv"
        mudae.CONFIG_FILE = self.tmp / "config.json"
        local_open = urllib.request.build_opener(urllib.request.ProxyHandler({})).open
        try:
            mudae.run()
            with socket.socket() as probe:
                probe.bind(("127.0.0.1", 0))
                port = probe.getsockname()[1]
            httpd = mudae.start_server(port=port, use_watchdog=False)
            self.assertIsNotNone(httpd)
            srv = threading.Thread(target=httpd.serve_forever, daemon=True)
            srv.start()
            base = f"http://127.0.0.1:{port}"
            try:
                payload = json.dumps({"data": {"mudae-friends": '{"Amic":["Harry Potter"]}', "ignorat": "no"}}).encode()
                req = urllib.request.Request(base + "/estat", data=payload, headers={"Content-Type": "application/json"})
                with local_open(req, timeout=5) as r:
                    res = json.loads(r.read())
                    self.assertTrue(res["ok"])
                    rev = res["rev"]
                    self.assertGreaterEqual(rev, 1)
                with local_open(base + "/estat", timeout=5) as r:
                    got_stat = json.loads(r.read())
                    self.assertEqual(got_stat["data"], {"mudae-friends": '{"Amic":["Harry Potter"]}'})
                    self.assertEqual(got_stat["rev"], rev)
                with local_open(base + "/dashboard.html", timeout=5) as r:
                    html_out = r.read().decode("utf-8")
                self.assertIn('/*STATE_START*/{"mudae-friends": "{\\"Amic\\":[\\"Harry Potter\\"]}"}/*STATE_END*/', html_out)
                self.assertIn(f'/*REV_START*/{rev}/*REV_END*/', html_out)
                # un enviament amb revisió vella no pot trepitjar l'estat nou
                stale_payload = json.dumps({"data": {"mudae-friends": "vell"}, "base_rev": rev - 1}).encode()
                stale_req = urllib.request.Request(base + "/estat", data=stale_payload, headers={"Content-Type": "application/json"})
                with local_open(stale_req, timeout=5) as r:
                    stale_res = json.loads(r.read())
                    self.assertFalse(stale_res["ok"])
                    self.assertTrue(stale_res["stale"])
                    self.assertEqual(stale_res["rev"], rev)
                self.assertEqual(mudae.read_state(), {"mudae-friends": '{"Amic":["Harry Potter"]}'})
                self.assertEqual(mudae.save_state_checked({"mudae-a": "1"}, rev - 1), (False, rev))
                self.assertEqual(mudae.save_state_checked({"mudae-a": "2"}, rev), (True, rev + 1))
            finally:
                local_open(urllib.request.Request(base + "/quit", data=b"{}", headers={"Content-Type": "application/json"}), timeout=5)
                srv.join(timeout=3)
                httpd.server_close()
        finally:
            mudae.DASH, mudae.HIST, mudae.CONFIG_FILE = old_dash, old_hist, old_cfg

    def test_migrate_to_exe_copia_dades_i_exe(self):
        fake_root = self.tmp / "repo"
        (fake_root / ".git").mkdir(parents=True)
        (fake_root / mudae.EXE_NAME).write_bytes(b"MZ-exe-test")
        src_dades = self.tmp / "src_dades"
        (src_dades / "series").mkdir(parents=True)
        (src_dades / "estat.json").write_text('{"mudae-friends":"{}"}', encoding="utf-8")
        (src_dades / "series/ABBA.txt").write_text("Agnetha\n", encoding="utf-8")
        dst_dades = self.tmp / "appdata" / "dades"
        dst_exe = self.tmp / "desktop" / mudae.EXE_NAME
        old_dir, old_dades = mudae.DIR, mudae.DADES
        mudae.DIR, mudae.DADES = fake_root, src_dades
        try:
            got = mudae.migrate_to_exe(target_dades=dst_dades, target_exe=dst_exe)
        finally:
            mudae.DIR, mudae.DADES = old_dir, old_dades
        self.assertEqual(Path(got), dst_exe)
        self.assertEqual(dst_exe.read_bytes(), b"MZ-exe-test")
        self.assertEqual((dst_dades / "estat.json").read_text(encoding="utf-8"), '{"mudae-friends":"{}"}')
        self.assertEqual((dst_dades / "series/ABBA.txt").read_text(encoding="utf-8"), "Agnetha\n")
        self.assertTrue((src_dades / "estat.json").exists())

    def test_canvia_exe_i_baixa_exe_sha256(self):
        import hashlib
        import io
        from unittest.mock import patch

        actual = self.tmp / "MudaeDashboard.exe"
        actual.write_bytes(b"old-exe")
        nou = self.tmp / "MudaeDashboard.exe.new"
        nou.write_bytes(b"new-exe")
        mudae.canvia_exe(nou, actual)
        self.assertEqual(actual.read_bytes(), b"new-exe")
        self.assertEqual((self.tmp / "MudaeDashboard.exe.old").read_bytes(), b"old-exe")

        data = b"release-binary-payload"
        digest = hashlib.sha256(data).hexdigest()
        url = "https://github.com/Vlarac03/MudaeDashboard/releases/download/v2.0.0/MudaeDashboard.exe"

        class Resp(io.BytesIO):
            def __enter__(self):
                return self
            def __exit__(self, *a):
                return False

        dest = self.tmp / "dl.exe"
        with patch("urllib.request.urlopen", return_value=Resp(data)):
            mudae.baixa_exe(url, dest, digest)
        self.assertEqual(dest.read_bytes(), data)

        for bad_sha in ("", "0" * 64):
            bad_dest = self.tmp / "bad.exe"
            with patch("urllib.request.urlopen", return_value=Resp(data)):
                with self.assertRaises(ValueError):
                    mudae.baixa_exe(url, bad_dest, bad_sha)
            self.assertFalse(bad_dest.exists())

        with self.assertRaises(ValueError):
            mudae.baixa_exe("https://evil.example/MudaeDashboard.exe", dest, digest)

    def test_latest_exe_asset_prefereix_setup_o_exe(self):
        import io
        from unittest.mock import patch

        payload = json.dumps({
            "tag_name": "v2.1.0",
            "assets": [
                {"name": "MudaeDashboard.exe", "browser_download_url": "https://example/exe", "digest": "sha256:aaa"},
                {"name": "MudaeDashboard-Setup.exe", "browser_download_url": "https://example/setup", "digest": "sha256:bbb"},
            ],
        }).encode("utf-8")

        class Resp(io.BytesIO):
            def __enter__(self):
                return self
            def __exit__(self, *a):
                return False

        with patch("urllib.request.urlopen", side_effect=lambda *a, **kw: Resp(payload)):
            self.assertEqual(mudae.latest_exe_asset(prefer_setup=True), ("2.1.0", "https://example/setup", "bbb", "MudaeDashboard-Setup.exe"))
            self.assertEqual(mudae.latest_exe_asset(prefer_setup=False), ("2.1.0", "https://example/exe", "aaa", "MudaeDashboard.exe"))

        only_exe = json.dumps({
            "tag_name": "v2.0.5",
            "assets": [{"name": "MudaeDashboard.exe", "browser_download_url": "https://example/exe", "digest": "sha256:aaa"}],
        }).encode("utf-8")
        with patch("urllib.request.urlopen", return_value=Resp(only_exe)):
            self.assertEqual(mudae.latest_exe_asset(prefer_setup=True), ("2.0.5", "https://example/exe", "aaa", "MudaeDashboard.exe"))

    def test_make_i_restore_backup_zip(self):
        import io
        import zipfile
        old_dash, old_hist, old_cfg = mudae.DASH, mudae.HIST, mudae.CONFIG_FILE
        mudae.DASH = self.tmp / "dashboard.html"
        mudae.HIST = self.tmp / "historial.csv"
        mudae.CONFIG_FILE = self.tmp / "config.json"
        try:
            self.write("config.json", '{"usuari":"jo","idioma":"ca"}')
            self.write("estat.json", '{"mudae-friends":"{\\"Pep\\":[\\"ABBA\\"]}"}')
            self.write("series/ABBA.txt", "Agnetha => jo\nBenny\n")
            self.write("series/Old.txt", "Unused\n")
            raw = mudae.make_backup_zip()
            with zipfile.ZipFile(io.BytesIO(raw)) as z:
                names = set(z.namelist())
            self.assertIn("dades/estat.json", names)
            self.assertIn("dades/series/ABBA.txt", names)

            (self.tmp / "series/ABBA.txt").unlink()
            (self.tmp / "series/Extra.txt").write_text("X\n", encoding="utf-8")
            (self.tmp / "estat.json").write_text("{}", encoding="utf-8")
            n = mudae.restore_backup_zip(raw)
            self.assertGreaterEqual(n, 3)
            self.assertFalse((self.tmp / "series/Extra.txt").exists())
            self.assertEqual((self.tmp / "series/ABBA.txt").read_text(encoding="utf-8"), "Agnetha => jo\nBenny\n")
            self.assertEqual(mudae.read_state(), {"mudae-friends": '{"Pep":["ABBA"]}'})

            bad_slip = io.BytesIO()
            with zipfile.ZipFile(bad_slip, "w") as z:
                z.writestr("dades/../evil.txt", "x")
            with self.assertRaises(ValueError):
                mudae.restore_backup_zip(bad_slip.getvalue())

            bad_other = io.BytesIO()
            with zipfile.ZipFile(bad_other, "w") as z:
                z.writestr("other/file.txt", "x")
            with self.assertRaises(ValueError):
                mudae.restore_backup_zip(bad_other.getvalue())
        finally:
            mudae.DASH, mudae.HIST, mudae.CONFIG_FILE = old_dash, old_hist, old_cfg
            mudae.reload_config()

    def test_get_copia_i_post_restaura(self):
        import base64
        import socket
        import threading
        import urllib.request
        old_dash, old_hist, old_cfg = mudae.DASH, mudae.HIST, mudae.CONFIG_FILE
        mudae.DASH = self.tmp / "dashboard.html"
        mudae.HIST = self.tmp / "historial.csv"
        mudae.CONFIG_FILE = self.tmp / "config.json"
        local_open = urllib.request.build_opener(urllib.request.ProxyHandler({})).open
        try:
            self.write("config.json", '{"usuari":"jo","idioma":"ca"}')
            self.write("estat.json", '{"mudae-vista":"coll"}')
            self.write("series/Pingu.txt", "Pingu => jo\n")
            mudae.run()
            with socket.socket() as probe:
                probe.bind(("127.0.0.1", 0))
                port = probe.getsockname()[1]
            httpd = mudae.start_server(port=port, use_watchdog=False)
            srv = threading.Thread(target=httpd.serve_forever, daemon=True)
            srv.start()
            base = f"http://127.0.0.1:{port}"
            try:
                with local_open(base + "/copia", timeout=3) as r:
                    self.assertEqual(r.headers.get("Content-Type"), "application/zip")
                    raw = r.read()
                (self.tmp / "estat.json").write_text("{}", encoding="utf-8")
                payload = json.dumps({"zip_b64": base64.b64encode(raw).decode("ascii")}).encode()
                req = urllib.request.Request(base + "/restaura", data=payload, headers={"Content-Type": "application/json"})
                with local_open(req, timeout=3) as r:
                    self.assertTrue(json.loads(r.read())["ok"])
                self.assertEqual(mudae.read_state(), {"mudae-vista": "coll"})
            finally:
                local_open(urllib.request.Request(base + "/quit", data=b"{}", headers={"Content-Type": "application/json"}), timeout=3)
                srv.join(timeout=3)
                httpd.server_close()
        finally:
            mudae.DASH, mudae.HIST, mudae.CONFIG_FILE = old_dash, old_hist, old_cfg
            mudae.reload_config()

    def test_frozen_actualitza_setup_espera_pid_i_tanca(self):
        import socket
        import subprocess
        import threading
        import urllib.request
        from unittest.mock import patch

        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            port = probe.getsockname()[1]
        quit_ev = threading.Event()
        httpd = mudae.start_server(port=port, use_watchdog=False, on_quit=quit_ev.set)
        srv = threading.Thread(target=httpd.serve_forever, daemon=True)
        srv.start()
        base = f"http://127.0.0.1:{port}"
        local_open = urllib.request.build_opener(urllib.request.ProxyHandler({})).open
        fake_setup = self.tmp / "MudaeDashboard-Setup.exe"
        popen_calls = []

        def fake_popen(cmd, **kw):
            popen_calls.append((cmd, kw))
            return None

        try:
            with patch.object(mudae, "FROZEN", True), \
                 patch.object(mudae, "actualitza_exe", return_value=("setup", str(fake_setup))), \
                 patch.object(subprocess, "Popen", side_effect=fake_popen):
                req = urllib.request.Request(base + "/actualitza", data=b"{}", headers={"Content-Type": "application/json"})
                with local_open(req, timeout=3) as r:
                    res = json.loads(r.read())
                self.assertEqual(res, {"ok": True, "warn": "", "restart_exe": True})
                self.assertTrue(quit_ev.wait(timeout=3))
            self.assertEqual(len(popen_calls), 1)
            cmd, kw = popen_calls[0]
            self.assertIn("Wait-Process -Id $env:MUDAE_PID", cmd[-1])
            self.assertEqual(kw["env"]["MUDAE_PID"], str(os.getpid()))
            self.assertEqual(kw["env"]["MUDAE_SETUP"], str(fake_setup))
            self.assertEqual(kw["env"]["MUDAE_EXE"], str(sys.executable))
            self.assertEqual(kw["creationflags"], 0x08000000 | 0x00000200)
            self.assertEqual(kw["stdin"], subprocess.DEVNULL)
            app_src = (Path(__file__).resolve().parent.parent / "app.py").read_text(encoding="utf-8")
            self.assertNotIn("events.closing +=", app_src)
            self.assertNotIn(".evaluate_js(", app_src)
        finally:
            httpd.shutdown()
            srv.join(timeout=3)
            httpd.server_close()


if __name__ == "__main__":
    unittest.main()
