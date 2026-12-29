declare const lucide: any,
  DOMPurify: any,
  marked: any,
  renderMathInElement: any;
type Row = Record<string, any>;
type State = {
  courses: Row[];
  docs: Row[];
  entries: Row[];
  prefs: Row;
  ai: boolean;
  cloud: boolean;
  semantic: boolean;
  ocr: boolean;
};
let pendingUpload = false;
let s: State,
  route = "",
  id = "",
  pageNo = 1,
  toastTimer = 0,
  renderNo = 0,
  logged = false,
  collapsed = false;
const $ = (sel: string) => document.querySelector(sel) as HTMLElement;
const app = $("#app"),
  modal = $("dialog") as HTMLDialogElement;
const esc = (t: any = "") =>
  String(t ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
const ico = (i: string) => (i ? '<i data-lucide="' + i + '"></i>' : "");
const btn = (a: string, t = "", i = "", cl = "", extra = "") =>
  '<button type="button" class="' +
  cl +
  '" data-a="' +
  esc(a) +
  '" ' +
  extra +
  ">" +
  ico(i) +
  esc(t) +
  "</button>";
const jump = (path: string, t = "", i = "", cl = "") =>
  btn("#" + path, t, i, cl);
const lab = (name: string, field: string) =>
  "<label>" + esc(name) + field + "</label>";
const input = (name: string, v: any = "", ph = "", extra = "") =>
  '<input name="' +
  name +
  '" value="' +
  esc(v) +
  '" placeholder="' +
  esc(ph) +
  '" ' +
  extra +
  ">";
const area = (name: string, v: any = "", ph = "", rows = 4) =>
  '<textarea rows="' +
  rows +
  '" name="' +
  name +
  '" placeholder="' +
  esc(ph) +
  '">' +
  esc(v) +
  "</textarea>";
const options = (rows: any[], val: any) =>
  rows
    .map((r) => {
      let [k, v] = Array.isArray(r) ? r : [r, r];
      return (
        '<option value="' +
        esc(k) +
        '" ' +
        (val === k ? "selected" : "") +
        ">" +
        esc(v) +
        "</option>"
      );
    })
    .join("");
const select = (name: string, rows: any[], val: any = "") =>
  '<select name="' + name + '">' + options(rows, val) + "</select>";
const submit = (t: string, i = "arrow-right") =>
  '<button class="primary">' + esc(t) + ico(i) + "</button>";
const form = (name: string, body: string) =>
  '<form id="' + name + '">' + body + "</form>";
const row = (...x: string[]) => '<div class="row">' + x.join("") + "</div>";
const card = (t: string) => '<div class="card">' + t + "</div>";
const title = (t: string, actions = "") =>
  '<div class="between"><h2>' + esc(t) + "</h2>" + actions + "</div>";
const heading = (t: string, sub = "", a = "") =>
  '<div class="between heading"><div><h1>' +
  esc(t) +
  "</h1><small>" +
  esc(sub) +
  "</small></div>" +
  a +
  "</div>";
const logo = '<div class="brand"><img src="/logo.svg" alt="">Academic OS</div>';
const depths = ["Basic", "Detailed", "Exhaustive", "Revision"],
  kinds = [
    "Lecture notes",
    "Syllabus",
    "Textbook",
    "Reference",
    "Assignment",
    "Exam paper",
    "Lab manual",
    "Personal notes",
  ];
const modules = [
  ["home", "Dashboard", "layout-dashboard"],
  ["courses", "My Courses", "book-open"],
  ["notes", "Notes Intelligence", "notebook-tabs"],
  ["solver", "Problem Solver", "square-function"],
  ["prof", "AI Professor", "graduation-cap"],
  ["library", "Academic Library", "library"],
  ["saved", "Notebook", "bookmark"],
  ["settings", "Settings", "settings"],
];
const date = (n: number) =>
  new Date(Number(n)).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
const course = (c: string) => s.courses.find((x) => x.id === c);
const doc = (d: string) => s.docs.find((x) => x.id === d);
const docs = (c: string) => s.docs.filter((x) => !c || x.course === c);
const entries = (c: string) => s.entries.filter((x) => !c || x.course === c);
const courses = (c = "", all = false) =>
  select(
    "course",
    [
      ...(all ? [["", "All courses"]] : []),
      ...s.courses.map((x) => [x.id, x.name]),
    ],
    c,
  );
const busy = () => s.docs.filter((x) => x.status === "Processing");
function toast(msg: string) {
  $("#toast").innerText = msg;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => ($("#toast").innerText = ""), 4200);
}
function enhance() {
  lucide.createIcons();
  document.querySelectorAll(".markdown:not(.done)").forEach((node) => {
    renderMathInElement(node, {
      throwOnError: false,
      trust: false,
      delimiters: [
        { left: "$$", right: "$$", display: true },
        { left: "$", right: "$", display: false },
        { left: "\\[", right: "\\]", display: true },
        { left: "\\(", right: "\\)", display: false },
      ],
    });
    node.classList.add("done");
  });
}
function popup(t: string, html: string) {
  modal.innerHTML =
    title(t, btn("close", "", "x", "icon", 'aria-label="Close"')) + html;
  if (!modal.querySelector("[role=alert]") && modal.querySelector("form"))
    modal
      .querySelector("form")!
      .insertAdjacentHTML("beforeend", '<small role="alert"></small>');
  if (!modal.open) modal.showModal();
  enhance();
}
async function api(path: string, b?: any, signal?: AbortSignal) {
  const data = b instanceof FormData;
  const r = await fetch("/api/" + path, {
    signal,
    method: b === undefined ? "GET" : "POST",
    headers: {
      "x-os": "1",
      ...(data ? {} : { "Content-Type": "application/json" }),
    },
    body: data ? b : JSON.stringify(b),
  });
  if (!r.ok) {
    if (r.status === 401 && logged) location.reload();
    const msg = (await r.json().catch(() => ({}))).detail;
    throw Error(
      typeof msg === "string"
        ? msg
        : r.status === 429
          ? "Too many requests. Try again in one minute."
          : r.status === 422
            ? "Check all required fields."
            : "Request failed (" + r.status + "). Please retry.",
    );
  }
  return r.json();
}
const refresh = async () => {
  s = await api("state");
  document.documentElement.dataset.theme = s.prefs.theme || "Light";
};
const go = (path: string) => {
  modal.close();
  if (location.hash === "#" + path) return render();
  location.hash = path;
};
async function start() {
  const status = await api("status");
  if (status.logged) {
    logged = true;
    await refresh();
    await render();
    return;
  }
  app.innerHTML =
    '<div class="auth"><section>' +
    logo +
    '<div class="figure"><img src="/knot.svg" alt="Wireframe of a torus knot"></div><div class="caption">FIG. 01 &nbsp; / &nbsp; TORUS KNOT <span>p = 2 &nbsp; q = 3</span></div></section><main><div>' +
    logo +
    '<p class="eyebrow">PRIVATE WORKSPACE</p><h1>' +
    (status.first ? "Set up your workspace" : "Welcome back") +
    "</h1><p>" +
    (status.first
      ? "Create your private Academic OS login on this device."
      : "Sign in to continue learning.") +
    "</p>" +
    form(
      "login",
      (status.first
        ? lab(
            "Your name",
            input(
              "name",
              "",
              "First name",
              'required maxlength="60" autocomplete="given-name"',
            ),
          )
        : "") +
        (status.cloud
          ? lab("Email", input("email", "", "", 'type="email" required'))
          : "") +
        lab(
          "Password",
          input(
            "password",
            "",
            status.first ? "At least 10 characters" : "Enter your password",
            'type="password" required autocomplete="' +
              (status.first ? "new" : "current") +
              '-password" ' +
              (status.first ? 'minlength="10"' : ""),
          ),
        ) +
        input("setup", status.first, "", 'type="hidden"') +
        submit(status.first ? "Create workspace" : "Sign in") +
        '<small role="alert"></small>',
    ) +
    "<small>" +
    ico("lock-keyhole") +
    (status.cloud
      ? "Private Supabase workspace"
      : "Local storage · Only on this computer") +
    "</small></div></main></div>";
  enhance();
}
function line(a: string, t: string, sub: string, i: string, cl = "") {
  return (
    '<button type="button" class="line ' +
    cl +
    '" data-a="' +
    esc(a) +
    '"><span class="tile">' +
    ico(i) +
    "</span><span><b>" +
    esc(t) +
    "</b><small>" +
    esc(sub) +
    "</small></span>" +
    ico("chevron-right") +
    "</button>"
  );
}
const docLine = (x: Row) =>
  line(
    "#read/" + x.id,
    x.name,
    course(x.course)?.name +
      " · " +
      x.kind +
      " · " +
      x.done +
      "/" +
      x.total +
      " pages · " +
      (x.flagged ? x.flagged + " to review · " : "") +
      x.status,
    "file-text",
  );
const entryLine = (x: Row) =>
  line(
    "#entry/" + x.id,
    x.question,
    x.mode + " · " + course(x.course)?.name + " · " + date(x.created),
    "notebook-pen",
  );
const activity = (c = "") =>
  [...docs(c), ...entries(c)].sort(
    (a, b) => (b.updated || b.created) - (a.updated || a.created),
  );
const recent = (c = "", limit = 6) =>
  activity(c)
    .slice(0, limit)
    .map((x) => (x.mode ? entryLine(x) : docLine(x)))
    .join("") || "<p>Open a document or save a note to start your history.</p>";
const syllabus = (c: Row): string[] =>
  (c.details.syllabus || "").split("\n").filter((x: string) => x.trim());
const progress = (c: Row) => {
  let topics = syllabus(c),
    done = topics.filter((t) => s.prefs[c.id + t] === "Mastered").length;
  return {
    count: topics.length,
    done,
    pct: topics.length ? Math.round((100 * done) / topics.length) : 0,
  };
};
const empty = () =>
  card(
    '<div class="empty">' +
      ico("book-open") +
      "<h2>Add your first course</h2><p>Organize lecture notes, problems and lessons by subject.</p>" +
      row(
        btn("course", "New course", "plus", "primary"),
        btn("examples", "Load example courses", "layers", "outline"),
      ) +
      "</div>",
  );
function cards(list = s.courses) {
  return list.length
    ? '<div class="grid">' +
        list
          .map((c, i) => {
            let p = progress(c);
            return (
              '<button class="card course tone' +
              (i % 4) +
              '" data-a="#course/' +
              esc(c.id) +
              '">' +
              row(
                '<span class="tile">' +
                  ico(
                    ["orbit", "drafting-compass", "waves", "circuit-board"][
                      i % 4
                    ],
                  ) +
                  "</span>",
                esc(c.details.code || c.details.semester),
                ico("arrow-up-right"),
              ) +
              "<h3>" +
              esc(c.name) +
              "</h3><small>" +
              docs(c.id).length +
              " documents · " +
              date(c.updated) +
              '</small><progress value="' +
              p.pct +
              '" max="100"></progress><small>' +
              (p.count
                ? p.done +
                  " of " +
                  p.count +
                  " mastered · " +
                  (p.count - p.done) +
                  " pending"
                : "No syllabus yet") +
              "</small></button>"
            );
          })
          .join("") +
        "</div>"
    : empty();
}
function dashboard() {
  let a = activity()[0],
    c = s.courses[0],
    h = new Date().getHours();
  const dest = a
    ? a.mode
      ? "entry/" + a.id
      : "read/" + a.id + "/" + (s.prefs["p" + a.id] || 1)
    : c
      ? "course/" + c.id
      : "courses";
  return (
    heading(
      "Good " +
        (h < 12 ? "morning" : h < 17 ? "afternoon" : "evening") +
        ", " +
        s.prefs.name.split(" ")[0],
      new Date().toLocaleDateString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
      }),
      btn("upload", "Upload notes", "upload", "primary"),
    ) +
    '<div class="heroGrid"><div class="hero"><img src="/knot.svg" alt=""><div><div class="eyebrow">' +
    ico("book-open") +
    (a ? "CONTINUE LEARNING" : "ACADEMIC OS") +
    "</div><h1>" +
    esc(a?.question || a?.name || c?.name || "Your academic workspace") +
    "</h1><p>" +
    esc(
      a
        ? course(a.course)?.name + " · " + (a.mode || a.kind)
        : c
          ? c.details.semester
          : "Start with a course and your lecture notes.",
    ) +
    "</p>" +
    jump(
      dest,
      a ? "Resume studying" : c ? "Open course" : "Get started",
      "arrow-right",
      "white",
    ) +
    "</div></div>" +
    '<div class="actions">' +
    line("upload", "Analyze notes", "Upload a lecture or scan", "scan-text") +
    line(
      "#solver",
      "Solve a problem",
      "Work through the steps",
      "square-function",
      "tone1",
    ) +
    line(
      "#prof",
      "Ask AI Professor",
      "Learn a concept",
      "graduation-cap",
      "tone2",
    ) +
    "</div></div>" +
    title("My courses", jump("courses", "View all", "arrow-right", "link")) +
    cards(s.courses.slice(0, 3)) +
    '<div class="split"><div>' +
    title(
      "Recent activity",
      jump("library", "Library", "arrow-right", "link"),
    ) +
    card(recent("", 4)) +
    "</div><div>" +
    title("Study overview") +
    card(
      [
        ["Pages to review", s.docs.reduce((a, b) => a + b.flagged, 0)],
        [
          "Syllabus topics pending",
          s.courses.reduce(
            (a, b) => a + progress(b).count - progress(b).done,
            0,
          ),
        ],
        [
          "Entries this week",
          s.entries.filter((e) => Date.now() - e.created < 604800000).length,
        ],
      ]
        .map(
          ([t, v]) =>
            '<div class="between stat">' + t + "<b>" + v + "</b></div>",
        )
        .join(""),
    ) +
    "</div></div>"
  );
}
async function render() {
  if (!logged) return;
  const serial = ++renderNo;
  [route, id = ""] = (location.hash.slice(1) || "home").split("/");
  pageNo = Number(location.hash.split("/")[2]) || 1;
  const active =
    ({ course: "courses", entry: "saved", read: "notes" } as Row)[route] ||
    route;
  const nav = modules.find((m) => m[0] === active);
  const pending = s.docs.filter((d) => d.flagged || d.status !== "Ready");
  app.innerHTML =
    '<div class="shell ' +
    (collapsed ? "mini" : "") +
    '"><aside>' +
    logo +
    "<nav>" +
    modules
      .slice(0, -1)
      .map(([k, t, i]) => jump(k, t, i, k === active ? "current" : ""))
      .join("") +
    '</nav><div class="short"><div class="eyebrow">COURSES' +
    btn("course", "", "plus", "icon", 'aria-label="New course"') +
    "</div>" +
    s.courses
      .slice(0, 4)
      .map((x, i) => jump("course/" + x.id, x.name, "circle", "dot tone" + i))
      .join("") +
    (s.docs.length
      ? '<div class="eyebrow">RECENT FILES</div>' +
        s.docs
          .slice(0, 2)
          .map((x) => jump("read/" + x.id, x.name, "file-text"))
          .join("")
      : "") +
    "</div><footer>" +
    jump(
      "settings",
      "Settings",
      "settings",
      active === "settings" ? "current" : "",
    ) +
    btn("logout", "Sign out", "log-out") +
    '</footer></aside><div class="shade" data-a="menu"></div><main><header>' +
    btn("menu", "", "panel-left", "icon", 'aria-label="Toggle navigation"') +
    "<b>" +
    esc(nav?.[1] || "Academic OS") +
    '</b><button aria-label="Search workspace" class="search" data-a="search">' +
    ico("search") +
    "Search workspace<kbd>Ctrl K</kbd></button>" +
    btn("semester", s.prefs.semester, "calendar-days", "semester") +
    btn(
      "pending",
      "",
      "bell",
      "icon " + (pending.length ? "alert" : ""),
      'aria-label="Activity"',
    ) +
    jump("settings", s.prefs.name.slice(0, 1).toUpperCase(), "", "avatar") +
    "</header><article>Loading…</article></main></div>";
  enhance();
  try {
    let body =
      route === "home"
        ? dashboard()
        : route === "courses"
          ? heading(
              "My courses",
              "All semesters",
              btn("course", "New course", "plus", "primary"),
            ) + cards()
          : route === "course"
            ? courseView()
            : route === "settings"
              ? settings()
              : route === "read"
                ? await reader()
                : route === "entry"
                  ? await conversation()
                  : route === "solver" || route === "prof"
                    ? study()
                    : library();
    if (serial !== renderNo) return;
    $("article").innerHTML = body;
    enhance();
    window.scrollTo(0, 0);
  } catch (e) {
    $("article").innerHTML = card(
      esc(e) + jump("home", "Dashboard", "arrow-left"),
    );
  }
}
function editCourse(c?: Row) {
  const d = c?.details || {};
  popup(
    c ? "Edit course" : "New course",
    form(
      "course",
      input("id", c?.id, "", 'type="hidden"') +
        lab(
          "Course name",
          input("name", c?.name, "Heat Transfer", 'required maxlength="140"'),
        ) +
        row(
          lab("Code", input("code", d.code)),
          lab("Academic year", input("year", d.year)),
          lab("Semester", input("semester", d.semester || s.prefs.semester)),
        ) +
        lab("Professor", input("professor", d.professor)) +
        lab("Description", input("description", d.description)) +
        lab(
          "Syllabus · one topic per line",
          area("syllabus", d.syllabus, "Unit 1 > Conduction > Fourier’s law"),
        ) +
        lab(
          "Professor preferences",
          area(
            "profile",
            d.profile,
            "Notation, methods, textbooks and terminology",
            3,
          ),
        ) +
        submit("Save course", "check"),
    ),
  );
}
const bookmark = (path: string, label: string) =>
  btn(
    "star:" + path,
    s.prefs.stars?.[path] ? "Saved" : "Save",
    "bookmark",
    "outline",
    'data-label="' + esc(label) + '"',
  );
function courseView() {
  const c = course(id)!;
  if (!c) return cards();
  let d = c.details;
  return (
    heading(
      c.name,
      [d.code, d.semester, d.professor].filter(Boolean).join(" · "),
      row(
        btn("course:" + id, "Edit course", "pencil", "outline"),
        !docs(id).length && !entries(id).length
          ? btn("dropcourse:" + id, "Remove", "trash-2", "link")
          : "",
      ),
    ) +
    "<p>" +
    esc(d.description) +
    "</p>" +
    row(
      btn("upload:" + id, "Upload", "upload", "primary"),
      jump("prof/" + id, "AI Professor", "graduation-cap", "outline"),
      jump("solver/" + id, "Problem Solver", "square-function", "outline"),
      btn("note:" + id, "New note", "plus", "outline"),
    ) +
    title("Syllabus", btn("course:" + id, "Edit topics", "pencil", "link")) +
    card(
      syllabus(c)
        .map(
          (t) =>
            '<div class="between topic">' +
            jump("prof/" + id + "/" + encodeURIComponent(t), t, "book-open") +
            select(
              "topic",
              ["Unmapped", "Partial", "Covered", "Studied", "Mastered"],
              s.prefs[id + t],
            ).replace(
              "<select",
              '<select aria-label="Progress" data-topic="' + esc(t) + '"',
            ) +
            "</div>",
        )
        .join("") ||
        "<p>Add units and topics in Edit course or upload a syllabus.</p>",
    ) +
    title(
      "Course documents",
      jump("library/" + id, "Filter", "list-filter", "link"),
    ) +
    card(docs(id).map(docLine).join("") || "No documents yet.") +
    title("Study history") +
    card(
      entries(id).map(entryLine).join("") ||
        "No saved lessons or problems yet.",
    )
  );
}
function settings() {
  let p = s.prefs;
  return (
    heading("Settings", "Workspace preferences and connections") +
    '<div class="split">' +
    card(
      form(
        "prefs",
        lab("Name", input("name", p.name, "", 'required maxlength="60"')) +
          lab(
            "Current semester",
            input("semester", p.semester, "", "required"),
          ) +
          lab("Default explanation depth", select("depth", depths, p.depth)) +
          lab("Appearance", select("theme", ["Light", "Dark"], p.theme)) +
          lab("Teaching preferences", area("instructions", p.instructions)) +
          submit("Save changes", "check"),
      ),
    ) +
    card(
      "<h3>Connections</h3>" +
        [
          "Storage · " + (s.cloud ? "Supabase" : "This computer"),
          "Claude · " + (s.ai ? "Configured" : "Setup required"),
          "Local OCR · " + (s.ocr ? "Detected" : "Tesseract missing"),
          "Retrieval · " +
            (s.semantic ? "Hybrid configured" : "Text and metadata"),
        ]
          .map((x) => "<p>" + x + "</p>")
          .join("") +
        "<small>Set ANTHROPIC_API_KEY and CLAUDE_MODEL in .env and restart to enable AI. Requests send selected pages, relevant course excerpts, preferences and conversation to Claude. See README for OCR and cloud setup.</small><hr>" +
        btn("logout", "Sign out", "log-out", "outline"),
    ) +
    "</div>"
  );
}
function library() {
  const saved = route === "saved",
    notes = route === "notes";
  return (
    heading(
      saved ? "Notebook" : notes ? "Notes Intelligence" : "Academic Library",
      saved
        ? "Bookmarks and written notes"
        : "Browse sources and open a page to study.",
      saved
        ? btn("note", "New note", "plus", "primary")
        : btn("upload", "Upload notes", "upload", "primary"),
    ) +
    (saved
      ? card(
          Object.entries(s.prefs.stars || {})
            .map(([k, v]) => line("#" + k, String(v), "Bookmark", "bookmark"))
            .join("") || "Bookmark a page or explanation to find it here.",
        )
      : "") +
    (s.courses.length
      ? form(
          "filter",
          row(
            courses(id, true),
            select("kind", [["", "All types"], ...kinds]),
            input("q", "", "Search titles or units"),
            input("day", "", "", 'type="date" aria-label="Upload date"'),
          ),
        ) +
        '<div id="list">' +
        listing(id) +
        "</div>"
      : empty())
  );
}
function listing(c = "", kind = "", q = "", day = "") {
  const list = docs(c).filter(
    (d) =>
      (!kind || d.kind === kind) &&
      (!day || date(d.created) === date(new Date(day + "T12:00").getTime())) &&
      (d.name + " " + d.unit).toLowerCase().includes(q.toLowerCase()),
  );
  const history = entries(c).filter(
    (e) =>
      (route !== "saved" || e.mode === "Notebook") &&
      e.question.toLowerCase().includes(q.toLowerCase()),
  );
  return (
    (route === "saved"
      ? ""
      : title("Documents (" + list.length + ")") +
        card(list.map(docLine).join("") || "No matching documents.")) +
    (route === "notes"
      ? ""
      : title(
          route === "saved" ? "Written notes" : "Lessons, solutions and notes",
        ) + card(history.map(entryLine).join("") || "No matching entries."))
  );
}
function upload(c = "") {
  if (!s.courses.length) {
    pendingUpload = true;
    return editCourse();
  }
  popup(
    "Upload material",
    form(
      "upload",
      lab("Course", courses(c)) +
        row(
          lab("Document type", select("kind", kinds)),
          lab("Unit", input("unit")),
        ) +
        lab(
          "Professor",
          input("professor", course(c || s.courses[0].id)?.details.professor),
        ) +
        '<label class="drop">' +
        ico("cloud-upload") +
        'Drop files here or choose files<small>PDF, PNG, JPG, DOCX or TXT · 32 MB per file</small><input name="file" multiple type="file" accept=".pdf,.png,.jpg,.jpeg,.docx,.txt" required></label><div id="preview"></div>' +
        row(submit("Upload and process", "upload"), btn("close", "Cancel")) +
        '<small role="alert"></small>',
    ),
  );
}
function note(c = "", v = "", t = "") {
  if (!s.courses.length) return editCourse();
  popup(
    "New notebook entry",
    form(
      "note",
      courses(c) +
        input("question", t, "Title", "required") +
        area("note", v, "Write your observations. Use $...$ for math.", 9) +
        submit("Save note", "check"),
    ),
  );
}
const setup = () =>
  s.ai
    ? ""
    : '<p class="warn">Claude needs an API key and model. ' +
      jump("settings", "See setup", "settings", "link") +
      "</p>";
const modes = [
  "Explain",
  "Chapter notes",
  "Revision summary",
  "Formula extraction",
  "Concept map",
  "Important derivations",
  "Practice questions",
  "Outline",
  "Vision",
  "Ask",
  "Teach",
  "Complete solution",
  "Guided learning",
  "Check my solution",
];
function askForm(
  c: string,
  d = "",
  n = 1,
  thread = "",
  q = "",
  mode = "Teach",
) {
  const follow = !!thread;
  return form(
    "ask",
    input("thread", thread, "", 'type="hidden"') +
      (follow || route === "read"
        ? input("course", c, "", 'type="hidden"')
        : lab("Course", courses(c))) +
      (follow || route === "read"
        ? input("doc", d, "", 'type="hidden"') +
          input("n", n, "", 'type="hidden"')
        : row(
            lab(
              "Source",
              select(
                "doc",
                [
                  ["", "Search course material"],
                  ...docs(c).map((x) => [x.id, x.name]),
                ],
                d,
              ),
            ),
            lab("Page", input("n", n, "", 'type="number" min="1"')),
          )) +
      row(
        lab(
          "Mode",
          select(
            "mode",
            follow
              ? modes
              : route === "solver"
                ? modes.slice(-3)
                : route === "prof"
                  ? ["Teach", "Ask"]
                  : modes,
            mode,
          ),
        ),
        lab("Depth", select("depth", depths, s.prefs.depth)),
      ) +
      (route === "prof" || follow
        ? row(
            lab("Pace", select("pace", ["Normal", "Step-by-step", "Fast"])),
            lab(
              "Interaction",
              select("interaction", [
                "Continuous",
                "Pause after each concept",
                "Interactive questioning",
              ]),
            ),
          )
        : "") +
      area(
        "question",
        q,
        follow
          ? "Ask a follow-up or continue…"
          : route === "solver"
            ? "Enter the problem, topic tags and your attempt, or refer to a selected page."
            : "What would you like to learn?",
        4,
      ) +
      row(
        submit(follow ? "Send" : "Generate", "sparkles"),
        btn("abort", "Stop", "", "stop"),
      ) +
      setup() +
      '<small role="alert"></small>',
  );
}
async function reader() {
  const d = doc(id);
  if (!d) return library();
  const pages: Row[] = await api("doc/" + id);
  let head = heading(
    d.name,
    d.kind +
      " · " +
      d.done +
      "/" +
      d.total +
      " processed · " +
      d.flagged +
      " to review · " +
      pages.filter((p) => p.explained).length +
      " pages explained · " +
      d.status,
    row(
      d.kind === "Syllabus"
        ? btn("import:" + id, "Import outline", "list-plus", "outline")
        : "",
      d.status === "Processing"
        ? btn("cancel:" + id, "Pause", "pause")
        : d.status !== "Ready"
          ? btn("retry:" + id, "Retry", "refresh-cw")
          : "",
      '<a class="outline" download="' +
        esc(d.name) +
        '" href="/api/original/' +
        id +
        '">Original</a>',
      btn(
        "delete:" + id,
        "",
        "trash-2",
        "icon",
        'aria-label="Delete document"',
      ),
    ),
  );
  if (!pages.length)
    return (
      head +
      card(
        esc(d.error || d.status) + " " + btn("reload", "Refresh", "refresh-cw"),
      )
    );
  zoom = 100;
  const p = await api("page/" + id + "/" + pageNo);
  s.prefs["p" + id] = pageNo;
  await api("preferences", s.prefs);
  const text = ["docx", "txt"].includes(d.ext);
  const originalText = text ? await api("text/" + id + "/" + pageNo) : "";
  const topics = syllabus(course(d.course)!);
  const formulas = p.body
    .split("\n")
    .filter((x: string) => /[=∫∑≈]/.test(x))
    .join("\n");
  return (
    head +
    '<div class="reader"><div>' +
    card(
      row(
        select(
          "page",
          pages.map((x) => [
            String(x.n),
            "Page " + x.n + (x.uncertain ? " · review" : ""),
          ]),
          String(pageNo),
        ),
        btn("minus", "", "zoom-out", "icon", 'aria-label="Zoom out"'),
        btn("plus", "", "zoom-in", "icon", 'aria-label="Zoom in"'),
        bookmark("read/" + id + "/" + pageNo, d.name + " · p. " + pageNo),
      ) +
        '<div class="viewer">' +
        (text
          ? "<pre>" + esc(originalText) + "</pre>"
          : '<img alt="Original page" src="/api/image/' +
            id +
            "/" +
            pageNo +
            '">') +
        "</div>",
    ) +
    title("Page outline", btn("search", "Search", "search", "link")) +
    '<div class="outlineList">' +
    pages
      .map((x) =>
        line(
          "#read/" + id + "/" + x.n,
          (x.mapping ? x.mapping + " · " : "") + (x.outline || "Untitled"),
          "p. " + x.n + " · " + x.stage + (x.explained ? " · Explained" : ""),
          "file-text",
        ),
      )
      .join("") +
    "</div></div><div>" +
    card(
      (p.uncertain
        ? '<p class="warn">Check the original for unclear writing, equations and figures.</p>'
        : "") +
        form(
          "page",
          lab(
            "Outline · edit or reorder one topic per line",
            area("outline", p.outline, "Unit > Topic > Subtopic", 2),
          ) +
            lab(
              "Extracted text",
              area("body", p.body, "Correct the transcription here", 6),
            ) +
            (topics.length
              ? lab(
                  "Map page to syllabus",
                  select("mapping", [["", "Unmapped"], ...topics], p.mapping),
                )
              : "") +
            lab(
              "Annotations",
              area("annotation", p.annotation, "Your notes", 2),
            ) +
            row(
              select(
                "stage",
                ["Extracted", "Organized", "Studied", "Mastered"],
                p.stage,
              ),
              select(
                "uncertain",
                [
                  ["0", "Reviewed"],
                  ["1", "Needs review"],
                ],
                String(p.uncertain),
              ),
            ) +
            submit("Save page", "check"),
        ) +
        (formulas
          ? "<details><summary>Possible formulas</summary><pre>" +
            esc(formulas) +
            "</pre></details>"
          : ""),
    ) +
    title("Study this page") +
    card(askForm(d.course, id, pageNo, "", p.outline, "Explain")) +
    entries(d.course)
      .filter((e) => e.doc === id && e.n === pageNo)
      .map(entryLine)
      .join("") +
    "</div></div>"
  );
}
function study() {
  const solver = route === "solver",
    c = course(id)?.id || s.courses[0]?.id;
  const q = decodeURIComponent(location.hash.split("/")[2] || "");
  return (
    heading(
      solver ? "Problem Solver" : "AI Professor",
      solver
        ? "Solve with guidance or calculate locally."
        : "Study a topic using your course materials.",
      btn("upload:" + c, "Upload source", "upload", "outline"),
    ) +
    '<div class="split"><div>' +
    (c
      ? card(askForm(c, "", 1, "", q, solver ? "Complete solution" : "Teach"))
      : empty()) +
    "</div><div>" +
    (solver
      ? card(
          "<h3>Local calculator</h3>" +
            form(
              "math",
              row(
                select("mode", [
                  "Simplify",
                  "Solve",
                  "Differentiate",
                  "Integrate",
                  "Evaluate",
                  "Determinant",
                  "Inverse",
                  "Transpose",
                  "Convert",
                  "Plot",
                ]),
                input("v", "x", "", 'maxlength="1" aria-label="Variable"'),
              ) +
                input("q", "", "x^2 - 4", "required") +
                "<small>Use * for multiplication. Solve x^2=4, enter [[1,2],[3,4]] for matrices or 5 km to m for units. Plots use −10 to 10.</small>" +
                submit("Calculate", "calculator") +
                '<small role="alert"></small>',
            ) +
            '<div id="result"></div>',
        )
      : "") +
    title("Continue studying") +
    card(recent(c)) +
    "</div></div>"
  );
}
function markdown(t: string) {
  let math: string[] = [];
  const raw = t.replace(
    /\$\$[\s\S]*?\$\$|\$[^$\n]+\$|\\\[[\s\S]*?\\\]|\\\(.*?\\\)/g,
    (m) => "MATHPLACE" + (math.push(m) - 1) + "END",
  );
  const html = marked
    .parse(raw)
    .replace(/MATHPLACE(\d+)END/g, (_: string, k: number) => esc(math[k]));
  return (
    '<div class="markdown">' +
    DOMPurify.sanitize(html, {
      FORBID_TAGS: [
        "img",
        "form",
        "input",
        "button",
        "style",
        "iframe",
        "svg",
        "select",
        "textarea",
        "video",
        "audio",
      ],
      FORBID_ATTR: ["style", "id", "name"],
      ALLOW_DATA_ATTR: false,
    }) +
    "</div>"
  );
}
async function conversation() {
  const list: Row[] = await api("entry/" + id),
    last = list.at(-1);
  if (!last) return cards();
  return (
    '<div class="conversation">' +
    heading(
      last.mode,
      course(last.course)?.name,
      row(
        btn("print", "Print / PDF", "printer", "outline"),
        bookmark("entry/" + id, last.question),
      ),
    ) +
    list
      .map((e) => {
        let m = JSON.parse(e.metadata);
        return card(
          "<h3>" +
            esc(e.question) +
            "</h3><small>" +
            esc(e.mode) +
            " · " +
            date(e.created) +
            "</small>" +
            markdown(e.answer) +
            row(
              ...(m.sources || []).map((p: Row, i: number) =>
                jump(
                  "read/" + p.doc + "/" + p.n,
                  "[S" + (i + 1) + "] " + p.name + " p." + p.n,
                  "",
                  "link",
                ),
              ),
            ) +
            (m.checks?.length
              ? "<details><summary>Local math checks (" +
                m.checks.length +
                ")</summary>" +
                m.checks
                  .map(
                    (x: Row) =>
                      esc(x.mode + " · " + x.expression) + markdown(x.result),
                  )
                  .join("") +
                "</details>"
              : "") +
            (m.usage
              ? "<small>" +
                esc(m.model) +
                " · " +
                m.usage.input_tokens +
                " in / " +
                m.usage.output_tokens +
                " out</small>"
              : "") +
            row(
              e.doc && ["Vision", "Outline"].includes(e.mode)
                ? btn("apply:" + e.id, "Use on page", "check", "outline")
                : "",
              btn("remove:" + e.id, "Delete", "trash-2", "link"),
              e.doc
                ? jump(
                    "read/" + e.doc + "/" + e.n,
                    "Open page",
                    "file-text",
                    "link",
                  )
                : "",
              bookmark("entry/" + e.id, e.question),
            ),
        );
      })
      .join("") +
    title("Continue the conversation") +
    card(
      askForm(
        last.course,
        last.doc || "",
        last.n,
        last.thread,
        "",
        last.mode === "Guided learning" ? last.mode : "Ask",
      ),
    ) +
    "</div>"
  );
}
let controller: AbortController,
  zoom = 100,
  mathResult = "",
  mathQ = "";
async function save() {
  await api("preferences", s.prefs);
  await refresh();
}
async function click(a: string, el: HTMLElement) {
  if (a.startsWith("#")) return go(a.slice(1));
  const [op, k = ""] = a.split(":");
  switch (op) {
    case "abort":
      controller?.abort();
      return;
    case "close":
      pendingUpload = false;
      if (modal.querySelector("#upload")) controller?.abort();
      return modal.close();
    case "menu":
      if (innerWidth <= 850) $(".shell").classList.toggle("open");
      else $(".shell").classList.toggle("mini", (collapsed = !collapsed));
      return;
    case "logout":
      await api("logout", {});
      history.replaceState(null, "", "/");
      location.reload();
      return;
    case "course":
      return editCourse(course(k));
    case "upload":
      return upload(k);
    case "dropcourse":
      if (!confirm("Remove this empty course?")) return;
      await api("dropcourse/" + k, {});
      await refresh();
      return go("courses");
    case "import": {
      const pages: Row[] = await api("doc/" + k);
      const c = course(doc(k)!.course)!;
      return editCourse({
        ...c,
        details: {
          ...c.details,
          syllabus: [c.details.syllabus, ...pages.map((x) => x.outline)]
            .filter(Boolean)
            .join("\n"),
        },
      });
    }
    case "apply": {
      const answer = (await api("entry/" + k)).find((x: Row) => x.id === k);
      const p = await api("page/" + answer.doc + "/" + answer.n);
      if (
        !confirm(
          "Replace the current " +
            (answer.mode === "Vision" ? "transcription" : "outline") +
            " with this AI interpretation? Check it against the original.",
        )
      )
        return;
      p[answer.mode === "Vision" ? "body" : "outline"] = answer.answer;
      p.uncertain = 1;
      await api("page/" + answer.doc + "/" + answer.n, p);
      return go("read/" + answer.doc + "/" + answer.n);
    }
    case "note":
      return note(k);
    case "mathnote":
      return note(id, mathResult, mathQ);
    case "examples":
      for (let [name, code, syllabus] of [
        ["Thermodynamics", "ME 201", "Unit 1 > First law\nUnit 2 > Entropy"],
        [
          "Mechanics of Materials",
          "ME 202",
          "Unit 1 > Stress and strain\nUnit 2 > Bending",
        ],
        [
          "Fluid Mechanics",
          "ME 203",
          "Unit 1 > Hydrostatics\nUnit 2 > Continuity",
        ],
      ]) {
        if (!s.courses.some((x) => x.name === name))
          await api("course", {
            name,
            details: {
              code,
              semester: s.prefs.semester,
              syllabus,
              description: "Example course · edit to match your syllabus.",
            },
          });
      }
      break;
    case "print":
      return print();
    case "semester":
      return popup(
        "Current semester",
        form(
          "semester",
          input("semester", s.prefs.semester, "", "required") +
            submit("Update"),
        ),
      );
    case "pending":
      return popup(
        "Processing and review",
        s.docs
          .filter((d) => d.status !== "Ready" || d.flagged)
          .map(docLine)
          .join("") || "<p>All caught up. No pages awaiting review.</p>",
      );
    case "search":
      return popup(
        "Search workspace",
        form(
          "search",
          courses(route === "read" ? doc(id)?.course : "", true) +
            input(
              "q",
              "",
              "Search notes, courses, equations and lessons",
              "autofocus required",
            ) +
            submit("Search", "search"),
        ) + '<div id="hits"></div>',
      );
    case "plus":
    case "minus":
      zoom = Math.min(300, Math.max(50, zoom + (op === "plus" ? 25 : -25)));
      ($(".viewer").firstElementChild as HTMLElement).style.cssText =
        "width:" + zoom + "%;font-size:" + zoom + "%";
      return;
    case "star":
      let stars = (s.prefs.stars ||= {});
      if (stars[k]) delete stars[k];
      else stars[k] = el.dataset.label;
      s.prefs.stars = stars;
      await save();
      el.innerHTML = ico("bookmark") + (stars[k] ? "Saved" : "Save");
      enhance();
      return;
    case "remove":
      if (!confirm("Delete this entry?")) return;
      await api("remove/" + k, {});
      await refresh();
      return go("saved");
    case "delete":
    case "retry":
    case "cancel":
      if (
        op === "delete" &&
        !confirm("Delete this document and its linked conversations?")
      )
        return;
      await api("doc/" + k + "/" + op, {});
      if (op === "delete") {
        for (const path of Object.keys(s.prefs.stars || {}))
          if (path.startsWith("read/" + k)) delete s.prefs.stars[path];
        delete s.prefs["p" + k];
        await save();
        return go("library");
      }
  }
  await refresh();
  await render();
}
function plot(points: (number | null)[]) {
  const nums = points.filter((x): x is number => x !== null);
  let max = Math.max(1, ...nums),
    min = Math.min(0, ...nums);
  const y = (x: number) => 165 - (150 * (x - min)) / (max - min);
  return (
    '<svg class="plot" viewBox="0 0 340 190"><path stroke="currentColor" opacity=".4" d="M20 ' +
    y(0) +
    'h300M170 15v150"/><path stroke="#26a589" stroke-width="2" fill="none" d="' +
    points
      .map((x, i) =>
        x === null
          ? ""
          : (points[i - 1] == null ? "M" : "L") + (20 + i * 1.5) + " " + y(x),
      )
      .join("") +
    '"/><g fill="currentColor" font-size="10"><text x="15" y="182">−10</text><text x="310" y="182">10</text><text x="175" y="12">' +
    max.toPrecision(3) +
    '</text><text x="175" y="182">' +
    min.toPrecision(3) +
    "</text></g></svg>"
  );
}
async function handle(f: HTMLFormElement) {
  const fd = new FormData(f),
    o: Row = Object.fromEntries(fd),
    { course: c, mode, question, doc: d, n, thread } = o;
  switch (f.getAttribute("id")) {
    case "login":
      await api("login", { ...o, setup: o.setup === "true" });
      return start();
    case "prefs":
    case "semester":
      Object.assign(s.prefs, o);
      await save();
      modal.close();
      toast("Preferences saved");
      return render();
    case "course":
      const { name, id: cid, ...details } = o;
      const key = await api("course", { name, id: cid, details });
      await refresh();
      if (pendingUpload) {
        pendingUpload = false;
        return upload(key);
      }
      return go("course/" + key);
    case "upload":
      controller = new AbortController();
      let last = "",
        errors = [];
      for (let item of fd.getAll("file")) {
        const file = item as File,
          data = new FormData();
        for (let k of ["course", "kind", "unit", "professor"])
          data.append(k, o[k]);
        data.append("file", file);
        try {
          last = await api("upload", data, controller.signal);
        } catch (e) {
          if (controller.signal.aborted) break;
          errors.push(file.name + " · " + e);
        }
      }
      await refresh();
      if (errors.length) throw Error(errors.join("\n"));
      return go(last ? "read/" + last : "library");
    case "filter":
      $("#list").innerHTML = listing(c, o.kind, o.q, o.day);
      return enhance();
    case "search":
      const r = await api(
        "search?q=" +
          encodeURIComponent(o.q) +
          "&course=" +
          encodeURIComponent(c),
      );
      $("#hits").innerHTML =
        s.courses
          .filter(
            (x) =>
              (!c || c === x.id) &&
              JSON.stringify(x).toLowerCase().includes(o.q.toLowerCase()),
          )
          .map((x) => line("#course/" + x.id, x.name, "Course", "book-open"))
          .join("") +
          docs(c)
            .filter((x) => x.name.toLowerCase().includes(o.q.toLowerCase()))
            .map(docLine)
            .join("") +
          r.pages
            .map((p: Row) =>
              line(
                "#read/" + p.doc + "/" + p.n,
                p.outline,
                course(doc(p.doc)?.course)?.name +
                  " · " +
                  doc(p.doc)?.name +
                  " · p. " +
                  p.n,
                "file-text",
              ),
            )
            .join("") +
          r.entries.map(entryLine).join("") || "<p>No matches found.</p>";
      return enhance();
    case "page":
      await api("page/" + id + "/" + pageNo, o);
      await refresh();
      toast("Page saved");
      return render();
    case "ask":
    case "note":
      if (!question.trim() && !d)
        throw Error("Type a question or select a source page.");
      controller = new AbortController();
      const result = await api(
        "ask",
        {
          course: c,
          mode: mode || "Notebook",
          question: question.trim() || (d ? "Use the selected page." : ""),
          doc: d || null,
          n: Number(n || 1),
          thread,
          note: o.note,
          options: [o.depth, o.pace, o.interaction, s.prefs.instructions]
            .filter(Boolean)
            .join(", "),
        },
        controller.signal,
      );
      await refresh();
      return go("entry/" + result);
    case "math":
      $("#result").innerHTML = "";
      const value = await api("math", o);
      mathQ = o.mode + " · " + o.q;
      mathResult = String(value);
      $("#result").innerHTML = Array.isArray(value)
        ? plot(value)
        : markdown(value) +
          btn("mathnote", "Save to notebook", "bookmark", "link");
      enhance();
      return;
  }
}
function error(e: any) {
  toast(
    e.name === "AbortError"
      ? "Stopped waiting. Server processing may finish."
      : e.message,
  );
}
document.addEventListener("click", (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>("[data-a]");
  if (el) click(el.dataset.a!, el).catch(error);
});
document.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target as HTMLFormElement,
    b = f.querySelector<HTMLButtonElement>("button.primary"),
    msg = f.querySelector<HTMLElement>("[role=alert]");
  if (b?.disabled) return;
  const previous = b?.innerHTML || "";
  if (b) {
    b.disabled = true;
    b.innerText = "Working…";
  }
  if (msg) msg.innerText = "";
  try {
    await handle(f);
  } catch (e: any) {
    if (msg) msg.innerText = e.message;
    else error(e);
  } finally {
    if (b) {
      b.disabled = false;
      b.innerHTML = previous;
    }
  }
});
document.addEventListener("input", (e) => {
  const t = e.target as HTMLInputElement;
  if (t.form?.id === "filter") handle(t.form);
});
document.addEventListener("change", async (e) => {
  const t = e.target as HTMLInputElement,
    f = t.form;
  if (t.name === "mapping" && t.value)
    toast("Save the page to confirm the syllabus link.");
  if (t.name === "page") go("read/" + id + "/" + t.value);
  if (t.dataset.topic) {
    s.prefs[id + t.dataset.topic] = t.value;
    save()
      .then(() => toast("Progress saved"))
      .catch(error);
  }
  if (t.name === "course" && f?.id === "ask")
    f.querySelector("select[name=doc]")!.innerHTML = options(
      [
        ["", "Search course material"],
        ...docs(t.value).map((x) => [x.id, x.name]),
      ],
      "",
    );
  if (t.name === "course" && f?.id === "upload")
    f.professor.value = course(t.value)?.details.professor || "";
  if (t.files?.length && f?.id === "upload") {
    const match = t.files[0].name.toLowerCase();
    const guess = s.courses.find((x) =>
      [x.name, x.details.code].some(
        (k) => k && k.length > 2 && match.includes(k.toLowerCase()),
      ),
    );
    if (guess) {
      f.course.value = guess.id;
      f.professor.value = guess.details.professor || "";
    }
    const kind = /syllabus|outline/.test(match)
      ? "Syllabus"
      : /exam|midsem|compre/.test(match)
        ? "Exam paper"
        : /assignment|homework/.test(match)
          ? "Assignment"
          : /lab/.test(match)
            ? "Lab manual"
            : null;
    if (kind) f.kind.value = kind;
    if (guess || kind)
      f.querySelector("[role=alert]")!.textContent =
        "Suggested from file name. Confirm course and type before uploading.";
  }
  if (t.files)
    $("#preview").innerHTML = [...t.files]
      .map(
        (x) =>
          "<p>" +
          esc(x.name) +
          " · " +
          (x.size / 1e6).toFixed(2) +
          " MB" +
          (x.type.startsWith("image/")
            ? '<img width="90" src="' + URL.createObjectURL(x) + '">'
            : "") +
          "</p>",
      )
      .join("");
});
document.addEventListener("keydown", (e) => {
  if (logged && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    click("search", app);
  }
});
window.addEventListener("hashchange", () => {
  modal.close();
  render().catch(error);
});
setInterval(async () => {
  if (!logged || !busy().length || modal.open) return;
  try {
    await refresh();
    if (
      (route === "read" && !$(".viewer")) ||
      (["notes", "library", "home"].includes(route) &&
        !document.querySelector("form:focus-within"))
    )
      await render();
    else if (route === "read" && doc(id)?.status === "Ready")
      (() => {
        const b = document.createElement("div");
        b.innerHTML = btn(
          "reload",
          "Processing finished · Refresh outline",
          "refresh-cw",
          "outline",
        );
        $(".heading").after(b);
        enhance();
      })();
  } catch (e) {
    error(e);
  }
}, 3000);
start().catch(error);
