#!/usr/bin/env python3
"""Offline checks of scripts/update_officials.py. Run: python3 tests/officials.test.py
Builds small source files from data/officials.json, changes one thing at a time, and checks what the script does."""
import copy, json, os, pathlib, subprocess, sys, tempfile
ROOT = pathlib.Path(__file__).resolve().parent.parent
BASE = json.loads((ROOT / "data" / "officials.json").read_text(encoding="utf-8"))
fails = 0

def person(first, last, state=None, roles=None, nickname=None):
    p = {"name": {"first": first, "last": last, "official_full": first + " " + last}, "terms": [{"type": "sen" if state else "rep", "state": state or "ZZ", "start": "2025-01-03", "end": "2031-01-03"}]}
    if nickname: p["name"]["nickname"] = nickname
    if roles: p["leadership_roles"] = roles
    return p

def sources(speaker=("Mike", "Johnson"), prez=("Donald", "Trump"), vp=("James David", "Vance", "J.D."), governors=None, cj="John Roberts"):
    leg = []
    for st, names in BASE["senators"].items():
        for n in names:
            leg.append({"name": {"first": n.split()[0], "last": n.split()[-1], "official_full": n}, "terms": [{"type": "sen", "state": st, "start": "2025-01-03", "end": "2031-01-03"}]})
    if speaker: leg.append(person(speaker[0], speaker[1], roles=[{"title": "Speaker of the House", "chamber": "house", "start": "2025-01-03"}]))
    ex = []
    if prez: ex.append({"name": {"first": prez[0], "last": prez[1]}, "terms": [{"type": "prez", "start": "2025-01-20", "end": "2029-01-20"}]})
    if vp: ex.append({"name": {"first": vp[0], "last": vp[1], **({"nickname": vp[2]} if len(vp) > 2 else {})}, "terms": [{"type": "viceprez", "start": "2025-01-20", "end": "2029-01-20"}]})
    govs = {c: s["governor"] for c, s in BASE["states"].items() if c != "DC"}
    govs.update(governors or {})
    nga = "".join('<a href="https://www.nga.org/governors/%s/"><img alt="x">\n%s\nGov. %s</a>\n' % (BASE["states"][c]["name"].lower().replace(" ", "-"), BASE["states"][c]["name"], g) for c, g in govs.items())
    return {"legislators-current.json": json.dumps(leg), "executive.json": json.dumps(ex), "nga.html": nga,
            "chief-justice.json": json.dumps({"results": {"bindings": [{"pLabel": {"value": cj}}]}})}

def run(today="2026-12-02", **kw):
    with tempfile.TemporaryDirectory() as d:
        for name, text in sources(**kw).items(): (pathlib.Path(d) / name).write_text(text, encoding="utf-8")
        f = pathlib.Path(d) / "officials.json"; f.write_text(json.dumps(BASE), encoding="utf-8")
        out = subprocess.run([sys.executable, str(ROOT / "scripts" / "update_officials.py"), "--offline", d, "--file", str(f), "--flags", str(pathlib.Path(d) / "flags.md")],
                             capture_output=True, text=True, env={**os.environ, "CIVICS_TODAY": today})
        return json.loads(f.read_text(encoding="utf-8")), (pathlib.Path(d) / "flags.md").read_text(encoding="utf-8"), out.stdout + out.stderr

def check(name, ok, extra=""):
    global fails
    print(("ok   " if ok else "FAIL ") + name + ("" if ok else "  " + str(extra)))
    fails += 0 if ok else 1

o, flags, log = run()
check("no change, no flags when the sources agree", o == BASE and flags == "", log)

o, flags, log = run(speaker=("Hakeem", "Jeffries"))
sp = o["national"]["speaker"]
check("new Speaker is applied", sp["name"] == "Hakeem Jeffries" and sp["accepted"] == ["Hakeem Jeffries", "Jeffries"], sp)
check("old Speaker becomes a wrong choice, three kept", sp["wrong"][0] == "Mike Johnson" and len(sp["wrong"]) == 3 and "Hakeem Jeffries" not in sp["wrong"], sp)
check("automatic change is flagged for confirmation", "Changed automatically" in flags and "Jeffries" in flags, flags)

o, flags, log = run(speaker=None)
check("no Speaker listed: nothing changes, flagged", o["national"]["speaker"]["name"] == "Mike Johnson" and "No Speaker" in flags, flags)

o, flags, log = run(prez=("James David", "Vance", "J.D."), vp=None)
pr = o["national"]["president"]
check("Vice President becoming President is applied", pr["name"] == "James David Vance" or pr["name"] == "J.D. Vance", pr)
check("new President is no longer a wrong choice for President", not any("vance" in w.lower() for w in pr["wrong"]) and len(pr["wrong"]) == 3, pr)
check("vacant vice presidency is flagged, not guessed", o["national"]["vicePresident"]["name"] == "JD Vance" and "No Vice President" in flags, flags)

o, flags, log = run(governors={"ND": "Somebody Else"})
check("governor mismatch is flagged, never applied", o["states"]["ND"]["governor"] == "Kelly Armstrong" and "North Dakota" in flags and "Somebody Else" in flags, flags)

o, flags, log = run(today="2026-12-08")
check("after a scheduled date, a lagging NGA roster is flagged with the scheduled name", "Alaska" in flags and "Kreiss-Tomkins" in flags, flags)
o, flags, log = run(today="2026-12-08", governors={"AK": "Jonathan Kreiss-Tomkins"})
check("once NGA agrees, a tidy-up reminder appears", "Tidy up Alaska" in flags and "site says" not in flags, flags)

o, flags, log = run(cj="Somebody New")
check("Chief Justice mismatch is flagged, never applied", o["national"]["chiefJustice"]["name"] == "John Roberts" and "Chief Justice" in flags, flags)

o, flags, log = run(governors={"RI": "Daniel McKee", "AK": "Mike J. Dunleavy"})
check("name variants (Dan/Daniel, middle initial) are not flagged", flags == "", flags)
print("%d failed" % fails if fails else "All officials checks passed")
sys.exit(1 if fails else 0)
