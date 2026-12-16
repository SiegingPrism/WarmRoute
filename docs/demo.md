# WarmRoute | 90-second Winter Hacks demo

Open the coordinator overview in English. Select **Run demo** before presenting. This creates a private practice room. Keep the two HTTP results visible.

| Time | Action | What to say |
| --- | --- | --- |
| 0–12 s | Point to Karol Bagh and Paharganj | “Two volunteers are ready. One collection point has 20 blankets left. A shelter needs exactly 20. How do we avoid sending both drivers?” |
| 12–27 s | Click **Race claims** once | “These are two concurrent requests. The 200 confirms one reservation. The 409 tells the other volunteer the bundle is gone. We reserved both stock and demand together.” |
| 27–40 s | Click **Pick up 20 blankets** | “Uncollected reservations expire in 30 minutes. Once the blankets leave the hub, they stay with this driver until handoff.” |
| 40–55 s | Click **Decline at shelter** | “A neighbour already supplied Paharganj. The shelter puts delivery on hold. We can’t count these blankets as delivered or put them back on a shelf.” |
| 55–72 s | Click **Redirect to Daryaganj** | “The driver keeps the same load. Daryaganj needed 28 blankets. With 20 on the way, only eight remain open.” |
| 72–90 s | Click **Confirm delivery**, then **Exit demo** | “One collection, one recorded delivery. The shared dashboard stayed untouched. Outside practice mode, a shelter can scan a QR code to confirm a handoff separately from a volunteer’s manual report.” |

## Questions judges may ask

- **What if weather fails?** Urgent requests still come first. Distance breaks ties. A missing reading is never treated as zero degrees.
- **What if the second stop is taken?** A two-delivery plan commits both legs together. If either fails, neither is reserved.
- **Where does AWS fit?** The preview runs Node and SQLite. The SAM template and Lambda adapter use a DynamoDB revision check, tested locally with an emulator. No live AWS deployment is claimed.
- **How do we know an item arrived?** The guided demo uses a manual completion. For a second demonstration, use two tabs outside the sandbox. Claim and collect as Volunteer, show the QR under Manage, then select the matching Shelter and Verify receipt. Impact reports the two completion methods separately. Roles are simulated.

For a clean rehearsal, use a new in-memory local server or replay the sandbox. Do not clear shared inventory.

## Optional live challenge | A shelter can accept only part of the load

Use a fresh local test room with two tabs. Outside the guided sandbox these actions change the shared inventory.

1. In Volunteer mode, search Pickups for Paharganj. Choose **Show route**, then claim 20 blankets. Mark the load picked up and show the QR.
2. In Shelter mode, select Paharganj. Open **Verify receipt**, set the accepted quantity to 12 and scan or enter the code.
3. In the volunteer tab close the QR dialog so polling resumes. **My runs** shows 12 confirmed blankets and a separate held balance of eight.
4. Manage the held balance. Review a new shelter’s outstanding demand and route, then redirect the eight items. If there is no destination, only record a return after physically handing the blankets back to the hub.
5. Open **Impact**. The CSV should include the 12 received blankets. The remaining eight appear only after delivery.
