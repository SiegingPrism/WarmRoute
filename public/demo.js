let demo = "",
  step = 0,
  results = [],
  winner = "";
const phases = [
  [
    "Two volunteers, one bundle",
    "Asha and Dev both want the last 20 blankets at Karol Bagh. Send both requests together.",
    "Race claims",
  ],
  [
    "One reservation confirmed",
    "Stock and shelter demand fell together. Collect the reserved blankets.",
    "Pick up 20 blankets",
  ],
  [
    "A second donation arrives",
    "Paharganj received blankets from a neighbour. Tell the driver to hold this delivery.",
    "Decline at shelter",
  ],
  [
    "Delivery paused",
    "Daryaganj can accept all 20 blankets. Gole Market is also eligible. Keep the load with the driver.",
    "Redirect to Daryaganj",
  ],
  [
    "New destination confirmed",
    "Daryaganj has 8 uncovered requests left. Confirm the handoff to finish the run.",
    "Confirm delivery",
  ],
  [
    "20 blankets delivered",
    "One pickup, one successful handoff and no duplicate reservation. The shared dashboard is unchanged.",
    "Replay demo",
  ],
];
function showDemo() {
  const [title, detail, action] = phases[step];
  const run = runs[3];
  $("#scenario").innerHTML =
    "<div class=row><b>WINTER HACKS &nbsp; / &nbsp; SANDBOX</b>" +
    btn("Exit demo ×", "exitDemo()") +
    "</div><div class=track>" +
    phases
      .map((_, i) => '<div class="' + (i <= step ? "filled" : "") + '"></div>')
      .join("") +
    "</div><div class=row><div><h2>" +
    title +
    "</h2><p>" +
    detail +
    '</p></div><button class=primary id=advance onclick="advance()">' +
    action +
    " →</button></div><div class=proof>" +
    results
      .map(
        (code, i) =>
          "<span>" +
          ["Asha", "Dev"][i] +
          " · " +
          code +
          (code === 200 ? " reserved" : " conflict") +
          "</span>",
      )
      .join("") +
    (run
      ? "<span>" +
        winner +
        " → " +
        sites[run.b].name +
        " · " +
        (run.declined
          ? "On hold"
          : ["Reserved", "In transit", "Delivered"][run.stage]) +
        "</span>"
      : "") +
    "</div>";
}
async function requestDemo(body) {
  const res = await fetch("/api", {
    method: "POST",
    headers: { "x-demo": demo, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok && res.status !== 409) throw Error();
  return { code: res.status, state: await res.json() };
}
async function startDemo() {
  if (saving) return;
  saving = true;
  seq++;
  demo = crypto.randomUUID();
  step = 0;
  results = [];
  page = 0;
  hidden.clear();
  try {
    for (const a of [0, 4]) {
      const { state, code } = await requestDemo({
        op: "edit",
        a,
        n: 20,
        v: 0,
        urgent: a === 4,
      });
      if (code !== 200) throw Error();
      ({ sites, runs } = state);
    }
    document.body.classList.add("sandbox");
    $("#scenario").hidden = false;
    render();
    window.scrollTo(0, 0);
  } catch {
    exitDemo();
    notify("Demo setup failed. Please retry.");
  } finally {
    saving = false;
  }
}
function exitDemo() {
  location.reload();
}
async function advance() {
  if (saving) return;
  if (step === 5) return startDemo();
  saving = true;
  $("#advance").disabled = true;
  try {
    let data;
    if (!step) {
      const replies = await Promise.all(
        ["Asha", "Dev"].map((user) =>
          requestDemo({ op: "claim", a: 0, b: 4, n: 20, user }),
        ),
      );
      results = replies.map((r) => r.code);
      if (results.slice().sort().join() !== "200,409") throw Error();
      data = replies.find((r) => r.code === 200).state;
      winner = data.runs[3].user;
    } else {
      const reply = await requestDemo({
        op: ["", "next", "decline", "redirect", "next"][step],
        id: 3,
        v: runs[3].key,
        b: 7,
      });
      if (reply.code !== 200) throw Error();
      data = reply.state;
    }
    ({ sites, runs } = data);
    step++;
    render();
  } catch {
    notify("Demo interrupted. Exit and restart to try again.");
  } finally {
    saving = false;
  }
}

async function simulateRush() {
  if (saving || demo) return;
  saving = true;
  try {
    activeRoom = crypto.randomUUID();
    history.replaceState(null, "", "?room=" + activeRoom);
    last = "";
    localEvents = [];
    const post = async (body) => {
      const res = await fetch("/api", {
        method: "POST",
        headers: { "x-demo": activeRoom, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      return { code: res.status, state: await res.json() };
    };
    const batch = await Promise.all([
      post({ op: "claim", a: 0, b: 4, n: 24, user: "Asha" }),
      post({ op: "claim", a: 0, b: 4, n: 24, user: "Dev" }),
      post({ op: "claim", a: 0, b: 4, n: 24, user: "Meera" }),
      post({ op: "claim", a: 1, b: 5, n: 20, user: "Rohan" }),
      post({ op: "claim", a: 1, b: 5, n: 20, user: "Zoya" }),
    ]);
    batch.forEach((r, idx) => {
      if (r.code === 409) {
        const who = ["Asha", "Dev", "Meera", "Rohan", "Zoya"][idx];
        addLocalEvent("409", who + " hit a 409 conflict during rush");
      }
    });
    const latest = batch.find((r) => r.code === 200)?.state;
    if (latest) {
      const runIdx = latest.runs.findIndex((r) => r.b === 4 && r.stage === 0);
      if (runIdx >= 0) {
        const p1 = await post({ op: "next", id: runIdx, v: latest.runs[runIdx].key });
        if (p1.code === 200) {
          const d1 = await post({
            op: "decline",
            id: runIdx,
            v: p1.state.runs[runIdx].key,
            reason: "Closed / full",
          });
          if (d1.code === 200) {
            await post({
              op: "redirect",
              id: runIdx,
              v: d1.state.runs[runIdx].key,
              b: 7,
            });
          }
        }
      }
    }
    notify("5-volunteer rush simulated in shared room!");
  } catch {
    notify("Rush simulation failed.");
  } finally {
    saving = false;
    send();
  }
}
