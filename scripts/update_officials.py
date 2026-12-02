#!/usr/bin/env python3
"""Keep data/officials.json current. Run weekly by the "Refresh officials" GitHub Action.

Changes the file by itself (source: the public-domain unitedstates/congress-legislators data):
  - U.S. senators, by state
  - Speaker of the House
  - President and Vice President

Never changes, only reports (written to the --flags file, which the Action turns into an issue):
  - Governors, compared with the National Governors Association roster
  - Chief Justice, compared with Wikidata
  - anything that looks wrong in the sources above

USCIS itself is not checked here: uscis.gov refuses automated requests. See README.

    python3 scripts/update_officials.py                  # fetch everything
    python3 scripts/update_officials.py --offline DIR    # use files saved in DIR (for tests):
        legislators-current.json, executive.json, nga.html, chief-justice.json (any may be missing)
"""
import argparse
import datetime
import json
import os
import pathlib
import re
import sys
import unicodedata
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
OFFICIALS = ROOT / "data" / "officials.json"
UA = "TRPL-CitizenshipTest/1.0 (+https://github.com/Theodore-Roosevelt-Presidential-Library/CitizenshipTest)"
LEGISLATORS = "https://unitedstates.github.io/congress-legislators/legislators-current.json"
EXECUTIVE = "https://unitedstates.github.io/congress-legislators/executive.json"
NGA = "https://www.nga.org/governors/"
WIKIDATA = "https://query.wikidata.org/sparql"
CJ_QUERY = ("SELECT ?pLabel WHERE { ?p wdt:P31 wd:Q5; p:P39 ?s. ?s ps:P39 wd:Q11147. "
            "FILTER NOT EXISTS { ?s pq:P582 ?e } "
            'SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }')
OFFICES = ["president", "vicePresident", "speaker", "chiefJustice"]
TODAY = os.environ.get("CIVICS_TODAY") or datetime.date.today().isoformat()   # CIVICS_TODAY is for tests


# ---------- fetching ----------
def fetch(url, accept=None):
    req = urllib.request.Request(url, headers={"User-Agent": UA, **({"Accept": accept} if accept else {})})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read().decode("utf-8", "replace")


def source(name, url, offline, accept=None):
    """Return the text of one source, or None with a note if it could not be read."""
    try:
        if offline:
            p = pathlib.Path(offline) / name
            return p.read_text(encoding="utf-8") if p.exists() else None
        return fetch(url, accept)
    except Exception as e:  # a source being down must not stop the others
        print("Could not read %s: %s" % (name, e))
        return None


# ---------- names ----------
def norm(name):
    s = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"[.'`]", "", s)          # "J.D." and "JD" are the same name
    s = re.sub(r"[^a-z\s-]", " ", s)
    return [t for t in s.split() if len(t) > 1 and t not in ("jr", "sr", "ii", "iii", "iv")]


def same_person(a, b):
    """Loose match: same last name and same first initial ('Dan McKee' = 'Daniel McKee')."""
    x, y = norm(a), norm(b)
    return bool(x and y) and x[-1] == y[-1] and x[0][0] == y[0][0]


def display(person):
    n = person["name"]
    return ("%s %s" % (n.get("nickname") or n["first"], n["last"])).strip()


# ---------- automatic: senators ----------
def update_senators(officials, people, flags):
    states = set(officials["states"]) - {"DC"}
    senators = {}
    for p in people:
        term = p["terms"][-1]
        if term["type"] == "sen" and term["state"] in states:
            name = p["name"].get("official_full") or (p["name"]["first"] + " " + p["name"]["last"])
            senators.setdefault(term["state"], []).append(name)
    for st in senators:
        senators[st].sort()
    missing = sorted(states - set(senators))
    over = sorted(st for st, names in senators.items() if len(names) > 2)
    total = sum(len(v) for v in senators.values())
    if missing or over or total < 90:
        flags.append("Senators not updated: the source looks wrong (no senators: %s; more than two: %s; total %d)." % (missing, over, total))
        return []
    old, changes = officials.get("senators", {}), []
    for st in sorted(states):
        if old.get(st) != senators.get(st):
            changes.append("Senators, %s: %s → %s" % (st, ", ".join(old.get(st, [])) or "none", ", ".join(senators[st])))
    if changes:
        officials["senators"] = dict(sorted(senators.items()))
    officials["senatorsChecked"] = TODAY
    return changes


# ---------- automatic: Speaker, President, Vice President ----------
def current_speaker(people):
    found = []
    for p in people:
        for role in p.get("leadership_roles", []):
            if role.get("title") == "Speaker of the House" and role.get("start", "") <= TODAY and (not role.get("end") or role["end"] > TODAY):
                found.append((role["start"], p))
    return sorted(found, key=lambda x: x[0])[-1][1] if found else None


def current_executive(execs, kind):
    found = []
    for p in execs:
        for term in p["terms"]:
            if term["type"] == kind and term["start"] <= TODAY < term["end"]:
                found.append((term["start"], p))
    return sorted(found, key=lambda x: x[0])[-1][1] if found else None


def set_office(officials, office, person, label):
    """Put a new person in a national office. Returns a change line, or None if it is the same person."""
    entry = officials["national"][office]
    new = display(person)
    if norm(entry["name"])[-1] == norm(new)[-1]:
        return None
    old = entry["name"]
    entry["name"] = new
    entry["accepted"] = [new, person["name"]["last"]]
    if not any(same_person(old, w) for w in entry["wrong"]):
        entry["wrong"].insert(0, old)   # the person who just left is a good wrong choice
    return "%s: %s → %s" % (label, old, new)


def repair_wrong_choices(officials):
    """No wrong choice may be the right answer to its own question; keep three per question."""
    nat, notes = officials["national"], []
    for office in OFFICES:
        entry = nat[office]
        kept = [w for w in entry["wrong"] if not same_person(w, entry["name"])]
        if len(kept) != len(entry["wrong"]):
            notes.append("Removed the current %s from that question's wrong choices." % office)
        for other in OFFICES:   # top up from people who hold the other offices
            cand = nat[other]["name"]
            if len(kept) >= 3:
                break
            if other != office and not same_person(cand, entry["name"]) and not any(same_person(cand, w) for w in kept):
                kept.append(cand)
        entry["wrong"] = kept[:3] if len(kept) >= 3 else kept
    return notes


# ---------- report only: governors and Chief Justice ----------
def governor_now(state):
    nxt = state.get("governorNext")
    return nxt["name"] if nxt and TODAY >= nxt["from"] else state["governor"]


def check_governors(officials, html, flags):
    slugs = {s["name"].lower().replace(" ", "-"): code for code, s in officials["states"].items() if code != "DC"}
    listed = {}
    for slug, inner in re.findall(r'href="https://www\.nga\.org/governors/([a-z-]+)/"[^>]*>(.*?)</a>', html, flags=re.S):
        text = re.sub(r"\s+", " ", re.sub(r"<[^>]+>|\\+", " ", inner)).strip()
        m = re.search(r"Gov\.\s+(.+)$", text)
        if m and slug in slugs:
            listed[slugs[slug]] = m.group(1).strip()
    if len(listed) < 50:
        flags.append("Governors not checked: the NGA page listed %d of 50 states (its layout may have changed)." % len(listed))
        return
    for code in sorted(listed):
        ours, state = governor_now(officials["states"][code]), officials["states"][code]
        if not same_person(ours, listed[code]):
            nxt = state.get("governorNext")
            hint = " (%s is scheduled here from %s)" % (nxt["name"], nxt["from"]) if nxt else ""
            flags.append("Governor of %s: this site says **%s**, the NGA roster says **%s**%s." % (state["name"], ours, listed[code], hint))
    for code, state in sorted(officials["states"].items()):
        nxt = state.get("governorNext")
        if nxt and TODAY >= nxt["from"] and code in listed and same_person(nxt["name"], listed[code]):
            flags.append("Tidy up %s: %s is in office. Move the name into `governor` and delete `governorNext`." % (state["name"], nxt["name"]))


def check_chief_justice(officials, text, flags):
    try:
        names = [b["pLabel"]["value"] for b in json.loads(text)["results"]["bindings"]]
    except Exception:
        flags.append("Chief Justice not checked: Wikidata's answer could not be read.")
        return
    ours = officials["national"]["chiefJustice"]["name"]
    if names and not any(same_person(ours, n) for n in names):
        flags.append("Chief Justice: this site says **%s**, Wikidata says **%s**." % (ours, ", ".join(names)))


# ---------- main ----------
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--offline", help="folder of saved source files to use in place of the network")
    ap.add_argument("--flags", default="", help="write things a person should review to this file")
    ap.add_argument("--file", default=str(OFFICIALS), help="officials file to update")
    args = ap.parse_args()

    path = pathlib.Path(args.file)
    officials = json.loads(path.read_text(encoding="utf-8"))
    before = json.dumps(officials, sort_keys=True)
    changes, flags = [], []

    leg = source("legislators-current.json", LEGISLATORS, args.offline)
    if leg:
        people = json.loads(leg)
        changes += update_senators(officials, people, flags)
        speaker = current_speaker(people)
        if speaker:
            c = set_office(officials, "speaker", speaker, "Speaker of the House")
            changes += [c] if c else []
        else:
            flags.append("No Speaker of the House is listed in the Congress data right now. This site still says **%s**." % officials["national"]["speaker"]["name"])
    else:
        flags.append("Senators and Speaker not checked: the Congress data could not be read.")

    ex = source("executive.json", EXECUTIVE, args.offline)
    if ex:
        execs = json.loads(ex)
        for office, kind, label in (("president", "prez", "President"), ("vicePresident", "viceprez", "Vice President")):
            person = current_executive(execs, kind)
            if person:
                c = set_office(officials, office, person, label)
                changes += [c] if c else []
            else:
                flags.append("No %s is listed in the executive data right now. This site still says **%s**." % (label, officials["national"][office]["name"]))
    else:
        flags.append("President and Vice President not checked: the executive data could not be read.")

    notes = repair_wrong_choices(officials)

    nga = source("nga.html", NGA, args.offline)
    if nga:
        check_governors(officials, nga, flags)
    elif not args.offline:
        flags.append("Governors not checked: the NGA roster could not be read.")

    cj = source("chief-justice.json", WIKIDATA + "?" + urllib.parse.urlencode({"query": CJ_QUERY}), args.offline, "application/sparql-results+json")
    if cj:
        check_chief_justice(officials, cj, flags)
    elif not args.offline:
        flags.append("Chief Justice not checked: Wikidata could not be read.")

    national_changed = any(not c.startswith("Senators") for c in changes)
    if national_changed:
        officials["checked"] = TODAY
        flags.insert(0, "Changed automatically, please confirm against https://www.uscis.gov/citizenship/testupdates: " + "; ".join(c for c in changes if not c.startswith("Senators")) + ". USCIS may list the name in a different form (a middle initial, a nickname); adjust `name` and `accepted` to match.")

    # senatorsChecked moves every run; only write the file when something real changed.
    after = dict(officials)
    if json.dumps({**after, "senatorsChecked": ""}, sort_keys=True) != json.dumps({**json.loads(before), "senatorsChecked": ""}, sort_keys=True):
        path.write_text(json.dumps(officials, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")

    for line in changes + notes:
        print("CHANGED  " + line)
    for line in flags:
        print("REVIEW   " + line)
    if not changes and not flags:
        print("Nothing to change, nothing to review.")
    if args.flags:
        body = "" if not flags else "The weekly check of `data/officials.json` found things for a person to look at (%s).\n\n%s\n\nSee README, \"After an election\".\n" % (TODAY, "\n".join("- " + f for f in flags))
        pathlib.Path(args.flags).write_text(body, encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
