# Three-step lead hints

Short spec for Dexter. George approved the feature on 20 November 2026. The room's design, plus Marvin's rule: the engine, never the AI, picks each hint, and no hint ever names the killer or the helper.

This document holds the rules and the schema only. The 18 authored three-step hint texts live in the private case data, not in this public repo. **Do not add a `hints` field to public case JSON.** Once the schema is on main, the `hints` arrays belong to the private side of each case. The standing `lead.hint` string is unchanged in shape (PUBLIC, shown while the lead is open, max 240). Leaky standing hints were rewritten in this PR, still as that single string.

Toon will style a served hint as a typed note dropping into the notebook, like the player's own thought, with a soft typewriter tap. Every stepped text is written in the second person or an impersonal voice, never as the game addressing the detective.

## What already exists

- Each lead has one `hint` string (max 240). `publicProgress` sends that string only while the lead is open. Hidden leads do not publish their hint. Closed leads publish `closedLine` instead.
- `POST /api/hint` is a different system: one spoiler-safe contradiction hint (`engine/hint-handler.ts`, `engine/hints.ts`), cooldown `HINT_COOLDOWN_TURNS = 3`, no model call. It names a character whose story may clash with something the player already holds. It does not serve lead hints today.
- Tallyho already had per-lead standing hints. Gremlin found that `lead-motive` gave the answer away. That string, and the other leaks listed at the end, are fixed in this PR.

## Proposed data shape

Keep `hint` as the standing notebook line. Add an optional, **server-only** array on the same lead:

```jsonc
"hints": [
  { "tier": 1, "text": "<=160", "requires": { /* optional Condition */ } },
  { "tier": 2, "text": "<=160", "requires": { /* optional Condition */ } },
  { "tier": 3, "text": "<=160", "requires": { /* optional Condition */ } }
]
```

- `tier` is 1, 2 or 3: (1) where to look, (2) what to look at, (3) what to do with it (for example, who to show it to).
- Exactly three entries, one of each tier, when the array is present. `text` is required, trimmed, 1 to 160 characters. No em or en dashes. Second person or impersonal thought voice.
- Optional `requires` uses the existing `Condition` schema. The engine must not serve that tier until the condition holds.
- A gating lead (an id in `accuseGate.closedLeadIds`) should have a `hints` array. Validator: warning until every gating lead in a public case has one, then error. Non-gating leads may have one later; it is not required.
- **Private and server-only.** The `hints` arrays are private case data under the case-split design; they are loaded server-side from the private case data and never committed to the public repo. Do not copy `hints` into `getPublicCaseView`, `PublicProgress`, or any other client payload. Only the single served `text` leaves the server, and only after the player asks. If the array were public, a player could read every tier from the case payload without using a hint and without the "solved with help" flag. Standing `hint` stays public, so it must stay gentle (see leak rules).
- Do not replace or overload the existing `hint` field. The standing line and the requestable ladder do different jobs.

## How the engine picks a hint

No model calls. The engine owns the choice, the cooldown, and the flag.

1. Refuse if the case is closed (same 409 as today's hint route).
2. Refuse, without consuming a tier or setting the helped flag, if the player has not yet taken a real action: no location search, no interrogation exchange, and no evidence beyond what was initially available. A fresh game does not get a thought handed to it.
3. Share the existing hint cooldown (3 turns), or a matching one. A cooldown or "nothing further" refusal does not consume a tier, does not count as a save, and does not set the flag. A "none" contradiction answer already works this way.
4. A lead is eligible only while its state is `open`. Hidden and closed leads never receive a stepped hint. (If a lead closes as soon as its key clue is found, tier 3 has to be a last action that obtains that clue, or a "show it to" action that is reachable before the close. Do not serve hints after the lead has closed.)
5. Only serve a tier whose `requires`, if any, holds against the current state, and that still points at something the player has already found or can reach next (the close condition is still unmet, and any clue or room the text depends on is in hand or currently findable).
6. If the request includes a `leadId`, only that lead is considered. If it is missing, hidden, closed, or its next tier cannot be served yet, refuse with an in-character "nothing further occurs to you" line.
7. If no `leadId` is sent, pick among eligible open leads, preferring ids in `accuseGate.closedLeadIds`, then case order.
8. **Tiers are served in strict order.** For the chosen lead, the next hint is always its lowest unused tier. If that tier's `requires` holds, serve it and mark it served. If it does not hold, serve no hint for that lead yet: never skip ahead to a higher tier, and never re-serve or go back to a lower one. A late asker whose later tiers' `requires` already hold still starts at tier 1 and climbs one tier per request. Every served tier still counts as using a hint.
9. Served tiers stay served, so each lead's served sequence is monotonic: 1, then 2, then 3, and it never goes backward. Never invent fallback wording. If no authored tier is eligible, fall back to today's contradiction hint when the request did not name a `leadId`.

Suggested request: today's `{ caseId?, stateToken? }` plus optional `leadId`. Suggested response: keep `line` as the thought the notebook types, and distinguish kind so the client can tell a lead thought from a contradiction hint (for example `kind: "lead" | "contradiction"` and, for a lead, `{ leadId, tier }`). Dexter can settle the exact fields.

The Hint control in the notebook (Toon's typed note) is the natural place to ask for a lead's next thought. The existing contradiction button can stay, or `/api/hint` can route to a lead thought first and fall back to a contradiction. Either is fine so long as the picker above holds.

## "Solved with help"

- New game-state fields (names up to Dexter): a count of served lead hints, and which tiers of which leads have been served, so a resumed save does not re-offer or drop the flag.
- The first time an authored lead hint is actually delivered, set a `solvedWithHelp` flag (or derive it from the count).
- A win with that flag still plays the normal ending and still reveals the solution. The ending screen also marks the win as "Solved with help", in the same spirit as today's sloppy rating. Optional: an `endings.helpedRemark` line, like `sloppyRemark`, appended after the ending. If a win is both sloppy and helped, show both.
- A loss never shows the mark (the player did not solve). The flag may still be in the saved state.
- Recommendation: only authored **lead** hints set the flag. Today's contradiction hints already exist in live play with no ending penalty; folding them in would change current Blackwood. George can override this.
- The flag does not change the win rule, the accuse gate, or citation grading.

## Save interaction

Using a delivered lead hint counts as a save. On a successful serve: write the new hint fields into the signed token, bump the save version, and persist (same path as any other state-changing action). A refused request is not a save. If the database is down, the signed token still carries the flag and the used tiers, the same way other progress does.

## Leak rules

These apply to standing `hint` strings and to every stepped `text`.

- Never name the killer or the helper, or point at them as the answer ("the person who did it", "the one who helped").
- Never state a conclusion: a motive, a true time of death, a broken alibi presented as fact, a relationship revealed ("that is not hate"), or the final deduction of who did it.
- Never skip the deduction. A hint may point at the next room, clue, or person to ask. It may not tell the player what to conclude once they get there.
- Tier 3 may say who to show a found clue to, by role or by a fact already in hand, without naming anyone the player has not already connected to that clue. It must still leave the conclusion to the player.
- Hints only point at clues the player has found or can reach next. That is why later tiers have `requires`.
- Standing `hint` is public while the lead is open, and every standing hint is also treated as public text for the "do not name unfound clues" check. Hints must not name hidden evidence, its hiding place, or anything only discoverable later. Each case's banned-word list for this check lives in the private case data. Stepped texts can be more specific because they are server-only until served.
- Where a case sets a period vocabulary (`setting.vocabulary`), its texts must pass that list: no banned words, and prefer its allowed words.
- No em or en dashes. Prefer 160 characters or fewer (standing `hint` may use the schema max of 240).

## Test ideas

- Serving a hint sets the flag, increments the count, records the tier, and (once saves ship) bumps the save version.
- A second request on the same lead, after cooldown, returns the next tier in order (the lowest unused one) if its `requires` holds, or "nothing further" if it does not or if all three tiers are used.
- No request before a real action, on a hidden or closed lead, or during cooldown, sets the flag or consumes a tier.
- A late-game first request on a lead whose later `requires` already hold still receives tier 1 (strict order, never skip ahead) and sets the flag. Repeated requests on that lead then return tier 2, then tier 3, then "nothing further", and never a lower tier than one already served.
- The fastest legal path is unchanged (Blackwood 10, Tallyho 32). Hints are never required to win.
- Typecheck and validator: unresolved ids in `requires`, a missing tier, a text over 160, a gating lead without `hints` (warning, then error).
- Leak corpus: concatenating every standing `hint`, every stepped `text`, and every served combination must not contain the murderer or accomplice's name, "did it", the true motive label, or a case's true time of death as an answer. Include Gremlin's attack: ask for every hint, on every gating lead, in every order, and stitch them together; the stitched set still must not yield the solution.
- Public view and progress never include unserved `hints` arrays. A finished game reopened from a save still shows "Solved with help" if a lead hint was used.
- No live model calls in any of the above.

## Standing hint rewrites in this PR

These stay in the current `hint` field. Stepped texts are documented below and wait for the schema.

| Case | Lead | Why it leaked | New standing hint |
| --- | --- | --- | --- |
| Tallyho | `lead-motive` | Open from the start. "Five people stood to lose something by midnight. Which loss was worth a man's life?" framed the solution as picking the fatal item from a list the player has not yet found. | Find out what he meant to say at midnight. The speech may still be somewhere in his cabin. |
| Tallyho | `lead-stager` | The old wording asked who carried out the helper's exact move. | That cheer came out of a box, not a throat. Someone had to start it. Ask who could have reached the chartroom when it played. |
| Tallyho | `lead-recipe` | "That is not hate" stated the conclusion about the hidden arrangement between the two. | Two people who claim to hate each other's trade cannot meet each other's eyes. Ask what business they had in common tonight. |
| Blackwood | `lead-alibi` | "Somebody's story is going to spring a leak. Find whose, and make them say so" asserted that the joint alibi is false and that someone will confess it. | Two people swear they never left each other's side. Ask whether anyone in the nearby rooms heard otherwise. |
| Blackwood | `lead-motive` | Mild: "somebody in this house is better off tonight" stated a benefit as fact, and the lead is open from the start. Tightened to a paper trail, with no named beneficiary. | A quarrel over money leaves a paper trail. Ask what they were arguing about, then see whether any of those papers are still in the house. |

Other standing hints were audited and left as they are (including Tallyho `lead-alibi` and `lead-time`, and Blackwood `lead-letter`, which tests still require to say "the letter was gone" and not "bare").

## Authored three-step texts

The 18 authored three-step texts (Blackwood: 2 gating leads, 6 texts; Tallyho: 4 gating leads, 12 texts) live in the private case data. They are not published here, and they are not in public case JSON.

## Counts

- Blackwood: 2 gating leads, 6 stepped texts, plus 2 standing rewrites (`lead-motive`, `lead-alibi`).
- Tallyho: 4 gating leads, 12 stepped texts, plus 3 standing rewrites (`lead-motive`, `lead-stager`, `lead-recipe`).
- Total stepped texts authored: 18. They live in the private case data; none of them are in public case JSON.

## What still needs Dexter (and George)

- Schema, loader, `POST /api/hint` (or a sibling route), game-state fields, ending badge, and the tests above. Agatha will fill the arrays from the private case data once that schema is on main.
- Whether contradiction hints also mark "solved with help" (recommendation: no).
- Optional `endings.helpedRemark` copy, if you want a spoken line as well as the badge.
- Toon: the typed-note treatment and the typewriter tap.
- Gremlin: milk the served hints for the solution on a preview, once this is built.
- How to Play will need a short, spoiler-free note when the button ships. Not in this PR.
