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

function whatIfModal() {
  if (demo) return;
  modal(
    "What-If Disruption Simulator",
    "<p>Run a live disruption in an isolated room to see how WarmRoute responds.</p>" +
      '<div class="sim-grid">' +
      btn("1. Temp drops to 3°C (Cold Wave)", "runWhatIf('cold')") +
      btn("2. 15 volunteers claim at once", "runWhatIf('rush')") +
      btn("3. Collection hub closes (Karol Bagh)", "runWhatIf('hubClose')") +
      btn("4. Volunteer cancels reservation", "runWhatIf('cancel')") +
      btn("5. Shelter receives external donation", "runWhatIf('external')") +
      btn("6. Urgent demand doubles", "runWhatIf('double')") +
      "</div>",
    "Close",
    () => box.close(),
  );
  form.querySelector(".primary").type = "button";
  form.querySelector(".primary").onclick = () => box.close();
}

async function runWhatIf(kind) {
  if (saving || demo) return;
  box.close();
  if (kind === "rush") {
    return simulateRush();
  }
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
    const init = await (await fetch("/api", { headers: { "x-demo": activeRoom } })).json();
    if (kind === "cold") {
      await post({ op: "settings", coldWave: true });
      if (!weather) weather = { lows: {}, drops: {}, at: Date.now() };
      [4, 5, 6, 7, 8].forEach((i, k) => {
        weather.lows[i] = k < 2 ? 3 : 5;
        weather.drops[i] = 4.5;
      });
      notify("Simulated 3°C cold snap — Cold Wave Mode activated!");
    } else if (kind === "hubClose") {
      await post({ op: "edit", a: 0, v: init.sites[0].v, n: 0, urgent: false });
      notify("Karol Bagh Hub closed (0 stock) — routes rerouted to other hubs.");
    } else if (kind === "cancel") {
      const c = await post({ op: "claim", a: 0, b: 4, n: 15, user: "Kabir" });
      const id = c.state.runs.length - 1;
      await post({ op: "cancel", id, v: c.state.runs[id].key });
      notify("Volunteer cancelled — 15 blankets restored to hub & shelter.");
    } else if (kind === "external") {
      await post({ op: "edit", a: 4, v: init.sites[4].v, n: 8, urgent: false });
      notify("Paharganj received external donation — need dropped to 8.");
    } else if (kind === "double") {
      for (const idx of [4, 5]) {
        await post({
          op: "edit",
          a: idx,
          v: init.sites[idx].v,
          n: init.sites[idx].n * 2,
          urgent: true,
        });
      }
      notify("Urgent demand doubled — check Stage transfer & Multi-hub split!");
    }
  } catch {
    notify("Simulation failed.");
  } finally {
    saving = false;
    send();
  }
}
