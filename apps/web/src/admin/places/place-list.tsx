import type { Place } from "@calmeleon/db";
import { Card, Link } from "@heroui/react";
import { useTranslations } from "next-intl";

import { PageHeader } from "../../components/page-header.tsx";
import { adminAreaPath } from "../areas.ts";
import type { PlaceTexts } from "../../server/place-texts.ts";
import { Section } from "../section.tsx";
import { feedRecordsPath } from "../feed-records/record-options.ts";
import { treeLabels } from "../unit-labels.ts";
import { NewPlacesForm } from "./new-places-form.tsx";
import { TOP } from "./place-options.ts";
import { PlaceTextSections } from "./place-texts.tsx";

interface PlaceListProps {
  places: readonly Place[];
  texts: PlaceTexts;
}

/** All places down to the buildings, and the texts of events that no place was found for. */
export function PlaceList({ places, texts }: PlaceListProps) {
  const t = useTranslations("admin.areas.places");
  const tFeeds = useTranslations("admin.feedRecords");
  const children = Map.groupBy(places, ({ parentId }) => parentId);
  const countries = children.get(null) ?? [];
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <div className="grid gap-6">
        <Card>
          <h2 className="text-lg font-semibold">{t("tree")}</h2>
          {countries.length === 0 ? (
            <p>{t("empty")}</p>
          ) : (
            <Level places={countries} childrenOf={children} />
          )}
        </Card>
        <Section title={tFeeds("place.title")}>
          <p>{tFeeds("place.description")}</p>
          <Link href={feedRecordsPath("place")}>{tFeeds("show")}</Link>
        </Section>
        <PlaceTextSections {...texts} places={[...treeLabels(places)]} />
        <Section title={t("create.countryTitle")}>
          <NewPlacesForm parentId={TOP} kinds={["country"]} />
        </Section>
      </div>
    </>
  );
}

interface LevelProps {
  places: readonly Place[];
  childrenOf: ReadonlyMap<string | null, Place[]>;
}

function Level({ places, childrenOf }: LevelProps) {
  const t = useTranslations("admin.areas.places");
  return (
    <ul className="grid gap-1">
      {places.map(({ id, name, kind }) => {
        const below = childrenOf.get(id) ?? [];
        return (
          <li key={id}>
            <span className="flex flex-wrap items-baseline gap-x-3">
              <Link href={`${adminAreaPath("places")}/${id}`} className="min-h-8 break-words">
                {name}
              </Link>
              {kind === "building" && below.length > 0 && (
                <span className="text-muted">{t("inside", { count: below.length })}</span>
              )}
            </span>
            {kind !== "building" && below.length > 0 && (
              <div className="ml-2 border-l border-border pl-4">
                <Level places={below} childrenOf={childrenOf} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
