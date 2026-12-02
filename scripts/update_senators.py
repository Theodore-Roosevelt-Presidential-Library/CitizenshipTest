#!/usr/bin/env python3
"""Refresh the U.S. senators in data/officials.json.

Source: the unitedstates/congress-legislators project (public domain), which tracks every
swearing-in, resignation and appointment. The weekly GitHub Action runs this and commits the
file when a name changed. Everything else in officials.json (president, vice president, Speaker,
Chief Justice, governors, capitals) is kept by hand: see README, "After an election".

    python3 scripts/update_senators.py            # fetch and update
    python3 scripts/update_senators.py FILE.json  # use a downloaded copy
"""
import datetime
import json
import pathlib
import sys
import urllib.request

URL = "https://unitedstates.github.io/congress-legislators/legislators-current.json"
OFFICIALS = pathlib.Path(__file__).resolve().parent.parent / "data" / "officials.json"


def load_legislators(argv):
    if len(argv) > 1:
        return json.loads(pathlib.Path(argv[1]).read_text(encoding="utf-8"))
    with urllib.request.urlopen(URL, timeout=60) as r:
        return json.loads(r.read().decode("utf-8"))


def main(argv):
    people = load_legislators(argv)
    officials = json.loads(OFFICIALS.read_text(encoding="utf-8"))
    states = set(officials["states"].keys()) - {"DC"}

    senators = {}
    for p in people:
        term = p["terms"][-1]
        if term["type"] != "sen" or term["state"] not in states:
            continue
        name = p["name"].get("official_full") or (p["name"]["first"] + " " + p["name"]["last"])
        senators.setdefault(term["state"], []).append(name)
    for st in senators:
        senators[st].sort()

    # A vacant seat is normal for a few days. Anything else means the source changed shape.
    missing = sorted(states - set(senators))
    over = sorted(st for st, names in senators.items() if len(names) > 2)
    total = sum(len(v) for v in senators.values())
    if missing or over or total < 90:
        print("Refusing to update: unexpected data.", "No senators:", missing, "More than two:", over, "Total:", total)
        return 1

    if senators == officials.get("senators"):
        print("Senators unchanged (%d)." % total)
        return 0

    old = officials.get("senators", {})
    for st in sorted(states):
        if old.get(st) != senators.get(st):
            print("%s: %s -> %s" % (st, old.get(st), senators.get(st)))
    officials["senators"] = dict(sorted(senators.items()))
    officials["senatorsChecked"] = datetime.date.today().isoformat()
    OFFICIALS.write_text(json.dumps(officials, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print("Updated %d senators." % total)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
