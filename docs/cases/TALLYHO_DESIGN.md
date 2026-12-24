# Case 002 · Murder Cruise on the S.S. Tallyho: Design Document

| | |
|---|---|
| **Case id** | `tallyho` |
| **Author** | Agatha (mystery and narrative design) |
| **Status** | Design only. No JSON, no art. A later build turns this into `cases/tallyho/*` mechanically. **Audited adversarially in `docs/cases/TALLYHO_CONSISTENCY_AUDIT.md`; every fix marked "fixed in this PR" there is applied below (finding ids `T-xx` in brackets).** Brought in line with `docs/CASE_TWO_IMPLEMENTATION_PLAN.md` (PR #34): the 1936 setting and era vocabulary (1.5), the purser (1.6), the helper picker and strict roles (4.7), real order landmarks (3.6), and section 11 brought up to date. |
| **Branch** | `agatha/case-tallyho-design` |
| **Depends on** | The progression model (`requires`/`lockedLine`, `leads`, `accuseGate`, key testimony). **It is built and on `main`** (Dexter's backend, commits 5831a5e to 4709822; Blackwood migrated in #36), and every Tallyho condition uses only the five shipped `Condition` atoms (plan 3.7). The two-culprit accusation (G1), the `setting` block and per-case `orderLandmarks` are decided in the plan but not built yet. |
| **Engine note** | `engine/` is untouched. Section 11 lists everything the engine cannot express today, with the smallest proposed change for each. |

---

# 0. Pitch summary (for George)

> **This page is spoiler-free.** Everything after the "SPOILERS BELOW" marker gives away the answer.

**Murder Cruise on the S.S. Tallyho** is a cartoon whodunit in a thunderstorm. Commodore Barnabas "Barnacle" Brine, the Marmalade King, throws his Last Tally-Ho Gala aboard his steam yacht. He means to make a Midnight Announcement that will wreck at least five people's lives. At 22:38 the whole ship hears him bellow his famous cheer, "TALLY-HO! SPREAD THE BRINE!". At 22:55 his niece finds him in his stateroom, bonked on the head with something heavy that has vanished, his orange toupee gone, marmalade everywhere and his pocket-watch smashed at 22:41. No doctor aboard, the wireless dead in the storm, and no police until the ship makes port in the morning.

**The cast (six suspects, all funny, all lying about something):**

- **Captain Horatio Bilge.** Never wrong, only "alters course". Secretly seasick.
- **Amadeo "The Great Zippelli".** Escape artist, speaks about himself in the third person, allergic to oranges on a marmalade yacht.
- **Dame Gherkina Piccalilli-Pratt.** The Pickle Queen. Every sentence is a pun about vinegar.
- **Persimmon "Percy" Brine.** The sweet, scatterbrained niece and heir. Sneaks carrots into her reticule.
- **Chef Boris Buttercrumb.** A huge, weepy giant who cries into the soufflé.
- **Chief Engineer Ottilie Wrenchley.** Talks to the boiler, trusts only machines.

**Why this is Death-on-the-Nile difficulty, not Blackwood difficulty:**

- **A bigger cast and six public motives.** The will, the pickle war, the recipe, the scrap yard, an old grudge and "the cargo". Every suspect has a juicy one.
- **An alibi that looks airtight.** The Commodore is "alive" at 22:38 and "dead" at 22:41, and almost everyone is accounted for in that window. The player's first instinct will be to chase the three people who are not.
- **Three red-herring subplots** (a recipe swindle, a goat in a lifeboat, an illicit still), each with its own funny little resolution.
- **A time of death that cannot be taken at face value**, and a proof that has to be earned with evidence, not a confession.
- **Two culprits who each did half the job** (a new multi-culprit accusation, see section 11).
- **Visual pay-offs.** The BONK lands, the sticky clues tell tales, and one very silly object ends up in a very wrong place.

**Length.** The fastest legal win is **32 actions** (Blackwood, now built on the same progression model: 10, as the validator prints). A typical game is **45 to 70**. Winning needs three key clues and two revealed testimonies, so it cannot be done on a lucky guess or a confession.

**Size against the brief:**

| Item | Target | This design | Note |
|---|---|---|---|
| Suspects | 6 | 6 | |
| Locations | 6 | 6 | |
| Clues | 9 to 10 | 10 | 3 are red-herring clues, 3 are key evidence |
| Secrets | about 14 | 15 | One extra: the culprit's "deed" confession, which is optional flavour and unreachable without heavy stress |
| Lies | 10 to 12 | 12 | |
| Red-herring subplots | 2 to 3 | 3 | Plus one half-subplot (Dame Gherkina at the door) that the same clues resolve |

**What I need from you (spoiler-safe):**

1. ~~**Two-culprit grading.**~~ **Decided: strict roles** (plan Q1). The accuse form always asks "Did anyone help?" with an explicit "No one helped" (plan Q2). Section 4.7.
2. ~~**The progression engine.**~~ **Done: progression is built and on `main`.** Section 11.
3. **Length.** Is a 32-action floor right for you, or do you want a lower or higher floor?

**What I need from the build:** one new field for the second culprit, one new reveal trigger, a few small validator tweaks. Section 11 has the full list.

---

The rest of this design document lives in the private case data (whodunit-cases).
