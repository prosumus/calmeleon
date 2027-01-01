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

Where the operators above are not enough, a condition or an assignment can hold an expression in [CEL](https://cel.dev), the Common Expression Language:

```yaml
organiser:
  - name: Jazz evenings at the town hall
    when:
      all:
        - source: { equals: city-feed }
        - expression: 'title.startsWith("Konzert") && categories.exists(c, c == "Jazz")'
    unit: example-org/music
  - name: Department named in the title
    when: { title: { matches: '^(Economics|Design):' } }
    unit:
      expression: 'title.startsWith("Economics") ? "example-org/economics" : "example-org/design"'
```

Expressions use the field names from the table above as variables. All are text, except `categories`, which is a list. Fields missing in an event are empty text or an empty list. Unlike the operators above, CEL distinguishes upper and lower case. For regular expressions there is `matchesPattern`, for example `title.matchesPattern("^A[0-9]")`.

These limits apply:

- It can only read the event it is given: no network, files, database or current time.
- At most 200 elements and 10 levels of nesting. CEL has no endless loops and can only repeat over `categories`, so an expression cannot block a sync.
- CEL's built-in `matches` is refused when saving. In the library it took 15 seconds on one hostile pattern in a trial; `matchesPattern` uses RE2 syntax through `re2js` and needed a few milliseconds.
- It is checked when the rule set is saved, including unknown fields and the type of the result. The result is validated at run time: true or false for a condition, an existing unit for an assignment.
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

The editor is built with [React Query Builder](https://react-querybuilder.js.org/). Each rule is shown as "if these conditions apply, then do this", and rules can be put in order. The editor only reads and writes the document above. The engine, versions and preview do not depend on it, so the library could be replaced without touching existing rules.

Findings from a trial on 2027-01-01 in a Next.js 16.5 production build with React 19 and HeroUI 3:

- Its controls are replaced by HeroUI's select, input and button, and all labels come from the message file.
- `all`, `any` and `not` map directly to its data in about 20 lines. Adding, editing and dragging conditions gave the right result.
- `@react-querybuilder/dnd` needs all three `react-dnd` packages installed to build, even with another drag-and-drop library.
- Every condition and group needs a stable `id` before it is passed to the library. Without one, a text field loses focus after the first key. The `id` is not saved in the rule document.
- Do not use `@react-querybuilder/rules-engine`: its own README calls it "in a very early stage of development". The list of rules and their actions is built from HeroUI components instead.

A condition or an assignment can be switched to "custom expression", which shows a text field for CEL. Errors appear while typing.

The `duplicates` section compares two events instead of describing one, so it gets a small form of its own.

## Changing rules

Only admins change rules, because a rule can affect every organisation. A rule set is never edited in place. Saving creates a new draft, which is validated at once. **Preview** runs the draft against the stored events and lists what would change: events dropped, reassigned, newly merged or split. Activating it applies the change, and an older version can be activated again at any time.
