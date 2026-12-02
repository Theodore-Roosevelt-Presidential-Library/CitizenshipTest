// Checks firebase/firestore.rules against the Firestore and Auth emulators, using the same REST
// calls the page makes. Run:  npx firebase emulators:exec --project demo-civics "node tests/rules.test.mjs"
const P = "demo-civics", FS = "http://127.0.0.1:8080/v1", AU = "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1";
const base = `projects/${P}/databases/(default)/documents`;
let fails = 0;
const check = (name, ok, extra = "") => { console.log((ok ? "ok   " : "FAIL ") + name + (ok ? "" : " " + extra)); if (!ok) fails++; };
const signUp = async () => (await (await fetch(`${AU}/accounts:signUp?key=x`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ returnSecureToken: true }) })).json());

function writes(uid, st, correct, o = {}) {
  const passed = o.passed ?? correct >= 12;
  const missed = Array.from({ length: o.missedLen ?? 20 - correct }, (_, i) => ({ integerValue: String(i + 1) }));
  const result = { update: { name: `${base}/results/${uid}`, fields: { state: { stringValue: st }, correct: { integerValue: String(correct) }, total: { integerValue: String(o.total ?? 20) },
      passed: { booleanValue: passed }, missed: { arrayValue: { values: missed } }, v: { integerValue: "1" }, ...(o.extra || {}) } },
    currentDocument: { exists: false }, updateTransforms: [{ fieldPath: "at", setToServerValue: "REQUEST_TIME" }] };
  const t = o.tally ?? { st, n: 1, c: correct, p: passed ? 1 : 0 };
  const tally = { update: { name: `${base}/tallies/states`, fields: {} }, updateMask: { fieldPaths: [] }, updateTransforms: [
      { fieldPath: `${t.st}.n`, increment: { integerValue: String(t.n) } }, { fieldPath: `${t.st}.c`, increment: { integerValue: String(t.c) } }, { fieldPath: `${t.st}.p`, increment: { integerValue: String(t.p) } }] };
  return o.only === "result" ? [result] : o.only === "tally" ? [tally] : [result, tally];
}
const commit = async (token, w) => (await fetch(`${FS}/${base}:commit`, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: JSON.stringify({ writes: w }) })).status;
const tally = async () => { const d = await (await fetch(`${FS}/${base}/tallies/states`)).json(); const o = {}; for (const k in d.fields || {}) { const f = d.fields[k].mapValue.fields; o[k] = [+f.n.integerValue, +f.c.integerValue, +f.p.integerValue]; } return o; };

const a = await signUp(), b = await signUp(), c = await signUp(), d = await signUp(), e = await signUp();
check("first result creates the tally", await commit(a.idToken, writes(a.localId, "ND", 17)) === 200);
check("tally is ND 1/17/1", JSON.stringify(await tally()) === JSON.stringify({ ND: [1, 17, 1] }));
check("same account cannot submit twice", await commit(a.idToken, writes(a.localId, "ND", 20)) !== 200);
check("second person, same state, failing score", await commit(b.idToken, writes(b.localId, "ND", 9)) === 200);
check("third person, new state, perfect score (empty missed list)", await commit(c.idToken, writes(c.localId, "TX", 20)) === 200);
check("tally adds up", JSON.stringify(await tally()) === JSON.stringify({ ND: [2, 26, 1], TX: [1, 20, 1] }), JSON.stringify(await tally()));
check("no sign-in is refused", await commit(null, writes("nobody", "ND", 20)) !== 200);
check("writing as someone else is refused", await commit(d.idToken, writes(e.localId, "ND", 20)) !== 200);
check("tally without a result is refused", await commit(d.idToken, writes(d.localId, "ND", 20, { only: "tally" })) !== 200);
check("result without a tally is refused", await commit(d.idToken, writes(d.localId, "ND", 20, { only: "result" })) !== 200);
check("padding the count is refused", await commit(d.idToken, writes(d.localId, "ND", 20, { tally: { st: "ND", n: 50, c: 1000, p: 50 } })) !== 200);
check("claiming more points than the result is refused", await commit(d.idToken, writes(d.localId, "ND", 10, { tally: { st: "ND", n: 1, c: 20, p: 1 } })) !== 200);
check("lowering another state is refused", await commit(d.idToken, writes(d.localId, "ND", 10, { tally: { st: "TX", n: 1, c: -20, p: 0 } })) !== 200);
check("score above 20 is refused", await commit(d.idToken, writes(d.localId, "ND", 21, { missedLen: 0 })) !== 200);
check("wrong passed flag is refused", await commit(d.idToken, writes(d.localId, "ND", 5, { passed: true })) !== 200);
check("unknown state is refused", await commit(d.idToken, writes(d.localId, "ZZ", 15)) !== 200);
check("extra fields are refused", await commit(d.idToken, writes(d.localId, "ND", 15, { extra: { email: { stringValue: "a@b.c" } } })) !== 200);
check("results cannot be read", (await fetch(`${FS}/${base}/results/${a.localId}`, { headers: { Authorization: "Bearer " + a.idToken } })).status !== 200);
check("results cannot be listed", (await fetch(`${FS}/${base}/results`)).status !== 200);
check("tally can be read by anyone", (await fetch(`${FS}/${base}/tallies/states`)).status === 200);
check("tally cannot be deleted", (await fetch(`${FS}/${base}/tallies/states`, { method: "DELETE", headers: { Authorization: "Bearer " + d.idToken } })).status !== 200);
check("after all the refusals the tally is unchanged", JSON.stringify(await tally()) === JSON.stringify({ ND: [2, 26, 1], TX: [1, 20, 1] }), JSON.stringify(await tally()));
check("the account that was refused can still submit honestly", await commit(d.idToken, writes(d.localId, "DC", 12)) === 200);
console.log(fails ? fails + " failed" : "All rules checks passed");
process.exit(fails ? 1 : 0);
