"""Read-only Render entry point. Local LangGraph execution stays in api.py."""

import json
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from filing_checker.config import PROJECT_ROOT
from filing_checker.retrieval import read_passage, search_filings

app = FastAPI(title="FilingTrace", docs_url=None, redoc_url=None, openapi_url=None)
WEB = PROJECT_ROOT / "review"
BENCH = PROJECT_ROOT / "results" / "benchmark"
app.mount("/assets", StaticFiles(directory=WEB), name="assets")


def read_runs(root: Path) -> list[dict]:
    cases = {}
    for mode in ("full", "no_memory", "single_agent"):
        data = json.loads(
            (root / mode / "predictions.json").read_text(encoding="utf-8")
        )
        for record in data:
            case = cases.setdefault(
                record["id"],
                {"id": record["id"], "statement": record["statement"], "runs": {}},
            )
            if case["statement"] != record["statement"] or mode in case["runs"]:
                raise ValueError("Benchmark statement mismatch")
            case["runs"][mode] = {
                k: record[k]
                for k in ("system_verdict", "usage", "explanation", "evidence")
            }
    if len(cases) != 20 or any(len(case["runs"]) != 3 for case in cases.values()):
        raise ValueError("Incomplete benchmark")
    return list(cases.values())


CASES = read_runs(BENCH)


@app.middleware("http")
async def headers(request, call_next):
    response = await call_next(request)
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; object-src 'none'; base-uri 'none'; "
        "frame-ancestors 'none'; form-action 'self'"
    )
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


@app.get("/")
def home():
    return FileResponse(WEB / "index.html")


@app.get("/health")
def health():
    search_filings("revenue", per_filing=1)
    return {"service": "FilingTrace", "status": "ready", "cases": len(CASES)}


@app.get("/api/cases")
def cases():
    return CASES


@app.get("/api/search")
def search(q: str = Query(min_length=2, max_length=180)):
    try:
        return search_filings(q.strip())
    except ValueError as exc:
        raise HTTPException(422, "Enter a keyword or number.") from exc


@app.get("/api/passages/{key}")
def passage(key: str):
    try:
        row = read_passage(key)
    except ValueError as exc:
        raise HTTPException(404, "Passage not found.") from exc
    return row.model_dump(
        mode="json",
        include={"filing_id", "source_url", "text", "form", "pdf_page", "period_end"},
    )
