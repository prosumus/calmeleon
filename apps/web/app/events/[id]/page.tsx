import { Link } from "@heroui/react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { EventDetails } from "../../../src/calendar/event-details.tsx";
import { findEvent } from "../../../src/calendar/find-event.ts";
import { Main } from "../../../src/components/main.tsx";
import { PageHeader } from "../../../src/components/page-header.tsx";

type Props = PageProps<"/events/[id]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations("calendar");
  const { event } = await findEvent((await params).id);
  return { title: event.title ?? t("untitled") };
}

export default async function EventPage({ params, searchParams }: Props) {
  const t = await getTranslations("calendar");
  const { date } = await searchParams;
  const details = await findEvent((await params).id);
  return (
    <Main>
      <PageHeader title={details.event.title ?? t("untitled")} />
      <EventDetails
        details={details}
        date={typeof date === "string" ? date : undefined}
        now={new Date()}
      />
      <p className="mt-6">
        <Link href="/" className="min-h-11">
          {t("event.back")}
        </Link>
      </p>
    </Main>
  );
}
