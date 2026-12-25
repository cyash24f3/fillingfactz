"use strict";
const $ = (id) => document.getElementById(id);
function el(tag, text, cls) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
const words = {
  SUPPORTED: "Supported",
  CONTRADICTED: "Contradicted",
  OUTDATED: "Outdated",
  NOT_ENOUGH_INFO: "Insufficient evidence",
};
const badge = (key) => el("span", words[key], "badge " + key);
let cases = [],
  current,
  passageId = 0,
  searchId = 0;
const mode = () => $("mode").value;
async function api(path) {
  const r = await fetch("/api/" + path, { signal: AbortSignal.timeout(30000) });
  if (!r.ok)
    throw new Error(
      r.status === 422
        ? "Enter a keyword or number."
        : "The server could not complete this request. Please retry.",
    );
  return r.json();
}
function card(item) {
  const c = el("section", "", "card");
  const open = el("button", "Read passage ↗");
  open.onclick = () => read(item);
  const top = el("div", "", "head");
  top.append(
    el(
      "strong",
      item.form + "  ·  " + item.period_end + "  ·  p. " + item.pdf_page,
    ),
    open,
  );
  c.append(top, el("blockquote", item.quote || item.snippet));
  return c;
}
async function read(item) {
  const request = ++passageId;
  $("title").textContent =
    item.form + " · " + item.period_end + " · p. " + item.pdf_page;
  $("text").textContent = "Loading passage…";
  $("match").textContent = "";
  $("original").hidden = true;
  $("source").showModal();
  try {
    const doc = await api("passages/" + encodeURIComponent(item.passage_id));
    if (request !== passageId) return;
    $("original").href = doc.source_url;
    $("original").hidden = false;
    const pos = item.quote ? doc.text.indexOf(item.quote) : -1;
    $("text").textContent = doc.text;
    if (pos >= 0) {
      const mark = el("mark", item.quote);
      $("text").replaceChildren(
        document.createTextNode(doc.text.slice(0, pos)),
        mark,
        document.createTextNode(doc.text.slice(pos + item.quote.length)),
      );
      $("match").textContent = "Exact quotation located in the indexed PDF.";
      mark.scrollIntoView({ block: "center" });
    } else {
      $("match").textContent = item.quote
        ? "Quote unavailable in this version."
        : "Indexed PDF text";
      $("text").scrollTop = 0;
    }
  } catch (e) {
    $("text").textContent = e.message;
  }
}
$("close").onclick = () => $("source").close();
function display() {
  const run = current.runs[mode()],
    usage = run.usage;
  $("caseid").textContent = current.id + "  /  Recorded Qwen run";
  $("decision").replaceChildren(
    el("h2", current.statement),
    badge(run.system_verdict),
    el("p", run.explanation),
  );
  $("evidence").replaceChildren(
    el("h3", "Cited passages · " + run.evidence.length),
  );
  if (!run.evidence.length)
    $("evidence").append(
      el(
        "p",
        "This run supplied no supporting passage. Try a keyword search to explore the filings.",
      ),
    );
  for (const item of run.evidence) $("evidence").append(card(item));
  $("meta").replaceChildren();
  for (const [title, value] of Object.entries({
    "Model calls": usage.model_calls,
    "Tool calls": usage.tool_calls,
    "Total tokens": (usage.input_tokens + usage.output_tokens).toLocaleString(
      "en-US",
    ),
    Elapsed: usage.elapsed_seconds.toFixed(1) + " s",
  })) {
    const cell = el("div", title);
    cell.append(el("strong", value));
    $("meta").append(cell);
  }
}
function list() {
  const visible = cases.filter(
    (c) =>
      !$("filter").value || c.runs[mode()].system_verdict === $("filter").value,
  );
  $("total").textContent = "(" + visible.length + ")";
  $("list").replaceChildren();
  if (!visible.includes(current)) current = visible[0];
  for (const c of visible) {
    const b = el("button", "");
    b.dataset.id = c.id;
    b.setAttribute("aria-pressed", String(c === current));
    b.append(
      el("small", c.id),
      badge(c.runs[mode()].system_verdict),
      el("div", c.statement),
    );
    b.onclick = () => {
      current = c;
      for (const row of $("list").children)
        row.setAttribute("aria-pressed", String(row === b));
      display();
      if (matchMedia("(max-width:760px)").matches)
        $("detail").scrollIntoView({ block: "start" });
    };
    $("list").append(b);
  }
  if (current) display();
}
$("mode").onchange = list;
$("filter").onchange = () => {
  list();
  $("list").scrollTop = 0;
};
$("save").onclick = () => {
  if (!current) return;
  const link = el("a", "");
  link.download = "filingtrace-" + current.id + ".json";
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(current, null, 2)], { type: "application/json" }),
  );
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};
for (const id of ["review", "find"])
  $(id).onclick = () => {
    $("workspace").hidden = id !== "review";
    $("search").hidden = id !== "find";
    for (const k of ["review", "find"])
      $(k).setAttribute("aria-pressed", String(k === id));
    if (id === "find") $("q").focus();
  };
const form = document.querySelector("form");
form.onsubmit = async (e) => {
  e.preventDefault();
  const request = ++searchId;
  const root = $("hits");
  root.textContent = "Searching all three filings…";
  try {
    const data = await api(
      "search?q=" + encodeURIComponent($("q").value.trim()),
    );
    if (request !== searchId) return;
    root.replaceChildren(
      el(
        "h3",
        data.matches.length
          ? data.matches.length + " passages for “" + data.query + "”"
          : "No related passages found. Try a different term.",
      ),
    );
    for (const m of data.matches) root.append(card(m));
  } catch (e) {
    if (request === searchId) root.textContent = e.message;
  }
};
document.querySelectorAll(".chips button").forEach(
  (b) =>
    (b.onclick = () => {
      $("q").value = b.textContent;
      form.requestSubmit();
    }),
);
api("cases")
  .then((data) => {
    cases = data;
    current = cases.find((c) => c.id === "T03");
    list();
  })
  .catch(() => {
    $("list").textContent = "Could not load cases. Refresh to try again.";
  });
