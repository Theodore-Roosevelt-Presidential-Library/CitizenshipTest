# CitizenshipTest

People who become American citizens have to pass a civics test. People born citizens never take it. This tool lets anyone try: 20 questions drawn from the official USCIS list, 12 right to pass, a short lesson after every answer, and a state-by-state tracker of average scores.

- Test: https://citizenshiptest.labs.trlibrary.com/
- Tracker only: https://citizenshiptest.labs.trlibrary.com/?view=results
- Staff preview (nothing saved, no lock): add `?preview=1`

## Embed

```html
<div data-citizenship-test></div>
<script src="https://citizenshiptest.labs.trlibrary.com/embed.js" async></script>
```

Options on the div: `data-view="results"` (tracker only), `data-state="ND"` (preselect a state), `data-title="..."` (accessible name).

The iframe resizes itself and scrolls the host page as the person moves through the test. When someone finishes the official test, the host page's `dataLayer` gets `citizenship_test_completed` with `citizenship_test_state`, `citizenship_test_score` and `citizenship_test_passed`.

## After an election (and other things that go out of date)

Seven answers on the test are names of people in office. They live in **`data/officials.json`**, not in the code. The **Refresh officials** workflow checks them every Monday (see "What updates itself" below). To change one by hand, edit the name there and commit; the site redeploys. USCIS posts its own list of changed answers at https://www.uscis.gov/citizenship/testupdates; check it against this file whenever something below happens.

| # | Question | Where | When it changes |
|---|---|---|---|
| 30 | Speaker of the House | `national.speaker` | **Automatic.** Next change: January 3, 2027, when the new House elects a Speaker. |
| 38 | President | `national.president` | **Automatic.** January 20 after a presidential election (next: 2029), or on a death or resignation. |
| 39 | Vice President | `national.vicePresident` | **Automatic.** Same as the President, plus any mid-term vacancy. |
| 57 | Chief Justice | `national.chiefJustice` | By hand; the weekly check opens an issue if it looks out of date. Only on a retirement or death. |
| 61 | Governor of your state | `states.XX.governor` | By hand or pre-scheduled; the weekly check opens an issue when the NGA roster disagrees. See the list below. |
| 23 | Your state's U.S. senators | `senators` | **Automatic.** |
| 62 | Capital of your state | `states.XX.capital` | Does not change. |

When you change a name in `national` by hand, update all three fields:

- `name`: shown as the right answer.
- `accepted`: the forms USCIS accepts (for the record; not shown).
- `wrong`: the three wrong choices. **Make sure none of them is, or is about to become, the right answer.** The new Speaker must not be sitting in the Speaker's `wrong` list, and a former officeholder is a fine wrong choice only once they are out.

Then set `checked` at the top of the file to today's date and run `node tests/data.test.mjs`.

### What updates itself

`scripts/update_officials.py` runs in the **Refresh officials** workflow every Monday, and on demand from the Actions tab.

- **Changed automatically** (source: the public-domain [congress-legislators](https://github.com/unitedstates/congress-legislators) data): U.S. senators, the Speaker, the President and the Vice President. The file is committed and the site redeploys.
- **Reported, never changed:** governors (compared with the National Governors Association roster) and the Chief Justice (compared with Wikidata). Neither source is official enough to change an answer without a person looking.
- **The issue.** Anything for a person to look at goes into one GitHub issue titled "Officials check: review needed": a governor or Chief Justice mismatch, a reminder to tidy a `governorNext` entry once NGA agrees, every automatic change to a national name (so someone confirms it against USCIS), and any source that could not be read. The issue is updated each week and closes itself when nothing is left.
- **Wrong choices repair themselves.** When a name changes, the person who left is added to that question's wrong choices, and nobody who now holds an office stays in its wrong list.
- **Name form.** An automatic name is plain "First Last". USCIS sometimes lists a different form ("Donald J. Trump", "JD Vance"); adjust `name` and `accepted` to match its page.
- **The script refuses bad data.** It will not write senators if a state has none or more than two, and it will not guess when no Speaker or Vice President is listed.

Not automated: **USCIS itself.** uscis.gov refuses automated requests, so nothing here watches the test-updates page or the question PDF for a reworded question or a new version of the test. Check https://www.uscis.gov/citizenship/testupdates by hand after each change above, and a couple of times a year.

### Speaker: January 3, 2027

Mike Johnson is Speaker through the end of the 119th Congress. The new House votes on January 3, 2027. House Democrats, who won the majority in November 2026, have nominated Hakeem Jeffries. The change is automatic, but the data is kept by volunteers and can lag the vote by a day or more. To pick it up sooner, run **Refresh officials** by hand from the Actions tab, or edit the file.

### Governors taking office after the November 2026 elections

These 21 changes are already in `data/officials.json` as `governorNext` with a `from` date. The site switches by itself on that date, and until then the lesson for that state mentions who is coming. **Confirm each one on the day**: an inauguration date can move, and the dates below come from one transition tracker (Brownstein's Governor Transition Tracker, read December 2, 2026).

| State | Outgoing | Incoming | Takes office |
|---|---|---|---|
| Alaska | Mike Dunleavy | Jonathan Kreiss-Tomkins | December 7, 2026 |
| Michigan | Gretchen Whitmer | Jocelyn Benson | January 1, 2027 |
| New Mexico | Michelle Lujan Grisham | Deb Haaland | January 1, 2027 |
| California | Gavin Newsom | Xavier Becerra | January 4, 2027 |
| Minnesota | Tim Walz | Amy Klobuchar | January 4, 2027 |
| Nevada | Joe Lombardo | Aaron Ford | January 4, 2027 |
| Wisconsin | Tony Evers | David Crowley | January 4, 2027 |
| Wyoming | Mark Gordon | Eric Barlow | January 4, 2027 |
| Florida | Ron DeSantis | Byron Donalds | January 5, 2027 |
| Rhode Island | Dan McKee | Helena Foulkes | January 5, 2027 |
| Maine | Janet Mills | Hannah Pingree | January 6, 2027 |
| Kansas | Laura Kelly | Cindy Holscher | January 11, 2027 |
| Ohio | Mike DeWine | Amy Acton | January 11, 2027 |
| Oklahoma | Kevin Stitt | Mike Mazzei | January 11, 2027 |
| Colorado | Jared Polis | Phil Weiser | January 12, 2027 |
| Georgia | Brian Kemp | Keisha Lance Bottoms | January 12, 2027 |
| Iowa | Kim Reynolds | Rob Sand | January 12, 2027 |
| South Carolina | Henry McMaster | Alan Wilson | January 13, 2027 |
| Tennessee | Bill Lee | Marsha Blackburn | January 16, 2027 |
| Alabama | Kay Ivey | Tommy Tuberville | January 18, 2027 |
| Texas | Greg Abbott | Gina Hinojosa | January 19, 2027 |

Once a new governor is in, tidy the entry: move the new name into `governor` and delete `governorNext`. The other 29 governors were checked against the National Governors Association list on December 2, 2026.

To schedule a future change yourself, add this to the state and it takes over on the date:

```json
"governorNext": { "name": "New Governor", "from": "2028-01-10" }
```

Coming up: Kentucky, Louisiana and Mississippi elect governors in November 2027. Eleven states, North Dakota among them, elect governors in November 2028. A governor can also leave mid-term, so a lieutenant governor may step up with no election at all.

### Senators after January 3, 2027

The senators elected in November 2026 are sworn in on January 3, 2027, and Senators Klobuchar, Blackburn and Tuberville leave for governorships that month. Run **Refresh officials** by hand that week rather than waiting for Monday.

### Other answers that can change

These are in `data/questions.json`. They change rarely, but they are not permanent:

- **#7** number of amendments (27), **#53 and #54** seats on the Supreme Court (9, with 5 to decide a case), **#21 and #24** size of the Senate and House, **#122** stars on the flag.
- **#48** Cabinet-level positions. Presidents add and remove Cabinet-level posts, and USCIS already lists "Secretary of War (Defense)". Compare the `list` with the USCIS PDF after each inauguration.
- **#126** national holidays. Congress added Juneteenth in 2021.
- **#116** conflicts after September 11, 2001, and **#117** the tribe list, if USCIS revises them.
- **The test itself.** USCIS replaced the 100-question 2008 test with this 128-question version for applications filed on or after October 20, 2025. If USCIS issues a new version, the whole bank needs a pass, along with `questionsPerTest` and `passMark` in `assets/js/config.js` and the matching numbers in `firebase/firestore.rules`.

## How it works

```
Browser ── anonymous sign-in ──▶ Firebase Auth
   │
   └── one batched write ──▶ Firestore   results/<uid>     one result: state, score, missed question numbers
                                         tallies/states    per state: people (n), points (c), passes (p)
Tracker ◀── reads tallies/states (counts only)
```

- No names, emails or ZIP codes. A result is a state, a score, the numbers of the missed questions and a time.
- The site is static (GitHub Pages). There is no server and no build step.
- Without Firebase settings in `assets/js/config.js` the site runs in demo mode: nothing is saved and the tracker shows numbers labeled "Sample data".
- A state's average appears once `minTakers` (5) people from it have finished.

### One official try

When someone finishes, a first-party cookie (`trpl_civics`, one year) and localStorage record it. Coming back shows their score and the tracker, not a new test. A reload in the middle of a test resumes the same 20 questions, so nobody can reload their way to an easier draw. After the official try, "Practice with new questions" runs rounds that are never saved; set `allowPractice: false` in the config to remove it.

On the server side, the rules accept a result only together with its tally update, only once per anonymous account, and only if the tally grows by exactly that one result. Nobody can read individual results, lower a state, or rewrite the numbers from a browser.

What this does not stop: clearing cookies or opening a private window gives a second try, and because scoring happens in the browser, someone who writes their own code can submit a made-up score. Firebase limits how many anonymous accounts one address can create per hour, which caps the damage. If the tracker ever draws real abuse, turn on Firebase App Check for Firestore and Authentication.

### The question bank

`data/questions.json` holds all 128 official questions.

- `q` is the USCIS question, word for word.
- `a` holds the USCIS accepted answers. Optional words USCIS prints in parentheses are written out or dropped so the right choice does not stand out from the wrong ones. One is picked at random as the right choice.
- `x` holds wrong choices written for this tool. The real test is spoken and has no choices.
- `why` is the lesson shown after the answer. `tr` is an optional T.R. connection shown under it (16 questions have one).
- `combo` marks "name two / three / five" questions, where each choice is a full answer and `list` is the official list.
- `dyn` means the answer comes from `data/officials.json`.
- **#29, "Name your U.S. representative," is left out**: the answer depends on a home address, not a state.
- District of Columbia test-takers are not asked #23, #61 or #62.

Before launch: the lessons and T.R. connections were written from standard reference facts and have not been through HistorianPanel. Run them through it. A T.R. quotation can be shown on the results screen through `quote` in the config; it is empty until one is verified word for word against the Library's verified quote list.

## Setup

Done on December 2, 2026:

1. **Firebase** project `trpl-citizenship-test` (TRPL Citizenship Test) under matt@trlibrary.com, free Spark plan, Google Analytics and Gemini off.
   - Firestore database `(default)`, location nam5 (United States), production mode, with `firebase/firestore.rules` published.
   - Authentication with the **Anonymous** provider on, and auto clean-up of anonymous accounts after 30 days.
   - Web app "Citizenship Test (web)". Its `projectId` and `apiKey` are in `assets/js/config.js`.
   - Browser key restricted in Google Cloud Console (APIs & Services → Credentials → "Browser key (auto created by Firebase)"): websites `https://citizenshiptest.labs.trlibrary.com/*` only, and the **Identity Toolkit API** and **Cloud Firestore API** only. A Firebase web key is public by design (the rules are what protect the data), so this limits where it works rather than hiding it. Firebase also created a `firebase-adminsdk` service account; no key file has been made for it, and none is needed.

Still to do:

2. **Workflows**: `setup/workflows/` holds the current `officials.yml` and `pages.yml`, because `.github/` cannot be written remotely. Put them in place and remove the old senators workflow:
   ```bash
   mv setup/workflows/*.yml .github/workflows/ && git rm -q .github/workflows/senators.yml && rmdir setup/workflows setup
   ```
3. **Pages**: Settings → Pages → Source: GitHub Actions. Custom domain `citizenshiptest.labs.trlibrary.com` (CNAME record to `theodore-roosevelt-presidential-library.github.io`).

To publish changed rules later: paste `firebase/firestore.rules` into Firebase console → Firestore → Rules → Publish, after running the rules tests.

## Tests

```bash
node tests/data.test.mjs     # question bank and officials file (also runs on every deploy)
python3 tests/officials.test.py   # the weekly update script, offline
npm install && npm run test:rules   # security rules, against the Firebase emulators (needs Java)
```

Run it locally:

```bash
python3 -m http.server 8000   # then open http://localhost:8000/?preview=1
```

Use `?preview=1` locally so test runs are not saved to the live tracker. (The key only works from the live site, so local runs cannot save anyway.)

## Credits

- Questions and accepted answers: U.S. Citizenship and Immigration Services, *128 Civics Questions and Answers (2025 version)*, M-1778 (09/25). Public domain.
- Senators: [unitedstates/congress-legislators](https://github.com/unitedstates/congress-legislators) (public domain).
- Governors: National Governors Association roster; 2026 results as called by the Associated Press. Chief Justice check: Wikidata (CC0).
- State shapes: us-atlas (ISC), pre-drawn into `assets/data/us-map.json`.
- Fonts are served from trlibrary.com (Dharma Gothic E, Clearface, Frutiger).
