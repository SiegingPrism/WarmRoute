# WarmRoute

**Winter relief coordination for Amazon Winter Hacks · Blanket Run**

Two volunteers claim the last 20 blankets. Then the receiving shelter calls to say a neighbour covered its request. WarmRoute reserves the load once, pauses the original delivery and redirects the blankets without counting them twice.

[90-second judging script](docs/demo.md) · [Architecture diagram](docs/architecture.svg) · [Browser checks](scripts/check-browser.sh)

## Run the prototype

Use Node.js 24, npm and curl. The sample network has four collection points and five shelters in Delhi. Locations, volunteers and requests are fictional.

```sh
npm ci
npm start
```

Open [localhost on port 3000](http://localhost:3000). Choose **Run demo** as Coordinator to race two real requests, collect the winning load, decline it, redirect to Daryaganj and record the handoff. Each replay uses a new sandbox and leaves the shared inventory unchanged.

By default SQLite stores the shared state in `warmroute.db`. Use `DB=:memory: npm start` for a disposable rehearsal. Maps and forecasts need internet access. The inventory and claim workflows run locally. Select हिन्दी for Hindi. Personal names, location names and external map labels retain their source spelling.

## Try a second handoff

| Demo role | What to try |
| --- | --- |
| Coordinator | Register a shelter with Delhi coordinates, one item type and an outstanding quantity. Review Impact and Activity. |
| Collection point | Record a donation when blankets or jackets physically arrive. The available count excludes reserved stock. |
| Volunteer | Claim a pickup or plan two deliveries. Mark the load picked up, reopen Manage and show the delivery QR. |
| Shelter | In another tab select the receiving location. Choose Verify receipt, scan a QR photo or enter the displayed code, then confirm. Decline a load to request a redirect instead. |

Impact separates shelter-confirmed items from manual and sample completions. The browser decodes QR images locally. Redirecting or completing a run invalidates its previous receipt code. Activity retains 100 successful changes per room. The dashboard polls every 2.5 seconds while dialogs are closed.

## Inventory guarantees

- A claim checks both the available supply and outstanding demand. A stale or conflicting update returns HTTP 409. Both legs of a combined plan must succeed before anything is saved.
- An uncollected load is held for **30 minutes**. Source stock returns on expiry. Demand reopens unless the shelter explicitly declined the load. Each leg expires independently. Picked-up items never return to stock on a timer.
- The local server checks expiry on API access and every 15 seconds for the shared room. Older reservations without timestamps receive a fresh window on first recovery. After a restart the server checks persisted deadlines. The Lambda adapter checks on API access. DynamoDB room TTL is separate from reservation expiry.
- A declined run cannot be completed. A redirect requires another shelter needing the same item and able to receive the full load.

## How planning works

Shelter urgency comes first. For equal urgency, colder sites at or below 10°C get priority, then shorter distances. This threshold is a demo assumption. Open-Meteo supplies the minimum of the current hourly forecast and the next eleven hours for the five original shelters. The server caches valid results for up to 15 minutes. Stale or incomplete readings disable weather ranking.

The two-delivery planner fills the higher-ranked request first, allows a partial second request and checks shared stock. Capacity is the total item count. Plans are ranked by urgent stops, cold priority, quantity and distance. Travel to the first pickup, loading time, live traffic and return travel are excluded.

The nine sample sites have a directed OSRM distance matrix and 72 bundled road paths. Numbered markers show stop order. Dotted fallback legs involving new sites use straight-line estimates. A route marker is illustrative, not a GPS position. Google Maps may choose another route. Regenerate the sample data after changing coordinates with `node scripts/roads.mjs` and `node scripts/paths.mjs`.

## Architecture

![Running local stack and undeployed AWS alternative](docs/architecture.svg)

The preview uses Node.js and SQLite. The server holds an immediate transaction for inventory changes. The separate AWS SAM template routes API Gateway requests to Lambda and stores a snapshot per room in DynamoDB. Both use `backend/domain.mjs`. Conditional writes check the room revision, so concurrent unrelated edits can also require a retry. The adapter limits serialized snapshots to 390 KB. It has been tested against a local emulator. **AWS deployment and Cognito are deferred.**

Demo roles are self-selected. Anyone with access can switch to Coordinator, and demo clients can read run keys. Use fictional data only. Before real operations, add authenticated site permissions, private expiring receipt credentials and rate limits. The SAM template's shared demo password does not provide individual authorization.

## Verify locally

```sh
npm test
bash scripts/check-browser.sh
```

The first command uses Node's test runner and an in-process DynamoDB emulator. The browser suite also requires Python with Playwright, Chromium at `/usr/bin/chromium` and port 3001 free. Each workflow starts a fresh in-memory server. It checks the race, cross-role redirect, donation and QR handoff, Hindi layout, numbered route preview and expiry timer.

## Data and credits

[Open-Meteo](https://open-meteo.com/) forecasts · [OSRM](https://project-osrm.org/) routing · Map data and tiles © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The tile service is intended for low-volume interactive use. Bundled components include Leaflet, Lucide, DM Sans, jsQR and Kazuhiko Arase’s QR Code Generator. See [licenses](licenses/) and the bundled library notices.
