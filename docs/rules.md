# Rules

Rules are edited graphically. Behind the editor, a rule set is one document with four sections, applied in this order: `filter`, `transform`, `organiser`, `duplicates`. It is shown here as YAML, which is also the import and export format. Nothing here is implemented yet.

```yaml
version: 1

filter:
  - name: Drop internal meetings
    when: { any: [{ title: { matches: '\bintern\b' } }, { categories: { equals: "Internal" } }] }
    action: drop

transform:
  - name: Remove source prefix from title
    when: { source: { equals: city-library } }
    set: { title: { replace: "^Library: ", with: "" } }

organiser:
  - name: Economics department
    when:
      any:
        - organizer: { matches: "economics|department 3" }
        - location: { contains: "Building C" }
    unit: example-org/economics
  - name: Everything else from the city feed
    when: { source: { equals: city-feed } }
    unit: example-org

duplicates:
  - name: Same UID and start
    require: { uid: equal, start: equal }
    verdict: merge
  - name: Same time and place, similar title
    require: { start: equal, location: { similarity: 0.8 }, title: { similarity: 0.9, numbers: equal } }
    verdict: merge
  - name: Same time, similar title, place unknown
    require: { start: equal, title: { similarity: 0.85 } }
    verdict: review
```

## Conditions

| Fields | `title`, `description`, `location`, `organizer` (name and address), `contact`, `categories`, `url`, `source` |
|---|---|
| Operators | `equals`, `contains`, `matches` (regular expression, RE2 syntax), `exists` |
| Combination | `all`, `any`, `not` |

Comparisons ignore case. `contains` also finds parts of words: "intern" would match "Internationales Winterfest". Use `matches` with `\b` for whole words. Several fields in one condition must all apply.

## Custom code for special cases

Where the operators above are not enough, a condition or an assignment can hold a small expression. **The expression language is still open.** Whatever is chosen must meet these conditions:

- It can only read the event it is given: no network, files, database or current time.
- Running time and memory are limited, so an expression cannot block a sync.
- It is checked when the rule set is saved, and its result is validated: true or false for a condition, an existing unit for an assignment.
- An expression that fails at run time counts as "does not apply" and is reported in the run log and the preview.
- It is stored as text in the rule document, so YAML import and export keep working.

## Assigning organisers

Rules are tried from top to bottom and the first match wins. If none matches, the source's default unit applies. Without one the event stays unassigned and appears in a list for admins.

Rules can look at more than `ORGANIZER` because many feeds leave it out or fill in the person who created the entry.

## Duplicates

Within one source, `UID` plus `RECURRENCE-ID` identifies an event. Across sources UIDs are unreliable, so the `duplicates` rules compare pairs from **different** sources whose start times match. The first rule that fits gives the verdict:

| Verdict | Effect |
|---|---|
| `merge` | Both become one published event |
| `review` | Both stay published and the pair goes to the review list |
| `distinct` | Never merged |

- An editor can decide on a pair if they have rights on the units of both events; otherwise an admin does.
- An editor's decision always overrides the rules and survives later syncs.
- An event joins a group only if it fits **every** member. This stops A = B and B = C from merging A with a C it does not resemble.
- Fuzzy rules never put two events from the same source into one group.
- A recurring event is merged only with a series on the same dates. A single event that falls on a date of a series goes to review.
- Titles and places are compared with `fuzzball`'s `token_sort_ratio`, which ignores case, punctuation and word order. Similarity is its result divided by 100, from 0 to 1.
- `numbers: equal` requires the same words containing digits in both texts. Without it, "Deutschkurs A1" and "Deutschkurs B1" reach 0.93 and would be merged if they start at the same time in the same place. Every `merge` rule that uses title similarity must set it; validation enforces this. The values above are starting points, to be set against real feeds.

In a merged event each field comes from the source with the highest priority that has a value. The event page names all its sources.

## Graphical editor

Each rule is shown as "if these conditions apply, then do this", and rules can be put in order. The editor only reads and writes the document above. The engine, versions and preview do not depend on it, so the choice of library can change without touching existing rules.

**React Query Builder is the current direction**, not yet a final decision; the alternative is Blockly. Both were tried on 2027-01-01 in a Next.js 16.5 production build with React 19:

| | React Query Builder 8.29 | Blockly 13.5 |
|---|---|---|
| Style | Form with nested condition groups | Puzzle blocks on a canvas |
| Licence | MIT | Apache-2.0 |
| Works with the stack | Yes | Yes, but only when loaded in the browser (`ssr: false`) |
| HeroUI controls | Yes, mapped to HeroUI's select, input and button | No, draws its own interface |
| German texts | Passed in with the other UI texts | Own German language file, plus our block texts |
| Our format | `all`, `any` and `not` map directly in about 20 lines; adding, editing and dragging conditions gave the right result | Needs a translation from its block format; not tried |
| Watch out for | `@react-querybuilder/dnd` needs all three `react-dnd` packages installed to build, even with another drag-and-drop library | About 650 KB of script before compression |

Do not use `@react-querybuilder/rules-engine`: its own README calls it "in a very early stage of development". The list of rules and their actions is built from HeroUI components instead.

The `duplicates` section compares two events instead of describing one, so it gets a small form of its own with either library.

## Changing rules

Only admins change rules, because a rule can affect every organisation. A rule set is never edited in place. Saving creates a new draft, which is validated at once. **Preview** runs the draft against the stored events and lists what would change: events dropped, reassigned, newly merged or split. Activating it applies the change, and an older version can be activated again at any time.
