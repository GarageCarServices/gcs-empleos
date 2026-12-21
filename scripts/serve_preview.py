"""Sirve la vista previa bajo /gcs-empleos/ sin publicar archivos."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from shutil import copytree

from build import ROOT, build_site


def main():
    preview = build_site(preview=True)
    with TemporaryDirectory(prefix="gcs-preview-") as temp:
        serve_root = Path(temp)
        copytree(preview, serve_root / "gcs-empleos")
        handler = partial(SimpleHTTPRequestHandler, directory=str(serve_root))
        with ThreadingHTTPServer(("127.0.0.1", 8000), handler) as server:
            print("Vista previa: http://localhost:8000/gcs-empleos/", flush=True)
            print("Panel simulado: http://localhost:8000/gcs-empleos/admin/", flush=True)
            try: server.serve_forever()
            except KeyboardInterrupt: pass


if __name__ == "__main__": main()
