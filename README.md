# WarmRoute
Run npm start with Node 24 and curl, then visit http://localhost:3000. Browser assets are bundled. The map uses CARTO tiles over the internet. SQLite stores the demo in warmroute.db. Set DB=:memory: for a disposable session.

Open two tabs, switch volunteer names via the initials, and claim the same full pickup from both. Only one should succeed. Manage a run to mark pickup, redirect the whole load if another shelter can accept it, and record delivery. Redirect retires the original reservation because that shelter no longer needs it. Release before pickup restores both stock and demand.

All sites and people are fictional. All visitors have coordinator privileges. Keep the demo private and use sample data only.

## Winter Hacks walkthrough

Select **Run demo**. Each replay creates a separate room. The HTTP results shown are the actual responses from two concurrent requests.

1. Race Asha and Dev for the final 20 blankets. Show the 200 and 409 responses. The warehouse loses 20 available blankets once.
2. Pick up the load. A neighbour covers Paharganj's request, so decline the delivery. The blankets remain with the driver.
3. Redirect to Daryaganj. Its uncovered demand drops from 28 to 8. Confirm delivery. Delivered items increase by 20 only at handoff.
4. Exit to return to the original inventory. To demonstrate a hold manually, use Manage on an active run and select the shelter refusal action. The delivery button disappears until reassignment.

## AWS demo

Run npm ci and npm test with Node 24. The test uses an in-process DynamoDB emulator and local credentials. For the browser smoke test start DB=:memory: PORT=3001 node server.mjs and run python test/browser.py with Playwright and Chromium installed.

Run npm run stage after edits. This copies the backend and static files into work/package and uses direct CARTO tiles in the AWS build. With AWS SAM CLI and an authorized account, run sam validate --lint, sam build and sam deploy --guided. Use a unique temporary alphanumeric DemoPassword of 16–64 characters and avoid saving it to configuration. Sign in at the Preview stack output as demo. AWS charges may apply. Remove temporary resources with sam delete after judging.

API Gateway HTTP API routes to Lambda for the UI and JSON endpoint. The Node runtime supplies AWS SDK v3. Lambda reads a room consistently and writes its entire next state with a DynamoDB revision condition. On conflict the client receives HTTP 409 and fresh state. Unrelated concurrent edits in the same room can also conflict. Demo rooms expire via DynamoDB TTL, which can delete asynchronously. The main room persists.

This design is for small teams and fictional data. Each room is limited to 390 KB of serialized data. Shared Basic authentication protects the AWS demo, and all participants have coordinator access. Use individual identities and role authorization before accepting real donations. No GPS tracking is performed.

## Forecast and two-delivery planning

Overview and Pickups use Open-Meteo hourly forecasts for the five shelter coordinates. The displayed time is the fetch time in India. Nearby shelters can share a weather grid cell. The server caches the lowest temperature across the current hour and next eleven hourly points for up to 15 minutes. Incomplete or out-of-window data disables weather ranking. Urgency wins, followed by low temperatures at or below 10°C, then distance. The threshold is a demo assumption. The sandbox ignores weather.

Plan two deliveries compares pairs of distinct shelters. It fills the higher-ranked request first, allows a partial second request and checks shared hub stock. Capacity counts items across both loads. Candidates are ranked by urgent stops, total cold priority, quantity and estimated road distance. Routes start at the first hub and omit return travel. Both reservations commit together. Each handoff can then be managed separately in My runs.

## Demo roles and road estimates

Use Demo role in separate tabs to coordinate a handoff. Volunteers claim and manage their own runs. Shelters adjust needs and decline incoming loads. Collection points maintain available stock. Coordinators can manage all locations and launch the isolated demo. Anyone can switch roles. These are workflow checks, not authenticated permissions.

The bundled OSRM driving matrix covers all nine fictional locations in both directions. Regenerate with `node scripts/roads.mjs` after changing sites. Data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), routing by [OSRM](https://project-osrm.org/). Durations exclude traffic and loading time. The map shows schematic lines. Google Maps opens only on request and may choose a different route. Coordinate mismatches trigger labelled straight-line estimates.

Run `python test/roles.py` with Playwright and Chromium against a fresh `DB=:memory: PORT=3001 node server.mjs` for the three-session handoff test.

## Donation to receipt walkthrough

1. From the coordinator overview, record a physical donation at an existing collection point. Add a shelter with a unique name, one item type, quantity and Delhi coordinates. New sites have no bundled road or forecast data. Legs involving them use straight-line estimates.
2. Claim a pickup in Volunteer mode. Mark it picked up and reopen Manage to show the delivery QR.
3. In another tab select Shelter and the receiving location. Choose Verify receipt and take or upload a QR photo, or enter the code. Decoding runs in the browser. Confirm the receipt. Redirecting or completing a run invalidates the previous code.
4. Impact separates shelter confirmations from manual and seeded completions. Activity retains the latest 100 successful changes. Notifications poll while dialogs are closed. The isolated guided demo does not affect these totals.
5. Use हिन्दी to switch the main workflows to Hindi. Some descriptions, dynamic messages, names and map labels remain in English.

QR matching demonstrates the workflow only. Demo clients can read run keys and switch roles. Before real use, authenticate users, restrict site access, issue private expiring receipt tokens and rate-limit verification attempts.

Run python test/community.py against a fresh disposable server on port 3001 for the donation, new shelter, QR image, reporting and Hindi browser test.
