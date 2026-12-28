# Recognition — User Guide

Recognition is the workspace for building/reviewing YOLO object-detection datasets: open a
folder of images, draw and class bounding boxes, optionally let an ONNX model pre-predict them,
and accept/ignore each image into a YOLO train/test/validation dataset layout under `tmp/`
(`tmp/train/images` + `tmp/train/labels`, `tmp/test/images` + `tmp/test/labels`,
`tmp/validation/images` + `tmp/validation/labels`).

This guide covers the three things you asked about — classes, key bindings, and the AI
model/media — plus a direct answer about reusing an existing YOLO dataset folder.

## 1. Opening a folder

Click **Open Folder** (top-left of the Recognition tab) and pick a directory. Recognition then:

- Scans that directory's **top level only**, unless you tick **Recursive** in the toolbar first.
  The checkbox applies to the next folder you open, not to the one already open.
- Lists image files (`.jpg`, `.png`, `.gif`, etc.) that are **at least 1 KB**; smaller files are
  skipped.
- Skips subfolders literally named `tmp`, `images`, `labels`, `ignore` and `.mediamaloi` at the top
  level — those are Recognition's **own** output folders, not input.
- Automatically expands any animated `.gif` into one `.jpg` per frame, renaming the original to
  `<name>.gif.oldmotion`.
- Tries to load `config.config` (see §2) from that folder, then its parent folder.

## 2. Setting up classes (`config.config`)

Classes come from a JSON file named **`config.config`**. Recognition looks for it in two places,
in order, the moment you open a folder:

1. `<the folder you opened>/config.config`
2. `<the parent of that folder>/config.config`

If neither location has the file, Recognition keeps the classes it already had (none, on a fresh
start). Click **Load Config…** in the toolbar to pick a config file from anywhere; it is enabled
once a folder is open. Images already on screen were read without those classes, so press `2` on
them to reload their boxes.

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
A, F, I, Z, 1, 2, 3, 4, End, Ctrl+D, Ctrl+Shift+D, Ctrl+F, Ctrl+V, Ctrl+Shift+F, Ctrl+S, Ctrl+Shift+S, Shift+S
ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Space
```

## 3. Key bindings (full table)

| Key(s) | Action |
|---|---|
| `→` / `Space` / `F` | Accept the current image into the train split (`tmp/train/images`+`tmp/train/labels`) and advance |
| `Ctrl+F` / `Ctrl+D` | Accept the current image into the test split (`tmp/test/images`+`tmp/test/labels`) and advance |
| `Ctrl+V` | Accept the current image into the validation split (`tmp/validation/images`+`tmp/validation/labels`) and advance |
| `←` / `↓` / `A` | Undo the previous accept/ignore and step back |
| `↑` / `I` / `Z` | Ignore the current image (moves it to `ignore/`) |
| `1` | Re-run AI on the active image (clears boxes, predicts, copies AI → manual) |
| `2` | Reload the active image's boxes from its label file on disk |
| `3` | Hide/show boxes (view-only, nothing is saved) |
| `4` | Clear all boxes of the active image |
| `End` | Rotate the active image 90° (boxes rotate with it) |
| `Shift+S` | Crop the active image (drag a rectangle, boxes clip to it) |
| `Ctrl+S` / `Ctrl+Shift+S` | Open the zoom/inspect window |
| `Ctrl+Shift+D` | Copy the active image's boxes to the previous image |
| `Ctrl+Shift+F` | Copy AI boxes to manual, then accept (train split) and advance |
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
drag), or pressing `Space`/`Escape`/`Ctrl+S`, saves and closes the zoom window — every change
made there is already applied, so closing keeps it; only a drawn box you haven't given a class
yet is dropped.
A class key that collides with one of this window's own fixed keys (`Escape`, `Ctrl+S`,
`Space`, `+`, `-`, `1`, `F`, `2`) doesn't get a shortcut here — the fixed key wins, and
a warning banner says so, same policy as a main-panel collision (§2).

A floating "classes" panel on the right lists this image's classes/boxes for re-classing or
deleting; it can sit on top of boxes near the edge of the picture. `2`, or the "Hide classes [2]" /
"Show classes [2]" button next to the zoom controls, toggles it on/off.

**Paint white** (the "Paint" button next to the zoom controls — deliberately no keyboard shortcut,
so it can never collide with a configured class key and swallow clicks meant for re-classing,
which you'll use far more often): while on, a plain drag over the picture (no `Shift`, so it never
fights with Shift+drag's box-drawing or the normal pan) paints a white brush stroke instead — the
brush size slider next to the button controls how wide.
Strokes stay a local preview until you click **Apply paint**, which bakes them into the file for
good (same destructive, backed-up edit as rotate/crop) and advances the image's version so the
picture reloads showing the result; **Clear paint** discards them instead. This is for masking out
a part of the picture that would otherwise teach the detector the wrong thing — e.g. a toy or an
animated character with a look-alike part (a cartoon truck's wheel when you are training a
"truck wheel" class on real trucks): paint over it so training/test/validation ignore it and focus
on the real-world object.

A box's border/label colour says where it came from — the legend next to **Auto Review** spells
it out: yellow **Manual** (hand-drawn), red **AI** (predicted), teal **File** (loaded from a label
file on disk).

Multiple images can be visible at once (1 panel for a single image, otherwise as many as
Settings → Recognition → "Images shown side by side" says, 1 to 6 — more to compare boxes
across pictures at a glance, or just 1 to focus on a single busy image). Clicking a panel makes
it the **active** one — tagging keys (`1`-`4`, class keys, `End`, `Shift+S`, draw) act on the
active panel. **Accept/Ignore/Prev always act on the first (leftmost) panel**, regardless of
which one is active — that's deliberate, not a bug.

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
3. Re-open the folder, or pick the file with **Load Config…**, so the path gets loaded.

Without `onnxModel` set, pressing `1` (Re-run AI) shows a "No AI model is configured" warning,
and Auto Review will stop immediately on the first image (it treats "no AI prediction" as an
empty tag set, which always counts as a mismatch to review by hand).

The model must be a YOLOv5-style export with output shape `[1, N, 5 + numClasses]`
(`cx, cy, w, h, objectness, classScores...]` per detection, pixel space of a 640×640 letterboxed
input). A model exported some other way will likely load but predict nonsense or nothing.

## 5. Your folder: `C:\Users\maria\Downloads\j3\carga\carga`

Short answer: **yes — open `carga\carga\images`**, not `carga\carga`.

Your folder has the standard YOLO layout: `carga\carga\images\*.jpg` and a **sibling**
`carga\carga\labels\*.txt`:

- If you **open `carga\carga`** itself: Recognition skips any top-level subfolder named
  `tmp`/`images`/`labels`/`ignore` (it treats those as its *own* output, not input) — so it will find
  **zero images** and show "No images in this folder".
- If you **open `carga\carga\images`** directly: Recognition lists your images and loads each
  one's boxes from the sibling `labels\` folder the first time it's shown (see §6). There is
  nothing to copy or press.

Accepting an image from here moves it into a **new** `images\tmp\train\` (or `images\tmp\test\`)
under the folder you opened: Recognition always writes `<root>/tmp/<split>/images/` and
`<root>/tmp/<split>/labels/`, relative to whatever root you opened. Your original
`carga\carga\labels\` is only read: its files are neither updated nor removed.

## 6. Auto-loading labels

The first time an image becomes visible (on opening the folder, or when you scroll/navigate to
it), Recognition automatically reads its label file in the background and fills in the boxes
— you don't need to press `2`. It looks for `<name>.txt` next to the image first; if there is none
and the image is in a folder named `images`, it reads `<name>.txt` from the `labels` folder beside
it. This only happens **once per image**: after that, its boxes are
considered "loaded" (even if the load found none), so your edits are never silently overwritten.
Key `2` still works as a manual **re**-load if you want to discard edits and pull the file's
version back in.

## Known limitations (as of this version)

- The zoom window's overlay (boxes, labels, drawing) is hidden while its preview rotation slider
  is non-zero; set it back to 0 to see/edit boxes there again.
- "Hide tags" and the crop dialog's brightness/contrast/rotation sliders are preview-only and
  never saved.
