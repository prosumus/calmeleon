# Rules

Rules are edited graphically. Behind the editor, a rule set is one document with four sections, applied in this order: `filter`, `transform`, `organiser`, `duplicates`. It is shown here as YAML, which is also the import and export format.

> **State:** admins edit, preview and activate rules in the administration under "Regeln", and the worker applies the active rule set after every sync. All similarity values are provisional, because no real feeds have been available yet.

```yaml
version: 1

filter:
  - name: Drop internal meetings
    when: { any: [{ title: { containsWord: "intern" } }, { categories: { equals: "Internal" } }] }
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
| Further fields | `organizerShort`, `organizerUid`, `organizerEmail`, `organizerPhone`, `organizerUrl`, the same six with `coOrganizer` in front (`coOrganizer` is the name), `locationShort`, `locationUid`, `locationAddress`, `geo`, `geoAccuracy`; see [below](#further-fields-of-a-feed) |
| Any other | `property`, with the name of an ICS property |
| Operators | `equals`, `contains`, `containsWord`, `matches` (regular expression, [RE2 syntax](https://github.com/google/re2/wiki/Syntax)), `exists` (`true` or `false`) |
| Combination | `all`, `any`, `not` |

- Comparisons ignore case.
- `contains` also finds parts of words: "intern" matches "Internationales Winterfest". `containsWord` finds only whole words or phrases.
- Do not use `\b` in `matches` for whole words. In RE2 syntax it treats umlauts as the end of a word, so `\bübung\b` never matches and `\bgr\b` matches "Größe".
- Each field takes exactly one operator. Several fields in one condition must all apply.
- `all`, `any`, `not` and `expression` stand alone in a condition. To combine them with fields, put both into `all`.
- `categories` and `organizer` have several values; a condition applies if one of them fits. For `organizer` these are the name and the address without `mailto:`.
- A field without a value fits only `exists: false`.

### Further fields of a feed

Some feeds say more than the standard asks for. These fields are empty in all others:

| ICS property | Field |
|---|---|
| `X-ORGANIZER-SHORT`, `-UID`, `-EMAIL`, `-PHONE`, `-URL` | `organizerShort`, `organizerUid`, `organizerEmail`, `organizerPhone`, `organizerUrl` |
| `X-CO-ORGANIZER`, and with `-SHORT`, `-UID`, `-EMAIL`, `-PHONE`, `-URL` | `coOrganizer`, `coOrganizerShort`, `coOrganizerUid`, `coOrganizerEmail`, `coOrganizerPhone`, `coOrganizerUrl` |
| `X-LOCATION-SHORT`, `-UID`, `-ADDRESS` | `locationShort`, `locationUid`, `locationAddress` |
| `GEO` | `geo`, as `latitude;longitude` |
| `X-GEO-ACCURACY` | `geoAccuracy`: `EXACT` (address of the place), `CITY` (centre of its town) or `ORGANIZER` |

Every other property can be used by its name:

```yaml
filter:
  - name: Drafts
    when: { property: { name: X-SCRATCH, equals: "draft" } }
    action: drop
organiser:
  - name: Music school, also as co-organiser
    when: { any: [{ organizerUid: { equals: "org-17" } }, { coOrganizerUid: { equals: "org-17" } }] }
    unit: example-org/music
```

- An event can have several co-organisers; a condition applies if one of them fits. Two conditions can be met by two different ones.
- Upper and lower case make no difference in the name of a property. If a property occurs several times, a condition applies if one of its values fits.
- A name from the tables, such as `SUMMARY` or `X-LOCATION-UID`, means the same as its field.
- Participants (`ATTENDEE`), files, and what identifies or dates an event (`UID`, `DTSTART`, `DTSTAMP`, …) are not available. The rule set is refused with `property-name`.
- `transform` rules cannot change these fields.

## Filtering and transforming

The first `filter` rule that applies drops the event. `drop` is the only action.

Every `transform` rule that applies changes the event, from top to bottom; later rules and sections see the result. `set` names one or more fields except `source`. In each, every occurrence of the pattern in `replace` is replaced by `with`, where `$1` stands for the first group in brackets. Afterwards texts are trimmed, and an emptied field counts as missing. For `organizer` only the name changes. A text that is or would become longer than 100,000 characters stays as it was, which is reported.

The stored source event is never changed; rules work on a copy.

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

Expressions use the field names from the table above as variables. All are text, except `categories` and the five fields of co-organisers, which are lists. `property("X-SCRATCH")` gives the first value of any ICS property; its name must be written in quotes. `organizer` is only the name here; the address is in `organizerAddress`. Fields missing in an event are empty text or an empty list. Unlike the operators above, CEL distinguishes upper and lower case. For regular expressions there is `matchesPattern`, for example `title.matchesPattern("^A[0-9]")`; `(?i)` at the start of the pattern ignores case.

| Available | |
|---|---|
| Operators | `==`, `!=`, `<`, `<=`, `>`, `>=`, `&&`, `\|\|`, `!`, `? :`, `in`, `+`, `-`, `*`, `/`, `%`, `[ ]` |
| Text | `contains`, `startsWith`, `endsWith`, `matchesPattern`, `indexOf`, `lastIndexOf`, `substring`, `split`, `trim`, `lowerAscii`, `upperAscii` (both leave umlauts as they are), `size` |
| ICS properties | `property` |
| `categories`, `coOrganizer…` | `exists`, `exists_one`, `all`, `filter`, `size` |

These limits apply:

- It can only read the event it is given: no network, files, database or current time.
- At most 200 elements and 10 levels of nesting.
- `exists`, `exists_one`, `all` and `filter` work only directly on the lists of the event and not inside each other. All other functions of CEL are refused, among them `map`, `join` and `cel.bind`. The library has no limit on running time, and with these a short expression could run for hours or fill the memory.
- An event with more than 100 entries in a list or 100,000 characters makes an expression fail, and so does `property` after returning 100,000 characters in one run, and so does `matchesPattern` after reading 500,000 characters in one run.
- CEL's built-in `matches` is refused when saving. In the library it took 15 seconds on one hostile pattern in a trial; `matchesPattern` uses RE2 syntax through `re2js` and needed a few milliseconds. Its pattern must be written in quotes, not taken from a field.
- It is checked when the rule set is saved, including unknown fields and the type of the result. Whether a unit that an expression names exists is checked at run time.
- An expression that fails at run time, such as `categories[0]` without categories, never makes a rule apply, not even inside `not`. The failure is reported for the run log and the preview.
- It is stored as text in the rule document, so YAML import and export keep working.

## Assigning organisers

Rules are tried from top to bottom and the first match wins. A rule whose unit does not exist (any more) or whose expression fails is reported and skipped. If none matches, the organisation counts that belongs to the UID of the event's organiser (`X-ORGANIZER-UID`), which calmeleon finds or creates by itself, and then the source's default unit. Without one the event stays unassigned. It is published without an organisation, and admins find it in the list of events under "Ohne Organisation".

Rules can look at more than `ORGANIZER` because many feeds leave it out or fill in the person who created the entry.

## Duplicates

Within one source, `UID` plus `RECURRENCE-ID` identifies an event. Across sources UIDs are unreliable, so the `duplicates` rules compare pairs from **different** sources whose start times match. The first rule that fits gives the verdict:

| Verdict | Effect |
|---|---|
| `merge` | Both become one published event |
| `review` | Both stay published and the pair goes to the review list |
| `distinct` | Never merged |

If no rule fits, both stay published and nothing is reported, unless the [language model](machine-learning.md#how-differently-worded-duplicates-are-found) finds them similar. Without `duplicates` rules nothing is merged.

- An editor can decide on a pair if they have rights on the units of both events; otherwise an admin does.
- An editor's decision always overrides the rules and survives later syncs. It can also join events that no rule would compare, such as two from one source or at different times.
- What editors joined counts as one event for the rules: another event fits if it fits any part of it and no rule or decision keeps it apart from the others.
- If decisions contradict each other, such as A = B, B = C and A ≠ C, the older "same" gives way.
- An event joins a group only if it fits **every** member. This stops A = B and B = C from merging A with a C it does not resemble. The most similar titles are joined first, and the pair that is left over goes to review.
- Only events with the same visibility are compared or joined, and only if publishing is allowed for both sources or for neither. Otherwise a private text could get into a public event. Editors cannot override this.
- A missing title or place never fits, not even another missing one.
- `place: equal` compares the managed [places](architecture.md#sync-pipeline) of the two events instead of the texts, so it also fits if the sources write "Town hall, blue room" and "Blue room (town hall)". Both must have the same building, area, floor or room. A town is not enough, and a room is not the same as its building. An event whose place is not known for certain never fits.
- Fuzzy rules never put two events from the same source into one group.
- A recurring event is merged only with a series on the same dates, within the [window of stored dates](architecture.md#sync-pipeline). If two events share only some dates, such as a single event on a date of a series, a `merge` becomes a `review`. Excluded, cancelled and moved dates count as what they are.
- Titles and places are compared with `fuzzball`'s `token_sort_ratio`, which ignores case, punctuation and word order. Similarity is its result divided by 100, from 0 to 1.
- `numbers: equal` requires the same words containing digits in both texts. Without it, "Deutschkurs A1" and "Deutschkurs B1" reach 0.93 and would be merged if they start at the same time in the same place. Every `merge` rule that uses title similarity must set it; validation enforces this. Roman numerals up to the tens count as well, so "Teil I" and "Teil II" differ.
- Whatever the rule, titles that differ in such words are never merged automatically, for example by a rule that looks only at the place. The pair goes to review.
- `equal` ignores case and repeated spaces in titles and places. `uid` is compared exactly.
- The values above are starting points, to be set against real feeds.

### Merged events

In a merged event each field comes from the source with the highest priority that has a value; with equal priority, the source whose `slug` comes first. The event page names all its sources.

- Start, end and repetition come from the same event. If an editor joined a single event with a series, the series supplies them. An event without a duration takes the end of another one with the same start.
- Changed occurrences come from the series that supplies the repetition. Missing fields are filled from the same occurrence in the other sources.
- If a filter rule drops a changed occurrence, its date disappears from the series. If it drops the series but not the changed occurrence, that one is published on its own.
- An organiser name that is an e-mail address counts as missing.

### Review list

A pair gets there for one of these reasons, which are stored with it:

| `reason` | Why the events were not merged |
|---|---|
| `rule` | A rule asks for a review |
| `numbers` | A rule would merge them, but their titles differ in a number or level |
| `dates` | A rule would merge them, but they share only some of their dates |
| `group` | A rule would merge them, but one does not fit all events that were merged with the other |
| `meaning` | No rule fits, but the [language model](machine-learning.md#how-differently-worded-duplicates-are-found) finds that the texts mean the same |

The list has one pair for any two published events, the one with the most similar titles. Any decision between the two takes it off the list. Every run rebuilds the list; a pair that is still uncertain keeps its ID.

Editors decide in the administration under "Dubletten". A decision takes effect at once and can be undone there, which leaves the pair to the rules again. The page shows the 50 most similar pairs and the 50 newest decisions the user has rights on. Events that are not on the list cannot be joined or split there yet.

## Checking a rule set

A rule set is checked as a whole before it is saved, and all problems are reported together. Each has a stable `code`, the path in the document such as `organiser`, `2`, `when`, `title`, `matches`, and an English message. In YAML the line and column are added, in expressions the part that is wrong. All codes are in [`problems.ts`](../packages/core/src/rules/problems.ts); the UI translates them.

- Unknown sections, fields and operators are refused, so a typing error cannot switch off a rule unnoticed.
- A unit named directly must exist. A source is not checked, because deleting one would make older versions invalid.
- At most 500 rules per section and 1,000 characters per text, 5,000 per expression.
- YAML anchors and aliases are refused, because a small file could grow without limit through them.

## Graphical editor

Admins find the editor in the administration under "Regeln". On the left are all rules by section, on the right the one that is open.

- **Conditions** are lines in groups. In a group, all, at least one or none of the conditions must apply ("Alle treffen zu", "Mindestens eine trifft zu", "Keine trifft zu"). Groups can contain groups.
- **Order.** Rules move up and down with the two arrow buttons. Conditions are dragged by their handle, also into another group, or moved with the arrow keys while the handle has the focus.
- **Custom expressions.** Choose "Eigener Ausdruck" as the field of a condition, or "Ergebnis eines Ausdrucks" as the kind of assignment. The names of fields and units can be inserted with a click.
- **Other ICS fields.** Choose "Anderes ICS-Feld" as the field and type its name, such as `X-SCRATCH`. Whether any feed has it is not checked; the preview shows the effect.
- **Duplicates** compare two events instead of describing one, so these rules have a form of their own.
- **Problems** appear while typing, at the part they belong to. Saving is possible once there are none.
- **Undo** covers up to 100 steps, also an import. Unsaved changes are lost when the page is left; the editor asks first.
- **YAML.** The rules in the editor can be downloaded as a file. Reading a file replaces all rules in the editor and saves nothing. Comments in the file are lost.

The editor shows every document that is valid, including those written by hand. Saving without a change gives the same document.

### How it is built

The editor only reads and writes the document above. The engine, versions and preview do not depend on it, so the library could be replaced without touching existing rules. It is in `apps/web/src/admin/rules/`:

| File | Does |
|---|---|
| `conditions.ts` | Converts a condition to the tree of [React Query Builder](https://react-querybuilder.js.org/) and back |
| `editor-rules.ts` | Does the same for whole rule sets, and finds the part of the editor that each problem belongs to |
| `editor-state.ts` | Changes, undo and redo, as a pure reducer |
| `condition-editor.tsx` | React Query Builder with HeroUI's controls |
| `rule-action.tsx`, `duplicate-form.tsx` | What a rule does, and the form for duplicates; own forms, no library |
| `version-page.tsx`, `preview.tsx` | A version with its preview and the button that activates it |

- `not: { any: [...] }` is the group "none". Any other `not` is such a group with one entry. A group remembers in `shape` if the document wrote it in a short form, without a list.
- Every line and group needs a stable `id` before it is passed to the library, and its controls must be defined outside of components. Otherwise a text field loses the focus after the first key. The `id` is not saved.
- The checks are those of `parseRuleSet` and run in the browser. `@calmeleon/core/rules` holds only what they need, so that the browser does not load the rest of `packages/core`. The server checks again when saving.
- `@react-querybuilder/dnd` needs all three `react-dnd` packages installed to build, even with another drag-and-drop library.
- Do not use `@react-querybuilder/rules-engine`: its own README calls it "in a very early stage of development".

## Changing rules

Only admins change rules, because a rule can affect every organisation. A rule set is never edited in place. Saving creates a new draft, which is validated at once, and opens its page with the preview. The editor starts from the newest version that is a draft or in use. Any other version can be opened from the list below the editor and edited, which again creates a new one.

**Preview** runs the draft and the active rules against the stored events and compares the results. It saves nothing. The button that activates a version is below its preview. For each kind of change the page shows the first 50 events and the number of all. The preview lists:

| List | Events that |
|---|---|
| `dropped` | disappear, because a rule drops everything behind them |
| `restored` | were dropped so far and would be published |
| `reassigned` | get another unit, or none |
| `merged`, `split` | several events become, or that become several |
| `changed` | stay one event but get other contents, with the names of the fields |

It also gives the number of possible duplicates before and after, and the rules that could not be used for some events, with the reason.

**Activating** a version applies it to all stored events at once, without fetching any source. The rules in use and the published events change together or not at all. An older version can be activated again at any time; events that come back then have the same IDs as before. Only a version that names a unit which no longer exists is refused: save it as a new draft with the unit corrected.
