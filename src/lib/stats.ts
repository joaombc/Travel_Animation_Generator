import type { Journey, Stop, TransportMode } from "./types.ts";
import { continentOf, type Continent } from "./geo/countries.ts";
import { haversineKm } from "./geo/sphere.ts";

export interface CountEntry {
  key: string;
  label: string;
  countryCode: string;
  count: number;
}

export interface TravelStats {
  cities: number;
  countries: number;
  continents: number;
  continentList: Continent[];
  distanceKm: number;
  flights: number;
  trips: number;
  internationalTrips: number;
  /** Sum of days between first and last date of each dated trip, null if none dated. */
  travelDays: number | null;
  topCities: CountEntry[];
  topCountries: CountEntry[];
  modeCounts: Partial<Record<TransportMode, number>>;
  modeDistance: Partial<Record<TransportMode, number>>;
  favoriteMode: TransportMode | null;
  longestLeg: { from: string; to: string; km: number; mode: TransportMode } | null;
  longestJourney: { id: string; title: string; km: number } | null;
  firstTrip: { id: string; title: string; date: string } | null;
  latestTrip: { id: string; title: string; date: string } | null;
  byYear: { year: number; trips: number; distanceKm: number; countries: number }[];
}

/** A stop counts as visited unless it is a layover the user did not mark as visited. */
export function isVisited(s: Stop): boolean {
  return s.kind === "stay" || !!s.countAsVisited;
}

export function legDistanceKm(j: Journey, i: number): number {
  const leg = j.legs[i];
  if (leg?.route) return leg.route.distanceKm;
  const a = j.stops[i]?.place;
  const b = j.stops[i + 1]?.place;
  if (!a || !b) return 0;
  return haversineKm([a.lng, a.lat], [b.lng, b.lat]);
}

export function journeyDistanceKm(j: Journey): number {
  let km = 0;
  for (let i = 0; i < j.legs.length; i++) km += legDistanceKm(j, i);
  return km;
}

function journeyDates(j: Journey): string[] {
  return j.stops.flatMap((s) => [s.arrival, s.departure]).filter((d): d is string => !!d).sort();
}

export function journeyStartDate(j: Journey): string {
  return journeyDates(j)[0] ?? `${j.year}-01-01`;
}

function dayDiff(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
}

export function computeStats(journeys: Journey[]): TravelStats {
  const cityMap = new Map<string, CountEntry>();
  const countryMap = new Map<string, CountEntry>();
  const continents = new Set<Continent>();
  const modeCounts: Partial<Record<TransportMode, number>> = {};
  const modeDistance: Partial<Record<TransportMode, number>> = {};
  let distanceKm = 0;
  let flights = 0;
  let international = 0;
  let travelDays: number | null = null;
  let longestLeg: TravelStats["longestLeg"] = null;
  let longestJourney: TravelStats["longestJourney"] = null;
  const years = new Map<number, { trips: number; distanceKm: number; countries: Set<string> }>();

  for (const j of journeys) {
    const tripCountries = new Set<string>();
    for (const s of j.stops) {
      if (s.place.countryCode) tripCountries.add(s.place.countryCode);
      if (!isVisited(s)) continue;
      const cc = s.place.countryCode;
      const ck = `${s.place.name}|${cc}`;
      const c = cityMap.get(ck) ?? { key: ck, label: s.place.name, countryCode: cc, count: 0 };
      c.count++;
      cityMap.set(ck, c);
      if (cc) {
        const k = countryMap.get(cc) ?? { key: cc, label: s.place.country || cc, countryCode: cc, count: 0 };
        k.count++;
        countryMap.set(cc, k);
        const cont = continentOf(cc);
        if (cont) continents.add(cont);
      }
    }
    if (tripCountries.size > 1) international++;

    let jKm = 0;
    j.legs.forEach((leg, i) => {
      const km = legDistanceKm(j, i);
      jKm += km;
      modeCounts[leg.mode] = (modeCounts[leg.mode] ?? 0) + 1;
      modeDistance[leg.mode] = (modeDistance[leg.mode] ?? 0) + km;
      if (leg.mode === "plane") flights++;
      if (!longestLeg || km > longestLeg.km) {
        longestLeg = { from: j.stops[i].place.name, to: j.stops[i + 1].place.name, km, mode: leg.mode };
      }
    });
    distanceKm += jKm;
    if (!longestJourney || jKm > longestJourney.km) longestJourney = { id: j.id, title: j.title, km: jKm };

    const dates = journeyDates(j);
    if (dates.length >= 1) {
      travelDays = (travelDays ?? 0) + dayDiff(dates[0], dates[dates.length - 1]) + 1;
    }

    const y = years.get(j.year) ?? { trips: 0, distanceKm: 0, countries: new Set<string>() };
    y.trips++;
    y.distanceKm += jKm;
    j.stops.filter(isVisited).forEach((s) => s.place.countryCode && y.countries.add(s.place.countryCode));
    years.set(j.year, y);
  }

  const sorted = [...journeys].sort((a, b) => journeyStartDate(a).localeCompare(journeyStartDate(b)));
  const favoriteMode =
    (Object.entries(modeCounts) as [TransportMode, number][]).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  return {
    cities: cityMap.size,
    countries: countryMap.size,
    continents: continents.size,
    continentList: [...continents].sort(),
    distanceKm,
    flights,
    trips: journeys.length,
    internationalTrips: international,
    travelDays,
    topCities: [...cityMap.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
    topCountries: [...countryMap.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
    modeCounts,
    modeDistance,
    favoriteMode,
    longestLeg,
    longestJourney,
    firstTrip: sorted[0] ? { id: sorted[0].id, title: sorted[0].title, date: journeyStartDate(sorted[0]) } : null,
    latestTrip: sorted.length
      ? { id: sorted[sorted.length - 1].id, title: sorted[sorted.length - 1].title, date: journeyStartDate(sorted[sorted.length - 1]) }
      : null,
    byYear: [...years.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([year, v]) => ({ year, trips: v.trips, distanceKm: v.distanceKm, countries: v.countries.size })),
  };
}

export function formatKm(km: number): string {
  return `${Math.round(km).toLocaleString("en-US")} km`;
}
