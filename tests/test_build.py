import copy
import json
import re
import shutil
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from build import build_site
from validate import SV, read_data, validate

NOW = datetime.fromisoformat("2026-02-01T12:00:00-06:00")


class BuildTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        (self.root / "data").mkdir()
        self.company, self.config, self.vacancies = copy.deepcopy(read_data())
        self.company["organization"]["logoPath"] = None
        self.config["siteUrl"] = "https://ejemplo.github.io/gcs-empleos/"
        self.config["googleSiteVerification"] = "token-fixture"
        self.job = self.vacancies["jobs"][0]
        self.job.update(status="active", datePosted="2026-01-15", validThrough="2026-02-28T23:59:59-06:00", updatedAt="2026-01-20T12:00:00-06:00", employmentType="FULL_TIME", summary="Reparación y mantenimiento de vehículos.", responsibilities=["Inspeccionar vehículos", "Realizar reparaciones"], education="No se exige", experience="Experiencia confirmada", skills=["Diagnóstico"], schedule="Horario confirmado para prueba")
        self.company["contact"].update(formUrl="https://example.invalid/formulario", formEnabled=True)
        self.write()

    def write(self):
        for name, data in (("empresa", self.company), ("configuracion", self.config), ("vacantes", self.vacancies)):
            (self.root / "data" / f"{name}.json").write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    def build(self):
        self.write()
        return build_site(self.root, self.root / "docs", now=NOW, repo="ejemplo/gcs-empleos")

    def test_active_html_jsonld_and_sitemap(self):
        out = self.build()
        home = (out / "index.html").read_text(encoding="utf-8")
        detail = (out / "vacantes/mecanico-automotriz/index.html").read_text(encoding="utf-8")
        self.assertNotIn("JobPosting", home)
        self.assertIn("Ver vacante", home)
        self.assertIn('href="https://ejemplo.github.io/gcs-empleos/assets/css/styles.css"', detail)
        self.assertEqual(detail.count('type="application/ld+json"'), 1)
        marked = json.loads(re.search(r'<script type="application/ld\+json">\s*(.*?)\s*</script>', detail, re.S).group(1))
        self.assertEqual(marked["@type"], "JobPosting")
        self.assertEqual(marked["title"], self.job["title"])
        self.assertEqual(marked["datePosted"], self.job["datePosted"])
        self.assertIn("<h2>Funciones</h2>", marked["description"])
        self.assertIn(marked["description"], detail)
        self.assertEqual(marked["jobLocation"]["address"]["addressLocality"], "Soyapango")
        if self.job.get("salary") is None:
            self.assertNotIn("baseSalary", marked)
        else:
            self.assertEqual(marked["baseSalary"]["currency"], "USD")
            salary_value = marked["baseSalary"]["value"]
            if self.job["salary"].get("value") is not None:
                self.assertEqual(salary_value["value"], self.job["salary"]["value"])
            else:
                self.assertEqual(salary_value["minValue"], self.job["salary"]["minValue"])
                self.assertEqual(salary_value["maxValue"], self.job["salary"]["maxValue"])
        self.assertNotIn("noindex", detail)
        self.assertIn('content="token-fixture"', home)
        self.assertIn("404", (out / "404.html").read_text(encoding="utf-8"))
        self.assertNotIn("JobPosting", (out / "404.html").read_text(encoding="utf-8"))
        locs = [x.text for x in ET.parse(out / "sitemap.xml").iter("{http://www.sitemaps.org/schemas/sitemap/0.9}loc")]
        self.assertEqual(locs, [self.config["siteUrl"], marked["url"]])
        self.assertFalse((out / "data").exists())
        self.assertTrue((out / "admin/index.html").exists())
        self.assertFalse((out / "admin/mock-api.js").exists())

    def test_expiry_close_and_clean_rebuild(self):
        out = self.build()
        self.assertTrue((out / "vacantes/mecanico-automotriz/index.html").exists())
        self.job["validThrough"] = "2026-02-01T11:59:59-06:00"
        out = self.build()
        self.assertFalse((out / "vacantes/mecanico-automotriz/index.html").exists())
        self.assertNotIn("mecanico-automotriz", (out / "sitemap.xml").read_text(encoding="utf-8"))
        self.job["status"] = "closed"
        self.job["validThrough"] = None
        out = self.build()
        self.assertFalse((out / "vacantes/mecanico-automotriz").exists())
        self.assertIn("Actualmente no tenemos plazas disponibles", (out / "index.html").read_text(encoding="utf-8"))

    def test_preview_drafts_are_noindex_and_no_jobposting(self):
        self.job["status"] = "draft"
        self.job["summary"] = None
        self.config["siteUrl"] = None
        self.write()
        out = build_site(self.root, self.root / "preview", preview=True, now=NOW)
        draft = (out / "borradores/mecanico-automotriz/index.html").read_text(encoding="utf-8")
        self.assertIn('content="noindex,follow"', draft)
        self.assertNotIn("JobPosting", draft)
        self.assertFalse((out / "sitemap.xml").exists())
        self.assertTrue((out / "admin/mock-data.json").exists())

    def test_validation_blocks_bad_data(self):
        self.assertEqual(validate(self.company,self.config,self.vacancies,now=NOW),[])
        self.config["siteUrl"] = "http://example.invalid/"
        self.job["application"]["formEnabled"] = False
        self.job["application"]["whatsappEnabled"] = False
        self.vacancies["jobs"].append(copy.deepcopy(self.job))
        errors = "\n".join(validate(self.company,self.config,self.vacancies,now=NOW))
        self.assertIn("configuracion.siteUrl", errors)
        self.assertIn("duplicado", errors)
        self.assertIn("se requiere un canal válido", errors)

    def test_html_script_injection_and_salary(self):
        self.job["summary"] = '</script><script>alert("x")</script> & <b>'
        self.job["title"] = 'Mecánico <especial> & "más"'
        self.job["salary"] = {"currency":"USD","value":750,"unitText":"MONTH"}
        out = self.build()
        detail = (out / "vacantes/mecanico-automotriz/index.html").read_text(encoding="utf-8")
        marked = json.loads(re.search(r'<script type="application/ld\+json">\s*(.*?)\s*</script>', detail, re.S).group(1))
        self.assertEqual(detail.count('</script>'),1)
        self.assertEqual(marked["title"],self.job["title"])
        self.assertIn("&lt;/script&gt;", marked["description"])
        self.assertEqual(marked["baseSalary"]["value"]["value"],750)
        self.assertIn("USD 750 por mes",detail)

    def test_production_requires_site_url(self):
        self.config["siteUrl"] = None
        self.write()
        with self.assertRaisesRegex(ValueError,"siteUrl"):
            build_site(self.root,self.root / "docs",now=NOW,repo="ejemplo/gcs-empleos")

    def test_official_logo_in_preview(self):
        source = ROOT / "src/assets/img/gcs-logo.png"
        self.assertTrue(source.is_file())
        raw = source.read_bytes()
        self.assertEqual(raw[:8], b"\x89PNG\r\n\x1a\n")
        self.assertEqual(int.from_bytes(raw[16:20], "big"), int.from_bytes(raw[20:24], "big"))
        output = build_site(ROOT, self.root / "logo-preview", preview=True, now=datetime.fromisoformat("2030-01-01T12:00:00-06:00"))
        copied = output / "assets/img/gcs-logo.png"
        self.assertEqual(copied.read_bytes(), raw)
        home = (output / "index.html").read_text(encoding="utf-8")
        self.assertIn('class="hero-logo"', home)
        self.assertIn('/gcs-empleos/assets/img/gcs-logo.png', home)

    def test_official_logo_absolute_in_jobposting(self):
        self.company["organization"]["logoPath"] = "src/assets/img/gcs-logo.png"
        target = self.root / "src/assets/img/gcs-logo.png"
        target.parent.mkdir(parents=True)
        shutil.copyfile(ROOT / "src/assets/img/gcs-logo.png", target)
        out = self.build()
        detail = (out / "vacantes/mecanico-automotriz/index.html").read_text(encoding="utf-8")
        marked = json.loads(re.search(r'<script type="application/ld\+json">\s*(.*?)\s*</script>', detail, re.S).group(1))
        self.assertEqual(marked["hiringOrganization"]["logo"], "https://ejemplo.github.io/gcs-empleos/assets/img/gcs-logo.png")


if __name__ == "__main__": unittest.main()

