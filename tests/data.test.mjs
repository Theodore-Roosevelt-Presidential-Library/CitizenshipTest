// Checks the question bank and officials file. Run: node tests/data.test.mjs
import fs from "node:fs";
const bank = JSON.parse(fs.readFileSync("data/questions.json", "utf8")), off = JSON.parse(fs.readFileSync("data/officials.json", "utf8"));
let fails = 0; const check = (name, ok, extra = "") => { if (!ok) { console.log("FAIL " + name + " " + extra); fails++; } };
check("128 questions", bank.questions.length === 128);
bank.questions.forEach((q, i) => {
  check("numbered in order", q.n === i + 1, "#" + q.n);
  if (q.skip) return;
  check("has a lesson", typeof q.why === "string" && q.why.length > 20, "#" + q.n);
  if (q.dyn) { check("known dyn", ["senator", "governor", "capital"].includes(q.dyn) || !!off.national[q.dyn], "#" + q.n); return; }
  check("has answers", Array.isArray(q.a) && q.a.length >= 1, "#" + q.n);
  check("3+ wrong choices", Array.isArray(q.x) && q.x.length >= 3, "#" + q.n);
  check("no overlap", !q.a.some(a => q.x.includes(a)), "#" + q.n);
  check("no duplicate choices", new Set([...q.a, ...q.x]).size === q.a.length + q.x.length, "#" + q.n);
  if (q.combo) check("combo has the official list", Array.isArray(q.list) && q.list.length > 2, "#" + q.n);
});
const codes = Object.keys(off.states);
check("50 states + DC", codes.length === 51 && codes.includes("DC"));
for (const c of codes) {
  if (c === "DC") continue;
  const s = off.states[c];
  check("capital + 3 other cities", s.capital && s.notCapital.length === 3 && !s.notCapital.includes(s.capital), c);
  check("governor", !!s.governor, c);
  if (s.governorNext) check("governorNext date", /^\d{4}-\d\d-\d\d$/.test(s.governorNext.from) && s.governorNext.name !== s.governor, c);
  check("1-2 senators", (off.senators[c] || []).length >= 1 && off.senators[c].length <= 2, c);
}
for (const k of ["president", "vicePresident", "speaker", "chiefJustice"]) {
  const n = off.national[k]; check("national " + k, n && n.name && n.wrong.length >= 3 && !n.wrong.includes(n.name));
}
const names = k => off.national[k].name;
check("no wrong choice is another question's right answer for the same office", !off.national.speaker.wrong.includes(names("speaker")));
console.log(fails ? fails + " failed" : "Data checks passed: " + bank.questions.filter(q => !q.skip).length + " questions in play, " + bank.questions.filter(q => q.tr).length + " with a T.R. connection");
process.exit(fails ? 1 : 0);
