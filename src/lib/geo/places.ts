import type { Place } from "../types.ts";
import { countryName } from "./countries.ts";

/**
 * Built-in gazetteer of major cities and hub airports. Used for instant
 * suggestions, as an offline fallback when the geocoding service is down,
 * and for the sample journeys. Format: name|countryCode|lat|lng|kind
 */
const RAW = `Brasília|BR|-15.7939|-47.8828|city
Rio de Janeiro|BR|-22.9068|-43.1729|city
São Paulo|BR|-23.5505|-46.6333|city
Salvador|BR|-12.9777|-38.5016|city
Buenos Aires|AR|-34.6037|-58.3816|city
Santiago|CL|-33.4489|-70.6693|city
Lima|PE|-12.0464|-77.0428|city
Cusco|PE|-13.5320|-71.9675|city
Bogotá|CO|4.7110|-74.0721|city
Cartagena|CO|10.3910|-75.4794|city
Mexico City|MX|19.4326|-99.1332|city
Cancún|MX|21.1619|-86.8515|city
Havana|CU|23.1136|-82.3666|city
Panama City|PA|8.9824|-79.5199|city
Houston|US|29.7604|-95.3698|city
New York|US|40.7128|-74.0060|city
Los Angeles|US|34.0522|-118.2437|city
San Francisco|US|37.7749|-122.4194|city
Chicago|US|41.8781|-87.6298|city
Miami|US|25.7617|-80.1918|city
Orlando|US|28.5383|-81.3792|city
Las Vegas|US|36.1699|-115.1398|city
Seattle|US|47.6062|-122.3321|city
Washington|US|38.9072|-77.0369|city
Boston|US|42.3601|-71.0589|city
Honolulu|US|21.3069|-157.8583|city
Anchorage|US|61.2181|-149.9003|city
Toronto|CA|43.6532|-79.3832|city
Vancouver|CA|49.2827|-123.1207|city
Montreal|CA|45.5017|-73.5673|city
London|GB|51.5074|-0.1278|city
Edinburgh|GB|55.9533|-3.1883|city
Dublin|IE|53.3498|-6.2603|city
Paris|FR|48.8566|2.3522|city
Nice|FR|43.7102|7.2620|city
Lyon|FR|45.7640|4.8357|city
Amsterdam|NL|52.3676|4.9041|city
Brussels|BE|50.8503|4.3517|city
Berlin|DE|52.5200|13.4050|city
Munich|DE|48.1351|11.5820|city
Frankfurt|DE|50.1109|8.6821|city
Zurich|CH|47.3769|8.5417|city
Geneva|CH|46.2044|6.1432|city
Vienna|AT|48.2082|16.3738|city
Prague|CZ|50.0755|14.4378|city
Budapest|HU|47.4979|19.0402|city
Warsaw|PL|52.2297|21.0122|city
Copenhagen|DK|55.6761|12.5683|city
Stockholm|SE|59.3293|18.0686|city
Oslo|NO|59.9139|10.7522|city
Helsinki|FI|60.1699|24.9384|city
Reykjavík|IS|64.1466|-21.9426|city
Madrid|ES|40.4168|-3.7038|city
Barcelona|ES|41.3874|2.1686|city
Seville|ES|37.3891|-5.9845|city
Lisbon|PT|38.7223|-9.1393|city
Porto|PT|41.1579|-8.6291|city
Rome|IT|41.9028|12.4964|city
Milan|IT|45.4642|9.1900|city
Venice|IT|45.4408|12.3155|city
Florence|IT|43.7696|11.2558|city
Naples|IT|40.8518|14.2681|city
Athens|GR|37.9838|23.7275|city
Santorini|GR|36.3932|25.4615|city
Istanbul|TR|41.0082|28.9784|city
Moscow|RU|55.7558|37.6173|city
Cairo|EG|30.0444|31.2357|city
Marrakesh|MA|31.6295|-7.9811|city
Cape Town|ZA|-33.9249|18.4241|city
Johannesburg|ZA|-26.2041|28.0473|city
Nairobi|KE|-1.2921|36.8219|city
Zanzibar City|TZ|-6.1659|39.2026|city
Lagos|NG|6.5244|3.3792|city
Dubai|AE|25.2048|55.2708|city
Abu Dhabi|AE|24.4539|54.3773|city
Doha|QA|25.2854|51.5310|city
Tel Aviv|IL|32.0853|34.7818|city
Mumbai|IN|19.0760|72.8777|city
New Delhi|IN|28.6139|77.2090|city
Bangkok|TH|13.7563|100.5018|city
Phuket|TH|7.8804|98.3923|city
Singapore|SG|1.3521|103.8198|city
Kuala Lumpur|MY|3.1390|101.6869|city
Bali|ID|-8.3405|115.0920|city
Jakarta|ID|-6.2088|106.8456|city
Manila|PH|14.5995|120.9842|city
Hanoi|VN|21.0278|105.8342|city
Ho Chi Minh City|VN|10.8231|106.6297|city
Hong Kong|HK|22.3193|114.1694|city
Macau|MO|22.1987|113.5439|city
Shanghai|CN|31.2304|121.4737|city
Beijing|CN|39.9042|116.4074|city
Taipei|TW|25.0330|121.5654|city
Seoul|KR|37.5665|126.9780|city
Tokyo|JP|35.6762|139.6503|city
Kyoto|JP|35.0116|135.7681|city
Osaka|JP|34.6937|135.5023|city
Sydney|AU|-33.8688|151.2093|city
Melbourne|AU|-37.8136|144.9631|city
Auckland|NZ|-36.8485|174.7633|city
Queenstown|NZ|-45.0312|168.6626|city
Fiji (Nadi)|FJ|-17.7765|177.4356|city
Guarulhos International Airport (GRU)|BR|-23.4356|-46.4731|airport
George Bush Intercontinental Airport (IAH)|US|29.9902|-95.3368|airport
Tokyo Haneda Airport (HND)|JP|35.5494|139.7798|airport
Narita International Airport (NRT)|JP|35.7720|140.3929|airport
Hong Kong International Airport (HKG)|HK|22.3080|113.9185|airport
John F. Kennedy International Airport (JFK)|US|40.6413|-73.7781|airport
Los Angeles International Airport (LAX)|US|33.9416|-118.4085|airport
London Heathrow Airport (LHR)|GB|51.4700|-0.4543|airport
Paris Charles de Gaulle Airport (CDG)|FR|49.0097|2.5479|airport
Dubai International Airport (DXB)|AE|25.2532|55.3657|airport
Singapore Changi Airport (SIN)|SG|1.3644|103.9915|airport
Frankfurt Airport (FRA)|DE|50.0379|8.5622|airport
Amsterdam Schiphol Airport (AMS)|NL|52.3105|4.7683|airport
Istanbul Airport (IST)|TR|41.2753|28.7519|airport
Doha Hamad International Airport (DOH)|QA|25.2731|51.6081|airport`;

let cache: Place[] | null = null;

export function builtinPlaces(): Place[] {
  if (cache) return cache;
  cache = RAW.split("\n").map((line) => {
    const [name, cc, lat, lng, kind] = line.split("|");
    return {
      name,
      countryCode: cc,
      country: countryName(cc, cc),
      lat: Number(lat),
      lng: Number(lng),
      kind: kind as Place["kind"],
    };
  });
  return cache;
}

function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

export function searchBuiltin(q: string, limit = 8): Place[] {
  const nq = norm(q.trim());
  if (!nq) return [];
  const scored: [number, Place][] = [];
  for (const p of builtinPlaces()) {
    const n = norm(p.name);
    const c = norm(p.country);
    let s = -1;
    if (n === nq) s = 100;
    else if (n.startsWith(nq)) s = 80;
    else if (n.includes(nq)) s = 50;
    else if (c.startsWith(nq)) s = 30;
    if (s >= 0) scored.push([s + (p.kind === "city" ? 5 : 0), p]);
  }
  scored.sort((a, b) => b[0] - a[0]);
  return scored.slice(0, limit).map((x) => x[1]);
}

export function findBuiltin(name: string): Place {
  const p = builtinPlaces().find((x) => x.name === name);
  if (!p) throw new Error(`Unknown built-in place ${name}`);
  return p;
}
