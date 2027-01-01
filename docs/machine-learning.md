# Machine learning

Machine learning **suggests**, people decide. It helps where the rules give no answer: events without an organisation, missing categories, and duplicates that are worded differently. Rules stay in charge, and calmeleon works fully with machine learning switched off.

> **So far** the worker computes and stores the vectors. Nothing uses them yet: suggestions follow with [#25](https://github.com/prosumus/calmeleon/issues/25), duplicates with [#26](https://github.com/prosumus/calmeleon/issues/26).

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

## What a trial showed

Ten made-up pairs were compared on 2027-01-01 with the model on Node.js 26. This is an illustration, not a measurement of quality.

| Pair | Same event? | Model | Shared letters |
|---|---|---|---|
| Weihnachtskonzert des Stadtorchesters / Christmas concert of the city orchestra | yes | 0.93 | 0.18 |
| Lange Nacht der Museen / Museumsnacht 2027 | yes | 0.91 | 0.34 |
| Deutschkurs A1 / Deutschkurs B1 | **no** | **0.97** | 0.80 |
| Yoga für Anfänger / Yoga für Fortgeschrittene | **no** | **0.94** | 0.41 |

The model finds pairs that text comparison misses, but it rates some different events higher than real duplicates. No threshold separates the two groups, which is why it may only fill the review list.

## When suggestions are shown

- A kind of suggestion appears only after it was right in at least 90 % of cases on past decisions that were held back for checking, with at least 200 such decisions. Both values are settings and starting points.
- Each suggestion names the similar events it is based on.
- Each is stored with its model version and with whether it was accepted. The acceptance rate is a metric.
- Admins can switch off each kind separately.
- People see suggestions only for events they may edit. Unassigned events therefore go to admins.

If a kind of suggestion stays below the limit on real data, it is removed rather than tuned endlessly.
