"""Contrato de datos del portal. Sin dependencias externas."""
from __future__ import annotations

import argparse
import json
import re
from datetime import datetime, timezone, timedelta
from pathlib import Path
from string import Formatter
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
SV = timezone(timedelta(hours=-6))
ID_RE = re.compile(r"^[A-Z0-9]+(?:-[A-Z0-9]+)*$")
SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
WA_RE = re.compile(r"^[1-9][0-9]{7,14}$")
IMAGE_RE = re.compile(r"^src/assets/img/[A-Za-z0-9][A-Za-z0-9._-]*\.(?:png|jpe?g|webp)$", re.I)
EMPLOYMENT = {"FULL_TIME", "PART_TIME", "CONTRACTOR", "TEMPORARY", "INTERN", "VOLUNTEER", "PER_DIEM", "OTHER"}
UNITS = {"HOUR", "DAY", "WEEK", "MONTH", "YEAR"}
LOCATION_KEYS = ("addressLocality", "addressRegion", "addressCountry", "streetAddress", "postalCode")
APPLICATION_KEYS = ("formEnabled", "formUrl", "whatsappEnabled", "whatsappNumber", "whatsappMessage")


def read_data(root=ROOT):
    base = Path(root) / "data"
    return tuple(json.loads((base / f).read_text(encoding="utf-8")) for f in ("empresa.json", "configuracion.json", "vacantes.json"))


def is_https(value):
    if not isinstance(value, str) or not value:
        return False
    try:
        u = urlsplit(value)
        return u.scheme == "https" and bool(u.hostname) and not u.username and not u.password and not u.fragment and not any(c.isspace() for c in value)
    except ValueError:
        return False


def site_url(value):
    if not is_https(value) or not value.endswith("/"):
        return False
    u = urlsplit(value)
    return not u.query and not u.path.startswith("//") and "/../" not in u.path and "/./" not in u.path


def iso(value, *, date_only=False):
    if not isinstance(value, str):
        return None
    try:
        if date_only and re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
            return datetime.fromisoformat(value).replace(tzinfo=SV)
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:[+-]\d{2}:\d{2})", value):
            return None
        dt = datetime.fromisoformat(value)
        return dt if dt.utcoffset() == timedelta(hours=-6) else None
    except ValueError:
        return None


def effective(job, company):
    application = dict(company.get("contact") or {})
    for key, value in (job.get("application") or {}).items():
        if key in APPLICATION_KEYS and value is not None:
            application[key] = value
    location = dict(company.get("location") or {})
    for key, value in (job.get("location") or {}).items():
        if key in LOCATION_KEYS:
            location[key] = value
    return application, location


def message_valid(value):
    if not isinstance(value, str) or not value.strip():
        return False
    try:
        return all(field in {"title", "id"} for _, field, _, _ in Formatter().parse(value) if field is not None)
    except ValueError:
        return False


def validate(company, config, vacancies, *, preview=False, now=None):
    now = now or datetime.now(SV)
    errors = []
    def err(path, msg): errors.append(f"{path}: {msg}")
    for name, data in (("empresa", company), ("configuracion", config), ("vacantes", vacancies)):
        if not isinstance(data, dict) or data.get("schemaVersion") != 1:
            err(name, "schemaVersion debe ser 1")
    if errors:
        return errors
    org = company.get("organization") or {}
    contact = company.get("contact") or {}
    loc = company.get("location") or {}
    if not isinstance(org.get("name"), str) or not org["name"].strip(): err("empresa.organization.name", "obligatorio")
    if org.get("sameAs") is not None and not is_https(org["sameAs"]): err("empresa.organization.sameAs", "URL HTTPS requerida")
    if org.get("logoPath") is not None and not IMAGE_RE.fullmatch(str(org["logoPath"])): err("empresa.organization.logoPath", "ruta de imagen no permitida")
    for key in LOCATION_KEYS[:3]:
        if not isinstance(loc.get(key), str) or not loc[key].strip(): err(f"empresa.location.{key}", "obligatorio")
    for key in ("formEnabled", "whatsappEnabled"):
        if not isinstance(contact.get(key), bool): err(f"empresa.contact.{key}", "debe ser booleano")
    for key in ("formUrl",):
        if contact.get(key) is not None and not is_https(contact[key]): err(f"empresa.contact.{key}", "URL HTTPS requerida")
    if contact.get("whatsappNumber") is not None and not WA_RE.fullmatch(str(contact["whatsappNumber"])): err("empresa.contact.whatsappNumber", "número internacional inválido")
    if not message_valid(contact.get("whatsappMessage")): err("empresa.contact.whatsappMessage", "mensaje inválido")
    for key, value in (company.get("socialLinks") or {}).items():
        if key in {"facebook", "instagram"} and value is not None and not is_https(value): err(f"empresa.socialLinks.{key}", "URL HTTPS requerida")
    if config.get("locale") != "es-SV": err("configuracion.locale", "debe ser es-SV")
    if config.get("timeZone") != "America/El_Salvador": err("configuracion.timeZone", "zona horaria inválida")
    if not preview and not site_url(config.get("siteUrl")): err("configuracion.siteUrl", "URL HTTPS completa con barra final requerida")
    elif config.get("siteUrl") is not None and not site_url(config["siteUrl"]): err("configuracion.siteUrl", "URL HTTPS inválida")
    if not isinstance(vacancies.get("jobs"), list):
        err("vacantes.jobs", "debe ser una lista")
        return errors
    seen_ids, seen_slugs = set(), set()
    for n, job in enumerate(vacancies["jobs"]):
        p = f"vacantes.jobs[{n}]"
        if not isinstance(job, dict): err(p, "objeto requerido"); continue
        for key, regex, seen in (("id", ID_RE, seen_ids), ("slug", SLUG_RE, seen_slugs)):
            value = job.get(key)
            if not isinstance(value, str) or not regex.fullmatch(value): err(f"{p}.{key}", "valor inseguro o inválido")
            elif value in seen: err(f"{p}.{key}", "duplicado")
            else: seen.add(value)
        if job.get("status") not in {"draft", "active", "closed"}: err(f"{p}.status", "estado inválido")
        if not isinstance(job.get("title"), str) or not job["title"].strip(): err(f"{p}.title", "obligatorio")
        if job.get("openings") is not None and (type(job["openings"]) is not int or job["openings"] < 1): err(f"{p}.openings", "entero positivo requerido")
        if job.get("workMode") != "presencial": err(f"{p}.workMode", "solo presencial en esta versión")
        if job.get("employmentType") is not None and job["employmentType"] not in EMPLOYMENT: err(f"{p}.employmentType", "tipo inválido")
        for key in ("datePosted", "validThrough", "updatedAt"):
            if job.get(key) is not None and not iso(job[key], date_only=(key == "datePosted")): err(f"{p}.{key}", "fecha ISO real con zona -06:00 requerida")
        posted, closes = iso(job.get("datePosted"), date_only=True), iso(job.get("validThrough"))
        if posted and closes and closes <= posted: err(f"{p}.validThrough", "debe ser posterior a publicación")
        for key in ("responsibilities", "skills", "conditions", "benefits"):
            value = job.get(key)
            if not isinstance(value, list) or any(not isinstance(x, str) or not x.strip() for x in value): err(f"{p}.{key}", "lista de textos requerida")
        if job.get("location") is not None and (not isinstance(job["location"], dict) or any(key not in LOCATION_KEYS for key in job["location"])): err(f"{p}.location", "campos no permitidos")
        app = job.get("application")
        if not isinstance(app, dict) or any(k not in APPLICATION_KEYS for k in app): err(f"{p}.application", "campos no permitidos")
        elif isinstance(app, dict):
            if app.get("formUrl") is not None and not is_https(app["formUrl"]): err(f"{p}.application.formUrl", "URL HTTPS requerida")
            if app.get("whatsappNumber") is not None and not WA_RE.fullmatch(str(app["whatsappNumber"])): err(f"{p}.application.whatsappNumber", "número internacional inválido")
            if app.get("whatsappMessage") is not None and not message_valid(app["whatsappMessage"]): err(f"{p}.application.whatsappMessage", "mensaje inválido")
        if job.get("directApply") not in (None, True, False): err(f"{p}.directApply", "booleano requerido")
        salary = job.get("salary")
        if salary is not None:
            if not isinstance(salary, dict) or salary.get("unitText") not in UNITS or salary.get("currency") != "USD": err(f"{p}.salary", "USD y período válido requeridos")
            else:
                vals = [salary.get(x) for x in ("value", "minValue", "maxValue")]
                numeric = lambda x: type(x) in (int, float) and x > 0
                if not ((numeric(vals[0]) and vals[1:] == [None, None]) or (vals[0] is None and numeric(vals[1]) and numeric(vals[2]) and vals[1] <= vals[2])): err(f"{p}.salary", "importe o rango numérico inválido")
        active = job.get("status") == "active" and not (closes and closes <= now)
        if active:
            for key in ("summary", "education", "experience", "schedule"):
                if not isinstance(job.get(key), str) or not job[key].strip(): err(f"{p}.{key}", "requerido para publicar; use 'No se exige' si está confirmado")
            if not job.get("responsibilities"): err(f"{p}.responsibilities", "funciones requeridas")
            if not posted: err(f"{p}.datePosted", "fecha original requerida")
            elif posted > now: err(f"{p}.datePosted", "no puede ser futura")
            effective_app, effective_loc = effective(job, company)
            if any(not isinstance(effective_loc.get(k), str) or not effective_loc[k].strip() for k in LOCATION_KEYS[:3]): err(f"{p}.location", "ubicación incompleta")
            form_ok = effective_app.get("formEnabled") is True and is_https(effective_app.get("formUrl"))
            wa_ok = effective_app.get("whatsappEnabled") is True and isinstance(effective_app.get("whatsappNumber"), str) and WA_RE.fullmatch(effective_app["whatsappNumber"]) and message_valid(effective_app.get("whatsappMessage"))
            if not (form_ok or wa_ok): err(f"{p}.application", "se requiere un canal válido")
    return errors


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--preview", action="store_true", help="acepta URL pública todavía pendiente")
    args = parser.parse_args()
    errors = validate(*read_data(), preview=args.preview)
    if errors:
        for error in errors: print(error)
        raise SystemExit(1)
    print("Datos válidos para" + (" vista previa" if args.preview else " producción"))


if __name__ == "__main__": main()
