# Machine learning

Machine learning **suggests**, people decide. It helps where the rules give no answer: events without an organisation, missing categories, and duplicates that are worded differently. Rules stay in charge, and calmeleon works fully with machine learning switched off.

## Where it is used

| Task | What the model adds | What happens with it |
|---|---|---|
| Organisation | Events no rule assigns are compared with already assigned ones | Up to three suggested units, one click to accept |
| Categories | The same comparison for events without categories | Suggested categories, one click to accept |
| Duplicates | Pairs at the same time whose titles mean the same in other words or another language | The pair goes to the review list, never straight to a merge |

## Where it is not used

| Task | Better solution |
|---|---|
| Same UID, same start, nearly the same title | Rules and text similarity: exact, explainable and free |
| Known organisers, such as a fixed sender or place | One organiser rule |
| Reading ICS, time zones, recurring events | The standard defines the answer |
| Merging or publishing without a person | Mistakes would hide real events |
| Generating or rewriting event texts | Not a goal of calmeleon |

## How it works

A small multilingual language model turns title, place and description into a vector. Texts with a similar meaning get similar vectors.

- **Suggestions for units and categories** come from the most similar events that are already assigned. There is no training run: each accepted suggestion or correction counts from then on. Assignments confirmed by people weigh more than those made by rules.
- **Duplicates** are compared only when their start times match, as in the [rules](rules.md#duplicates).

| Part | Choice |
|---|---|
| Model | [`multilingual-e5-small`](https://huggingface.co/intfloat/multilingual-e5-small), 8-bit, 118 MB, MIT licence ([notice](../packages/ml/NOTICE.md)) |
| Runtime | `onnxruntime-node` on the CPU, with `@huggingface/tokenizers` |
| Delivery | Inside the container image, fixed by checksum; nothing is downloaded at run time |
| Storage | Vectors in PostgreSQL as plain arrays; no extra extension or service |

**Privacy.** Everything runs in the cluster and no event leaves it.

- The model reads only title, place and the first 300 characters of the description. Web and e-mail addresses and phone numbers are removed first. Names of people in these texts stay.
- Organisers, contacts and attendees are not given to it.
- Private, confidential and withdrawn events are left out. If an event becomes one of these, its vector is deleted.
- ONNX Runtime reports its use to Microsoft by default. `packages/ml` switches this off before it loads the library, and a test checks it.

### In the worker

The job `embed-events` runs after each run that publishes events, also if nothing changed. It compares the text of every event with the stored hash, and computes a vector only if the text or the model is new. Events with the same text share the work.

The model runs in a process of its own (`apps/worker/src/embed.ts`), which the job starts only when there is something to compute and ends afterwards. So the model takes no memory while it is idle, and a crash in it cannot end a sync. The process has a low priority, uses one core, and sees neither the database nor its password.

| Measured in the container on 2027-01-01 | |
|---|---|
| Memory of the process | up to 420 MB, only while it works |
| Time to start | about 1 second |
| Time per event | 3 ms for a title with a place, 10 ms with 200 characters of description |
| Size of the image | 130 MB for the model, 46 MB for the runtime |

50,000 events with different texts therefore take two and a half to nine minutes the first time, and seconds afterwards.

**Switching it off.** The model is used if `MODEL_DIR` names its folder. The chart sets it unless `suggestions.enabled` is `false`. For development, `pnpm model:fetch` downloads the model to `packages/ml/model`; then start the worker with `MODEL_DIR=$PWD/packages/ml/model`. Vectors that are already stored stay when it is switched off.

**Changing the model.** Change revision, checksums and `id` in `packages/ml/src/model-files.ts` and the notice. All vectors are then computed again, because those of different models cannot be compared.

### How a suggestion is made

After the vectors, the same job checks and renews the suggestions (`apps/worker/src/embeddings/update-suggestions.ts`; the calculation is in `packages/ml/src/suggest.ts`). If nothing relevant changed since the last time, it stops there.

1. **Who gets suggestions:** public events with a date still to come that have no unit, or no category. If an editor emptied the field on purpose, it stays empty.
2. **Examples** are all public events that have a unit or category. Events with the same text and the same label count once, so that a weekly course does not outvote everything else.
3. The ten most similar examples vote. The more similar, the more weight; an example that an editor decided counts three times as much as one from a rule or a source.
4. The first suggestion needs at least half of the votes, each further one a fifth. There are at most three, and none if no example is similar enough.

### How differently worded duplicates are found

The same job then looks for pairs (`update-similar-events.ts`, `packages/ml/src/similar-pairs.ts`): public events from different sources with a common start still to come whose similarity is at least 0.88, at most three pairs for an event. If the pairs changed, it has the published events built again, because the [pipeline](rules.md#review-list) decides what becomes of them:

1. Decisions of editors and verdicts of the rules come first. The model counts only where neither says anything about the two events.
2. Titles whose numbers or levels differ, such as A1 and B1, are left out.
3. What remains goes to the review list with the reason `meaning`. **The model never merges anything.**

### Accepting and rejecting

**Accepting** stores a [correction](architecture.md#corrections-by-editors), so it survives the next sync and can be undone on the page of the event. A category is added to those already there. **Rejecting** is remembered for this event and never suggested again.

## What a trial showed

Ten made-up pairs were compared on 2027-01-01 with the model on Node.js 26. This is an illustration, not a measurement of quality.

| Pair | Same event? | Model | Shared letters |
|---|---|---|---|
| Weihnachtskonzert des Stadtorchesters / Christmas concert of the city orchestra | yes | 0.93 | 0.18 |
| Lange Nacht der Museen / Museumsnacht 2027 | yes | 0.91 | 0.34 |
| Deutschkurs A1 / Deutschkurs B1 | **no** | **0.97** | 0.80 |
| Yoga für Anfänger / Yoga für Fortgeschrittene | **no** | **0.94** | 0.41 |

The model finds pairs that text comparison misses, but it rates some different events higher than real duplicates. No threshold separates the two groups, which is why it may only fill the review list.

For the limit of 0.88, 38 made-up pairs were compared.

| Limit | Found of 16 pairs that are the same | Found of 22 that are different |
|---|---|---|
| 0.86 | 11 | 10 |
| **0.88** | **10** | **7** |

The titles of most of the 16 pairs reach only 0.3 to 0.55 in the text comparison, so usual rules miss them. The model therefore adds pairs on these examples, at the price of some wrong ones on the review list. **Whether that is worth it on real events is open**: the comparison with decisions by editors needs real calendars and follows with [#70](https://github.com/prosumus/calmeleon/issues/70).

Organisations and categories were tried on 56 made-up events, each one held back in turn. **No real events were available** ([#11](https://github.com/prosumus/calmeleon/issues/11)), so these numbers say that the method works, not how good it will be.

| First suggestion | Right, with place and description | Right, with the title only |
|---|---|---|
| Organisation | 49 of 52 | 25 of 33 |
| Categories | 42 of 49 | 25 of 35 |

For the remaining events there was no suggestion, because nothing was similar enough.

## When suggestions are shown

For organisations and categories:

- **Only if they are right often enough.** A kind appears after its first suggestion was right in at least 90 % of at least 200 past decisions. Admins change both values under *Vorschläge*.
- **Only decisions by people count:** corrected units and categories, and rejected suggestions. What rules assign proves nothing about the model. Each decision is checked without using the event itself or others with the same text.
- **So at first there are no suggestions.** They start after editors have corrected some 200 events, or earlier if an admin lowers the limit.
- Each suggestion names the similar events it is based on. Events that the user may not edit are only counted.
- Each is stored with its model version and with whether it was accepted. Admins see how many were accepted and rejected on the same page, and Prometheus gets the numbers as `calmeleon_suggestions_decided`.
- Admins can switch off each kind separately. Its open suggestions are then deleted; decisions stay.
- People see suggestions only for events they may edit. Unassigned events therefore go to admins.

Duplicates have no such limit. They only fill a list that people work through anyway, and the decisions there are the only way to measure them. Each decision stores the reason why the pair was listed. Under *Vorschläge*, admins see how many of the pairs that only the model found were the same event, which is exactly what it adds to the rules. They can switch it off there.

If a kind of suggestion stays below the limit on real data, it is removed rather than tuned endlessly.
