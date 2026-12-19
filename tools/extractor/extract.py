#!/usr/bin/env python3
"""
Exam Prep Studio — data-lake extractor.

Turns raw material into JSON you can import in the app (Data lake → Import JSON).

  pyq     Previous-year question papers (PDF / TXT) → MCQs with answer keys
  source  Notes / books / web pages (PDF / TXT / URL) → source material the AI can use

Examples
  python tools/extractor/extract.py pyq "papers/*.pdf" --exam "GPSC Wireless PSI" -o out/pyqs.json
  python tools/extractor/extract.py source notes.pdf https://en.wikipedia.org/wiki/OSI_model -o out/sources.json

Question-paper parsing understands the common Indian formats:
  1. Question text ...          Q.1 / Q1) / 1) also work
  (A) option  (B) option ...    A. / a) / (1) also work
  Answer: (B)                   Ans: b / Correct option: 2 / an "Answer key" table at the end
Questions whose answer cannot be found are skipped (use --keep-unanswered to keep them
as source text instead), because a wrong answer key is worse than no question.
"""
from __future__ import annotations

import argparse
import glob
import json
import re
import sys
import time
from pathlib import Path

FORMAT = "examprep-datalake"


# ---------------------------------------------------------------- readers
def read_pdf(path: Path) -> str:
    try:
        from pypdf import PdfReader
    except ImportError:
        sys.exit("pypdf is missing: pip install -r tools/extractor/requirements.txt")
    reader = PdfReader(str(path))
    pages = []
    for page in reader.pages:
        pages.append(page.extract_text() or "")
    text = "\n".join(pages)
    if len(text.strip()) < 100:
        print(f"  ! {path.name}: almost no text — probably a scanned PDF. Run OCR first (e.g. ocrmypdf).", file=sys.stderr)
    return text


def read_url(url: str) -> tuple[str, str]:
    import urllib.request

    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (exam-prep-extractor)"})
    with urllib.request.urlopen(req, timeout=30) as r:
        html = r.read().decode(r.headers.get_content_charset() or "utf-8", errors="replace")
    try:
        from bs4 import BeautifulSoup

        soup = BeautifulSoup(html, "html.parser")
        for tag in soup(["script", "style", "nav", "header", "footer", "aside", "form", "noscript"]):
            tag.decompose()
        title = (soup.title.string or url).strip() if soup.title else url
        main = soup.find("main") or soup.find("article") or soup.body or soup
        text = main.get_text("\n")
    except ImportError:
        title = url
        text = re.sub(r"<(script|style)[\s\S]*?</\1>", " ", html, flags=re.I)
        text = re.sub(r"<[^>]+>", "\n", text)
    text = re.sub(r"\n\s*\n+", "\n\n", text)
    return title, text.strip()


def read_any(src: str) -> tuple[str, str]:
    if re.match(r"https?://", src):
        return read_url(src)
    p = Path(src)
    if p.suffix.lower() == ".pdf":
        return p.stem, read_pdf(p)
    return p.stem, p.read_text(encoding="utf-8", errors="replace")


def expand(inputs: list[str]) -> list[str]:
    out = []
    for i in inputs:
        if re.match(r"https?://", i):
            out.append(i)
            continue
        matches = glob.glob(i)
        if not matches:
            print(f"  ! no file matches {i}", file=sys.stderr)
        out.extend(sorted(matches))
    return out


# ---------------------------------------------------------------- MCQ parsing
# "1." / "1)" / "Q1." / "Q.1" / "Q 1" / "Question 1:" at the start of a line
Q_START = re.compile(r"^\s*(?:Q(?:ue(?:stion)?)?\s*[.\-]?\s*(\d{1,3})\s*[.):\-]?|(\d{1,3})\s*[.):])\s+(?=\S)", re.I | re.M)
OPT = re.compile(r"(?:^|\s)(?:\(([A-Da-d1-4])\)|([A-Da-d])[.)])\s+")
ANS_INLINE = re.compile(r"(?:ans(?:wer)?|correct\s+(?:answer|option))\s*[:.\-–]?\s*\(?([A-Da-d1-4])\)?", re.I)
KEY_PAIR = re.compile(r"(\d{1,3})\s*[.):\-–]?\s*\(?([A-Da-d])\)?(?=\s|,|$)")

LETTER = {"a": 0, "b": 1, "c": 2, "d": 3, "1": 0, "2": 1, "3": 2, "4": 3}


def answer_key(text: str) -> dict[int, int]:
    m = re.search(r"answer\s*key|answers\s*:|uttar\s*kunji|ઉત્તર|उत्तर\s*कुंजी", text, re.I)
    if not m:
        return {}
    key = {}
    for n, letter in KEY_PAIR.findall(text[m.end():]):
        key.setdefault(int(n), LETTER[letter.lower()])
    return key


def split_options(body: str) -> tuple[str, list[str]]:
    marks = list(OPT.finditer(body))
    # Need four markers that look like A,B,C,D (or 1-4) in order.
    seq = []
    for m in marks:
        label = (m.group(1) or m.group(2)).lower()
        idx = LETTER.get(label)
        if idx is None:
            continue
        if idx == len(seq):
            seq.append(m)
        elif idx == 0:
            seq = [m]
        if len(seq) == 4:
            break
    if len(seq) < 4:
        return body.strip(), []
    stem = body[: seq[0].start()].strip()
    options = []
    for i, m in enumerate(seq):
        end = seq[i + 1].start() if i + 1 < len(seq) else len(body)
        options.append(re.sub(r"\s+", " ", body[m.end(): end]).strip())
    return stem, options


def parse_mcqs(text: str, source: str) -> tuple[list[dict], int]:
    key = answer_key(text)
    # Cut the answer-key section off before splitting questions.
    cut = re.search(r"answer\s*key|उत्तर\s*कुंजी", text, re.I)
    body_text = text[: cut.start()] if cut and key else text
    # Keep only question numbers that run in sequence (1, 2, 3 …) so numbered
    # statements inside a question ("1. Hub works at…") are not taken as new questions.
    starts, expected = [], None
    for m in Q_START.finditer(body_text):
        n = int(m.group(1) or m.group(2))
        if expected is None or n == expected:
            starts.append(m)
            expected = n + 1
    questions, skipped = [], 0
    for i, m in enumerate(starts):
        n = int(m.group(1) or m.group(2))
        block = body_text[m.end(): starts[i + 1].start() if i + 1 < len(starts) else len(body_text)]
        ans = None
        am = ANS_INLINE.search(block)
        if am:
            ans = LETTER[am.group(1).lower()]
            block = block[: am.start()]
        elif n in key:
            ans = key[n]
        stem, options = split_options(block)
        if len(options) != 4 or not stem:
            continue
        if ans is None:
            skipped += 1
            continue
        options[-1] = re.split(r"\n\s*(?:explanation|solution)\s*[:.]", options[-1], flags=re.I)[0].strip()
        questions.append(
            {
                "q": re.sub(r"[ \t]+", " ", stem).strip(),
                "options": options,
                "answer": ans,
                "explanation": "",
                "difficulty": "medium",
                "format": guess_format(stem),
                "topic": "",
                "trap": "",
                "source": source,
            }
        )
    return questions, skipped


def guess_format(stem: str) -> str:
    s = stem.lower()
    if "assertion" in s:
        return "assertion-reason"
    if "list-i" in s or "list i" in s or "match" in s:
        return "match"
    if "statement" in s:
        return "multi-statement" if re.search(r"\b(1|i)\b.*\b(2|ii)\b.*\b(3|iii)\b", s) else "statement"
    if re.search(r"\bnot\b|\bexcept\b|incorrect", s):
        return "not-except"
    if re.search(r"\d+\s*(hz|khz|mhz|v|ma|ohm|db|bits?|bytes?|m/s)\b|calculate|find the", s):
        return "numerical"
    return "direct"


# ---------------------------------------------------------------- commands
def item(kind: str, title: str, data: dict, language: str) -> dict:
    now = int(time.time() * 1000)
    return {
        "type": kind,
        "mode": "chapter",
        "language": language,
        "scope": {"chapterIds": [], "topicIds": []},
        "title": title,
        "data": data,
        "sites": ["extractor"],
        "createdAt": now,
        "updatedAt": now,
    }


def cmd_pyq(args) -> list[dict]:
    items = []
    for src in expand(args.inputs):
        title, text = read_any(src)
        source = args.exam or title
        year = re.search(r"(19|20)\d{2}", title)
        if year and year.group(0) not in source:
            source = f"{source} {year.group(0)}"
        qs, skipped = parse_mcqs(text, source)
        print(f"  {title}: {len(qs)} MCQs" + (f", {skipped} skipped (no answer found)" if skipped else ""))
        if qs:
            items.append(item("pyq", f"PYQ: {source}", {"title": source, "questions": qs}, args.language))
        if args.keep_unanswered and (skipped or not qs):
            items.append(item("source", f"Paper text: {title}", {"text": text}, args.language))
    return items


def cmd_source(args) -> list[dict]:
    items = []
    for src in expand(args.inputs):
        try:
            title, text = read_any(src)
        except Exception as e:  # keep going with the other inputs
            print(f"  ! {src}: {e}", file=sys.stderr)
            continue
        text = text[: args.max_chars]
        print(f"  {title}: {len(text):,} chars")
        items.append(item("source", title[:120], {"text": text, "from": src}, args.language))
    return items


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name in ("pyq", "source"):
        p = sub.add_parser(name)
        p.add_argument("inputs", nargs="+", help="files, globs or URLs")
        p.add_argument("-o", "--out", default=f"tools/extractor/out/{name}.json")
        p.add_argument("--language", default="english", choices=["english", "hindi", "hinglish"])
        if name == "pyq":
            p.add_argument("--exam", help='exam name used as the PYQ source, e.g. "GPSC Wireless PSI"')
            p.add_argument("--keep-unanswered", action="store_true", help="also store the raw paper text as source material")
        else:
            p.add_argument("--max-chars", type=int, default=200_000)
    args = ap.parse_args()

    items = cmd_pyq(args) if args.cmd == "pyq" else cmd_source(args)
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps({"format": FORMAT, "version": 1, "items": items}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Wrote {len(items)} items -> {out}  (import it in the app: Data lake -> Import JSON)")


if __name__ == "__main__":
    main()
