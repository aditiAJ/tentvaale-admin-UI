/**
 * Google Places (New), loaded only when a key is configured (NEXT_PUBLIC_GOOGLE_MAPS_API_KEY). Without
 * one, forms that use it stay plain text. Only the calls the address search needs are typed here.
 */
interface AddressComponent {
  longText: string | null;
  types: string[];
}

export interface Place {
  id?: string | null;
  location?: { lat(): number; lng(): number } | null;
  formattedAddress?: string | null;
  displayName?: string | null;
  addressComponents?: AddressComponent[] | null;
  fetchFields(options: { fields: string[] }): Promise<unknown>;
}

/** One line of the address search: what to show, and the place it stands for. */
export interface PlaceSuggestion {
  placePrediction: {
    text: { text: string };
    mainText?: { text: string } | null;
    secondaryText?: { text: string } | null;
    toPlace(): Place;
  };
}

interface PlacesLibrary {
  AutocompleteSuggestion: {
    fetchAutocompleteSuggestions(request: {
      input: string;
      sessionToken?: unknown;
      includedRegionCodes?: string[];
    }): Promise<{ suggestions: PlaceSuggestion[] }>;
  };
  AutocompleteSessionToken: new () => unknown;
}

type LatLng = { lat: number; lng: number };
type EventPoint = { latLng?: { lat(): number; lng(): number } | null };

export interface MapView {
  setCenter(p: LatLng): void;
  setZoom(z: number): void;
  addListener(event: "click", handler: (e: EventPoint) => void): void;
}

export interface MapMarker {
  setPosition(p: LatLng): void;
  setVisible(visible: boolean): void;
  addListener(event: "dragend", handler: (e: EventPoint) => void): void;
}

interface MapsLibrary {
  Map: new (el: HTMLElement, options: { center: LatLng; zoom: number; streetViewControl: boolean; gestureHandling: string }) => MapView;
}

interface MarkerLibrary {
  Marker: new (options: { position: LatLng; map: MapView; draggable: boolean; visible: boolean }) => MapMarker;
}

interface GoogleMaps {
  importLibrary(name: "places"): Promise<PlacesLibrary>;
  importLibrary(name: "maps"): Promise<MapsLibrary>;
  importLibrary(name: "marker"): Promise<MarkerLibrary>;
}

declare global {
  interface Window {
    google?: { maps?: GoogleMaps };
  }
}

export const MAPS_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? "";

let loading: Promise<GoogleMaps> | null = null;

function loadMaps(): Promise<GoogleMaps> {
  if (typeof window === "undefined" || !MAPS_KEY) return Promise.reject(new Error("Maps is not configured"));
  loading ??= new Promise<void>((resolve, reject) => {
    if (window.google?.maps?.importLibrary) return resolve();
    // With loading=async the script's own load event fires before google.maps.importLibrary exists (the first
    // open of a form would fail with "importLibrary is not a function"); Google's callback fires when it is ready.
    const callback = "__tentvaaleMapsReady";
    (window as unknown as Record<string, () => void>)[callback] = () => resolve();
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(MAPS_KEY)}&loading=async&v=weekly&callback=${callback}`;
    script.async = true;
    script.onerror = () => reject(new Error("Maps could not be loaded"));
    document.head.appendChild(script);
  })
    .then(() => window.google!.maps!)
    .catch((error) => {
      loading = null;
      throw error;
    });
  return loading;
}

export const loadPlaces = () => loadMaps().then((maps) => maps.importLibrary("places"));

/** The map and its marker, for picking a spot. */
export async function loadMapKit() {
  const maps = await loadMaps();
  const [{ Map }, { Marker }] = await Promise.all([maps.importLibrary("maps"), maps.importLibrary("marker")]);
  return { Map, Marker };
}

/**
 * The exact point in what someone pasted: "22.3072, 73.1812" (what Google Maps copies on a right-click), or a full
 * Google Maps link. Null when there is none, as in a short maps.app.goo.gl link, which only Google can open.
 */
export function parsePoint(text: string): { latitude: number; longitude: number } | null {
  const number = String.raw`(-?\d{1,3}(?:\.\d+)?)`;
  const comma = String.raw`\s*(?:,|%2C)\s*\+?`;
  const patterns = [
    // The pin itself, before the "@" in the same link, which is only where the map happened to be centred.
    `!3d${number}!4d${number}`,
    `[?&](?:q|query|ll|destination)=${number}${comma}${number}`,
    `@${number},${number}`,
    String.raw`^\s*\(?\s*` + number + String.raw`\s*,\s*` + number + String.raw`\s*\)?\s*$`,
  ];
  for (const pattern of patterns) {
    const match = new RegExp(pattern).exec(text);
    if (!match) continue;
    const latitude = Number(Number(match[1]).toFixed(7));
    const longitude = Number(Number(match[2]).toFixed(7));
    if (Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) return { latitude, longitude };
  }
  return null;
}

/** The city of a place: its locality, else the district, else the state. */
export function cityOf(place: Place): string {
  const find = (type: string) => place.addressComponents?.find((c) => c.types.includes(type))?.longText ?? undefined;
  return find("locality") ?? find("administrative_area_level_2") ?? find("administrative_area_level_1") ?? "";
}

/** A venue as one line: its name and address, without repeating the name when the address already starts with it. */
export function describePlace(place: Place): string {
  const name = place.displayName?.trim();
  const address = place.formattedAddress?.trim();
  if (name && address && !address.toLowerCase().startsWith(name.toLowerCase())) return `${name}, ${address}`;
  return address || name || "";
}

/** Everything worth keeping from a picked place, for the backend to store. */
export function detailsOf(place: Place) {
  const find = (type: string) => place.addressComponents?.find((c) => c.types.includes(type))?.longText ?? undefined;
  return {
    placeId: place.id ?? undefined,
    latitude: place.location?.lat(),
    longitude: place.location?.lng(),
    postalCode: find("postal_code"),
    state: find("administrative_area_level_1"),
    country: find("country"),
  };
}
