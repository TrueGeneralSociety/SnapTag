// SnapTag gallery: loads photos + tags from the API, renders the grid, search, tag filters and viewer.
const DATA_URL = "/api/photos";
const INITIAL_TAGS = 10; // how many tag chips show before "Show all tags"

const state = {
  photos: [],
  query: "",
  selected: new Set(), // tags the user clicked; a photo must have ALL of them
  showAllTags: false,
};

const $ = (id) => document.getElementById(id);
const els = {
  grid: $("grid"),
  chips: $("chips"),
  search: $("search"),
  status: $("status"),
  viewer: $("viewer"),
  viewerImg: $("viewer-img"),
  viewerTitle: $("viewer-title"),
  viewerTags: $("viewer-tags"),
  viewerClose: $("viewer-close"),
};

// ---------- helpers ----------
const imageSrc = (p) => p.url || IMAGE_DIR + encodeURIComponent(p.file);

const titleOf = (p) =>
  p.title || (p.file || "photo").replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ");

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function tagCounts() {
  const counts = new Map();
  state.photos.forEach((p) =>
    new Set(p.tags).forEach((t) => counts.set(t, (counts.get(t) || 0) + 1)),
  );
  // most common first, then alphabetical
  return [...counts.entries()].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  );
}

function filteredPhotos() {
  const q = state.query.trim().toLowerCase();
  return state.photos.filter((p) => {
    const hasSelected = [...state.selected].every((t) => p.tags.includes(t));
    const matchesQuery =
      !q ||
      p.tags.some((t) => t.includes(q)) ||
      titleOf(p).toLowerCase().includes(q);
    return hasSelected && matchesQuery;
  });
}

function toggleTag(tag) {
  if (state.selected.has(tag)) state.selected.delete(tag);
  else state.selected.add(tag);
  render();
}

function clearFilters() {
  state.selected.clear();
  state.query = "";
  els.search.value = "";
  render();
}

// ---------- rendering ----------
function renderChips() {
  const all = tagCounts();
  const visible = state.showAllTags
    ? all
    : all.filter(([tag], i) => i < INITIAL_TAGS || state.selected.has(tag));

  els.chips.replaceChildren();

  visible.forEach(([tag, count]) => {
    const chip = el("button", "chip");
    chip.type = "button";
    chip.setAttribute("aria-pressed", String(state.selected.has(tag)));
    chip.append(tag, el("span", "count", String(count)));
    chip.addEventListener("click", () => toggleTag(tag));
    els.chips.append(chip);
  });

  if (all.length > INITIAL_TAGS) {
    const more = el(
      "button",
      "chip chip-action",
      state.showAllTags ? "Show fewer tags" : `Show all tags (${all.length})`,
    );
    more.type = "button";
    more.addEventListener("click", () => {
      state.showAllTags = !state.showAllTags;
      renderChips();
    });
    els.chips.append(more);
  }

  if (state.selected.size > 0 || state.query) {
    const clear = el("button", "chip chip-action", "Clear filters");
    clear.type = "button";
    clear.addEventListener("click", clearFilters);
    els.chips.append(clear);
  }
}

function renderGrid() {
  const photos = filteredPhotos();
  els.grid.replaceChildren();

  if (photos.length === 0) {
    const msg = el("div", "message");
    msg.append(
      el("strong", "", "No photos match"),
      "Try a different tag, or clear your filters.",
    );
    els.grid.append(msg);
  }

  photos.forEach((p) => {
    const card = el("button", "card");
    card.type = "button";
    card.setAttribute("aria-label", `View ${titleOf(p)}`);

    const img = el("img");
    img.src = imageSrc(p);
    img.alt = titleOf(p);
    img.loading = "lazy";

    const body = el("div", "card-body");
    body.append(el("p", "card-title", titleOf(p)));

    const list = el("ul", "tags");
    p.tags.slice(0, 3).forEach((t) => list.append(el("li", "tag", t)));
    if (p.tags.length > 3)
      list.append(el("li", "tag", `+${p.tags.length - 3}`));
    body.append(list);

    card.append(img, body);
    card.addEventListener("click", () => openViewer(p));
    els.grid.append(card);
  });

  els.status.textContent = `Showing ${photos.length} of ${state.photos.length} photos`;
}

function render() {
  renderChips();
  renderGrid();
}

function showMessage(html) {
  els.grid.replaceChildren();
  const msg = el("div", "message");
  msg.innerHTML = html; // fixed strings written in this file, never user data
  els.grid.append(msg);
  els.status.textContent = "";
}

// ---------- photo viewer ----------
function openViewer(p) {
  els.viewerImg.src = imageSrc(p);
  els.viewerImg.alt = titleOf(p);
  els.viewerTitle.textContent = titleOf(p);
  els.viewerTags.replaceChildren();

  p.tags.forEach((t) => {
    const li = el("li");
    const btn = el("button", "tag tag-btn", t);
    btn.type = "button";
    btn.title = `Show photos tagged ${t}`;
    btn.addEventListener("click", () => {
      state.selected = new Set([t]); // jump to this tag
      els.viewer.close();
      render();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
    li.append(btn);
    els.viewerTags.append(li);
  });

  els.viewer.showModal();
}

els.viewerClose.addEventListener("click", () => els.viewer.close());
els.viewer.addEventListener("click", (e) => {
  if (e.target === els.viewer) els.viewer.close(); // click on the dimmed backdrop
});

// ---------- search ----------
els.search.addEventListener("input", () => {
  state.query = els.search.value;
  render();
});

// ---------- API calls (signed in) ----------
function goToLogin() {
  SnapTagAuth.signOut();
  location.replace("login.html?next=gallery.html");
}

// fetch() for our own /api routes, with the Cognito access token attached.
// Not for the S3 upload link, which must not get this header.
async function api(url, options = {}) {
  const token = await SnapTagAuth.getToken();
  if (!token) {
    goToLogin();
    throw new Error("Signed out");
  }
  const res = await fetch(url, {
    ...options,
    headers: { ...options.headers, Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) {
    goToLogin();
    throw new Error("Your session has expired. Sign in again.");
  }
  return res;
}

// ---------- upload box ----------
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const ALLOWED_TYPES = ["image/jpeg", "image/png"];

const upload = {
  form: $("upload-form"),
  input: $("photo-input"),
  text: $("upload-file"),
  button: $("upload-form").querySelector('button[type="submit"]'),
};
const defaultUploadText = upload.text.textContent;

function showChosen(files) {
  upload.text.textContent = files.length
    ? `Selected: ${files[0].name}`
    : defaultUploadText;
}

upload.input.addEventListener("change", () => showChosen(upload.input.files));

["dragenter", "dragover"].forEach((type) =>
  upload.form.addEventListener(type, (e) => {
    e.preventDefault(); // stops the browser from opening the dropped image
    upload.form.classList.add("is-over");
  }),
);
["dragleave", "drop"].forEach((type) =>
  upload.form.addEventListener(type, (e) => {
    e.preventDefault();
    upload.form.classList.remove("is-over");
  }),
);
upload.form.addEventListener("drop", (e) => {
  upload.input.files = e.dataTransfer.files;
  showChosen(upload.input.files);
});

async function postJson(url, body) {
  const res = await api(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

// 1) get an upload link  2) send the file straight to S3  3) ask the server to tag + save it
async function uploadPhoto(file) {
  const { photoId, uploadUrl } = await postJson("/api/upload-url", {
    contentType: file.type,
  });

  const put = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": file.type },
    body: file,
  });
  if (!put.ok) throw new Error("Upload to storage failed");

  return postJson("/api/photos", {
    photoId,
    contentType: file.type,
    title: file.name,
  });
}

upload.form.addEventListener("submit", async (e) => {
  e.preventDefault();

  const file = upload.input.files[0];
  if (!file) {
    upload.text.textContent = "Choose a JPG or PNG first.";
    return;
  }
  if (!ALLOWED_TYPES.includes(file.type)) {
    upload.text.textContent = "Only JPG and PNG images are supported.";
    return;
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    upload.text.textContent = "That image is over 15 MB.";
    return;
  }

  upload.button.disabled = true;
  upload.text.textContent = "Uploading and tagging…";

  try {
    const photo = await uploadPhoto(file);
    photo.tags = (photo.tags || []).map((t) => String(t).trim().toLowerCase());
    state.photos.unshift(photo); // newest first, like the API
    render();

    upload.text.textContent = `Added "${photo.title}" with ${photo.tags.length} tags.`;
    upload.input.value = "";
  } catch (err) {
    console.error(err);
    upload.text.textContent = `Upload failed: ${err.message}`;
  } finally {
    upload.button.disabled = false;
  }
});

// ---------- load ----------
async function load() {
  try {
    const res = await api(DATA_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const list = Array.isArray(data) ? data : data.photos || [];

    state.photos = list.map((p) => ({
      ...p,
      tags: (p.tags || []).map((t) => String(t).trim().toLowerCase()),
    }));

    if (state.photos.length === 0) {
      showMessage(
        "<strong>No photos yet</strong>Upload your first photo above and SnapTag will tag it for you.",
      );
      return;
    }
    render();
  } catch (err) {
    console.error(err);
    showMessage(
      "<strong>Couldn't load the photos</strong>Check that the server is running and your AWS settings are correct, then refresh.",
    );
  }
}

load();
