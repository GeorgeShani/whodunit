/**
 * SERVER-ONLY. Case-split step 1: an optional PRIVATE MIRROR of a case, merged over the public case files.
 *
 * Layout (DESIGN.md §2, split.md §5): the mirror root holds `cases/<id>/` with the same relative paths as the
 * public tree. `case.json`, `evidence.json` and `characters/<c>.json` hold only the private parts, and
 * `timeline.json` / `solution.json` are whole files. Merge rules:
 *  - objects: deep-merge; on a key present on both sides the private value wins (during migration the public file
 *    still holds every field, so overlap is expected and must load identically);
 *  - arrays of objects with `id` (facts, leads, locations, evidence, secrets, beliefs, lies) or, for relationships,
 *    `targetCharacterId`: match by that key and merge fields; public order first, private-only items appended in
 *    private order;
 *  - any other array (goals, knownFactIds, ...): the private array replaces the public one;
 *  - `characters/*.json`: paired by file name; a private character file with no public twin is an error;
 *  - whole-file private (`timeline.json`, `solution.json`): the mirror's file replaces the public one.
 * Mirror-less loads never call into this module's merge, so behaviour without a mirror is unchanged.
 */
import { existsSync } from "node:fs";
import path from "node:path";

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/** The key an array item is matched by, or undefined when items are not keyed objects. */
function itemKey(items: readonly unknown[]): "id" | "targetCharacterId" | undefined {
  if (!items.length || !items.every(isObj)) return undefined;
  if (items.every((x) => typeof (x as Obj).id === "string")) return "id";
  if (items.every((x) => typeof (x as Obj).targetCharacterId === "string")) return "targetCharacterId";
  return undefined;
}

/** Deep-merge `priv` over `pub`; private wins on scalar or unkeyed-array conflicts. Pure: inputs are not mutated. */
export function mergePrivate(pub: unknown, priv: unknown): unknown {
  if (priv === undefined) return pub;
  if (pub === undefined) return structuredClone(priv);
  if (isObj(pub) && isObj(priv)) {
    const out: Obj = {};
    for (const k of new Set([...Object.keys(pub), ...Object.keys(priv)])) {
      out[k] = k in priv ? mergePrivate(pub[k], priv[k]) : structuredClone(pub[k]);
    }
    return out;
  }
  if (Array.isArray(pub) && Array.isArray(priv)) {
    const key = itemKey([...pub, ...priv]);
    if (!key) return structuredClone(priv);
    const privBy = new Map(priv.map((x) => [(x as Obj)[key] as string, x]));
    const seen = new Set<string>();
    const out = pub.map((x) => {
      const k = (x as Obj)[key] as string;
      seen.add(k);
      return privBy.has(k) ? mergePrivate(x, privBy.get(k)) : structuredClone(x);
    });
    for (const x of priv) if (!seen.has((x as Obj)[key] as string)) out.push(structuredClone(x));
    return out;
  }
  return structuredClone(priv);
}

export const PRIVATE_DIR_ENV = "CASE_DATA_DIR";

/**
 * The private mirror root (`cases/<id>/` inside it), or undefined when there is none.
 * Order: `CASE_DATA_DIR`; then the sibling checkout `../whodunit-cases`; then the build-time fetch dir `.case-data/`.
 * Looked up only for the repo's own `cases/` directory, so tests that load copies from temp dirs see no mirror.
 */
export function resolvePrivateRoot(casesDir: string, defaultCasesDir: string, env: NodeJS.Dict<string> = process.env): string | undefined {
  if (path.resolve(casesDir) !== path.resolve(defaultCasesDir)) return undefined;
  const pointed = env[PRIVATE_DIR_ENV]?.trim();
  if (pointed) return path.resolve(pointed);
  for (const c of [path.resolve(defaultCasesDir, "..", "..", "whodunit-cases"), path.resolve(defaultCasesDir, "..", ".case-data")]) {
    if (existsSync(path.join(c, "cases"))) return c;
  }
  return undefined;
}
