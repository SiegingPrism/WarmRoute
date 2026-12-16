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
