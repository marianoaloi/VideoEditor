# Recognition — User Guide

Recognition is the workspace for building/reviewing YOLO object-detection datasets: open a
folder of images, draw and class bounding boxes, optionally let an ONNX model pre-predict them,
and accept/ignore each image into a standard `images/` + `labels/` dataset layout.

This guide covers the three things you asked about — classes, key bindings, and the AI
model/media — plus a direct answer about reusing an existing YOLO dataset folder.

## 1. Opening a folder

Click **Open Folder** (top-left of the Recognition tab) and pick a directory. Recognition then:

- Scans that directory's **top level only** — there is currently no UI toggle for a recursive
  scan (it's always off).
- Lists image files (`.jpg`, `.png`, `.gif`, etc.) that are **at least 1 KB**; smaller files are
  skipped.
- Skips subfolders literally named `images`, `labels`, `ignore` and `.mediamaloi` at the top
  level — those are Recognition's **own** output folders, not input.
- Automatically expands any animated `.gif` into one `.jpg` per frame, renaming the original to
  `<name>.gif.oldmotion`.
- Tries to load `config.config` (see §2) from that folder, then its parent folder.

## 2. Setting up classes (`config.config`)

Classes come from a JSON file named **`config.config`**. Recognition looks for it in two places,
in order, the moment you open a folder:

1. `<the folder you opened>/config.config`
2. `<the parent of that folder>/config.config`

**There is currently no in-app file picker for this** — if neither location has the file, the
class list simply stays empty (no class buttons, no class-key bindings) for that session. Put
the file in one of those two places before opening the folder.

### Format

```json
{
  "classes": [
    { "id": 0, "class": "person", "key": "Q" },
    { "id": 1, "class": "car", "key": "W" },
    { "id": 2, "class": "truck" }
  ],
  "onnxModel": "C:\\models\\best.onnx"
}
```

- **`classes`** (required): an array of `{ id, class, key }`.
  - `id` — the integer class id, exactly as it appears in YOLO label files (`classId cx cy w h`).
  - `class` — the display name shown on the button and in the re-class dialog.
  - `key` — **optional**. Only classes with a `key` get a button/shortcut at all. Omit it for a
    class you don't want bound to a key (class 2, `truck`, above has no button).
- **`onnxModel`** (optional): absolute path to an exported `.onnx` model. See §4 — without this,
  "Re-run AI" (key `1`) and Auto Review have nothing to predict against.
- `pt` / `yolov5` (optional): kept only so an existing config file round-trips through the app
  unchanged; Recognition's own inference path ignores them (it only reads `onnxModel`).

### Key syntax for `key`

A class key must be a single key name Recognition's keymap understands: an uppercase letter
(`Q`, `A`, ...), a digit (`5`), or one of `F1`-`F12`, `ArrowUp/Down/Left/Right`, etc. Modifier
combinations (`Ctrl+Q`) are **not** useful here — only the bare key is read.

**Avoid these built-in keys** — a class key that collides with one shows a warning banner in the
toolbar (but the built-in still wins; the class button becomes unreachable by keyboard):

```
A, F, I, Z, 1, 2, 3, 4, End, Ctrl+D, Ctrl+Shift+D, Ctrl+Shift+F, Ctrl+S, Ctrl+Shift+S, Shift+S
ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Space
```

## 3. Key bindings (full table)

| Key(s) | Action |
|---|---|
| `→` / `Space` / `F` | Accept the current image (writes `images/`+`labels/`) and advance |
| `←` / `↓` / `A` | Undo the previous accept/ignore and step back |
| `↑` / `I` / `Z` | Ignore the current image (moves it to `ignore/`) |
| `1` | Re-run AI on the active image (clears boxes, predicts, copies AI → manual) |
| `2` | Reload the active image's boxes from its label file on disk |
| `3` | Hide/show boxes (view-only, nothing is saved) |
| `4` | Clear all boxes of the active image |
| `End` | Rotate the active image 90° (boxes rotate with it) |
| `Shift+S` | Crop the active image (drag a rectangle, boxes clip to it) |
| `Ctrl+S` / `Ctrl+Shift+S` | Open the zoom/inspect window |
| `Ctrl+D` | Copy the active image's boxes to the next image |
| `Ctrl+Shift+D` | Copy the active image's boxes to the previous image |
| `Ctrl+Shift+F` | Copy AI boxes to manual, then accept and advance |
| *your class key* | With a box just drawn: add it with that class. With nothing drawn: remove every box of that class from the active image |
| *(drag on the image)* | Draw a box (click a class button/key afterward to commit it, or it's discarded) |
| *(click an existing box)* | Open the re-class/delete dialog for that box |
| `Shift`+*click on the image* | Open that image in the zoom window |
| `F1` | Show this key list in-app |

Inside the **zoom window** (`Ctrl+S`, or `Shift`+click on an image), each box shows its class name,
and a plain drag still pans the picture. Holding `Shift` — even without moving the mouse —
switches the pointer to a crosshair; `Shift`+drag then draws a new box instead of panning. Click a
class button under the picture, or press its configured key, to commit it (same add/remove-class
behaviour as the main panel); click an existing box to re-class/delete it. A `Shift`+click (no
drag) saves and closes the zoom window — every change made there is already applied, so closing
keeps it; only a drawn box you haven't given a class yet is dropped.
A class key that collides with one of this window's own fixed keys (`Escape`, `Ctrl+S`,
`Ctrl+Shift+S`, `+`, `-`, `1`, `F`) doesn't get a shortcut here — the fixed key wins, and a warning
banner says so, same policy as a main-panel collision (§2).

A box's border/label colour says where it came from — the legend next to **Auto Review** spells
it out: yellow **Manual** (hand-drawn), red **AI** (predicted), teal **File** (loaded from a label
file on disk).

Multiple images can be visible at once (1 panel for a single image, 4 otherwise). Clicking a
panel makes it the **active** one — tagging keys (`1`-`4`, class keys, `End`, `Shift+S`, draw)
act on the active panel. **Accept/Ignore/Prev always act on the first (leftmost) panel**,
regardless of which one is active — that's deliberate, not a bug.

Not implemented (and not applicable to this app): `Ctrl+Shift+A`/`Ctrl+Shift+Q` ("accept and
close/clone") and CLI/embedding args — those existed in the original tool for a different
process-embedding model this app doesn't have.

## 4. Setting up the AI model ("media")

Recognition's AI inference runs **in-process via ONNX Runtime** — no Python needed at runtime.
To use it:

1. Export your trained YOLOv5 weights to ONNX (this step happens **outside** this app, with
   Python/PyTorch/the `yolov5` repo installed):
   ```bash
   python export.py --weights best.pt --include onnx
   ```
2. Put the resulting `best.onnx` somewhere on disk and point `config.config`'s `onnxModel` field
   at its **absolute path** (see §2's example).
3. Re-open the folder (or make sure `config.config` was in place before you opened it) so the
   path gets loaded.

Without `onnxModel` set, pressing `1` (Re-run AI) shows a "No AI model is configured" warning,
and Auto Review will stop immediately on the first image (it treats "no AI prediction" as an
empty tag set, which always counts as a mismatch to review by hand).

The model must be a YOLOv5-style export with output shape `[1, N, 5 + numClasses]`
(`cx, cy, w, h, objectness, classScores...]` per detection, pixel space of a 640×640 letterboxed
input). A model exported some other way will likely load but predict nonsense or nothing.

## 5. Your folder: `C:\Users\maria\Downloads\j3\carga\carga`

Short answer: **not directly, as-is** — but it's an easy fix. Here's why and what to do.

Your folder has the standard YOLO layout: `carga\carga\images\*.jpg` and a **sibling**
`carga\carga\labels\*.txt`. Recognition expects something different:

- If you **open `carga\carga`** itself: Recognition skips any top-level subfolder named
  `images`/`labels`/`ignore` (it treats those as its *own* output, not input) — so it will find
  **zero images** and show "No images in this folder".
- If you **open `carga\carga\images`** directly: Recognition *will* list your images, and it
  auto-loads each one's labels the first time it's shown (no key press needed — see §6). But it
  looks for a `.txt` file in the **same folder as the image** (a "sidecar"), not in a separate
  `labels/` folder. Since your `.txt` files live in the sibling `labels\` folder, nothing will
  load automatically — every image will show up with no boxes until you press `1` (predict) or
  draw by hand.

**To actually review your existing labels in Recognition:**

1. Copy (don't just move, in case something goes wrong) every `.txt` file from
   `carga\carga\labels\` into `carga\carga\images\`, so each image has its label sitting right
   next to it (`images\pic001.jpg` + `images\pic001.txt`).
2. Open `carga\carga\images` as the Recognition folder. Each image's boxes now load
   automatically as it's shown — no extra step needed.
3. Accepting an image from here will create a **new** `images\images\` and `images\labels\`
   under the folder you opened (Recognition always writes `<root>/images/` and `<root>/labels/`
   relative to whatever root you opened) — it will **not** write back into your original
   `carga\carga\labels\`. Plan for that nesting, or move things around afterward.

If you'd rather I script the sidecar copy, or adjust Recognition to read a sibling `labels/`
folder directly (a real, reasonable change — just not built yet), say so and I'll do it as a
follow-up.

## 6. Auto-loading labels

The first time an image becomes visible (on opening the folder, or when you scroll/navigate to
it), Recognition automatically reads its sidecar `.txt` in the background and fills in the boxes
— you don't need to press `2`. This only happens **once per image**: after that, its boxes are
considered "loaded" (even if the load found none), so your edits are never silently overwritten.
Key `2` still works as a manual **re**-load if you want to discard edits and pull the file's
version back in.

## Known limitations (as of this version)

- No in-app folder-recursive toggle, and no in-app `config.config` file picker (must be placed
  in the opened folder or its parent before opening).
- Reading a `labels/` folder as the source of truth (standard YOLO training layout) isn't
  supported — Recognition only reads a same-folder sidecar `.txt`.
- The zoom window's overlay (boxes, labels, drawing) is hidden while its preview rotation slider
  is non-zero; set it back to 0 to see/edit boxes there again.
- "Hide tags" and the crop dialog's brightness/contrast/rotation sliders are preview-only and
  never saved.
