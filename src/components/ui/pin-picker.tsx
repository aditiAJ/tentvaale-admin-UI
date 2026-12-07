"use client";

import { useEffect, useRef, useState } from "react";
import { loadMapKit, MAPS_KEY, type MapMarker, type MapView } from "@/lib/maps";

export interface Point {
  latitude: number;
  longitude: number;
}

/** Where the map opens when there is no pin yet: Vadodara, where the business is. */
const START = { lat: 22.3072, lng: 73.1812 };

const round = (n: number) => Number(n.toFixed(7));

/**
 * A map to choose the exact spot: click it, or drag the pin. It follows `value`, so a search result or typed
 * coordinates move the pin too. Without a Google key there is no map and nothing is shown.
 */
export function PinPicker({ value, onPick, disabled }: { value: Point | null; onPick: (point: Point) => void; disabled?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const view = useRef<{ map: MapView; marker: MapMarker } | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  // The map keeps its listeners for its whole life; they read the latest props from here.
  const latest = useRef({ onPick, disabled });
  useEffect(() => {
    latest.current = { onPick, disabled };
  });

  useEffect(() => {
    if (!MAPS_KEY) return;
    let cancelled = false;
    loadMapKit()
      .then(({ Map, Marker }) => {
        if (cancelled || !box.current) return;
        // "cooperative": the page still scrolls over the map; Ctrl + scroll zooms it.
        const map = new Map(box.current, { center: START, zoom: 12, streetViewControl: false, gestureHandling: "cooperative" });
        const marker = new Marker({ position: START, map, draggable: !latest.current.disabled, visible: false });
        const take = (e: { latLng?: { lat(): number; lng(): number } | null }) => {
          if (!latest.current.disabled && e.latLng) latest.current.onPick({ latitude: round(e.latLng.lat()), longitude: round(e.latLng.lng()) });
        };
        map.addListener("click", take);
        marker.addListener("dragend", take);
        view.current = { map, marker };
        setReady(true);
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      view.current = null;
    };
  }, []);

  const latitude = value?.latitude;
  const longitude = value?.longitude;
  const shown = useRef(false);
  useEffect(() => {
    if (!ready || !view.current) return;
    const { map, marker } = view.current;
    const has = latitude != null && longitude != null;
    marker.setVisible(has);
    if (!has) return;
    const spot = { lat: latitude, lng: longitude };
    marker.setPosition(spot);
    map.setCenter(spot);
    // Close in the first time a pin appears; after that the zoom the person chose is kept.
    if (!shown.current) map.setZoom(17);
    shown.current = true;
  }, [ready, latitude, longitude]);

  if (!MAPS_KEY) return null;
  return (
    <div className="space-y-1">
      {failed ? (
        <p className="text-xs text-destructive">The map could not be loaded. Check the internet connection and the Google Maps key.</p>
      ) : (
        <>
          <div ref={box} className="h-56 w-full rounded-lg border border-border bg-muted" aria-label="Map to choose the exact spot" />
          <p className="text-xs text-muted-foreground">
            {disabled ? "The saved spot." : "Click the exact spot on the map, or drag the pin. Ctrl + scroll to zoom."}
          </p>
        </>
      )}
    </div>
  );
}
