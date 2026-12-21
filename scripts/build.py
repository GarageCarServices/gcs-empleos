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
from urllib.parse import urlencode, urlsplit

from validate import ROOT, SV, effective, iso, read_data, validate, site_url

TEMPLATES = ROOT / "src" / "templates"
ASSETS = ROOT / "src" / "assets"
ADMIN = ROOT / "src" / "admin"
EMPLOYMENT_LABELS = {
    "FULL_TIME": "Tiempo completo",
    "PART_TIME": "Medio tiempo",
    "CONTRACTOR": "Por contrato",
    "TEMPORARY": "Temporal",
    "INTERN": "Pasantía",
    "VOLUNTEER": "Voluntariado",
    "PER_DIEM": "Por día",
    "OTHER": "Otro",
}
UNIT_LABELS = {"HOUR": "hora", "DAY": "día", "WEEK": "semana", "MONTH": "mes", "YEAR": "año"}


def esc(value):
    return html.escape(str(value), quote=True)


def render(name, **values):
    output = Template((TEMPLATES / name).read_text(encoding="utf-8")).substitute(values)
    if re.search(r"\{\{[A-Z_]+\}\}|\$\{[A-Z_]+\}", output):
        raise ValueError(f"Marcador pendiente en {name}")
    return output


def paragraphs(job):
    """Una descripción HTML compartida entre página y JSON-LD."""
    pieces = []

    def para(label, value):
        if value:
            pieces.append(f"<p><strong>{esc(label)}:</strong> {esc(value)}</p>")

    def items(label, values):
        if values:
            pieces.append(f"<h2>{esc(label)}</h2><ul>" + "".join(f"<li>{esc(x)}</li>" for x in values) + "</ul>")

    if job.get("summary"):
        pieces.append(f"<p>{esc(job['summary'])}</p>")
    items("Funciones", job.get("responsibilities") or [])
    para("Estudios", job.get("education"))
    para("Experiencia", job.get("experience"))
    items("Habilidades", job.get("skills") or [])
    para("Horario", job.get("schedule"))
    items("Condiciones laborales", job.get("conditions") or [])
    items("Prestaciones", job.get("benefits") or [])
    salary = job.get("salary")
    if salary:
        amount = (
            f"USD {salary['value']:g}"
            if salary.get("value") is not None
            else f"USD {salary['minValue']:g} a USD {salary['maxValue']:g}"
        )
        para("Remuneración", f"{amount} por {UNIT_LABELS[salary['unitText']]}")
    return "\n".join(pieces)


def url(base, path=""):
    return base + path


def location_text(loc):
    return ", ".join(
        x
        for x in (
            loc.get("streetAddress"),
            loc.get("addressLocality"),
            loc.get("addressRegion"),
            "El Salvador" if loc.get("addressCountry") == "SV" else loc.get("addressCountry"),
        )
        if x
    )


def short_location(loc):
    return ", ".join(x for x in (loc.get("addressLocality"), loc.get("addressRegion")) if x) or location_text(loc)


def truncate_text(text, limit=170):
    if not text:
        return ""
    clean = " ".join(text.split())
    if len(clean) <= limit:
        return clean
    cut = clean[:limit].rsplit(" ", 1)[0].rstrip(".,;:")
    return f"{cut}…"


def openings_label(count):
    return f"{count} plaza disponible" if count == 1 else f"{count} plazas disponibles"


def json_ld(job, company, base, description):
    app, loc = effective(job, company)
    org = company["organization"]
    address = {
        "@type": "PostalAddress",
        **{k: loc[k] for k in ("addressLocality", "addressRegion", "addressCountry", "streetAddress", "postalCode") if loc.get(k)},
    }
    hiring = {"@type": "Organization", "name": org["name"]}
    if org.get("sameAs"):
        hiring["sameAs"] = org["sameAs"]
    if org.get("logoPath"):
        hiring["logo"] = url(base, "assets/img/" + Path(org["logoPath"]).name)
    result = {
        "@context": "https://schema.org",
        "@type": "JobPosting",
        "title": job["title"],
        "description": description,
        "identifier": {"@type": "PropertyValue", "name": org["name"], "value": job["id"]},
        "datePosted": job["datePosted"],
        "hiringOrganization": hiring,
        "jobLocation": {"@type": "Place", "address": address},
        "url": url(base, "vacantes/" + job["slug"] + "/"),
    }
    for key in ("validThrough", "employmentType"):
        if job.get(key) is not None:
            result[key] = job[key]
    if job.get("directApply") is True:
        result["directApply"] = True
    if job.get("salary"):
        salary = job["salary"]
        quantitative = {"@type": "QuantitativeValue", "unitText": salary["unitText"]}
        for key in ("value", "minValue", "maxValue"):
            if salary.get(key) is not None:
                quantitative[key] = salary[key]
        result["baseSalary"] = {"@type": "MonetaryAmount", "currency": "USD", "value": quantitative}
    serialized = json.dumps(result, ensure_ascii=False, indent=2)
    return serialized.replace("&", "\\u0026").replace("<", "\\u003c").replace(">", "\\u003e")


def date_label(value):
    d = iso(value, date_only=True)
    return d.strftime("%d/%m/%Y") if d else ""


def build_channel_buttons(job, app, *, block=False, dark_context=False):
    buttons = []
    block_cls = " button-block" if block else ""
    if app.get("formEnabled") is True and app.get("formUrl"):
        primary_cls = "button button-gold" if dark_context else "button"
        buttons.append(
            f'<a class="{primary_cls}{block_cls}" href="{esc(app["formUrl"])}" target="_blank" rel="noopener noreferrer">'
            f'Postularme en formulario oficial <span aria-hidden="true">↗</span></a>'
        )
    if app.get("whatsappEnabled") is True and app.get("whatsappNumber"):
        msg = app["whatsappMessage"].replace("{title}", job["title"]).replace("{id}", job["id"])
        wa = "https://wa.me/" + app["whatsappNumber"] + "?" + urlencode({"text": msg})
        wa_cls = "button button-whatsapp" if dark_context else "button button-secondary"
        buttons.append(
            f'<a class="{wa_cls}{block_cls}" href="{esc(wa)}" target="_blank" rel="noopener noreferrer">'
            f'Aplicar o consultar por WhatsApp <span aria-hidden="true">↗</span></a>'
        )
    return buttons


def build_meta_pills(job, loc):
    pills = [
        f'<span class="pill">{esc(short_location(loc))}</span>',
        '<span class="pill pill-accent">Presencial</span>',
    ]
    if job.get("employmentType"):
        pills.append(f'<span class="pill">{esc(EMPLOYMENT_LABELS[job["employmentType"]])}</span>')
    if job.get("openings"):
        pills.append(f'<span class="pill">{esc(openings_label(job["openings"]))}</span>')
    if job.get("validThrough"):
        pills.append(f'<span class="pill pill-warn">Cierra {esc(date_label(job["validThrough"]))}</span>')
    return "".join(pills)


def page_common(base, title, meta, canonical, company):
    org = company["organization"]
    logo = org.get("logoPath")
    logo_url = esc(url(base, "assets/img/" + Path(logo).name)) if logo else None
    brand = (
        f'<img src="{logo_url}" alt="" class="brand-logo"><span>{esc(org["name"])}</span>'
        if logo_url
        else esc(org["name"])
    )
    hero_logo = f'<img src="{logo_url}" alt="Logo de {esc(org["name"])}" class="hero-logo">' if logo_url else ""
    return {
        "PAGE_TITLE": esc(title),
        "META_DESCRIPTION": esc(meta),
        "CANONICAL": esc(canonical),
        "HOME_URL": esc(base),
        "STYLES_URL": esc(url(base, "assets/css/styles.css")),
        "BRAND": brand,
        "HERO_LOGO": hero_logo,
        "ORG_NAME": esc(org["name"]),
        "HERO_LOCATION": esc(short_location(company["location"])),
        "FOOTER_LOCATION": esc(location_text(company["location"])),
    }


def build_site(root=ROOT, output=None, *, preview=False, now=None, repo=None, preview_base="http://localhost:8000/gcs-empleos/"):
    root = Path(root)
    company, config, vacancies = read_data(root)
    now = now or datetime.now(SV)
    errors = validate(company, config, vacancies, preview=preview, now=now)
    if errors:
        raise ValueError("\n".join(errors))
    base = preview_base if preview else config["siteUrl"]
    if not preview and not site_url(base):
        raise ValueError("siteUrl inválida")
    if preview and not base.endswith("/"):
        raise ValueError("preview_base requiere barra final")
    output = Path(output) if output else root / ("preview" if preview else "docs")
    output.parent.mkdir(parents=True, exist_ok=True)
    stage = Path(tempfile.mkdtemp(prefix="gcs-build-", dir=output.parent))
    try:
        (stage / ".nojekyll").write_text("", encoding="utf-8")
        shutil.copytree(ASSETS, stage / "assets")
        logo = company["organization"].get("logoPath")
        if logo and not (root / logo).is_file():
            raise ValueError("El archivo de logo no existe")
        for source in (root / "verification").glob("*"):
            if source.is_file() and re.fullmatch(r"google[0-9a-f]+\.html", source.name, re.I):
                shutil.copy2(source, stage / source.name)
        shutil.copytree(
            ADMIN,
            stage / "admin",
            ignore=shutil.ignore_patterns("mock-data.json") if preview else shutil.ignore_patterns("mock-data.json", "mock-api.js"),
        )
        (stage / "admin" / "build-config.js").write_text(
            "export const BUILD = "
            + json.dumps(
                {
                    "mode": "mock" if preview else "github",
                    "owner": (repo or "").split("/")[0] if repo else None,
                    "repo": (repo or "").split("/")[-1] if repo else None,
                    "branch": "main",
                    "siteUrl": base,
                },
                ensure_ascii=False,
            )
            + ";\n",
            encoding="utf-8",
        )
        if preview:
            (stage / "admin" / "mock-data.json").write_text(
                json.dumps({"empresa": company, "configuracion": config, "vacantes": vacancies}, ensure_ascii=False),
                encoding="utf-8",
            )
        elif not repo or not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", repo):
            raise ValueError("Se requiere --repo OWNER/REPO o GITHUB_REPOSITORY para compilar producción")
        if not preview and urlsplit(base).hostname.endswith("github.io"):
            owner, repo_name = repo.split("/")
            expected = f"https://{owner.lower()}.github.io/{repo_name}/"
            if base.lower() != expected.lower():
                raise ValueError(f"siteUrl debe coincidir con {expected}")

        active = [
            j
            for j in vacancies["jobs"]
            if j["status"] == "active" and not (iso(j.get("validThrough")) and iso(j["validThrough"]) <= now)
        ]
        home_jobs = active if not preview else vacancies["jobs"]
        cards = []
        for job in home_jobs:
            _, loc = effective(job, company)
            is_active = job in active
            href = url(base, "vacantes/" + job["slug"] + "/") if is_active else url(base, "borradores/" + job["slug"] + "/")
            badge = '<span class="status-note">Borrador · solo vista local</span>' if not is_active else ""
            excerpt = f'<p class="job-excerpt">{esc(truncate_text(job.get("summary")))}</p>' if job.get("summary") else ""
            cta_text = "Ver vacante y postularme" if is_active else "Ver vacante (borrador)"
            cards.append(
                f'<li class="job-row">'
                f'<div class="job-row-content">'
                f'<div class="job-row-title"><h3><a href="{esc(href)}">{esc(job["title"])}</a></h3>{badge}</div>'
                f'<div class="meta-pills">{build_meta_pills(job, loc)}</div>'
                f'{excerpt}'
                f'</div>'
                f'<div class="job-row-action"><a class="button" href="{esc(href)}">{cta_text} <span aria-hidden="true">→</span></a></div>'
                f'</li>'
            )

        vacancies_html = (
            '<ul class="job-list">\n' + "\n".join(cards) + "\n</ul>"
            if cards
            else (
                '<div class="empty-state">'
                '<p class="empty">Actualmente no tenemos plazas disponibles</p>'
                '<p class="empty-sub">Cuando abramos nuevas convocatorias, las publicaremos directamente en esta página.</p>'
                '</div>'
            )
        )
        open_count = len(active)
        if open_count > 0:
            hero_count = (
                f'<span class="hero-count">{open_count} convocatoria abierta</span>'
                if open_count == 1
                else f'<span class="hero-count">{open_count} convocatorias abiertas</span>'
            )
        elif preview and home_jobs:
            hero_count = f'<span class="hero-count">Vista local · {len(home_jobs)} en edición</span>'
        else:
            hero_count = ""

        home_url = base
        common = page_common(base, config["siteName"], "Vacantes de Garage Car Services en Soyapango, El Salvador.", home_url, company)
        verification = (
            f'<meta name="google-site-verification" content="{esc(config["googleSiteVerification"])}">'
            if config.get("googleSiteVerification")
            else ""
        )
        (stage / "index.html").write_text(
            render(
                "home.html",
                **common,
                ROBOTS="noindex,follow" if preview else "index,follow",
                VERIFICATION=verification,
                HERO_COUNT=hero_count,
                VACANCIES=vacancies_html,
                PREVIEW_NOTICE='<p class="preview-note">Vista local: los borradores son solo de referencia y no se publican en el portal.</p>' if preview else "",
            ),
            encoding="utf-8",
        )

        for job in home_jobs:
            is_active = job in active
            target = stage / ("vacantes" if is_active else "borradores") / job["slug"]
            target.mkdir(parents=True)
            app, loc = effective(job, company)
            description = paragraphs(job)
            if not description:
                description = '<p class="pending">Descripción pendiente.</p>'

            posted = (
                f'<div class="fact-row"><dt>Publicación</dt><dd><time datetime="{esc(job["datePosted"])}">{date_label(job["datePosted"])}</time></dd></div>'
                if job.get("datePosted")
                else '<div class="fact-row"><dt>Publicación</dt><dd class="pending">Pendiente</dd></div>'
            )
            closing = (
                f'<div class="fact-row"><dt>Cierre</dt><dd><time datetime="{esc(job["validThrough"])}">{date_label(job["validThrough"])}</time></dd></div>'
                if job.get("validThrough")
                else ""
            )
            employment = (
                f'<div class="fact-row"><dt>Jornada</dt><dd>{esc(EMPLOYMENT_LABELS[job["employmentType"]])}</dd></div>'
                if job.get("employmentType")
                else ""
            )
            openings = (
                f'<div class="fact-row"><dt>Plazas</dt><dd>{job["openings"]}</dd></div>'
                if job.get("openings")
                else ""
            )

            channels = build_channel_buttons(job, app, dark_context=True) if is_active else []
            sidebar_buttons = build_channel_buttons(job, app, block=True, dark_context=False) if is_active else []
            sidebar_cta = f'<div class="sidebar-cta">{"".join(sidebar_buttons)}</div>' if sidebar_buttons else ""
            header_cta = (
                '<a class="button" href="#postulacion">Postularme ahora <span aria-hidden="true">↓</span></a>'
                if is_active and channels
                else ""
            )
            channel_note = (
                '<p class="channel-note">Los canales se abren en una pestaña nueva para que puedas volver a consultar esta oferta cuando lo necesites.</p>'
                if channels
                else ""
            )

            canonical = url(base, "vacantes/" + job["slug"] + "/") if is_active else url(base, "borradores/" + job["slug"] + "/")
            common = page_common(
                base,
                f'{job["title"]} en {loc.get("addressLocality", "")} | {company["organization"]["name"]}',
                job.get("summary") or f'Vacante de {job["title"]}.',
                canonical,
                company,
            )
            ld = f'<script type="application/ld+json">\n{json_ld(job, company, base, description)}\n</script>' if is_active else ""
            (target / "index.html").write_text(
                render(
                    "job.html",
                    **common,
                    ROBOTS="index,follow" if is_active else "noindex,follow",
                    JSON_LD=ld,
                    JOB_TITLE=esc(job["title"]),
                    LOCATION=esc(location_text(loc)),
                    META_PILLS=build_meta_pills(job, loc),
                    HEADER_CTA=header_cta,
                    DATES=posted + closing,
                    EMPLOYMENT=employment,
                    OPENINGS=openings,
                    SIDEBAR_CTA=sidebar_cta,
                    DESCRIPTION=description,
                    CHANNELS="\n".join(channels)
                    if channels
                    else '<p class="pending">La postulación estará disponible cuando se publique oficialmente esta convocatoria.</p>',
                    CHANNEL_NOTE=channel_note,
                    PREVIEW_NOTICE='<p class="preview-note">Borrador local · esta vista previa no está publicada ni acepta postulaciones.</p>' if not is_active else "",
                ),
                encoding="utf-8",
            )

        (stage / "404.html").write_text(
            render(
                "404.html",
                **page_common(base, "Página no encontrada | Garage Car Services", "La página solicitada no está disponible.", base, company),
            ),
            encoding="utf-8",
        )
        if not preview:
            ns = "http://www.sitemaps.org/schemas/sitemap/0.9"
            ET.register_namespace("", ns)
            root_xml = ET.Element(f"{{{ns}}}urlset")
            for job in [None] + active:
                item = ET.SubElement(root_xml, f"{{{ns}}}url")
                ET.SubElement(item, f"{{{ns}}}loc").text = base if job is None else url(base, "vacantes/" + job["slug"] + "/")
                if job and job.get("updatedAt"):
                    ET.SubElement(item, f"{{{ns}}}lastmod").text = job["updatedAt"]
            ET.ElementTree(root_xml).write(stage / "sitemap.xml", encoding="utf-8", xml_declaration=True)
        if output.exists():
            shutil.rmtree(output)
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


if __name__ == "__main__":
    main()
