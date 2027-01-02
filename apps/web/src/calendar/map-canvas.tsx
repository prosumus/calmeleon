"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import type { FeatureCollection } from "geojson";
import type { GeoJSONSource, Map as MapLibreMap } from "maplibre-gl";
import { useTranslations } from "next-intl";
import { useEffect, useEffectEvent, useRef } from "react";

import { boundsOf, type MapMarker } from "./map-markers.ts";

const STYLE = "https://tiles.openfreemap.org/styles/positron";
/** A colour of `globals.css`. MapLibre does not know CSS variables. */
const themeColor = (name: "--accent" | "--foreground") =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim();
/** Close enough to see the streets around a single marker. */
const MAX_FIT_ZOOM = 15;

interface MapCanvasProps {
  markers: MapMarker[];
  chosenId: string | null;
  onChoose: (markerId: string) => void;
  /** The browser or OpenFreeMap cannot show a map. */
  onFail: () => void;
}

/** The map itself. Says nothing that the list next to it does not say as well. */
export function MapCanvas({ markers, chosenId, onChoose, onFail }: MapCanvasProps) {
  const t = useTranslations("calendar.map");
  const container = useRef<HTMLDivElement>(null);
  const shownMap = useRef<MapLibreMap>(null);

  const addMarkers = useEffectEvent((map: MapLibreMap) => {
    const color = themeColor("--accent");
    map.addSource("events", {
      type: "geojson",
      data: toGeoJson(markers),
      cluster: true,
      clusterRadius: 44,
      clusterMaxZoom: 17,
      clusterProperties: { count: ["+", ["get", "count"]], venues: ["+", ["get", "venues"]] },
    });
    map.addLayer({
      id: "circles",
      type: "circle",
      source: "events",
      paint: {
        // White if only the addresses of organisations are there.
        "circle-color": ["case", [">", ["get", "venues"], 0], color, "#ffffff"],
        "circle-stroke-color": color,
        "circle-stroke-width": 3,
        "circle-radius": ["step", ["get", "count"], 13, 10, 16, 100, 20],
      },
    });
    map.addLayer({
      id: "counts",
      type: "symbol",
      source: "events",
      layout: {
        "text-field": ["to-string", ["get", "count"]],
        "text-font": ["Noto Sans Bold"],
        "text-size": 13,
        "text-allow-overlap": true,
      },
      paint: {
        "text-color": ["case", [">", ["get", "venues"], 0], "#ffffff", themeColor("--foreground")],
      },
    });
    markChosen(map, chosenId);
  });
  const choose = useEffectEvent(onChoose);
  const fail = useEffectEvent(onFail);
  const initial = useEffectEvent(() => ({
    bounds: boundsOf(markers),
    locale: {
      "Map.Title": t("label"),
      "AttributionControl.ToggleAttribution": t("controls.attribution"),
      "NavigationControl.ResetBearing": t("controls.north"),
      "NavigationControl.ZoomIn": t("controls.zoomIn"),
      "NavigationControl.ZoomOut": t("controls.zoomOut"),
      "CooperativeGesturesHandler.WindowsHelpText": t("controls.windowsHelp"),
      "CooperativeGesturesHandler.MacHelpText": t("controls.macHelp"),
      "CooperativeGesturesHandler.MobileHelpText": t("controls.mobileHelp"),
    },
  }));

  useEffect(() => {
    let isGone = false;
    let map: MapLibreMap | undefined;
    const start = async () => {
      const { Map, NavigationControl, setWorkerUrl } = await import("maplibre-gl");
      if (isGone || !container.current) return;
      setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);
      map = new Map({
        ...initial(),
        container: container.current,
        style: STYLE,
        fitBoundsOptions: { padding: 48, maxZoom: MAX_FIT_ZOOM },
        // Otherwise nobody could scroll past the map.
        cooperativeGestures: true,
      });
      const current = map;
      current.addControl(new NavigationControl({ showCompass: false }));
      current.touchZoomRotate.disableRotation();
      let hasStyle = false;
      current.on("style.load", () => {
        hasStyle = true;
        addMarkers(current);
        shownMap.current = current;
      });
      // A single missing tile later on is no reason to give up.
      current.on("error", () => {
        if (!hasStyle) fail();
      });
      current.on("click", "circles", ({ features }) => {
        const [feature] = features ?? [];
        if (feature?.geometry.type !== "Point") return;
        const { cluster, cluster_id, id } = feature.properties;
        if (!cluster) return choose(String(id));
        const center = feature.geometry.coordinates as [number, number];
        void current
          .getSource<GeoJSONSource>("events")
          ?.getClusterExpansionZoom(Number(cluster_id))
          .then((zoom) => current.easeTo({ center, zoom }));
      });
      current.on("mouseenter", "circles", () => (current.getCanvas().style.cursor = "pointer"));
      current.on("mouseleave", "circles", () => (current.getCanvas().style.cursor = ""));
    };
    start().catch(() => {
      if (!isGone) fail(); // Without WebGL, for example.
    });
    return () => {
      isGone = true;
      shownMap.current = null;
      map?.remove();
    };
  }, []);

  useEffect(() => {
    const map = shownMap.current;
    if (!map) return; // `addMarkers` takes the latest ones.
    void map.getSource<GeoJSONSource>("events")?.setData(toGeoJson(markers));
    map.fitBounds(boundsOf(markers), { padding: 48, maxZoom: MAX_FIT_ZOOM });
  }, [markers]);

  useEffect(() => {
    if (shownMap.current) markChosen(shownMap.current, chosenId);
  }, [chosenId]);

  return <div ref={container} className="h-[55vh] min-h-80 rounded-2xl" />;
}

const markChosen = (map: MapLibreMap, id: string | null) =>
  map.setPaintProperty("circles", "circle-stroke-color", [
    "case",
    ["==", ["get", "id"], id ?? ""],
    themeColor("--foreground"),
    themeColor("--accent"),
  ]);

const toGeoJson = (markers: readonly MapMarker[]): FeatureCollection => ({
  type: "FeatureCollection",
  features: markers.map(({ id, longitude, latitude, count, venues }) => ({
    type: "Feature",
    geometry: { type: "Point", coordinates: [longitude, latitude] },
    properties: { id, count, venues },
  })),
});
