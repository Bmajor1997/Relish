"""Check the production HTTPS endpoints without sending credentials or making AI requests."""
import json
import sys
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, build_opener


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, message, headers, newurl):
        return None


def check_backend(base):
    client = build_opener(NoRedirect())
    for path, expected in (("/healthz", 200), ("/privacy", 200), ("/terms", 200), ("/api/allowance", 401)):
        try:
            response = client.open(base.rstrip("/") + path, timeout=10)
        except HTTPError as error:
            response = error
        with response:
            if response.status != expected:
                raise ValueError(f"{path} returned HTTP {response.status}; expected {expected}")
            if path == "/healthz" and json.loads(response.read(4096)).get("ok") is not True:
                raise ValueError("/healthz did not report a healthy service")
            if path in ("/privacy", "/terms") and response.headers.get_content_type() != "text/html":
                raise ValueError(f"{path} did not return HTML")
        print(f"{path} returned HTTP {expected}")


if __name__ == "__main__":
    try:
        check_backend(sys.argv[1])
    except (OSError, ValueError, AttributeError) as error:
        raise SystemExit(f"Play backend preflight failed: {error}") from error
