#!/usr/bin/env python3
"""One real analysis call + one Klein generation, matching the app request shapes.
Uses POLLINATIONS_API_KEY from the environment / ~/.config/pollinations/env only.
Never prints the key. Uses a clearly synthetic fixture, never a photo of a person.
"""
from __future__ import annotations

import base64
import json
import os
import sys
import time
import uuid
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent.parent
FIXTURE = Path(__file__).resolve().parent / "synthetic-ref.png"
OUT = Path(__file__).resolve().parent / "real-e2e-out"
GEN = "https://gen.pollinations.ai"
ANALYZE_MODEL = "openai/gpt-5.4-nano"
GENERATE_MODEL = "black-forest-labs/flux.2-klein-4b"
ORIGIN = "https://danieljbinns.github.io"
REFERER = "https://danieljbinns.github.io/character-reference-studio/"

SHOT_IDS = [
    "front-closeup", "front-full", "left-34-closeup", "right-34-closeup",
    "profile", "34-waist", "back-full",
]


def mask(s: str) -> str:
    import re
    return re.sub(r"sk_[A-Za-z0-9_\-]+", "sk_REDACTED", s or "")


def load_key() -> str:
    k = os.environ.get("POLLINATIONS_API_KEY") or ""
    if not k:
        envp = Path.home() / ".config/pollinations/env"
        if envp.exists():
            for line in envp.read_text().splitlines():
                if line.startswith("POLLINATIONS_API_KEY="):
                    k = line.split("=", 1)[1].strip().strip('"').strip("'")
    if not k:
        sys.exit("missing POLLINATIONS_API_KEY")
    return k


def http(method, url, headers=None, data=None, timeout=180):
    req = Request(url, data=data, headers=headers or {}, method=method)
    t0 = time.time()
    try:
        resp = urlopen(req, timeout=timeout)
        body = resp.read()
        return resp.status, dict(resp.headers.items()), body, time.time() - t0, None
    except HTTPError as e:
        body = e.read() if e.fp else b""
        return e.code, dict(e.headers.items()) if e.headers else {}, body, time.time() - t0, str(e)
    except Exception as e:
        return 0, {}, b"", time.time() - t0, f"{type(e).__name__}: {e}"


def usage(headers: dict) -> dict:
    out = {}
    for k, v in headers.items():
        lk = k.lower()
        if lk.startswith("x-usage-") or lk in ("x-model", "x-request-id", "x-ratelimit-remaining"):
            out[lk] = v
    return out


def pollen_from_usage(u: dict, kind: str) -> float:
    def f(name, default=0.0):
        try:
            return float(u.get(name, default) or 0)
        except ValueError:
            return 0.0
    if kind == "klein":
        # catalog: completionImageTokens 0.005 pollen each
        return f("x-usage-completion-image-tokens") * 0.005
    # gpt-5.4-nano: promptText 0.00000015, completion 0.0000009375; no published image token rate
    return (
        f("x-usage-prompt-text-tokens") * 0.00000015
        + f("x-usage-prompt-cached-tokens") * 0.000000015
        + f("x-usage-completion-text-tokens") * 0.0000009375
        + f("x-usage-prompt-image-tokens") * 0.00000015  # conservative fallback if present
    )


def data_url(path: Path) -> str:
    raw = path.read_bytes()
    b64 = base64.b64encode(raw).decode("ascii")
    return f"data:image/png;base64,{b64}"


def analyze_body(url: str) -> dict:
    prompt = (
        "Analyze 1 reference photo of one person or character.\n"
        "The seed shot list, in order, is:\n"
        + "\n".join(f"- {s}" for s in SHOT_IDS)
        + "\nReply with a single JSON object only, no markdown, with keys "
        "identity, photos, covered_shot_ids, next_needed_shot_ids. "
        "photos[0].shot_id MUST be one of: " + ", ".join(SHOT_IDS) + "."
    )
    return {
        "model": ANALYZE_MODEL,
        "messages": [
            {"role": "system", "content": "You label reference photos for a character dataset. Reply with strict JSON only."},
            {"role": "user", "content": [
                {"type": "text", "text": prompt},
                {"type": "text", "text": "Photo 0:"},
                {"type": "image_url", "image_url": {"url": url}},
            ]},
        ],
        "response_format": {"type": "json_object"},
        "max_tokens": 1500,
    }


def multipart(fields: list[tuple[str, str]], files: list[tuple[str, str, bytes, str]]) -> tuple[bytes, str]:
    boundary = "----CRSTest" + uuid.uuid4().hex
    chunks: list[bytes] = []
    for name, value in fields:
        chunks.append(
            f"--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n{value}\r\n".encode()
        )
    for name, filename, data, mime in files:
        chunks.append(
            (
                f"--{boundary}\r\n"
                f"Content-Disposition: form-data; name=\"{name}\"; filename=\"{filename}\"\r\n"
                f"Content-Type: {mime}\r\n\r\n"
            ).encode()
            + data
            + b"\r\n"
        )
    chunks.append(f"--{boundary}--\r\n".encode())
    return b"".join(chunks), f"multipart/form-data; boundary={boundary}"


def try_balance(key: str) -> dict | None:
    urls = [
        "https://enter.pollinations.ai/api/oauth/userinfo",
        "https://gen.pollinations.ai/v1/credits",
        "https://enter.pollinations.ai/api/usage",
        "https://gen.pollinations.ai/api/pollen",
    ]
    for url in urls:
        status, headers, body, elapsed, err = http(
            "GET", url,
            headers={"Authorization": f"Bearer {key}", "Accept": "application/json"},
            timeout=15,
        )
        text = mask(body.decode("utf-8", "replace"))
        if status == 200:
            try:
                return {"url": url, "data": json.loads(text)}
            except Exception:
                return {"url": url, "raw": text[:400]}
    return None


def main() -> int:
    if not FIXTURE.exists():
        sys.exit(f"missing fixture {FIXTURE}")
    OUT.mkdir(parents=True, exist_ok=True)
    key = load_key()
    summary: dict = {"analyze_model": ANALYZE_MODEL, "generate_model": GENERATE_MODEL, "fixture": str(FIXTURE.name)}

    bal = try_balance(key)
    if bal:
        summary["balance_probe"] = bal
        OUT.joinpath("balance-probe.json").write_text(json.dumps(bal, indent=2, default=str))

    # --- Analyze ---
    body = json.dumps(analyze_body(data_url(FIXTURE))).encode()
    status, headers, resp, elapsed, err = http(
        "POST", f"{GEN}/v1/chat/completions",
        headers={
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
            "Origin": ORIGIN,
            "Referer": REFERER,
            "Accept": "application/json",
        },
        data=body,
        timeout=90,
    )
    text = mask(resp.decode("utf-8", "replace"))
    u = usage(headers)
    analyze_cost = pollen_from_usage(u, "text")
    summary["analyze"] = {
        "status": status, "elapsed_s": round(elapsed, 3), "error": err,
        "usage": u, "estimated_pollen": analyze_cost, "body": text[:2500],
    }
    OUT.joinpath("analyze.json").write_text(json.dumps(summary["analyze"], indent=2))
    print(f"ANALYZE status={status} elapsed={elapsed:.2f}s usage={u} est_pollen={analyze_cost:.8f}", file=sys.stderr)
    if status != 200:
        print(json.dumps({"ok": False, "summary": summary}, indent=2, default=str))
        return 1

    # --- Generate (multipart, repeated image= would apply for multiple refs; one file here) ---
    prompt = (
        "Photograph of the same character as in the reference images. "
        "Exact framing: Front full body (Full body). Neutral, plain background. "
        "Even, natural lighting. Photorealistic. No text, no watermark, no logo. "
        "Keep the same identity as in the reference photos. "
        "This is a clearly synthetic painted figure, not a real person."
    )
    form, ctype = multipart(
        [
            ("model", GENERATE_MODEL),
            ("prompt", prompt),
            ("size", "768x1024"),
            ("seed", "20261201"),
            ("response_format", "b64_json"),
        ],
        [("image", "synthetic-ref.png", FIXTURE.read_bytes(), "image/png")],
    )
    status2, headers2, resp2, elapsed2, err2 = http(
        "POST", f"{GEN}/v1/images/edits",
        headers={
            "Authorization": f"Bearer {key}",
            "Content-Type": ctype,
            "Origin": ORIGIN,
            "Referer": REFERER,
            "Accept": "application/json",
        },
        data=form,
        timeout=180,
    )
    text2 = mask(resp2.decode("utf-8", "replace"))
    u2 = usage(headers2)
    gen_cost = pollen_from_usage(u2, "klein")
    saved = None
    try:
        j = json.loads(resp2.decode("utf-8", "replace"))
        data0 = (j.get("data") or [{}])[0]
        if data0.get("b64_json"):
            saved = OUT / "klein-front-full.png"
            saved.write_bytes(base64.b64decode(data0["b64_json"]))
    except Exception:
        j = None
    summary["generate"] = {
        "status": status2, "elapsed_s": round(elapsed2, 3), "error": err2,
        "usage": u2, "estimated_pollen": gen_cost,
        "saved": str(saved) if saved else None,
        "body": text2[:1500],
    }
    OUT.joinpath("generate.json").write_text(json.dumps(summary["generate"], indent=2))
    print(f"GENERATE status={status2} elapsed={elapsed2:.2f}s usage={u2} est_pollen={gen_cost:.6f} saved={saved}", file=sys.stderr)

    total = analyze_cost + gen_cost
    summary["estimated_pollen_total"] = total
    summary["ok"] = status == 200 and status2 == 200 and bool(saved)
    summary["under_budget"] = total <= 0.05
    OUT.joinpath("summary.json").write_text(json.dumps(summary, indent=2, default=str))
    # stdout: safe summary only
    print(json.dumps({
        "ok": summary["ok"],
        "analyze_status": status,
        "generate_status": status2,
        "analyze_model": ANALYZE_MODEL,
        "generate_model": GENERATE_MODEL,
        "estimated_pollen_total": total,
        "analyze_pollen": analyze_cost,
        "generate_pollen": gen_cost,
        "saved": str(saved) if saved else None,
        "analyze_usage": u,
        "generate_usage": u2,
        "balance_probe": (bal or {}).get("url"),
    }, indent=2, default=str))
    if not summary["ok"]:
        return 1
    if total > 0.05:
        print("WARNING: estimated spend exceeded 0.05 pollen", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
