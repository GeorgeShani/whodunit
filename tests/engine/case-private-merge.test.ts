/**
 * Case-split step 1: the loader merges an optional private mirror over the public case files (engine/case-private.ts).
 * Uses the invented fixture-manor case, split here into a public half and a private mirror by split.md's field rules,
 * so no real case data is needed. Checks: merge present, merge absent (byte-identical), private wins, a private
 * character with no public twin is an error, and nothing a client route serves carries private fields.
 */
import { cp, mkdir, mkdtemp, readdir, readFile, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_CASES_DIR, loadCase, loadPlayableCase, validateCase } from "@/engine/case-loader";
import { mergePrivate, resolvePrivateRoot } from "@/engine/case-private";
import { handleInvestigate } from "@/engine/investigate-handler";
import { getPublicCaseView } from "@/engine/public-view";
import { deepScan } from "../helpers/leak-scan";
import { FIXTURE_ID, FIXTURES_DIR } from "../helpers/fixture";
import { TEST_ENV } from "../helpers/grok-mock";

type Json = Record<string, any>;
const readJson = async (p: string) => JSON.parse(await readFile(p, "utf8")) as Json;
const writeJson = (p: string, v: unknown) => writeFile(p, JSON.stringify(v, null, 2));
const pick = (o: Json, keys: string[]) => Object.fromEntries(keys.filter((k) => k in o).map((k) => [k, o[k]]));
const omit = (o: Json, keys: string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));

const CHAR_PRIVATE = ["goals", "knownFactIds", "beliefs", "secrets", "relationships", "intendedLies", "forbiddenPhrases"];
const PERSONALITY_SCORES = ["confidence", "nervousness", "arrogance", "honesty", "impulsiveness", "empathy", "aggression"];
const EV_PRIVATE = ["relatedFactIds", "relatedCharacters"];
/** The fixture clue whose text is treated as proving text (private description / discoveryLine). */
const PROVING = "note";

const temps: string[] = [];
afterEach(async () => {
  while (temps.length) await rm(temps.pop()!, { recursive: true, force: true });
});

/** A public cases dir holding the fixture split by split.md's rules, plus a mirror root with the private parts. */
async function splitFixture(opts: { dropPublicTimeline?: boolean } = {}) {
  const root = await mkdtemp(path.join(tmpdir(), "case-split-"));
  temps.push(root);
  const casesDir = path.join(root, "cases");
  const pub = path.join(casesDir, FIXTURE_ID);
  const mirrorRoot = path.join(root, "mirror");
  const priv = path.join(mirrorRoot, "cases", FIXTURE_ID);
  await cp(path.join(FIXTURES_DIR, FIXTURE_ID), pub, { recursive: true });
  await mkdir(path.join(priv, "characters"), { recursive: true });

  const c = await readJson(path.join(pub, "case.json"));
  const pc: Json = { id: c.id };
  if (c.facts) pc.facts = c.facts;
  if (c.leads) pc.leads = c.leads.map((l: Json) => ({ id: l.id, ...pick(l, ["opensWhen", "closesWhen"]) }));
  for (const k of ["featureConfig", "guard"]) if (k in c) pc[k] = c[k];
  await writeJson(path.join(priv, "case.json"), pc);
  const pubCase: Json = { ...c, facts: [] };
  if (c.leads) pubCase.leads = c.leads.map((l: Json) => omit(l, ["opensWhen", "closesWhen"]));
  delete pubCase.featureConfig;
  delete pubCase.guard;
  await writeJson(path.join(pub, "case.json"), pubCase);

  const ev = (await readJson(path.join(pub, "evidence.json"))) as unknown as Json[];
  await writeJson(
    path.join(priv, "evidence.json"),
    ev.map((e) => ({ id: e.id, ...pick(e, EV_PRIVATE), ...(e.id === PROVING ? pick(e, ["description", "discoveryLine"]) : {}) })),
  );
  await writeJson(
    path.join(pub, "evidence.json"),
    ev.map((e) => {
      const x = omit(e, EV_PRIVATE);
      return e.id === PROVING ? { ...x, description: "A folded note.", ...(e.discoveryLine ? { discoveryLine: "A folded note." } : {}) } : x;
    }),
  );

  await cp(path.join(pub, "timeline.json"), path.join(priv, "timeline.json"));
  if (opts.dropPublicTimeline) await unlink(path.join(pub, "timeline.json"));
  await cp(path.join(pub, "solution.json"), path.join(priv, "solution.json"));
  await unlink(path.join(pub, "solution.json"));

  for (const f of (await readdir(path.join(pub, "characters"))).filter((x) => x.endsWith(".json"))) {
    const ch = await readJson(path.join(pub, "characters", f));
    await writeJson(path.join(priv, "characters", f), { id: ch.id, personality: pick(ch.personality ?? {}, PERSONALITY_SCORES), ...pick(ch, CHAR_PRIVATE) });
    const pubCh = omit(ch, CHAR_PRIVATE);
    pubCh.personality = omit(ch.personality ?? {}, PERSONALITY_SCORES);
    await writeJson(path.join(pub, "characters", f), pubCh);
  }
  return { root, casesDir, pub, mirrorRoot, priv };
}

describe("mergePrivate (pure)", () => {
  it("deep-merges objects, matches keyed arrays by id, appends private-only items, private wins", () => {
    const pub = { id: "x", a: 1, nested: { p: 1, q: 2 }, list: [{ id: "b", v: 1 }, { id: "a", v: 2 }], tags: ["p"] };
    const priv = { a: 9, nested: { q: 3 }, list: [{ id: "a", v: 5 }, { id: "c", v: 6 }], tags: ["q"] };
    expect(mergePrivate(pub, priv)).toEqual({
      id: "x",
      a: 9,
      nested: { p: 1, q: 3 },
      list: [{ id: "b", v: 1 }, { id: "a", v: 5 }, { id: "c", v: 6 }],
      tags: ["q"],
    });
    expect(pub.a).toBe(1);
  });

  it("matches relationships by targetCharacterId", () => {
    const out = mergePrivate([{ targetCharacterId: "b", trust: 1 }], [{ targetCharacterId: "b", fear: 2 }]);
    expect(out).toEqual([{ targetCharacterId: "b", trust: 1, fear: 2 }]);
  });
});

describe("loader: private mirror", () => {
  it("merge absent: no mirror resolves for a non-default cases dir, and privateDir null loads exactly as before", async () => {
    expect(resolvePrivateRoot(FIXTURES_DIR, DEFAULT_CASES_DIR)).toBeUndefined();
    const a = await validateCase(FIXTURE_ID, FIXTURES_DIR);
    const b = await validateCase(FIXTURE_ID, FIXTURES_DIR, { privateDir: null });
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    const empty = await mkdtemp(path.join(tmpdir(), "case-split-empty-"));
    temps.push(empty);
    expect(JSON.stringify(await validateCase(FIXTURE_ID, FIXTURES_DIR, { privateDir: empty }))).toBe(JSON.stringify(a));
  });

  it("merge present: public half + private mirror load deep-equal to the unsplit case", async () => {
    const { casesDir, mirrorRoot } = await splitFixture();
    const full = await loadCase(FIXTURE_ID, FIXTURES_DIR);
    const merged = await loadCase(FIXTURE_ID, casesDir, { privateDir: mirrorRoot });
    expect(merged).toEqual(full);
    const alone = await validateCase(FIXTURE_ID, casesDir, { privateDir: null });
    expect(alone.data).toBeUndefined();
  });

  it("merge present: the mirror supplies timeline.json after it leaves the public tree", async () => {
    const { casesDir, mirrorRoot } = await splitFixture({ dropPublicTimeline: true });
    const full = await loadCase(FIXTURE_ID, FIXTURES_DIR);
    expect(await loadCase(FIXTURE_ID, casesDir, { privateDir: mirrorRoot })).toEqual(full);
  });

  it("private wins: a field present on both sides takes the mirror's value", async () => {
    const { casesDir, mirrorRoot, priv, pub } = await splitFixture();
    const fullCase = await readJson(path.join(FIXTURES_DIR, FIXTURE_ID, "case.json"));
    await writeJson(path.join(pub, "case.json"), { ...(await readJson(path.join(pub, "case.json"))), facts: fullCase.facts });
    const pc = await readJson(path.join(priv, "case.json"));
    pc.facts[0].statement = "PRIVATE-WINS-MARKER";
    await writeJson(path.join(priv, "case.json"), pc);
    const merged = await loadCase(FIXTURE_ID, casesDir, { privateDir: mirrorRoot });
    expect(merged.facts[0].statement).toBe("PRIVATE-WINS-MARKER");

    const localSol = await readJson(path.join(FIXTURES_DIR, FIXTURE_ID, "solution.json"));
    await writeJson(path.join(pub, "solution.json"), { ...localSol, explanation: "local copy" });
    const ps = await readJson(path.join(priv, "solution.json"));
    await writeJson(path.join(priv, "solution.json"), { ...ps, explanation: "mirror copy" });
    expect((await loadCase(FIXTURE_ID, casesDir, { privateDir: mirrorRoot })).solution.explanation).toBe("mirror copy");
  });

  it("an invalid mirror solution leaves the case playable with accusations disabled, like an invalid local one", async () => {
    for (const bad of ["{ not json", JSON.stringify({ murdererId: 42 })]) {
      const { casesDir, mirrorRoot, priv } = await splitFixture();
      await writeFile(path.join(priv, "solution.json"), bad);
      const r = await validateCase(FIXTURE_ID, casesDir, { privateDir: mirrorRoot });
      expect(r.data).toBeUndefined();
      expect(r.issues.length).toBeGreaterThan(0);
      expect(r.issues.map((i) => i.file)).toContain("private:solution.json");
      // Like an invalid local solution: every issue is a solution-only one, so the case stays playable.
      expect(r.issues.every((i) => i.file === "private:solution.json" || i.file === "solution.json")).toBe(true);
      expect(r.playable).toBeDefined();
      const playable = await loadPlayableCase(FIXTURE_ID, casesDir, { privateDir: mirrorRoot });
      expect(playable.solution).toBeUndefined();
    }
  });

  it("a private character file with no public twin is an error", async () => {
    const { casesDir, mirrorRoot, priv } = await splitFixture();
    await writeJson(path.join(priv, "characters", "ghost.json"), { id: "ghost" });
    const r = await validateCase(FIXTURE_ID, casesDir, { privateDir: mirrorRoot });
    expect(r.issues.map((i) => i.file)).toContain("private:characters/ghost.json");
  });

  it("no private fields in anything a client route serves (public view, investigate)", async () => {
    const { casesDir, mirrorRoot } = await splitFixture();
    const c = await loadPlayableCase(FIXTURE_ID, casesDir, { privateDir: mirrorRoot });
    const allIds = c.evidence.map((e) => e.id);
    const fresh = getPublicCaseView(c);
    const open = getPublicCaseView(c, { discoveredEvidenceIds: allIds });
    const privateKeys = ["solution", "timeline", "facts", "beliefs", "intendedLies", "forbiddenPhrases", "knownFactIds", "revealConditions", "isAccurate", "relatedFactIds", "relatedCharacters", "opensWhen", "closesWhen", "guard", "featureConfig", "goals", "relationships", "murdererId", "explanation"];
    for (const v of [fresh, open]) {
      const { keys } = deepScan(v);
      for (const k of privateKeys) expect(keys.has(k), k).toBe(false);
    }
    // The merged (private-side) proving text is served once discovered, and not before.
    const proving = c.evidence.find((e) => e.id === PROVING)!;
    expect(JSON.stringify(open)).toContain(proving.description);
    if (!proving.initiallyAvailable) expect(JSON.stringify(fresh)).not.toContain(proving.description);
    const res = handleInvestigate({ locationId: proving.locationId! }, { caseData: c, env: TEST_ENV });
    const { keys } = deepScan(res.body);
    for (const k of privateKeys) expect(keys.has(k), "investigate " + k).toBe(false);
  });
});
