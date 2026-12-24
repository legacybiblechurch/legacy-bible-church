#!/usr/bin/env python3
"""Puts a sermon on the sermons page, the podcast feed and the church app, but only after Quaid has reviewed it.

Recordings are edited first. When a sermon's audio is finished, the person who edited it moves it into the shared
Drive folder "Legacy Media Team/Sermon Recordings/Ready to post". NOTHING IS POSTED FROM THERE BY ITSELF (Quaid,
2026-12-21). This script (run on the Mac every 30 minutes by launchd, scripts/sermons.plist) only moves a new file
on into "Sermon Recordings/Waiting for review" and stops.

Quaid reviews each one: the date, title and passage are checked against that Sunday's worship guide and written
the way the 2011 to 2024 sermons are ("Victory over Anxiety, Philippians 4:4-9": title, comma, passage with a
colon as John 17:6-19 has, never a full stop (Quaid, 2026-12-21), "Pt 2" inside the title, and one sentence about the sermon under it). Then it is posted by hand with --approve, which uploads the audio to the
church's archive.org sermon collection and adds it to feed.xml and sermons.html in date order, in the one list
from 2011 to today. The app reads feed.xml. After posting the file moves to "Sermon Recordings/Posted".

What is waiting:  ~/.lbc/sermons-venv/bin/python scripts/publish_sermons.py --list
Post one:         ~/.lbc/sermons-venv/bin/python scripts/publish_sermons.py --approve "part of the file name" \
                      --date 2026-09-13 --title "The Master's Design for His Possessions" --passage "Matthew 25:14-30" \\
                      --desc "The one sentence that sits under the title."
                  (add --dry-run to see what it would do first)
Log:              ~/Library/Logs/lbc-sermons.log
Done list:        ~/.lbc/sermons-published.json

File types: .m4a and .mp3 as they are. Worship Control records the sermon by itself in Chrome and saves
"YYYY-MM-DD Sermon.m4a" (an mp4 written in pieces as it records): macOS's own afconvert rewrites that as an
ordinary .m4a first so every podcast app shows its length and can skip around. Older Chrome saves .webm and
other tools .ogg: those become .m4a with ffmpeg when the Mac has it, and otherwise go up as they are.
"""

from __future__ import annotations

import argparse
import datetime as dt
import html
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.parse
import urllib.request
from pathlib import Path

HOME = Path.home()
BASE = HOME / "Claude/Projects/Legacy Bible Church"
SITE = BASE / "church-website"
WORSHIP = BASE / "worship"
FOLDER = HOME / "Library/CloudStorage/GoogleDrive-legacybiblechurchadmin@gmail.com/My Drive/Legacy Media Team/Sermon Recordings/Ready to post"
REVIEW = FOLDER.parent / "Waiting for review"
POSTED = FOLDER.parent / "Posted"
STATE = HOME / ".lbc/sermons-published.json"
IA = HOME / ".lbc/sermons-venv/bin/ia"
ITEM = "legacy-bible-church-sermons-todd-barnett"
DOWNLOAD = f"https://archive.org/download/{ITEM}/"
AUDIO = (".m4a", ".mp3", ".webm", ".ogg")
TYPES = {".m4a": "audio/x-m4a", ".mp3": "audio/mpeg", ".webm": "audio/webm", ".ogg": "audio/ogg"}
AFCONVERT = Path("/usr/bin/afconvert")


def log(msg: str) -> None:
    print(f"{dt.datetime.now():%Y-%m-%d %H:%M} {msg}", flush=True)


def git(repo: Path, *args: str) -> str:
    return subprocess.run(["git", "-C", str(repo), *args], check=True, capture_output=True, text=True).stdout


# ---------- which files are new ----------
def sunday_of(name: str) -> dt.date | None:
    """The date in a file name: October 4, 2026, 12:06:26, 12-06-2026, 2026-12-06 or 12.06.26. A date that is not a Sunday is refused."""
    months = "january february march april may june july august september october november december".split()
    w = re.search(r"\b(" + "|".join(months) + r")\s+(\d{1,2}),?\s+(20\d\d)", name, re.I)
    m = re.search(r"(20\d\d)[-._ ](\d{1,2})[-._ ](\d{1,2})", name)
    if w:
        y, mo, d = int(w.group(3)), months.index(w.group(1).lower()) + 1, int(w.group(2))
    elif m:
        y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
    else:
        m = re.search(r"(\d{1,2})[:/._-](\d{1,2})[:/._-](\d{2,4})", name)
        if not m:
            return None
        mo, d, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
        y = y + 2000 if y < 100 else y
    try:
        day = dt.date(y, mo, d)
    except ValueError:
        return None
    return day if day.weekday() == 6 else None


def settled(p: Path) -> bool:
    """A file still being copied in changes size; wait until it has sat still for 10 minutes."""
    try:
        return time.time() - p.stat().st_mtime > 600
    except OSError:
        return False


def kind(p: Path) -> str:
    """What an audio file is by its first bytes, for a file saved with no .mp3 or .m4a on its name."""
    try:
        with p.open("rb") as f:
            head = f.read(12)
    except OSError:
        return ""
    if head[:3] == b"ID3" or (len(head) > 1 and head[0] == 0xFF and head[1] & 0xE0 == 0xE0):
        return ".mp3"
    if head[4:8] == b"ftyp":
        return ".m4a"
    return ""


def name_ending(folder: Path) -> None:
    """A sermon saved without an ending gets it, so it is seen. The words in the name stay as they are."""
    for p in sorted(folder.iterdir()):
        if p.is_file() and settled(p) and not p.name.startswith(".") and p.suffix.lower() not in AUDIO + (".txt",):
            ext = kind(p)
            if ext and not (folder / (p.name + ext)).exists():
                p.rename(folder / (p.name + ext))
                log(f"added {ext} to the name: {p.name}")


def candidates(folder: Path = FOLDER) -> list[Path]:
    if not folder.is_dir():
        if folder == FOLDER:
            log(f"Drive folder not found: {folder}")
        return []
    name_ending(folder)
    out = []
    for p in sorted(folder.iterdir()):
        n = p.name.lower()
        if p.suffix.lower() in AUDIO and not n.startswith("."):
            out.append(p)
    return out


def key(p: Path) -> str:
    try:
        return f"{p.name}|{p.stat().st_size}"
    except OSError:
        return p.name


def done() -> dict:
    try:
        return json.loads(STATE.read_text())
    except (OSError, ValueError):
        return {}


# ---------- what the sermon was ----------
def sermon_for(day: dt.date) -> dict | None:
    """The sermon item of the last Studio save made for that Sunday."""
    want = day.isoformat()
    for sha in git(WORSHIP, "log", "--format=%H", "-n", "400", "origin/main", "--", "js/worship-service.js").split():
        src = git(WORSHIP, "show", f"{sha}:js/worship-service.js")
        m = re.search(r'WORSHIP_FOR\s*=\s*"([^"]+)"', src)
        if not m or m.group(1) != want:
            continue
        j = re.search(r"WORSHIP_SERVICE\s*=\s*(\[.*?\]);\s*\n", src, re.S)
        if not j:
            continue
        try:
            items = json.loads(j.group(1))
        except ValueError:
            continue
        for it in items:
            if it.get("type") == "sermon" and (it.get("title") or it.get("passage")):
                return {"title": (it.get("title") or "").strip(), "passage": (it.get("passage") or "").strip()}
    return None


# ---------- archive.org ----------
def remote_name(day: dt.date, passage: str, ext: str) -> str:
    # same pattern as the 2011 to 2024 files: "2024.12.08 1 Corinthians 12.mp3", with ":" in verses as "."
    safe = re.sub(r"[^A-Za-z0-9 .\-]", "", passage.replace(":", ".")).strip() or "Sermon"
    return f"{day:%Y.%m.%d} {safe}{ext}"


def online(url: str) -> bool:
    try:
        req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": "legacy-sermons"})
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status == 200
    except Exception:
        return False


def upload(path: Path, name: str, dry: bool) -> str:
    url = DOWNLOAD + urllib.parse.quote(name)
    if online(url):
        return url
    if dry:
        log(f"would upload {path.name} as {name}")
        return url
    subprocess.run([str(IA), "upload", ITEM, str(path), f"--remote-name={name}", "--no-derive", "--retries", "5"],
                   check=True, capture_output=True, text=True)
    for _ in range(30):  # archive.org can take a few minutes to serve a new file
        if online(url):
            return url
        time.sleep(20)
    raise RuntimeError(f"uploaded but not served yet: {url}")


# ---------- getting a file ready to upload ----------
def ffmpeg() -> str | None:
    # launchd runs this with a short PATH, so look where Homebrew puts it too
    for c in (shutil.which("ffmpeg"), "/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg"):
        if c and Path(c).exists():
            return c
    return None


def fragmented(p: Path) -> bool:
    """Chrome's recorder writes an mp4 in pieces (an mvex box near the top). Players then may not know its length."""
    try:
        with p.open("rb") as f:
            return b"mvex" in f.read(65536)
    except OSError:
        return False


def prepare(p: Path, work: Path) -> Path:
    """The file to upload: the original, or an ordinary .m4a made from it in a temp folder. The original is never changed."""
    ext = p.suffix.lower()
    out = work / (p.stem + ".m4a")
    try:
        if ext in (".webm", ".ogg"):
            ff = ffmpeg()
            if not ff:
                log(f"no ffmpeg on this Mac: {p.name} goes up as {ext}")
                return p
            subprocess.run([ff, "-nostdin", "-y", "-i", str(p), "-vn", "-c:a", "aac", "-b:a", "128k", str(out)],
                           check=True, capture_output=True)
            return out
        if ext == ".m4a" and fragmented(p) and AFCONVERT.exists():
            subprocess.run([str(AFCONVERT), "-f", "m4af", "-d", "aac", "-b", "128000", str(p), str(out)],
                           check=True, capture_output=True)
            return out
    except (subprocess.CalledProcessError, OSError) as e:
        log(f"could not convert {p.name}, uploading it as it is: {e}")
    return p


# ---------- feed.xml and sermons.html ----------
def label(s: dict) -> str:
    return f'{s["title"]}, {s["passage"]}' if s["title"] and s["passage"] else (s["title"] or s["passage"])


def add_to_feed(text: str, day: dt.date, s: dict, url: str, ext: str) -> str:
    if f'url="{url}"' in text:
        return text
    e = html.escape
    about = s.get("desc") or f"A sermon on {s['passage'] or s['title']}."
    item = (f"    <item>\n      <title>{e(label(s))}</title>\n      <itunes:title>{e(label(s))}</itunes:title>\n"
            f"      <description>{e(about)}</description>\n"
            f"      <itunes:summary>{e(about)}</itunes:summary>\n"
            f"      <pubDate>{day:%a, %d %b %Y} 10:00:00 +0000</pubDate>\n"
            f'      <enclosure url="{e(url)}" type="{TYPES[ext]}" length="0"/>\n'
            f'      <guid isPermaLink="false">{e(url)}</guid>\n    </item>\n')
    # newest first: before the first item that is older
    for m in re.finditer(r"    <item>\n.*?<pubDate>([^<]+)</pubDate>.*?</item>\n", text, re.S):
        if dt.datetime.strptime(m.group(1)[:16], "%a, %d %b %Y").date() < day:
            return text[: m.start()] + item + text[m.start():]
    end = text.index("  </channel>")
    return text[:end] + item + text[end:]


def add_to_page(text: str, day: dt.date, s: dict, url: str) -> str:
    if f'data-url="{url}"' in text:
        return text
    li = (f'<li class="sermon-item" data-url="{html.escape(url)}"><span class="sermon-date">{day:%B} {day.day}, {day.year}</span>'
          f'<span class="sermon-title">{html.escape(label(s))}</span>'
          '<button class="play-btn" onclick="playSermon(this)" title="Play">&#9654;</button>'
          + (f'<span class="sermon-desc">{html.escape(s["desc"])}</span>' if s.get("desc") else "") + '</li>\n')
    year = str(day.year)
    g = re.search(r'<span[^>]*class="year-label">' + year + r"</span>", text)
    if not g:
        first = text.index('<div class="year-group">')
        group = ('<div class="year-group">\n  <button class="year-toggle" aria-expanded="false">\n'
                 f'    <span class="year-label">{year}</span>\n    <span class="year-count">0 sermons</span>\n'
                 '    <span class="year-arrow">▾</span>\n  </button>\n  <ul class="year-sermons" hidden>\n  </ul>\n</div>\n        ')
        text = text[:first] + group + text[first:]
        g = re.search(r'<span[^>]*class="year-label">' + year + r"</span>", text)
    ul = text.index('<ul class="year-sermons" hidden>\n', g.end()) + len('<ul class="year-sermons" hidden>\n')
    close = text.index("  </ul>", ul)
    pos = ul
    for m in re.finditer(r'<li class="sermon-item".*?<span[^>]*class="sermon-date">([^<]+)</span>.*?</li>\n', text[ul:close]):
        if dt.datetime.strptime(m.group(1), "%B %d, %Y").date() < day:
            break
        pos = ul + m.end()
    text = text[:pos] + li + text[pos:]
    # the year's count
    c = re.compile(r'(<span[^>]*class="year-count">)(\d+)( sermons?)(</span>)')
    cm = c.search(text, g.end())
    n = int(cm.group(2)) + 1
    return text[: cm.start()] + f"{cm.group(1)}{n} sermon{'s' if n != 1 else ''}{cm.group(4)}" + text[cm.end():]


# ---------- the run ----------
def move(p: Path, folder: Path) -> Path | None:
    folder.mkdir(exist_ok=True)
    target = folder / p.name
    if target.exists():
        target = folder / f"{p.stem} ({dt.date.today():%Y-%m-%d}){p.suffix}"
    try:
        p.rename(target)
        return target
    except OSError as e:
        log(f"could not move {p.name} to {folder.name}: {e}")
        return None


def hold() -> int:
    """The every-30-minutes run: a finished file leaves "Ready to post" for "Waiting for review". Nothing is posted."""
    for p in candidates():
        if settled(p) and move(p, REVIEW):
            log(f"waiting for Quaid's review: {p.name}")
    return 0


def waiting() -> int:
    files = candidates(REVIEW)
    for p in files:
        day = sunday_of(p.name)
        guess = sermon_for(day) if day else None  # only a hint: the worship guide decides
        print(f"{p.name}\n    date in the name: {day or 'none'}\n    the Studio has for that day: {label(guess) if guess else 'nothing'}")
    print(f"{len(files)} waiting for review")
    return 0


def approve(a: argparse.Namespace) -> int:
    """Quaid said yes to this one, with the date, title and passage as they should read."""
    hits = [p for p in candidates(REVIEW) + candidates() if a.approve.lower() in p.name.lower()]
    if len(hits) != 1:
        print(f'"{a.approve}" matches {len(hits)} files: ' + "; ".join(p.name for p in hits))
        return 1
    p = hits[0]
    try:
        day = dt.date.fromisoformat(a.date or "")
    except ValueError:
        print("--date is needed, as 2026-09-13")
        return 1
    # the page and feed show a colon; only the audio file's name keeps the full stop (remote_name)
    s = {"title": (a.title or "").strip(), "passage": re.sub(r"(?<=\d)\.(?=\d)", ":", (a.passage or "").strip()), "desc": (a.desc or "").strip()}
    if not label(s):
        print("--title or --passage is needed")
        return 1
    git(SITE, "pull", "-q", "--rebase", "--autostash")
    with tempfile.TemporaryDirectory() as work:
        src = prepare(p, Path(work))
        ext = src.suffix.lower()
        url = upload(src, remote_name(day, s["passage"] or s["title"], ext), a.dry_run)
    feed, page = SITE / "feed.xml", SITE / "sermons.html"
    f2 = add_to_feed(feed.read_text(), day, s, url, ext)
    p2 = add_to_page(page.read_text(), day, s, url)
    if a.dry_run:
        log(f"would add {day} {label(s)} -> {url}")
        return 0
    feed.write_text(f2)
    page.write_text(p2)
    git(SITE, "add", "feed.xml", "sermons.html")
    # A run whose push failed left its commit behind; commit only when something is staged, then push (pull and retry once).
    if subprocess.run(["git", "-C", str(SITE), "diff", "--cached", "--quiet"]).returncode != 0:
        git(SITE, "commit", "-q", "-m", f"sermons: {day} {label(s)}")
    try:
        git(SITE, "push", "-q")
    except subprocess.CalledProcessError:
        git(SITE, "pull", "-q", "--rebase", "--autostash")
        git(SITE, "push", "-q")
    state = done()
    state[key(p)] = {"date": day.isoformat(), "url": url, "title": label(s)}
    STATE.write_text(json.dumps(state, indent=1))
    log(f"published {day} {label(s)}")
    move(p, POSTED)
    return 0


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--list", action="store_true", help="what is waiting for review")
    ap.add_argument("--approve", metavar="FILE", help="post this one: part of its file name")
    ap.add_argument("--date", help="the day it was preached, 2026-09-13")
    ap.add_argument("--title")
    ap.add_argument("--passage", help='with a colon: "Matthew 25:14-30"')
    ap.add_argument("--desc", help="the one sentence under the title, from the worship guide")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    if a.list:
        return waiting()
    if a.approve:
        return approve(a)
    return 0 if a.dry_run else hold()


if __name__ == "__main__":
    sys.exit(main())
