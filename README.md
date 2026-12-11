# Wayline — Travel Animation Generator

Turn your travel history into cinematic animated maps and annual recaps, and export them as real MP4 videos.

Enter *Brasília → Rio de Janeiro → Houston → Tokyo → Hong Kong → Macau*, choose airplanes for the flights and a ferry for the last hop, press **Play**, and watch the globe rotate, zoom into Brasília, follow the plane across the Pacific and finish on a statistics screen. Then export it for YouTube, Reels, TikTok or Shorts.

## Features

- **3D globe & maps:** MapLibre GL globe projection with atmosphere. Basemaps: Night Earth (NASA Black Marble), Blue Marble, Satellite (Esri), Flat 2D and Minimal Dark. No API keys needed.
- **Timeline editor:** place search for cities and airports, drag-and-drop reordering, dates, stays vs. layovers, notes, photos, and transport per leg.
- **Routes:**
  - Flights follow great-circle paths and cross the date line correctly.
  - Car, bus, bike and walking legs use real OSRM road routing when available.
  - Ship and train legs, and any road leg the router can't serve, are labelled **approx** in the editor and drawn dashed on the map.
- **Animation engine:** a deterministic timeline. Each journey plays as: intro → approach → arrival cards → travel legs with the camera following the vehicle → finale → statistics → outro.
- **Presets:** Cinematic, Minimalist, Travel Documentary and Flight Tracker. You can also customize colours, markers, typography, camera, tilt, speed, labels, flags, dates, memories, intro/outro and music, and save your own presets.
- **Annual recap:** "My 2026 in Travel" combines every trip of a year with a photo montage, animated statistics and "Where will you go next?". You can compare years.
- **Statistics:** countries, cities, continents, distance, flights, trips, days traveling, most-visited places, transport breakdown and highlights, all-time or per year. Layovers only count as visited when you mark them.
- **Video export:** MP4 (H.264 + AAC) at 1080p or 4K, in 16:9, 9:16 or 1:1, at 30 or 60 fps. Includes presets for YouTube, Shorts, Reels, Stories and TikTok, plus a fit-to-length option.
- **Accounts & sharing:** you can start instantly as a guest and create an account later. Journeys can be duplicated, and a public read-only link lets others watch or explore the map.

## How rendering stays deterministic

`src/lib/engine/timeline.ts` builds the timeline as a list of timed segments. `frameAt(timeline, t)` is a **pure function of time**: it returns the camera, route progress, vehicle and overlays for that moment, and uses no clock and no randomness.

- **Preview:** steps `t` with `requestAnimationFrame`.
- **Export** (`src/lib/render/exporter.ts`):
  1. Sets the camera for `t = i / fps`.
  2. Waits until every map tile is loaded.
  3. Composites the map and the overlay renderer (`src/lib/render/renderer.ts`) into one frame.
  4. Encodes the frame with WebCodecs.
  5. Muxes all frames into an MP4.

Nothing is screen-recorded, and preview and export run the same drawing code. Encoding happens in the browser (Chrome, Edge or Safari 17+), so the server never handles video.

## Architecture

```
src/
  lib/
    types.ts              domain model (Journey, Stop, Leg, AnimationSettings)
    geo/                  great-circle math, antimeridian handling, countries/continents, built-in gazetteer
    transport.ts          per-mode behaviour and route sources
    stats.ts              statistics (shared by dashboard, stats page, recap)
    engine/               timeline + presets (pure, unit-tested)
    render/               map adapter, canvas renderer, audio, MP4 exporter
    server/               SQL layer (SQLite / Postgres), auth, geocoding+routing proxy with cache & rate limits, storage
  app/                    Next.js pages and API routes
  components/             MapStage (map + overlay + playback), editor, style panel, dialogs
  store/                  zustand stores (editor with autosave, data)
```

- **Backend:** Next.js route handlers.
  - Storage uses Node's built-in `node:sqlite` with no setup, or PostgreSQL when `DATABASE_URL` is a `postgres://` URL.
  - Sessions are signed JWTs in an httpOnly cookie, and passwords are hashed with bcrypt.
- **Geo services:** every call is proxied through the server: Photon/OSM for geocoding, OSRM for routing.
  - Results are cached in memory and in the database for 30 days.
  - Each client is rate-limited, and calls to each upstream service are throttled.
  - If geocoding fails, search falls back to a built-in gazetteer.
- **Uploads:** photos and music are stored on local disk (`STORAGE_DIR`) behind a small storage interface, so an S3-compatible client can replace it.

## Getting started

Requires Node 22.13+.

```bash
npm install
cp .env.example .env.local   # optional in development
npm run dev
```

Open http://localhost:3000. On the dashboard, click **Load sample journeys** to try it straight away.

```bash
npm test        # engine, geo and statistics unit tests
npm run lint    # TypeScript type-check
npm run build   # production build
```

In production, set `AUTH_SECRET` (and optionally `DATABASE_URL`).

## Credits

Map imagery: NASA EOSDIS GIBS, Esri. Map data: © OpenStreetMap contributors. Geocoding: Photon by Komoot. Routing: OSRM / FOSSGIS.
