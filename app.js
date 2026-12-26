const CATS = [
  "Tops",
  "Bottoms",
  "Dresses",
  "Outerwear",
  "Shoes",
  "Bags",
  "Accessories",
];
const TABS = [
  ["closet", "♡ Closet", "My closet"],
  ["create", "✦ Create", "Create outfit"],
  ["outfits", "❀ Outfits", "My outfits"],
  ["wishlist", "☆ Wish", "Wishlist"],
];

const BOARD_W = 340;
const BOARD_H = 420;
const WARN = "Your browser isn't letting the app save. Changes may be lost.";
const STORES = ["items", "folders", "outfits", "wishlist"];

const state = {
  items: [],
  folders: [],
  outfits: [],
  wishlist: [],
  tab: "closet",
  filter: "All",
  folderFilter: "ALL", // "ALL" | "NONE" (без папки) | folder.id
  wishFilter: "All",
  draft: [],
  draftId: null,
  draftName: "",
  draftFolderId: "",
  sel: null,
  notice: "",
};

const $ = (id) => document.getElementById(id);
const uid = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const clamp = (v, min, max) => Math.min(Math.max(v, min), max);

function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") node.className = v;
    else if (k.startsWith("on")) node[k] = v;
    else node.setAttribute(k, v);
  }
  node.append(...kids.filter((x) => x != null && x !== false));
  return node;
}

const btn = (text, fn, cls = "") =>
  el("button", { type: "button", class: cls, onclick: fn }, text);

const isSafeUrl = (url) => /^https?:\/\//i.test(url || "");

function normalizeUrl(raw) {
  const trimmed = (raw || "").trim();
  if (!trimmed) return "";
  return isSafeUrl(trimmed) ? trimmed : "https://" + trimmed;
}

/* ---- Збереження у браузері (IndexedDB), без сервера ---- */
let db = null;

function openDB() {
  return new Promise((res, rej) => {
    const r = indexedDB.open("pink-closet-site", 1);
    r.onupgradeneeded = () =>
      STORES.forEach((s) => r.result.createObjectStore(s, { keyPath: "id" }));
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

function tx(stores, mode, fn) {
  return new Promise((res, rej) => {
    const t = db.transaction(stores, mode);
    const request = fn(t);
    t.oncomplete = () => res(request && request.result);
    t.onerror = t.onabort = () => rej(t.error);
  });
}

async function loadData() {
  try {
    db = db || (await openDB());
    for (const s of STORES) {
      state[s] = await tx(s, "readonly", (t) => t.objectStore(s).getAll());
    }
    state.notice = "";
  } catch {
    state.notice = WARN;
  }
}

async function write(stores, fn) {
  try {
    await tx(stores, "readwrite", fn);
    await loadData();
  } catch {
    state.notice = WARN;
  }
}

const put = (store, obj) =>
  write(store, (t) => {
    t.objectStore(store).put(obj);
  });
const drop = (store, id) =>
  write(store, (t) => {
    t.objectStore(store).delete(id);
  });

const putItem = (obj) => put("items", obj);
const putFolder = (obj) => put("folders", obj);
const putOutfit = (obj) => put("outfits", obj);
const putWish = (obj) => put("wishlist", obj);
const dropOutfit = (id) => drop("outfits", id);
const dropWish = (id) => drop("wishlist", id);

function dropItem(id) {
  return write(["items", "outfits"], (t) => {
    t.objectStore("items").delete(id);
    for (const o of state.outfits) {
      const pieces = o.pieces.filter((p) => p.itemId !== id);
      if (!pieces.length) t.objectStore("outfits").delete(o.id);
      else if (pieces.length < o.pieces.length) {
        t.objectStore("outfits").put({ ...o, pieces });
      }
    }
  });
}

async function dropFolder(id) {
  if (state.folderFilter === id) state.folderFilter = "ALL";
  await write(["folders", "outfits"], (t) => {
    t.objectStore("folders").delete(id);
    for (const o of state.outfits) {
      if (o.folder_id === id) {
        t.objectStore("outfits").put({ ...o, folder_id: null });
      }
    }
  });
}

async function moveWishToCloset(id) {
  const wish = state.wishlist.find((w) => w.id === id);
  if (!wish) return;
  const { price: _price, ...item } = wish;
  await write(["items", "wishlist"], (t) => {
    t.objectStore("items").put({ ...item, id: uid() });
    t.objectStore("wishlist").delete(id);
  });
}

/* ---- Обробка фото ---- */
function loadImage(src) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = src;
  });
}

async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const k = Math.min(1, 900 / Math.max(img.width, img.height));
    const c = el("canvas");
    c.width = Math.round(img.width * k);
    c.height = Math.round(img.height * k);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/webp", 0.9);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function getCornerBgColor(data, width, height) {
  const corners = [
    [0, 0],
    [width - 1, 0],
    [0, height - 1],
    [width - 1, height - 1],
  ];
  let r = 0,
    g = 0,
    b = 0;
  for (const [x, y] of corners) {
    const idx = (y * width + x) * 4;
    r += data[idx];
    g += data[idx + 1];
    b += data[idx + 2];
  }
  return [r / 4, g / 4, b / 4];
}

async function softCutout(dataUrl, tolerance = 28) {
  const img = await loadImage(dataUrl);
  const c = el("canvas");
  c.width = img.width;
  c.height = img.height;
  const g = c.getContext("2d");
  g.drawImage(img, 0, 0);

  const frame = g.getImageData(0, 0, c.width, c.height);
  const d = frame.data;
  const [bgR, bgG, bgB] = getCornerBgColor(d, c.width, c.height);

  for (let i = 0; i < d.length; i += 4) {
    const dist = Math.hypot(d[i] - bgR, d[i + 1] - bgG, d[i + 2] - bgB);
    if (dist < tolerance) {
      d[i + 3] = 0;
    } else if (dist < tolerance * 1.8) {
      const k = (dist - tolerance) / (tolerance * 0.8);
      d[i + 3] = Math.round(d[i + 3] * k);
    }
  }
  g.putImageData(frame, 0, 0);

  let minX = c.width,
    minY = c.height,
    maxX = -1,
    maxY = -1;
  for (let y = 0; y < c.height; y++) {
    for (let x = 0; x < c.width; x++) {
      if (d[(y * c.width + x) * 4 + 3] > 15) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) return dataUrl;

  const pad = 8;
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(c.width - 1, maxX + pad);
  maxY = Math.min(c.height - 1, maxY + pad);

  const out = el("canvas");
  out.width = maxX - minX + 1;
  out.height = maxY - minY + 1;
  out
    .getContext("2d")
    .drawImage(
      c,
      minX,
      minY,
      out.width,
      out.height,
      0,
      0,
      out.width,
      out.height,
    );
  return out.toDataURL("image/png");
}

/* ---- Модальні вікна ---- */
const dlg = $("dlg");

function openModal(...kids) {
  const form = el("form", {}, ...kids);
  form.onsubmit = (e) => e.preventDefault();
  dlg.replaceChildren(form);
  if (!dlg.open) dlg.showModal();
}

const closeModal = () => dlg.close();

function confirmDelete(what, fn) {
  openModal(
    el("h2", {}, "Delete " + what + "?"),
    el(
      "div",
      { class: "row" },
      btn("Keep it", closeModal),
      btn(
        "Delete",
        async () => {
          await fn();
          closeModal();
          render();
        },
        "main",
      ),
    ),
  );
}

/* ---- Спільна форма речі / вішлісту ---- */
function mediaForm({ item, config }) {
  let photo = item ? item.image : null;
  const box = el("div", { class: "photo", tabindex: "0", role: "button" });
  const file = el("input", { type: "file", accept: "image/*", hidden: "" });
  const note = el("div", { class: "note", role: "alert" });

  const renderPhoto = () =>
    box.replaceChildren(
      photo
        ? el("img", { src: photo, alt: config.photoAlt })
        : "Tap to choose a photo, or drop or paste one here",
    );

  async function useFile(f) {
    if (!f) return;
    try {
      photo = await shrink(f);
      note.textContent = "";
      renderPhoto();
    } catch {
      note.textContent = "That file isn't a supported picture. Try JPG or PNG.";
    }
  }

  box.onclick = () => file.click();
  box.onkeydown = (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      file.click();
    }
  };
  box.ondragover = (e) => e.preventDefault();
  box.ondrop = (e) => {
    e.preventDefault();
    useFile(e.dataTransfer.files[0]);
  };
  file.onchange = () => useFile(file.files[0]);
  dlg.onpaste = (e) => {
    const f = [...e.clipboardData.files][0];
    if (f) {
      e.preventDefault();
      useFile(f);
    }
  };

  const cutBtn = btn("Soft cut (remove light bg)", async () => {
    if (!photo) {
      note.textContent = "Add a photo first.";
      return;
    }
    cutBtn.disabled = true;
    const oldText = cutBtn.textContent;
    cutBtn.textContent = "Cutting...";
    note.textContent = "";
    try {
      photo = await softCutout(photo);
      renderPhoto();
    } catch {
      note.textContent = "Couldn't process this image.";
    } finally {
      cutBtn.disabled = false;
      cutBtn.textContent = oldText;
    }
  });

  const name = el("input", { id: config.nameId, maxlength: "60" });
  name.value = item ? item.name : "";

  const price = config.withPrice
    ? el("input", {
        id: "w-price",
        maxlength: "30",
        placeholder: "e.g. $45",
      })
    : null;
  if (price) price.value = item ? item.price || "" : "";

  const link = el("input", {
    id: config.linkId,
    inputmode: "url",
    placeholder: "https://",
  });
  link.value = item ? item.link : "";

  const cat = el(
    "select",
    { id: config.catId },
    ...CATS.map((c) => el("option", {}, c)),
  );
  cat.value = item
    ? item.category
    : CATS.includes(config.activeFilter)
      ? config.activeFilter
      : CATS[0];

  async function save() {
    const trimmedName = name.value.trim();
    if (!photo || !trimmedName) {
      note.textContent = "Add a photo and a name first.";
      return;
    }
    const payload = {
      id: item ? item.id : uid(),
      name: trimmedName,
      category: cat.value,
      link: normalizeUrl(link.value),
      image: photo,
    };
    if (price) payload.price = price.value.trim();
    await config.onSave(payload);
    closeModal();
    render();
  }

  renderPhoto();
  openModal(
    el("h2", {}, item ? config.editTitle : config.newTitle),
    box,
    el("div", { class: "row" }, cutBtn),
    file,
    el("label", {}, "Name", name),
    el("label", {}, "Category", cat),
    price && el("label", {}, "Price (optional)", price),
    el("label", {}, "Shop link (optional)", link),
    note,
    el(
      "div",
      { class: "row" },
      btn("Cancel", closeModal),
      btn(config.saveLabel, save, "main"),
    ),
  );
}

function detailsModal({ title, image, meta, link, actions }) {
  openModal(
    el("h2", {}, title),
    el("div", { class: "photo" }, el("img", { src: image, alt: title })),
    el("div", {}, meta),
    isSafeUrl(link) &&
      el(
        "a",
        {
          class: "btn main",
          href: link,
          target: "_blank",
          rel: "noopener",
        },
        "Open shop",
      ),
    el("div", { class: "row" }, ...actions),
  );
}

function itemForm(item) {
  mediaForm({
    item,
    config: {
      photoAlt: "Item photo",
      nameId: "f-name",
      linkId: "f-link",
      catId: "f-cat",
      activeFilter: state.filter,
      editTitle: "Edit item",
      newTitle: "New item",
      saveLabel: "Save item",
      withPrice: false,
      onSave: putItem,
    },
  });
}

function itemDetails(item) {
  detailsModal({
    title: item.name,
    image: item.image,
    meta: item.category,
    link: item.link,
    actions: [
      btn("Close", closeModal),
      btn("Edit", () => itemForm(item)),
      btn("Delete", () =>
        confirmDelete("this item", async () => {
          await dropItem(item.id);
          state.draft = state.draft.filter((p) => p.itemId !== item.id);
          state.sel = null;
        }),
      ),
    ],
  });
}

function wishForm(item) {
  mediaForm({
    item,
    config: {
      photoAlt: "Wish item photo",
      nameId: "w-name",
      linkId: "w-link",
      catId: "w-cat",
      activeFilter: state.wishFilter,
      editTitle: "Edit wish",
      newTitle: "Add to wishlist",
      saveLabel: "Save",
      withPrice: true,
      onSave: putWish,
    },
  });
}

function wishDetails(item) {
  detailsModal({
    title: item.name,
    image: item.image,
    meta: item.category + (item.price ? " · " + item.price : ""),
    link: item.link,
    actions: [
      btn(
        "Move to closet",
        async () => {
          await moveWishToCloset(item.id);
          closeModal();
          render();
        },
        "main",
      ),
      btn("Edit", () => wishForm(item)),
      btn("Delete", () => confirmDelete("this wish", () => dropWish(item.id))),
      btn("Close", closeModal),
    ],
  });
}

/* ---- Папки / секції для аутфітів ---- */
function folderForm(folder) {
  const name = el("input", {
    id: "f-folder",
    maxlength: "40",
    placeholder: "e.g. Summer, Cute dates...",
  });
  name.value = folder ? folder.name : "";

  const save = async () => {
    const val = name.value.trim();
    if (!val) return;
    await putFolder({ id: folder ? folder.id : uid(), name: val });
    closeModal();
    render();
  };

  name.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      save();
    }
  };
  openModal(
    el("h2", {}, folder ? "Rename folder" : "New folder"),
    el("label", {}, "Folder name", name),
    el(
      "div",
      { class: "row" },
      btn("Cancel", closeModal),
      btn("Save", save, "main"),
    ),
  );
}

/* ---- Полотно колажу (340 x 420) ---- */
function place(node, p) {
  node.style.left = p.x / 3.4 + "%";
  node.style.top = p.y / 4.2 + "%";
  node.style.width = p.size / 3.4 + "%";
  node.style.transform = `rotate(${p.rot || 0}deg)`;
}

function board(pieces, edit) {
  const b = el("div", { class: "board" + (edit ? " edit" : "") });
  const nodes = new Map();
  const ratios = new Map();
  const stage = edit ? el("div", { class: "stage" }) : null;
  const frame = edit
    ? el(
        "div",
        { class: "frame" },
        el("span", { class: "handle rotate", "data-h": "rotate" }, "↻"),
        ...["nw", "ne", "sw", "se"].map((c) =>
          el("span", { class: "handle " + c, "data-h": "size" }),
        ),
      )
    : null;

  function drawFrame() {
    if (!edit) return;
    const p = state.sel;
    frame.hidden = !nodes.has(p);
    stage.classList.toggle("has-sel", !frame.hidden);
    if (frame.hidden) return;
    const r = ratios.get(p) || 1;
    const w = p.size * Math.min(1, r);
    const h = p.size * Math.min(1, 1 / r);
    frame.style.left = (p.x + (p.size - w) / 2) / 3.4 + "%";
    frame.style.top = (p.y + (p.size - h) / 2) / 4.2 + "%";
    frame.style.width = w / 3.4 + "%";
    frame.style.height = h / 4.2 + "%";
    frame.style.transform = `rotate(${p.rot || 0}deg)`;
  }

  for (const p of pieces) {
    const item = state.items.find((i) => i.id === p.itemId);
    if (!item) continue;
    const img = el("img", {
      src: item.image,
      alt: item.name,
      draggable: "false",
    });
    const n = el("div", { class: "piece" }, img);
    img.onload = () => {
      ratios.set(p, img.naturalWidth / img.naturalHeight);
      drawFrame();
    };
    place(n, p);
    nodes.set(p, n);
    b.append(n);
  }
  if (!edit) return b;

  const pointers = new Map();
  let mode = "";
  let start = null;

  function begin() {
    const p = state.sel;
    if (!p) return;
    const box = b.getBoundingClientRect();
    const k = BOARD_W / box.width;
    const cx = p.x + p.size / 2;
    const cy = p.y + p.size / 2;
    const [a, c] = [...pointers.values()];
    const from = c ? a : { x: box.left + cx / k, y: box.top + cy / k };
    const to = c || a;
    start = {
      k,
      cx,
      cy,
      px: a.x,
      py: a.y,
      size: p.size,
      rot: p.rot || 0,
      dist: Math.hypot(to.x - from.x, to.y - from.y) || 1,
      angle: Math.atan2(to.y - from.y, to.x - from.x),
    };
  }

  stage.onpointerdown = (e) => {
    const handle = e.target.dataset.h;
    if (!pointers.size) {
      const hit = [...nodes].find(([, n]) => n === e.target);
      if (hit) state.sel = hit[0];
      else if (!handle && !frame.contains(e.target)) {
        state.sel = null;
        drawFrame();
        return;
      }
      mode = handle || "move";
    }
    if (!state.sel || pointers.size > 1) return;
    e.preventDefault();
    stage.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) mode = "pinch";
    begin();
    drawFrame();
  };

  stage.onpointermove = (e) => {
    const p = state.sel;
    if (!pointers.has(e.pointerId) || !p) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const [a, c] = [...pointers.values()];
    let cx = start.cx;
    let cy = start.cy;

    if (mode === "move") {
      cx = clamp(start.cx + (a.x - start.px) * start.k, 0, BOARD_W);
      cy = clamp(start.cy + (a.y - start.py) * start.k, 0, BOARD_H);
    } else {
      const box = b.getBoundingClientRect();
      const from = c
        ? a
        : { x: box.left + cx / start.k, y: box.top + cy / start.k };
      const to = c || a;
      if (mode !== "rotate") {
        const dist = Math.hypot(to.x - from.x, to.y - from.y);
        p.size = clamp((start.size * dist) / start.dist, 40, 500);
      }
      if (mode !== "size") {
        const angle = Math.atan2(to.y - from.y, to.x - from.x);
        let rot = start.rot + ((angle - start.angle) * 180) / Math.PI;
        const straight = Math.round(rot / 90) * 90;
        if (Math.abs(rot - straight) < 4) rot = straight;
        p.rot = Math.round(rot % 360);
      }
    }
    p.x = cx - p.size / 2;
    p.y = cy - p.size / 2;
    place(nodes.get(p), p);
    drawFrame();
  };

  stage.onpointerup = stage.onpointercancel = (e) => {
    if (!pointers.delete(e.pointerId)) return;
    if (pointers.size) {
      mode = "move";
      begin();
    }
  };

  stage.append(b, frame);
  drawFrame();
  return stage;
}

function change(fn) {
  if (!state.sel) return;
  fn(state.sel);
  render();
}

function reset() {
  state.draft = [];
  state.draftId = null;
  state.draftName = "";
  state.draftFolderId = "";
  state.sel = null;
}

function folderSelectEl(id, currentId, emptyLabel) {
  const select = el(
    "select",
    { id },
    el("option", { value: "" }, emptyLabel),
    ...state.folders.map((f) => el("option", { value: f.id }, f.name)),
  );
  select.value = currentId || "";
  return select;
}

function saveOutfit() {
  if (!state.draft.length) {
    openModal(el("h2", {}, "Add an item first"), btn("OK", closeModal, "main"));
    return;
  }
  const name = el("input", { id: "f-outfit", maxlength: "60" });
  name.value = state.draftName;
  const folderSelect = folderSelectEl(
    "f-outfit-folder",
    state.draftFolderId,
    "No folder (unfiled)",
  );

  const save = async () => {
    await putOutfit({
      id: state.draftId || uid(),
      name: name.value.trim() || "My outfit",
      pieces: state.draft.map((p) => ({ ...p })),
      folder_id: folderSelect.value || null,
    });
    reset();
    state.tab = "outfits";
    closeModal();
    render();
  };

  name.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      save();
    }
  };
  openModal(
    el("h2", {}, "Save outfit"),
    el("label", {}, "Outfit name", name),
    el("label", {}, "Folder (optional)", folderSelect),
    el(
      "div",
      { class: "row" },
      btn("Cancel", closeModal),
      btn("Save outfit", save, "main"),
    ),
  );
}

function outfitDetails(o) {
  const folderSelect = folderSelectEl(
    "d-outfit-folder",
    o.folder_id,
    "No folder (unfiled)",
  );
  folderSelect.onchange = async () => {
    const folderId = folderSelect.value || null;
    await putOutfit({ ...o, folder_id: folderId });
    o.folder_id = folderId;
    render();
  };

  openModal(
    el("h2", {}, o.name),
    board(o.pieces, false),
    el("label", {}, "Folder", folderSelect),
    el(
      "div",
      { class: "row" },
      btn("Close", closeModal),
      btn("Edit", () => {
        state.draft = o.pieces.map((p) => ({ ...p }));
        state.draftId = o.id;
        state.draftName = o.name;
        state.draftFolderId = o.folder_id || "";
        state.sel = null;
        state.tab = "create";
        closeModal();
        render();
      }),
      btn("Delete", () =>
        confirmDelete("this outfit", async () => {
          await dropOutfit(o.id);
          if (state.draftId === o.id) state.draftId = null;
        }),
      ),
    ),
  );
}

/* ---- Приклади та бекап ---- */
async function addExamples() {
  const shapes = [
    [
      "Bow top",
      "Tops",
      "#FF87B9",
      [
        [70, 90],
        [150, 80],
        [200, 110],
        [250, 80],
        [330, 90],
        [370, 180],
        [310, 205],
        [290, 170],
        [290, 320],
        [110, 320],
        [110, 170],
        [90, 205],
        [30, 180],
      ],
    ],
    [
      "Pleated skirt",
      "Bottoms",
      "#7F636F",
      [
        [140, 90],
        [260, 90],
        [340, 310],
        [60, 310],
      ],
    ],
    [
      "Mini bag",
      "Bags",
      "#FFB5D4",
      [
        [90, 170],
        [150, 170],
        [160, 90],
        [240, 90],
        [250, 170],
        [310, 170],
        [330, 320],
        [70, 320],
      ],
    ],
  ];
  for (const [name, category, color, pts] of shapes) {
    const c = el("canvas");
    c.width = c.height = 400;
    const g = c.getContext("2d");
    g.fillStyle = color;
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.fill("evenodd");
    await putItem({
      id: uid(),
      name: name + " (example)",
      category,
      link: "",
      image: c.toDataURL("image/png"),
    });
  }
  render();
}

function backup() {
  const data = JSON.stringify({
    items: state.items,
    folders: state.folders,
    outfits: state.outfits,
    wishlist: state.wishlist,
  });
  const url = URL.createObjectURL(
    new Blob([data], { type: "application/json" }),
  );
  const a = el("a", { href: url, download: "pink-closet-backup.json" });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$("restore").onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    const list = (name) => (Array.isArray(d?.[name]) ? d[name] : []);
    const isPhoto = (x) =>
      x &&
      typeof x.id === "string" &&
      typeof x.name === "string" &&
      typeof x.image === "string" &&
      /^data:image\//.test(x.image);

    const good = {
      items: list("items").filter(isPhoto),
      folders: list("folders").filter(
        (x) => x && typeof x.id === "string" && typeof x.name === "string",
      ),
      outfits: list("outfits").filter(
        (x) => x && typeof x.id === "string" && Array.isArray(x.pieces),
      ),
      wishlist: list("wishlist").filter(isPhoto),
    };

    await tx(STORES, "readwrite", (t) => {
      for (const s of STORES) {
        for (const x of good[s]) {
          const record =
            s === "outfits"
              ? { ...x, folder_id: x.folder_id || null }
              : "link" in x
                ? { ...x, link: String(x.link || "") }
                : x;
          t.objectStore(s).put(record);
        }
      }
    });
    await loadData();
    render();
  } catch {
    openModal(
      el("h2", {}, "Couldn't read that file"),
      el("div", {}, "Choose a Pink Closet backup (.json)."),
      btn("OK", closeModal, "main"),
    );
  }
};

/* ---- Рендер екранів ---- */
function chipBar(entries, current, onSelect) {
  return el(
    "div",
    { class: "chips" },
    ...entries.map(([value, label]) => {
      const b = btn(label, () => {
        onSelect(value);
        render();
      });
      b.setAttribute("aria-pressed", current === value);
      return b;
    }),
  );
}

function renderCloset(out, action) {
  action.append(btn("+ Add item", () => itemForm(), "main"));
  out.push(
    chipBar(
      ["All", ...CATS].map((c) => [c, c]),
      state.filter,
      (v) => {
        state.filter = v;
      },
    ),
  );
  const list = state.items.filter(
    (i) => state.filter === "All" || i.category === state.filter,
  );
  if (list.length) {
    out.push(
      el(
        "div",
        { class: "grid" },
        ...list.map((i) =>
          el(
            "button",
            { type: "button", class: "card", onclick: () => itemDetails(i) },
            el("img", { src: i.image, alt: "" }),
            el("span", {}, i.name),
          ),
        ),
      ),
    );
    return;
  }
  out.push(
    el(
      "div",
      { class: "empty" },
      el(
        "div",
        {},
        state.items.length
          ? "Nothing in this category yet."
          : "Your closet is empty. Add your first piece ♡",
      ),
      !state.items.length && btn("Try with example items", addExamples),
    ),
  );
}

function renderCreate(out, action) {
  action.append(btn("Save ♡", saveOutfit, "main"));
  const b = board(state.draft, true);
  if (!state.draft.length) {
    b.append(
      el(
        "div",
        { class: "hint" },
        state.items.length
          ? "Tap an item below to put it here"
          : "Add items in your closet first",
      ),
    );
  }
  out.push(
    b,
    el(
      "div",
      { class: "row" },
      btn("To front", () =>
        change((p) => {
          state.draft.splice(state.draft.indexOf(p), 1);
          state.draft.push(p);
        }),
      ),
      btn("Remove", () =>
        change((p) => {
          state.draft.splice(state.draft.indexOf(p), 1);
          state.sel = null;
        }),
      ),
      btn("Start over", () => {
        reset();
        render();
      }),
    ),
    el(
      "div",
      { class: "tray" },
      ...state.items.map((i) =>
        el(
          "button",
          {
            type: "button",
            title: i.name,
            onclick: () => {
              const s = (state.draft.length % 6) * 24;
              state.sel = { itemId: i.id, x: 40 + s, y: 40 + s, size: 140 };
              state.draft.push(state.sel);
              render();
            },
          },
          el("img", { src: i.image, alt: i.name }),
        ),
      ),
    ),
  );
}

function renderOutfits(out, action) {
  action.append(btn("+ New folder", () => folderForm(), "main"));
  const folderChips = [
    ["ALL", "All"],
    ["NONE", "Unfiled"],
    ...state.folders.map((f) => [f.id, f.name]),
  ];
  out.push(
    chipBar(folderChips, state.folderFilter, (v) => {
      state.folderFilter = v;
    }),
  );

  const activeFolder = state.folders.find((f) => f.id === state.folderFilter);
  if (activeFolder) {
    out.push(
      el(
        "div",
        { class: "row" },
        btn("Rename folder", () => folderForm(activeFolder)),
        btn("Delete folder", () =>
          confirmDelete(`folder "${activeFolder.name}"`, () =>
            dropFolder(activeFolder.id),
          ),
        ),
      ),
    );
  }

  const list = state.outfits.filter((o) => {
    if (state.folderFilter === "ALL") return true;
    if (state.folderFilter === "NONE") return !o.folder_id;
    return o.folder_id === state.folderFilter;
  });

  if (list.length) {
    out.push(
      el(
        "div",
        { class: "grid" },
        ...list.map((o) =>
          el(
            "button",
            { type: "button", class: "card", onclick: () => outfitDetails(o) },
            board(o.pieces, false),
            el("span", {}, o.name),
          ),
        ),
      ),
    );
    return;
  }
  out.push(
    el(
      "div",
      { class: "empty" },
      state.outfits.length
        ? "No outfits in this folder yet."
        : "No outfits yet. Make your first one in Create ✦",
    ),
  );
}

function renderWishlist(out, action) {
  action.append(btn("+ Add wish", () => wishForm(), "main"));
  out.push(
    chipBar(
      ["All", ...CATS].map((c) => [c, c]),
      state.wishFilter,
      (v) => {
        state.wishFilter = v;
      },
    ),
  );
  const list = state.wishlist.filter(
    (i) => state.wishFilter === "All" || i.category === state.wishFilter,
  );
  if (list.length) {
    out.push(
      el(
        "div",
        { class: "grid" },
        ...list.map((i) =>
          el(
            "button",
            { type: "button", class: "card", onclick: () => wishDetails(i) },
            el("img", { src: i.image, alt: "" }),
            el("span", {}, i.price ? `${i.name} · ${i.price}` : i.name),
          ),
        ),
      ),
    );
    return;
  }
  out.push(
    el(
      "div",
      { class: "empty" },
      state.wishlist.length
        ? "Nothing in this category yet."
        : "Your wishlist is empty. Add something you dream of ☆",
    ),
  );
}

function render() {
  $("title").textContent = TABS.find((t) => t[0] === state.tab)[2];
  $("nav").replaceChildren(
    ...TABS.map(([id, label]) => {
      const b = btn(label, () => {
        state.tab = id;
        render();
      });
      b.setAttribute("aria-pressed", state.tab === id);
      return b;
    }),
  );

  const out = [];
  const action = $("action");
  action.replaceChildren();

  if (state.notice) out.push(el("p", { role: "alert" }, state.notice));

  if (state.tab === "closet") renderCloset(out, action);
  else if (state.tab === "create") renderCreate(out, action);
  else if (state.tab === "outfits") renderOutfits(out, action);
  else renderWishlist(out, action);

  $("screen").replaceChildren(...out);
}

/* ---- Бургер-меню ---- */
const drawer = $("drawer");
const backdrop = $("drawer-backdrop");
const menuBtn = $("menu-btn");

function setMenuOpen(open) {
  if (!drawer || !backdrop || !menuBtn) return;
  drawer.hidden = !open;
  backdrop.hidden = !open;
  menuBtn.setAttribute("aria-expanded", String(open));
}

if (menuBtn) menuBtn.onclick = () => setMenuOpen(true);
if ($("close-menu-btn")) $("close-menu-btn").onclick = () => setMenuOpen(false);
if (backdrop) backdrop.onclick = () => setMenuOpen(false);

if ($("menu-backup")) {
  $("menu-backup").onclick = () => {
    setMenuOpen(false);
    backup();
  };
}
if ($("menu-restore")) {
  $("menu-restore").onclick = () => {
    setMenuOpen(false);
    $("restore")?.click();
  };
}
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && drawer && !drawer.hidden) setMenuOpen(false);
});

(async () => {
  render();
  await loadData();
  try {
    await navigator.storage?.persist?.();
  } catch {
    // Ігноруємо, якщо браузер забороняє запит персистентності
  }
  render();
})();
