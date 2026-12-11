export type Continent =
  | "Africa"
  | "Antarctica"
  | "Asia"
  | "Europe"
  | "North America"
  | "Oceania"
  | "South America";

// ISO 3166-1 alpha-2 codes grouped by continent. Transcontinental countries are
// assigned to the continent where most of their population lives (RU, TR → Europe/Asia
// respectively; EG → Africa; panama & caribbean → North America).
const BY_CONTINENT: Record<Continent, string> = {
  Africa:
    "DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU YT MA MZ NA NE NG RE RW SH ST SN SC SL SO ZA SS SD TZ TG TN UG EH ZM ZW",
  Antarctica: "AQ BV GS HM TF",
  Asia:
    "AF AM AZ BH BD BT BN KH CN CY GE HK IN ID IR IQ IL JP JO KZ KW KG LA LB MO MY MV MN MM NP KP OM PK PS PH QA SA SG KR LK SY TW TJ TH TL TR TM AE UZ VN YE IO CC CX",
  Europe:
    "AX AL AD AT BY BE BA BG HR CZ DK EE FO FI FR DE GI GR GG HU IS IE IM IT JE XK LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SJ SE CH UA GB VA",
  "North America":
    "AI AG AW BS BB BZ BM BQ VG CA KY CR CU CW DM DO SV GL GD GP GT HT HN JM MQ MX MS NI PA PR BL KN LC MF PM VC SX TT TC US VI UM",
  Oceania:
    "AS AU CK FJ PF GU KI MH FM NR NC NZ NU NF MP PW PG PN WS SB TK TO TV VU WF",
  "South America": "AR BO BR CL CO EC FK GF GY PY PE SR UY VE",
};

const CONTINENT_OF: Record<string, Continent> = {};
for (const [c, codes] of Object.entries(BY_CONTINENT) as [Continent, string][]) {
  for (const code of codes.split(" ")) CONTINENT_OF[code] = c;
}

export function continentOf(countryCode: string | undefined): Continent | null {
  if (!countryCode) return null;
  return CONTINENT_OF[countryCode.toUpperCase()] ?? null;
}

/** Regional-indicator emoji flag, e.g. "BR" → 🇧🇷. */
export function flagEmoji(countryCode: string | undefined): string {
  if (!countryCode || countryCode.length !== 2) return "";
  const cc = countryCode.toUpperCase();
  return String.fromCodePoint(...[...cc].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

let displayNames: Intl.DisplayNames | null = null;
export function countryName(countryCode: string, fallback = ""): string {
  try {
    displayNames ??= new Intl.DisplayNames(["en"], { type: "region" });
    return displayNames.of(countryCode.toUpperCase()) ?? fallback;
  } catch {
    return fallback;
  }
}
