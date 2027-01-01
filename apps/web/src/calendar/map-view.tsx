"use client";

import { Button, Link } from "@heroui/react";
import { useTranslations } from "next-intl";
import { type ReactNode, useMemo, useState } from "react";

import { Notice } from "../components/notice.tsx";
import { MapCanvas } from "./map-canvas.tsx";
import { type MapLocation, toMarkers } from "./map-markers.ts";

interface MapViewProps {
  locations: MapLocation[];
  /** What the list says about each location, by its ID. */
  details: Record<string, ReactNode>;
}

/** The map and the list of its locations. Choosing a marker leaves only its entries in the list. */
export function MapView({ locations, details }: MapViewProps) {
  const t = useTranslations("calendar.map");
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [hasFailed, setHasFailed] = useState(false);
  const markers = useMemo(() => toMarkers(locations), [locations]);
  // After a change of the filter the marker can be gone.
  const chosen = hasFailed ? undefined : markers.find(({ id }) => id === chosenId);
  const shown = chosen?.locationIds ?? locations.map(({ id }) => id);
  const total = markers.reduce((sum, { count }) => sum + count, 0);
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[3fr_2fr]">
      <div className="min-w-0 lg:sticky lg:top-4">
        {hasFailed ? (
          <div role="status">
            <Notice>{t("failed")}</Notice>
          </div>
        ) : (
          <>
            <MapCanvas
              markers={markers}
              chosenId={chosen?.id ?? null}
              onChoose={setChosenId}
              onFail={() => setHasFailed(true)}
            />
            <p className="mt-2 text-sm text-muted">{t("legend")}</p>
            <p className="text-sm text-muted">
              {t("privacy")}{" "}
              <Link href="https://openfreemap.org/privacy/" className="min-h-6 text-sm underline">
                {t("privacyLink")}
              </Link>
            </p>
          </>
        )}
      </div>
      <div className="grid min-w-0 gap-6">
        <div className="flex flex-wrap items-center gap-4">
          <p role="status" className="text-muted">
            {chosen ? t("chosen", { count: chosen.count }) : t("count", { count: total })}
          </p>
          {chosen && (
            <Button variant="secondary" onPress={() => setChosenId(null)}>
              {t("showAll")}
            </Button>
          )}
        </div>
        {shown.map((id) => details[id])}
      </div>
    </div>
  );
}
