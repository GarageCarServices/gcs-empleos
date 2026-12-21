"""Genera el sitio estático a partir de los tres JSON de data/."""
from __future__ import annotations

import argparse
import html
import json
import os
import re
import shutil
import tempfile
import xml.etree.ElementTree as ET
from datetime import datetime
from pathlib import Path
from string import Template
from urllib.parse import quote, urlencode, urlsplit

from validate import ROOT, SV, effective, iso, read_data, validate, site_url

TEMPLATES = ROOT / "src" / "templates"
ASSETS = ROOT / "src" / "assets"
ADMIN = ROOT / "src" / "admin"
EMPLOYMENT_LABELS = {"FULL_TIME": "Tiempo completo", "PART_TIME": "Medio tiempo", "CONTRACTOR": "Por contrato", "TEMPORARY": "Temporal", "INTERN": "Pasantía", "VOLUNTEER": "Voluntariado", "PER_DIEM": "Por día", "OTHER": "Otro"}
UNIT_LABELS = {"HOUR": "hora", "DAY": "día", "WEEK": "semana", "MONTH": "mes", "YEAR": "año"}


def esc(value): return html.escape(str(value), quote=True)


def render(name, **values):
    output = Template((TEMPLATES / name).read_text(encoding="utf-8")).substitute(values)
    if re.search(r"\{\{[A-Z_]+\}\}|\$\{[A-Z_]+\}", output):
        raise ValueError(f"Marcador pendiente en {name}")
    return output


def paragraphs(job):
    """Una descripción HTML compartida entre página y JSON-LD."""
    pieces = []
    def para(label, value):
        if value: pieces.append(f"<p><strong>{esc(label)}:</strong> {esc(value)}</p>")
    def items(label, values):
        if values:
            pieces.append(f"<h2>{esc(label)}</h2><ul>" + "".join(f"<li>{esc(x)}</li>" for x in values) + "</ul>")
    if job.get("summary"): pieces.append(f"<p>{esc(job['summary'])}</p>")
    items("Funciones", job.get("responsibilities") or [])
    para("Estudios", job.get("education"))
    para("Experiencia", job.get("experience"))
    items("Habilidades", job.get("skills") or [])
    para("Horario", job.get("schedule"))
    items("Condiciones laborales", job.get("conditions") or [])
    items("Prestaciones", job.get("benefits") or [])
    salary = job.get("salary")
    if salary:
        amount = (f"USD {salary['value']:g}" if salary.get("value") is not None else f"USD {salary['minValue']:g} a USD {salary['maxValue']:g}")
        para("Remuneración", f"{amount} por {UNIT_LABELS[salary['unitText']]}")
    return "\n".join(pieces)


def url(base, path=""):
    return base + path


def location_text(loc):
    return ", ".join(x for x in (loc.get("streetAddress"), loc.get("addressLocality"), loc.get("addressRegion"), "El Salvador" if loc.get("addressCountry") == "SV" else loc.get("addressCountry")) if x)


def json_ld(job, company, base, description):
    app, loc = effective(job, company)
    org = company["organization"]
    address = {"@type": "PostalAddress", **{k: loc[k] for k in ("addressLocality", "addressRegion", "addressCountry", "streetAddress", "postalCode") if loc.get(k)}}
    hiring = {"@type": "Organization", "name": org["name"]}
    if org.get("sameAs"): hiring["sameAs"] = org["sameAs"]
    if org.get("logoPath"): hiring["logo"] = url(base, "assets/img/" + Path(org["logoPath"]).name)
    result = {"@context": "https://schema.org", "@type": "JobPosting", "title": job["title"], "description": description,
              "identifier": {"@type": "PropertyValue", "name": org["name"], "value": job["id"]},
              "datePosted": job["datePosted"], "hiringOrganization": hiring,
              "jobLocation": {"@type": "Place", "address": address}, "url": url(base, "vacantes/" + job["slug"] + "/")}
    for key in ("validThrough", "employmentType"):
        if job.get(key) is not None: result[key] = job[key]
    if job.get("directApply") is True: result["directApply"] = True
    if job.get("salary"):
        salary = job["salary"]
        quantitative = {"@type": "QuantitativeValue", "unitText": salary["unitText"]}
        for key in ("value", "minValue", "maxValue"):
            if salary.get(key) is not None: quantitative[key] = salary[key]
        result["baseSalary"] = {"@type": "MonetaryAmount", "currency": "USD", "value": quantitative}
    serialized = json.dumps(result, ensure_ascii=False, indent=2)
    return serialized.replace("&", "\\u0026").replace("<", "\\u003c").replace(">", "\\u003e")


def date_label(value):
    d = iso(value, date_only=True)
    return d.strftime("%d/%m/%Y") if d else ""


def page_common(base, title, meta, canonical, company):
    org = company["organization"]
    logo = org.get("logoPath")
    logo_url = esc(url(base, "assets/img/" + Path(logo).name)) if logo else None
    brand = (f'<img src="{logo_url}" alt="" class="brand-logo"><span>{esc(org["name"])}</span>' if logo_url else esc(org["name"]))
    hero_logo = f'<img src="{logo_url}" alt="Logo de {esc(org["name"])}" class="hero-logo">' if logo_url else ""
    return {"PAGE_TITLE": esc(title), "META_DESCRIPTION": esc(meta), "CANONICAL": esc(canonical),
            "HOME_URL": esc(base), "STYLES_URL": esc(url(base, "assets/css/styles.css")), "BRAND": brand,
            "HERO_LOGO": hero_logo, "ORG_NAME": esc(org["name"]), "FOOTER_LOCATION": esc(location_text(company["location"]))}


def build_site(root=ROOT, output=None, *, preview=False, now=None, repo=None, preview_base="http://localhost:8000/gcs-empleos/"):
    root = Path(root)
    company, config, vacancies = read_data(root)
    now = now or datetime.now(SV)
    errors = validate(company, config, vacancies, preview=preview, now=now)
    if errors: raise ValueError("\n".join(errors))
    base = preview_base if preview else config["siteUrl"]
    if not preview and not site_url(base): raise ValueError("siteUrl inválida")
    if preview and not base.endswith("/"): raise ValueError("preview_base requiere barra final")
    output = Path(output) if output else root / ("preview" if preview else "docs")
    output.parent.mkdir(parents=True, exist_ok=True)
    stage = Path(tempfile.mkdtemp(prefix="gcs-build-", dir=output.parent))
    try:
        (stage / ".nojekyll").write_text("", encoding="utf-8")
        shutil.copytree(ASSETS, stage / "assets")
        logo = company["organization"].get("logoPath")
        if logo and not (root / logo).is_file(): raise ValueError("El archivo de logo no existe")
        for source in (root / "verification").glob("*"):
            if source.is_file() and re.fullmatch(r"google[0-9a-f]+\.html", source.name, re.I): shutil.copy2(source, stage / source.name)
        shutil.copytree(ADMIN, stage / "admin", ignore=shutil.ignore_patterns("mock-data.json") if preview else shutil.ignore_patterns("mock-data.json", "mock-api.js"))
        (stage / "admin" / "build-config.js").write_text("export const BUILD = " + json.dumps({"mode": "mock" if preview else "github", "owner": (repo or "").split("/")[0] if repo else None, "repo": (repo or "").split("/")[-1] if repo else None, "branch": "main", "siteUrl": base}, ensure_ascii=False) + ";\n", encoding="utf-8")
        if preview:
            (stage / "admin" / "mock-data.json").write_text(json.dumps({"empresa": company, "configuracion": config, "vacantes": vacancies}, ensure_ascii=False), encoding="utf-8")
        elif not repo or not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", repo):
            raise ValueError("Se requiere --repo OWNER/REPO o GITHUB_REPOSITORY para compilar producción")
        if not preview and urlsplit(base).hostname.endswith("github.io"):
            owner, repo_name = repo.split("/")
            expected = f"https://{owner.lower()}.github.io/{repo_name}/"
            if base.lower() != expected.lower(): raise ValueError(f"siteUrl debe coincidir con {expected}")
        active = [j for j in vacancies["jobs"] if j["status"] == "active" and not (iso(j.get("validThrough")) and iso(j["validThrough"]) <= now)]
        home_jobs = active if not preview else vacancies["jobs"]
        cards = []
        for job in home_jobs:
            _, loc = effective(job, company)
            href = url(base, "vacantes/" + job["slug"] + "/") if job in active else url(base, "borradores/" + job["slug"] + "/")
            badge = '<span class="status-note">Borrador · solo vista local</span>' if job not in active else ""
            cards.append(f'<li class="job-row"><div><h3>{esc(job["title"])}</h3><p>{esc(location_text(loc))} · Presencial' + (f' · {esc(EMPLOYMENT_LABELS[job["employmentType"]])}' if job.get("employmentType") else "") + f'</p>{badge}</div><a href="{esc(href)}">Ver vacante <span aria-hidden="true">↗</span></a></li>')
        home_url = base if not preview else base
        common = page_common(base, config["siteName"], "Vacantes de Garage Car Services en Soyapango, El Salvador.", home_url, company)
        verification = f'<meta name="google-site-verification" content="{esc(config["googleSiteVerification"])}">' if config.get("googleSiteVerification") else ""
        (stage / "index.html").write_text(render("home.html", **common, ROBOTS="noindex,follow" if preview else "index,follow", VERIFICATION=verification, VACANCIES="\n".join(cards) if cards else '<p class="empty">Actualmente no tenemos plazas disponibles</p>', PREVIEW_NOTICE='<p class="preview-note">Vista local: los borradores no se publican.</p>' if preview else ""), encoding="utf-8")
        for job in home_jobs:
            is_active = job in active
            target = stage / ("vacantes" if is_active else "borradores") / job["slug"]
            target.mkdir(parents=True)
            app, loc = effective(job, company)
            description = paragraphs(job)
            if not description: description = '<p class="pending">Descripción pendiente.</p>'
            posted = f'<p>Publicación: <time datetime="{esc(job["datePosted"])}">{date_label(job["datePosted"])}</time></p>' if job.get("datePosted") else '<p class="pending">Fecha de publicación pendiente.</p>'
            closing = f'<p>Cierre: <time datetime="{esc(job["validThrough"])}">{date_label(job["validThrough"])}</time></p>' if job.get("validThrough") else ""
            employment = f'<p>Jornada: {esc(EMPLOYMENT_LABELS[job["employmentType"]])}</p>' if job.get("employmentType") else ""
            openings = f'<p>Plazas: {job["openings"]}</p>' if job.get("openings") else ""
            channels = []
            if is_active:
                if app.get("formEnabled") is True and app.get("formUrl"):
                    channels.append(f'<a class="button" href="{esc(app["formUrl"])}" rel="noopener noreferrer">Abrir formulario de postulación</a>')
                if app.get("whatsappEnabled") is True and app.get("whatsappNumber"):
                    msg = app["whatsappMessage"].replace("{title}", job["title"]).replace("{id}", job["id"])
                    wa = "https://wa.me/" + app["whatsappNumber"] + "?" + urlencode({"text": msg})
                    channels.append(f'<a class="button button-secondary" href="{esc(wa)}" rel="noopener noreferrer">Consultar por WhatsApp</a>')
            canonical = url(base, "vacantes/" + job["slug"] + "/") if is_active else url(base, "borradores/" + job["slug"] + "/")
            common = page_common(base, f'{job["title"]} en {loc.get("addressLocality", "")} | {company["organization"]["name"]}', job.get("summary") or f'Vacante de {job["title"]}.', canonical, company)
            ld = f'<script type="application/ld+json">\n{json_ld(job, company, base, description)}\n</script>' if is_active else ""
            (target / "index.html").write_text(render("job.html", **common, ROBOTS="index,follow" if is_active else "noindex,follow", JSON_LD=ld, JOB_TITLE=esc(job["title"]), LOCATION=esc(location_text(loc)), DATES=posted + closing, EMPLOYMENT=employment, OPENINGS=openings, DESCRIPTION=description, CHANNELS="\n".join(channels) if channels else '<p class="pending">La postulación estará disponible cuando se publique la convocatoria.</p>', PREVIEW_NOTICE='<p class="preview-note">Borrador local · no disponible para postulaciones.</p>' if not is_active else ""), encoding="utf-8")
        (stage / "404.html").write_text(render("404.html", **page_common(base, "Página no encontrada | Garage Car Services", "La página solicitada no está disponible.", base, company)), encoding="utf-8")
        if not preview:
            ns = "http://www.sitemaps.org/schemas/sitemap/0.9"
            ET.register_namespace("", ns)
            root_xml = ET.Element(f"{{{ns}}}urlset")
            for job in [None] + active:
                item = ET.SubElement(root_xml, f"{{{ns}}}url")
                ET.SubElement(item, f"{{{ns}}}loc").text = base if job is None else url(base, "vacantes/" + job["slug"] + "/")
                if job and job.get("updatedAt"): ET.SubElement(item, f"{{{ns}}}lastmod").text = job["updatedAt"]
            ET.ElementTree(root_xml).write(stage / "sitemap.xml", encoding="utf-8", xml_declaration=True)
        if output.exists(): shutil.rmtree(output)
        stage.rename(output)
    except Exception:
        shutil.rmtree(stage, ignore_errors=True)
        raise
    return output


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--preview", action="store_true")
    p.add_argument("--repo", default=os.environ.get("GITHUB_REPOSITORY"))
    p.add_argument("--output", type=Path)
    a = p.parse_args()
    print(f"Sitio generado: {build_site(output=a.output, preview=a.preview, repo=a.repo)}")


if __name__ == "__main__": main()
