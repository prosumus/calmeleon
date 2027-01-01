import type { MatchDecision, StoredPossibleDuplicate } from "@calmeleon/db";
import { Card, Chip } from "@heroui/react";
import { useTranslations } from "next-intl";

import { Notice } from "../../components/notice.tsx";
import { PageHeader } from "../../components/page-header.tsx";
import type { Compared, Excerpt } from "../../server/duplicates.ts";
import { ActionForm } from "../action-form.tsx";
import { decideAction, undoAction } from "./actions.ts";
import { ComparedEvents } from "./compared-events.tsx";

type Possible = Compared<StoredPossibleDuplicate>;
type Decision = Compared<MatchDecision>;
/** Names of the units by ID. */
type Units = ReadonlyMap<string, string>;

const verdicts: readonly MatchDecision["verdict"][] = ["same", "different"];

interface DuplicateReviewProps {
  possible: Excerpt<Possible>;
  decisions: Excerpt<Decision>;
  units: Units;
}

/** The pairs that wait for a decision, and below them the decisions, which can be undone. */
export function DuplicateReview({ possible, decisions, units }: DuplicateReviewProps) {
  const t = useTranslations("admin.areas.duplicates");
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <div className="grid gap-8">
        <section aria-labelledby="open" className="grid gap-3">
          <h2 id="open" className="text-xl font-semibold">
            {t("open.title")}
          </h2>
          {possible.count === 0 ? (
            <Notice>{t("open.empty")}</Notice>
          ) : (
            <p className="text-muted">
              {t("open.count", { count: possible.count })}{" "}
              {possible.items.length < possible.count &&
                t("open.limited", { shown: possible.items.length })}
            </p>
          )}
          <ul className="grid gap-4">
            {possible.items.map((pair) => (
              <li key={pair.id}>
                <PossiblePair pair={pair} units={units} />
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="decided" className="grid gap-3">
          <h2 id="decided" className="text-xl font-semibold">
            {t("decided.title")}
          </h2>
          <p className="text-muted">
            {decisions.count === 0 ? t("decided.empty") : t("decided.description")}{" "}
            {decisions.items.length < decisions.count &&
              t("decided.limited", { shown: decisions.items.length, count: decisions.count })}
          </p>
          <ul className="grid gap-4">
            {decisions.items.map((decision) => (
              <li key={decision.id}>
                <DecidedPair decision={decision} units={units} />
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}

/** Names of both events, so that every button says what it is about. */
function useTitles({ first, second }: Possible | Decision) {
  const t = useTranslations("admin.areas.duplicates.event");
  return {
    first: first.event.title ?? t("noTitle"),
    second: second.event.title ?? t("noTitle"),
  };
}

function PossiblePair({ pair, units }: { pair: Possible; units: Units }) {
  const t = useTranslations("admin.areas.duplicates");
  const titles = useTitles(pair);
  return (
    <Card>
      <p className="text-muted">
        {t(`reasons.${pair.reason}`, { rule: pair.rule })}{" "}
        {pair.similarity > 0 && t("similarity", { similarity: pair.similarity })}
      </p>
      <ComparedEvents events={[pair.first, pair.second]} units={units} />
      <div className="flex flex-wrap gap-3">
        {verdicts.map((verdict) => (
          <ActionForm
            key={verdict}
            action={decideAction}
            values={{ pairId: pair.id, verdict }}
            submit={t(verdict)}
            submitLabel={t("pairLabel", { verdict: t(verdict), ...titles })}
          />
        ))}
      </div>
    </Card>
  );
}

function DecidedPair({ decision, units }: { decision: Decision; units: Units }) {
  const t = useTranslations("admin.areas.duplicates");
  const titles = useTitles(decision);
  return (
    <Card>
      <p className="flex flex-wrap items-center gap-2">
        <Chip>{t(decision.verdict)}</Chip>
        <span className="text-muted">{t("decided.at", { date: decision.updatedAt })}</span>
      </p>
      <ComparedEvents events={[decision.first, decision.second]} units={units} />
      <ActionForm
        action={undoAction}
        values={{ decisionId: decision.id }}
        submit={t("decided.undo")}
        submitLabel={t("decided.undoLabel", titles)}
      />
    </Card>
  );
}
