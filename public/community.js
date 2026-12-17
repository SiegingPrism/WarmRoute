let events = [];
const actions = {
  return: "Returned to hub",
  expired: "Reservation expired",
  donate: "Donation received",
  register: "Shelter added",
  edit: "Quantity updated",
  claim: "Pickup claimed",
  batch: "Two deliveries reserved",
  pickup: "Collected",
  delivery: "Delivered manually",
  receive: "Receipt confirmed",
  decline: "Delivery paused",
  redirect: "Redirected",
  cancel: "Reservation released",
};
function activity() {
  localStorage.readEvent = events[0]?.uid || "";
  $("#unread").hidden = true;
  modal(
    "Activity history",
    events
      .map(
        (e) =>
          "<div class=event><b>" +
          (actions[e.op] || e.op) +
          "</b> · " +
          (e.n ?? "") +
          " " +
          (e.item || "items") +
          "<br>" +
          (e.site ?? "Operations") +
          "<p>" +
          new Date(e.at).toLocaleString(
            document.documentElement.lang === "hi" ? "hi-IN" : "en-IN",
            { timeZone: "Asia/Kolkata" },
          ) +
          " IST</p></div>",
      )
      .join("") || "<p>No updates yet</p>",
    "Close",
    () => box.close(),
  );
}
function impact() {
  const done = runs.filter(
    (r) => r.stage === 2 && !r.transfer && r.deliveredQty !== 0,
  );
  const total = (arr) =>
    arr.reduce((sum, r) => sum + (r.deliveredQty ?? r.n), 0);
  const bars = sites
    .map((s, i) => [s.name, total(done.filter((r) => r.b === i))])
    .filter((x) => x[1])
    .sort((x, y) => y[1] - x[1]);
  modal(
    "Delivery impact",
    "<div class=totals><b>" +
      total(done) +
      " items delivered</b><p>" +
      total(done.filter((r) => r.verified)) +
      " confirmed by shelter · " +
      total(done.filter((r) => !r.verified)) +
      " manual or sample</p></div>" +
      ["Blankets", "Jackets"]
        .map(
          (item) =>
            "<p>" +
            item +
            " · " +
            total(done.filter((r) => sites[r.a].item === item)) +
            "</p>",
        )
        .join("") +
      '<button type=button onclick="exportImpact()">' +
      tr("Download delivery CSV", "डिलीवरी CSV डाउनलोड करें") +
      "</button><h3>Shelters reached</h3>" +
      bars
        .map(
          ([name, n]) =>
            "<p>" +
            name +
            " · " +
            n +
            '</p><progress value="' +
            n +
            '" max="' +
            bars[0][1] +
            '"></progress>',
        )
        .join(""),
    "Close",
    () => box.close(),
  );
}
function community() {
  $("#community").hidden = !!demo;
  $("#newsite").hidden = role !== "coordinator";
  $("#give").hidden = !["coordinator", "hub"].includes(role);
  $("#unread").hidden =
    !events.length || events[0].uid === localStorage.readEvent;
  $("#welcome").hidden =
    !!demo ||
    !!page ||
    role !== "coordinator" ||
    sessionStorage.compact !== "no";
  $("#home").hidden = false;
}
function welcome() {
  if (demo) return;
  sessionStorage.compact = "no";
  role = sessionStorage.role = "coordinator";
  go(0);
}
function donate(hubId) {
  const choices = sites
    .map((p, i) =>
      !p.type && (role === "coordinator" || i === facility)
        ? '<option value="' + i + '">' + p.name + " · " + p.item + "</option>"
        : "",
    )
    .join("");
  modal(
    "Record a donation",
    "<label>Collection point<select id=hub>" +
      choices +
      "</select></label><label>Items received<input id=amount type=number required min=1 max=9999></label><p>Only record items physically received.</p>",
    "Add to inventory",
    () => {
      const a = +$("#hub").value;
      send({ op: "donate", a, v: sites[a].v, n: +$("#amount").value });
    },
  );
  if (hubId != null) $("#hub").value = hubId;
}
function onboard() {
  modal(
    "Add shelter",
    `<label>Shelter name<input id=siteName required minlength=2 maxlength=55 pattern="[\\p{L}\\p{M}0-9 .'\\-]+"></label><label>Items needed<select id=kind><option value=Blankets>Blankets</option><option value=Jackets>Jackets</option></select></label><label>Quantity<input id=amount required type=number min=1 max=9999></label><label>Priority<select id=level><option>Standard</option><option>Urgent</option></select></label><p>${tr("Tap the map or enter Delhi coordinates. New routes use straight-line estimates.", "नक्शे पर स्थान चुनें या दिल्ली के निर्देशांक दर्ज करें। नए मार्ग सीधी दूरी दिखाते हैं।")}</p><div id=pinboard></div><div class=coords><label>Latitude<input id=lat type=number step=any min=28.4 max=28.9 required placeholder=28.642></label><label>Longitude<input id=lon type=number step=any min=76.8 max=77.4 required placeholder=77.211></label></div>`,
    "Save shelter",
    () => {
      const name = $("#siteName").value.trim();
      if (
        name.length < 2 ||
        sites.some((s) => s.name.toLowerCase() === name.toLowerCase())
      ) {
        $("#siteName").setCustomValidity(
          document.documentElement.lang === "hi"
            ? "आश्रय का अलग नाम दें"
            : "Use a unique shelter name",
        );
        $("#siteName").reportValidity();
        return;
      }
      send(
        {
          op: "register",
          name,
          n: +$("#amount").value,
          item: $("#kind").value,
          urgent: !!$("#level").selectedIndex,
          x: +$("#lat").value,
          y: +$("#lon").value,
        },
        3,
      );
    },
  );
  sitePicker();
  $("#siteName").oninput = (e) => e.target.setCustomValidity("");
}
function handoff(r) {
  const code = r.key.replaceAll("-", "").slice(0, 8).toUpperCase();
  const qr = qrcode(0, "M");
  qr.addData("WR-" + code);
  qr.make();
  return (
    "<details><summary>Show delivery QR</summary><div id=qr>" +
    qr.createSvgTag(6, 24) +
    "<b>" +
    code +
    "</b></div><p>Show this to the receiving shelter. Manual delivery is unverified.</p></details>"
  );
}
function verify(id) {
  const r = runs[id];
  modal(
    "Confirm receipt",
    "<p>" +
      r.user +
      " · " +
      r.n +
      " " +
      sites[r.a].item +
      "</p><label>" +
      tr("Quantity accepted", "स्वीकृत मात्रा") +
      '<input id=accepted required type=number min=1 max="' +
      r.n +
      '" value="' +
      r.n +
      '"></label><p id=balance></p><label>Scan a QR photo<input type=file accept="image/*" capture=environment id=photo></label><label>Or enter delivery code<input id=code required maxlength=8 pattern="[a-zA-Z0-9]{1,8}" autocomplete=off></label><p id=error role=alert></p>',
    "Confirm receipt",
    () =>
      send({
        op: "receive",
        n: +$("#accepted").value,
        id,
        v: r.key,
        code: $("#code").value.trim().toUpperCase(),
      }),
  );
  $("#accepted").oninput = () => {
    const left = r.n - Number($("#accepted").value);
    $("#balance").textContent =
      left > 0
        ? tr(
            left + " items will remain with the volunteer for reassignment.",
            left + " वस्तुएँ स्वयंसेवक के पास रहेंगी।",
          )
        : "";
  };
  $("#photo").onchange = async (e) => {
    const field = $("#code"),
      error = $("#error");
    field.value = "";
    try {
      const bmp = await createImageBitmap(e.target.files[0]);
      const c = document.createElement("canvas"),
        ctx = c.getContext("2d"),
        scale = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
      c.width = bmp.width * scale;
      c.height = bmp.height * scale;
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(bmp, 0, 0, c.width, c.height);
      bmp.close();
      const text = jsQR(
        ctx.getImageData(0, 0, c.width, c.height).data,
        c.width,
        c.height,
      )?.data;
      if (!/^WR-[A-Z0-9]{1,8}$/.test(text)) throw Error();
      field.value = text.slice(3);
      error.textContent = "";
    } catch {
      error.textContent = "Cannot read QR. Enter the code instead.";
    }
  };
}
