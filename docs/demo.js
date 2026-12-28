"use strict";
// In-memory examples. No accounts, network requests, or external actions.
const $ = (id) => document.getElementById(id);
const paths = {
  check: "M20 11V19Q20 21 18 21H5Q3 21 3 19V5Q3 3 5 3H15M8 10L12 14L21 4",
  folder: "M2 7Q2 5 4 5H9L12 8H20Q22 8 22 10V18Q22 20 20 20H4Q2 20 2 18Z",
  history: "M3 4V10H9M3 10A9 9 0 1 1 4 17M12 7V12L16 14",
  code: "M8 6L2 12L8 18M16 6L22 12L16 18M14 3L10 21",
  info: "M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12M12 11V16M12 7V8",
  menu: "M3 6H21M3 12H21M3 18H21",
  plus: "M12 4V20M4 12H20",
  email: "M2 5h20v14H2z M2 6l10 7L22 6",
  task: "M4 3h16v18H4z M8 12l3 3 5-6",
  event: "M3 5H21V21H3ZM3 10H21M8 2V7M16 2V7",
  safe: "M12 2l8 4v6q0 6-8 10-8-4-8-10V6z M8 12l3 3 5-6",
};
function icon(key) {
  return (
    '<svg class="demoIcon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
    paths[key] +
    '"/></svg>'
  );
}
document
  .querySelectorAll("[data-symbol]")
  .forEach((el) => (el.innerHTML = icon(el.dataset.symbol)));
const samples = [
  [
    "email",
    "Interview availability",
    "recruiting@example.org",
    "Hi Riya,\n\nThank you for inviting me to interview for the software engineering internship. I’m available on Tuesday at 11 AM or Thursday at 2 PM IST.\n\nWould either time work for your team?\n\nBest,\nAlex",
  ],
  [
    "task",
    "Fix mobile navigation",
    "campus/roam",
    "The movement controls stop responding after the map closes on mobile.\n\nReproduce by opening the map, selecting a destination and returning to the campus. Verify that walking and camera controls both work.",
  ],
  [
    "event",
    "Engineering design review",
    "Friday · 3:00–3:30 PM IST",
    "Review the approval flow and agree on how to handle duplicate requests. Reserve 10 minutes for open questions.",
  ],
  [
    "email",
    "Order status update",
    "customer@example.org",
    "Hi Sam,\n\nThanks for following up. Could you confirm the order number so I can check its status?\n\nBest,\nSupport",
  ],
  [
    "task",
    "Improve keyboard accessibility",
    "example/dashboard",
    "Make the sidebar usable with a keyboard. Ensure Escape closes the menu and focus returns to the menu button.",
  ],
];
const labels = {
  email: "Email draft",
  task: "GitHub issue",
  event: "Calendar hold",
};
const targets = { email: "To", task: "Project", event: "When" };
const tabs = {
  queue: [
    "Review queue",
    "Review a proposed action. Edit, approve or reject it to see what happens.",
  ],
  outputs: [
    "Outputs",
    "Approved copies stay in this tab. No external action is taken.",
  ],
  audit: [
    "Audit log",
    "Choose an event to inspect its request and final decision.",
  ],
  about: [
    "How it works",
    "Human approval for AI actions, built by Anshuman Verma.",
  ],
};
let rows, events, view, active, mode, timer;
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
function log(r, action) {
  events.unshift({
    id: r.id,
    action,
    time: new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }),
  });
}
function add() {
  const id = rows.length + 1,
    [kind, title, destination, body] = samples[(id - 1) % samples.length];
  const row = {
    id,
    kind,
    title,
    destination,
    body,
    original: { title, destination, body },
    status: "pending",
    note: "",
  };
  rows.push(row);
  log(row, "Proposed");
  return id;
}
function reset() {
  rows = [];
  events = [];
  add();
  add();
  add();
  go("queue", 1);
}
function menu(open) {
  $("sidebar").classList.toggle("visible", open);
  $("shade").hidden = !open;
  $("menu").setAttribute("aria-expanded", String(open));
}
function go(tab, id = 0) {
  menu(false);
  view = tab;
  active = id;
  mode = "";
  draw();
}
function toast(msg) {
  clearTimeout(timer);
  $("notice").textContent = msg;
  $("notice").hidden = false;
  timer = setTimeout(() => ($("notice").hidden = true), 2600);
}
function symbol(r) {
  return '<span class="symbol ' + r.kind + '">' + icon(r.kind) + "</span>";
}
function letter(r) {
  return (
    '<div class="letter"><div class="recipient"><span>' +
    targets[r.kind] +
    "</span>" +
    esc(r.destination) +
    '</div><div class="body">' +
    esc(r.body) +
    "</div></div>"
  );
}
function draw() {
  const pending = rows.filter((x) => x.status === "pending");
  $("count").textContent = pending.length;
  document
    .querySelectorAll("[data-tab]")
    .forEach((b) => b.classList.toggle("active", b.dataset.tab === view));
  $("title").textContent = tabs[view][0];
  $("sub").textContent = tabs[view][1];
  const c = $("content");
  if (view === "about") {
    c.innerHTML =
      '<article class="panel block cardText"><h2>1. An agent proposes</h2><p>In the full application, an AI assistant uses the Model Context Protocol (MCP) to propose an email, task or calendar hold. This demo uses prepared examples.</p><h2>2. A person decides</h2><p>Inspect the recipient and wording. Changes appear in the audit log. Rejecting a proposal leaves no output.</p><h2>3. The owner confirms delivery</h2><p>Approval saves a copy. The private application requires a separate confirmation for Gmail, GitHub or Calendar. Delivery is disabled in this public demo.</p><button class="primary" id="home">Try a review</button> &nbsp; <a href="https://github.com/Anshuman118/AgentFlow">View source</a></article>';
    return;
  }
  if (view === "audit" && !active) {
    c.innerHTML =
      '<div class="panel">' +
      events
        .map(
          (e) =>
            '<button class="log" data-row="' +
            e.id +
            '"><strong>' +
            e.action +
            "</strong><span>" +
            esc(rows[e.id - 1].title) +
            "</span><time>" +
            esc(e.time) +
            "</time></button>",
        )
        .join("") +
      "</div>";
    return;
  }
  const list =
    view === "queue"
      ? pending
      : view === "outputs"
        ? rows.filter((x) => x.status === "approved")
        : rows;
  if (!list.length) {
    c.innerHTML =
      '<div class="panel empty"><h2>' +
      (view === "queue" ? "All caught up" : "No approvals yet") +
      "</h2><p>" +
      (view === "queue"
        ? "Check the decision history or add a new sample."
        : "Approve an example to save it here.") +
      '</p><button id="home" class="primary">' +
      (view === "queue" ? "See audit log" : "Open queue") +
      "</button></div>";
    return;
  }
  const r = list.find((x) => x.id === active) || list[0];
  active = r.id;
  const items = list
    .map(
      (x) =>
        '<button data-row="' +
        x.id +
        '" class="item ' +
        (active === x.id ? "selected" : "") +
        '">' +
        symbol(x) +
        '<span class="copy"><small>' +
        labels[x.kind] +
        "</small><strong>" +
        esc(x.title) +
        "</strong><p>" +
        esc(x.destination) +
        "</p></span></button>",
    )
    .join("");
  let body =
    mode === "edit"
      ? '<label for="to">' +
        targets[r.kind] +
        '</label><input required maxlength="180" id="to" value="' +
        esc(r.destination) +
        '"><label for="subject">Title</label><input required maxlength="160" id="subject" value="' +
        esc(r.title) +
        '"><label for="text">Draft</label><textarea id="text" required maxlength="5000">' +
        esc(r.body) +
        "</textarea>"
      : letter(r);
  if (view === "queue") {
    if (mode === "reject")
      body +=
        '<label for="reason">Why reject this request? (optional)</label><input maxlength="500" id="reason">';
    body +=
      '<div class="effect">' +
      icon("safe") +
      (mode === "reject"
        ? "Rejection is recorded without creating an output."
        : "Approval saves a copy in Outputs. Nothing will be sent.") +
      '</div><div class="actions">' +
      (mode
        ? '<button id="cancel">Cancel</button>'
        : '<button id="edit">Edit</button><button class="reject" id="reject">Reject</button>') +
      (mode === "reject"
        ? '<button class="reject" id="confirm">Confirm rejection</button>'
        : '<button class="primary" id="approve">' +
          (mode ? "Approve edits" : "Approve") +
          "</button>") +
      "</div>";
  } else {
    if (r.note) body += "<p>Reviewer note · " + esc(r.note) + "</p>";
    if (r.edited)
      body +=
        "<details><summary>Original proposal</summary><h3>" +
        esc(r.original.title) +
        "</h3>" +
        letter({ ...r.original, kind: r.kind }) +
        "</details>";
    if (view === "audit") body += '<button id="back">All events</button>';
  }
  c.innerHTML =
    '<div class="grid"><aside class="panel list"><div class="panelTitle">' +
    list.length +
    " requests</div>" +
    items +
    '</aside><section class="panel detail"><div class="row between"><div class="row">' +
    symbol(r) +
    "<b>" +
    labels[r.kind] +
    '</b></div><span class="badge ' +
    r.status +
    '">' +
    r.status +
    "</span></div><h2>" +
    esc(r.title) +
    '</h2><p class="meta">Sample request #' +
    r.id +
    "</p>" +
    body +
    "</section></div>";
}
$("content").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.row) return go(view, +b.dataset.row);
  if (b.id === "home") return go(view === "queue" ? "audit" : "queue");
  if (b.id === "back") return go("audit");
  if (["edit", "cancel", "reject"].includes(b.id)) {
    mode = b.id === "cancel" ? "" : b.id;
    draw();
    return;
  }
  const r = rows[active - 1];
  if (!r || r.status !== "pending") return;
  if (b.id === "approve") {
    if (mode === "edit") {
      for (const id of ["to", "subject", "text"]) {
        if (!$(id).value.trim()) return $(id).focus();
      }
      r.title = $("subject").value.trim();
      r.destination = $("to").value.trim();
      r.body = $("text").value.trim();
      r.edited = true;
      log(r, "Edited");
    }
    r.status = "approved";
    log(r, "Approved");
    go("queue");
    toast("Approved · Saved in Outputs");
  } else if (b.id === "confirm") {
    r.note = $("reason").value;
    r.status = "rejected";
    log(r, "Rejected");
    go("queue");
    toast("Rejected · See Audit log");
  }
};
$("new").onclick = () => go("queue", add());
$("menu").onclick = () => menu(true);
$("shade").onclick = $("dismiss").onclick = () => menu(false);
$("reset").onclick = () => {
  reset();
  toast("Demo reset");
};
document
  .querySelectorAll("[data-tab]")
  .forEach((b) => (b.onclick = () => go(b.dataset.tab)));
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") menu(false);
});
reset();
