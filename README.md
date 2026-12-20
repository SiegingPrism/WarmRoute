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

## Vercel deployment

Import the repository directly into Vercel or run `vercel --prod`. No build step is required: [vercel.json](vercel.json) serves `public/` as static assets and routes `/api`, `/weather`, `/copilot`, and `/tiles/:z/:x/:y.png` to the serverless handlers in `api/`.

By default, rooms use an in-memory store per warm function instance (ideal for quick demos). For persistent shared rooms across cold starts and concurrent instances, add Upstash Redis / Vercel KV environment variables (`KV_REST_API_URL` + `KV_REST_API_TOKEN`, or `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`). Optionally set `BEDROCK_MODEL_ID` with AWS credentials to enable Amazon Bedrock in `/copilot`.

## Forecast and two-delivery planning

Overview and Pickups use Open-Meteo hourly forecasts for the five shelter coordinates. The displayed time is the fetch time in India. Nearby shelters can share a weather grid cell. The server caches the lowest temperature across the current hour and next eleven hourly points for up to 15 minutes. Incomplete or out-of-window data disables weather ranking. Urgency wins, followed by low temperatures at or below 10°C, then distance. The threshold is a demo assumption. The sandbox ignores weather.

Plan two deliveries compares pairs of distinct shelters. It fills the higher-ranked request first, allows a partial second request and checks shared hub stock. Capacity counts items across both loads. Candidates are ranked by urgent stops, total cold priority, quantity and straight-line distance. Routes start at the first hub and omit return travel. Both reservations commit together. Each handoff can then be managed separately in My runs.
