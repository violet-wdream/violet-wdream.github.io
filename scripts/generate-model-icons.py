import argparse
import html
import json
import os
import re
from pathlib import Path

import numpy as np
from PIL import Image


def alpha_bbox(img: Image.Image, threshold: int = 8):
    arr = np.asarray(img)
    alpha = arr[:, :, 3]
    ys, xs = np.where(alpha > threshold)
    if len(xs) == 0 or len(ys) == 0:
        return None
    return int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1


def make_full_aspect_thumb(img: Image.Image, bbox, max_side: int = 320) -> Image.Image:
    """Export full non-transparent subject preserving original aspect ratio without artificial cropping."""
    if bbox is None:
        return Image.new("RGBA", (max_side, max_side), (0, 0, 0, 0))
    cropped = img.crop(bbox)
    cw, ch = cropped.size
    if cw <= max_side and ch <= max_side:
        return cropped
    scale = min(max_side / max(1, cw), max_side / max(1, ch))
    nw = max(1, round(cw * scale))
    nh = max(1, round(ch * scale))
    return cropped.resize((nw, nh), Image.Resampling.LANCZOS)


def filter_valid_boxes(boxes, char_bbox):
    if not boxes or char_bbox is None:
        return []
    cx0, cy0, cx1, cy1 = char_bbox
    cw = max(1, cx1 - cx0)
    ch = max(1, cy1 - cy0)
    valid = []
    for b in boxes:
        bx, by, bw, bh = float(b["x"]), float(b["y"]), float(b["w"]), float(b["h"])
        if bw <= 1 or bh <= 1:
            continue
        if bw > cw * 0.78 and bh > ch * 0.78:
            continue
        if bx + bw < 0 or by + bh < 0 or bx > 1024 or by > 1024:
            continue
        valid.append(b)
    return valid


def union_box(boxes):
    x0 = min(float(b["x"]) for b in boxes)
    y0 = min(float(b["y"]) for b in boxes)
    x1 = max(float(b["x"]) + float(b["w"]) for b in boxes)
    y1 = max(float(b["y"]) + float(b["h"]) for b in boxes)
    return x0, y0, x1, y1


def clamp_square_box(cx: float, cy: float, size: float):
    s = max(64, round(size))
    x0 = round(cx - s * 0.5)
    y0 = round(cy - s * 0.5)
    if x0 < 0:
        x0 = 0
    if y0 < 0:
        y0 = 0
    if x0 + s > 1024:
        x0 = max(0, 1024 - s)
    if y0 + s > 1024:
        y0 = max(0, 1024 - s)
    return int(x0), int(y0), int(min(1024, x0 + s)), int(min(1024, y0 + s))


def estimate_head_box(entry: dict, img: Image.Image, char_bbox):
    if char_bbox is None:
        return (0, 0, 128, 128), "empty", "low"

    cx0, cy0, cx1, cy1 = char_bbox
    cw = max(1, cx1 - cx0)
    ch = max(1, cy1 - cy0)
    meta = entry.get("meta") or {}
    kind = entry.get("kind")

    if kind == "live2d":
        eyes = filter_valid_boxes(meta.get("eyeDrawableBoxes") or [], char_bbox)
        if eyes:
            eyes_upper = [b for b in eyes if (b["y"] + b["h"] * 0.5) <= cy0 + ch * 0.72]
            if eyes_upper:
                eyes = eyes_upper
        if eyes:
            ys = sorted(b["y"] + b["h"] * 0.5 for b in eyes)
            med_y = ys[len(ys) // 2]
            core_eyes = [b for b in eyes if abs((b["y"] + b["h"] * 0.5) - med_y) <= max(40.0, ch * 0.14)]
            ex0, ey0, ex1, ey1 = union_box(core_eyes or eyes)
            ew = max(10.0, ex1 - ex0)
            eh = max(8.0, ey1 - ey0)
            ex = (ex0 + ex1) * 0.5
            ey = (ey0 + ey1) * 0.5
            size = max(ew * 1.95, eh * 3.2, min(cw, ch) * 0.22, 96.0)
            size = min(size, max(cw, ch) * 0.76, 540.0)
            cy = ey + size * 0.04
            return clamp_square_box(ex, cy, size), "l2d-eyes", "high"

        hit_boxes = filter_valid_boxes(meta.get("hitAreaBoxes") or [], char_bbox)
        head_hits = [b for b in hit_boxes if re.search(r"head|face|hair", str(b.get("name", "")), re.I)]
        if head_hits:
            hx0, hy0, hx1, hy1 = union_box(head_hits)
            hw, hh = hx1 - hx0, hy1 - hy0
            size = max(hw, hh) * 1.35
            size = max(96.0, min(size, max(cw, ch) * 0.85))
            return clamp_square_box((hx0 + hx1) * 0.5, (hy0 + hy1) * 0.5, size), "l2d-hitarea", "medium"

        faces = filter_valid_boxes(meta.get("faceDrawableBoxes") or [], char_bbox)
        if faces:
            fx0, fy0, fx1, fy1 = union_box(faces)
            fw, fh = fx1 - fx0, fy1 - fy0
            size = max(fw, fh) * 1.45
            size = max(96.0, min(size, max(cw, ch) * 0.85))
            return clamp_square_box((fx0 + fx1) * 0.5, (fy0 + fy1) * 0.5, size), "l2d-face", "medium"

    elif kind == "spine":
        bones = meta.get("headBones") or []
        in_bones = [b for b in bones if cx0 - 40 <= b["x"] <= cx1 + 40 and cy0 - 40 <= b["y"] <= cy1 + 40]
        eye_bones = [b for b in in_bones if re.search(r"eye", b["name"], re.I)]
        face_bones = [b for b in in_bones if re.search(r"face", b["name"], re.I)]
        head_bones = [b for b in in_bones if re.search(r"head", b["name"], re.I)]
        neck_bones = [b for b in in_bones if re.search(r"neck", b["name"], re.I)]

        if eye_bones:
            ex = sum(b["x"] for b in eye_bones) / len(eye_bones)
            ey = sum(b["y"] for b in eye_bones) / len(eye_bones)
            eye_xs = [b["x"] for b in eye_bones]
            eye_span = max(eye_xs) - min(eye_xs) if len(eye_xs) >= 2 else 0.0
            base_s = eye_span * 6.5 if eye_span >= 14 else min(cw, ch) * 0.22
            size = max(base_s, min(cw, ch) * 0.17, 132.0)
            size = min(size, max(cw, ch) * 0.78, 420.0)
            return clamp_square_box(ex, ey + size * 0.04, size), "spine-eye-bone", "high"

        size = max(min(cw, ch) * 0.21, 128.0)
        size = min(size, max(cw, ch) * 0.78, 420.0)
        if face_bones:
            fx = sum(b["x"] for b in face_bones) / len(face_bones)
            fy = sum(b["y"] for b in face_bones) / len(face_bones)
            return clamp_square_box(fx, fy, size), "spine-face-bone", "medium"
        if head_bones:
            hx = sum(b["x"] for b in head_bones) / len(head_bones)
            hy = sum(b["y"] for b in head_bones) / len(head_bones)
            return clamp_square_box(hx, hy - size * 0.28, size), "spine-head-bone", "medium"
        if neck_bones:
            nx = sum(b["x"] for b in neck_bones) / len(neck_bones)
            ny = sum(b["y"] for b in neck_bones) / len(neck_bones)
            return clamp_square_box(nx, ny - size * 0.45, size), "spine-neck-bone", "low"

    arr = np.asarray(img)[:, :, 3]
    top_y0 = cy0
    top_y1 = min(cy1, int(cy0 + ch * 0.42))
    band = (arr[top_y0:top_y1, cx0:cx1] > 16).astype(np.float32)
    col_sum = band.sum(axis=0)
    if col_sum.max() > 0:
        win = max(5, cw // 10)
        kernel = np.ones(win, dtype=np.float32) / win
        smoothed = np.convolve(col_sum, kernel, mode="same")
        peak_x = cx0 + int(np.argmax(smoothed))
    else:
        peak_x = (cx0 + cx1) * 0.5
    size = max(min(cw, ch) * 0.34, 128.0)
    size = min(size, max(cw, ch) * 0.90)
    cy = cy0 + size * 0.48
    return clamp_square_box(peak_x, cy, size), "heuristic-upper", "low"


def compute_subject_focus(entry: dict, raw_bbox, avatar_box):
    """Compute focal percentage (x%, y%) inside the uncropped alpha_bbox and a CSS cover zoom hint."""
    if raw_bbox is None:
        return {"x": 50.0, "y": 25.0}, 1.0

    rx0, ry0, rx1, ry1 = raw_bbox
    rw = max(1.0, float(rx1 - rx0))
    rh = max(1.0, float(ry1 - ry0))
    ax0, ay0, ax1, ay1 = avatar_box
    hx = (ax0 + ax1) * 0.5
    hy = (ay0 + ay1) * 0.5
    head_s = max(64.0, float(max(ax1 - ax0, ay1 - ay0)))

    # Default subject anchor sits slightly below head center (head + upper torso)
    focus_x = hx
    focus_y = min(ry1, hy + head_s * 0.45)

    meta = entry.get("meta") or {}
    if entry.get("kind") == "live2d":
        hit_boxes = filter_valid_boxes(meta.get("hitAreaBoxes") or [], raw_bbox)
        if hit_boxes:
            bx0, by0, bx1, by1 = union_box(hit_boxes)
            body_cx = (bx0 + bx1) * 0.5
            body_cy = (by0 + by1) * 0.5
            focus_x = hx * 0.45 + body_cx * 0.55
            focus_y = hy * 0.45 + body_cy * 0.55

    fx_pct = round(max(0.0, min(100.0, ((focus_x - rx0) / rw) * 100.0)), 1)
    fy_pct = round(max(0.0, min(100.0, ((focus_y - ry0) / rh) * 100.0)), 1)

    # If head occupies < 14% of the smaller thumb dimension (e.g. wide room CGs), hint a gentle CSS cover zoom
    min_dim = min(rw, rh)
    head_ratio = head_s / max(1.0, min_dim)
    cover_scale = 1.0
    if head_ratio < 0.14:
        cover_scale = round(min(2.4, max(1.0, 0.17 / max(0.05, head_ratio))), 2)

    return {"x": fx_pct, "y": fy_pct}, cover_scale


def make_avatar(img: Image.Image, box, out_size: int = 128) -> Image.Image:
    x0, y0, x1, y1 = box
    w, h = max(1, x1 - x0), max(1, y1 - y0)
    side = max(w, h)
    sq = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    crop = img.crop((x0, y0, x1, y1))
    sq.paste(crop, ((side - w) // 2, (side - h) // 2), crop)
    return sq.resize((out_size, out_size), Image.Resampling.LANCZOS)


def build_review_html(manifest: list, out_pub: Path, html_path: Path):
    rel_base = os.path.relpath(out_pub, html_path.parent).replace("\\", "/")
    cards = []
    for item in manifest:
        if item.get("error"):
            cards.append(
                f'<div class="card is-err"><div class="meta"><b>{html.escape(str(item.get("name") or item.get("index")))}</b>'
                f'<span>ERR: {html.escape(item["error"])}</span></div></div>'
            )
            continue
        fx = item["focus"]["x"]
        fy = item["focus"]["y"]
        scale = item["coverScale"]
        conf = item["confidence"]
        thumb_url = f'{rel_base}/thumbs/{html.escape(item["thumb"])}'
        avatar_url = f'{rel_base}/avatars/{html.escape(item["avatar"])}'
        cards.append(
            f'<div class="card" data-conf="{conf}" data-method="{html.escape(item["method"])}" data-kind="{html.escape(item["kind"])}">'
            f'  <div class="row">'
            f'    <div class="box box-raw" title="完整缩略图（无裁切）">'
            f'      <img src="{thumb_url}" loading="lazy" alt="{html.escape(item["name"])}" />'
            f'      <span class="dot" style="left:{fx}%;top:{fy}%"></span>'
            f'    </div>'
            f'    <div class="box box-cover" title="UI CSS object-fit:cover + focus({fx}%,{fy}%) scale({scale})">'
            f'      <img src="{thumb_url}" loading="lazy" alt="{html.escape(item["name"])}" '
            f'           style="object-position:{fx}% {fy}%;transform-origin:{fx}% {fy}%;transform:scale({scale})" />'
            f'    </div>'
            f'    <div class="box box-avatar" title="128x128 头像">'
            f'      <img src="{avatar_url}" loading="lazy" alt="{html.escape(item["name"])}" />'
            f'    </div>'
            f'  </div>'
            f'  <div class="meta">'
            f'    <b>[{html.escape(item["kind"].upper())} #{item["index"]}] {html.escape(item["name"])}</b>'
            f'    <span>{html.escape(item["method"])} · <em class="c-{conf}">{conf}</em> · focus {fx}%,{fy}% · scale {scale}x</span>'
            f'    <span>thumb {item["thumbWidth"]}×{item["thumbHeight"]} ({item["thumbSizeKb"]}KB) · avatar ({item["avatarSizeKb"]}KB)</span>'
            f'  </div>'
            f'</div>'
        )

    doc = f"""<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>Model Icons Review ({len(manifest)})</title>
  <style>
    body {{ margin: 0; padding: 20px; background: #121417; color: #e6e8ec; font: 12px/1.5 ui-monospace, monospace; }}
    .bar {{ position: sticky; top: 0; z-index: 10; background: #121417; padding: 10px 0 14px; border-bottom: 1px solid #2b2f38; display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }}
    button {{ background: #1d2026; color: #e6e8ec; border: 1px solid #39404d; padding: 6px 12px; cursor: pointer; font: inherit; }}
    button.active {{ background: #ffee00; color: #0a0a0a; border-color: #ffee00; }}
    .grid {{ display: grid; grid-template-columns: repeat(auto-fill, minmax(430px, 1fr)); gap: 12px; margin-top: 14px; }}
    .card {{ background: #191c22; border: 1px solid #2b2f38; padding: 10px; }}
    .card.hidden {{ display: none; }}
    .row {{ display: flex; gap: 8px; align-items: center; }}
    .box {{ position: relative; background: repeating-conic-gradient(#232730 0% 25%, #1b1e25 0% 50%) 50% / 16px 16px; border: 1px solid #353a46; overflow: hidden; }}
    .box-raw {{ width: 132px; height: 132px; display: flex; align-items: center; justify-content: center; }}
    .box-raw img {{ max-width: 100%; max-height: 100%; display: block; }}
    .dot {{ position: absolute; width: 8px; height: 8px; margin: -4px 0 0 -4px; background: #ffee00; border: 1px solid #000; pointer-events: none; }}
    .box-cover {{ width: 132px; height: 132px; }}
    .box-cover img {{ width: 100%; height: 100%; object-fit: cover; display: block; }}
    .box-avatar {{ width: 128px; height: 128px; border-color: #ffee00; }}
    .box-avatar img {{ width: 100%; height: 100%; object-fit: contain; display: block; }}
    .meta {{ margin-top: 8px; display: flex; flex-direction: column; gap: 2px; color: #a7b0be; }}
    .meta b {{ color: #f2f4f8; }}
    .c-high {{ color: #4ade80; font-style: normal; }}
    .c-medium {{ color: #38bdf8; font-style: normal; }}
    .c-low {{ color: #facc15; font-style: normal; }}
  </style>
</head>
<body>
  <div class="bar">
    <span>TOTAL: {len(manifest)}</span>
    <button class="active" data-f="all">ALL</button>
    <button data-f="low">LOW CONFIDENCE</button>
    <button data-f="medium">MEDIUM</button>
    <button data-f="high">HIGH</button>
    <button data-f="spine">SPINE</button>
    <span id="stat"></span>
  </div>
  <div class="grid">{''.join(cards)}</div>
  <script>
    const cards = [...document.querySelectorAll('.card')];
    const stat = document.getElementById('stat');
    function apply(f) {{
      let shown = 0;
      for (const c of cards) {{
        const ok = f === 'all' || c.dataset.conf === f || c.dataset.kind === f;
        c.classList.toggle('hidden', !ok);
        if (ok) shown++;
      }}
      stat.textContent = 'SHOWING ' + shown;
    }}
    document.querySelector('.bar').addEventListener('click', (e) => {{
      const b = e.target.closest('button[data-f]');
      if (!b) return;
      document.querySelectorAll('button[data-f]').forEach((x) => x.classList.toggle('active', x === b));
      apply(b.dataset.f);
    }});
    apply('all');
  </script>
</body>
</html>"""
    html_path.write_text(doc, encoding="utf-8")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--captures-dir", required=True)
    parser.add_argument("--out-public-dir", required=True)
    parser.add_argument("--out-manifest", default="")
    parser.add_argument("--overrides", default="")
    parser.add_argument("--review-html", default="")
    parser.add_argument("--max-thumb-side", type=int, default=320)
    args = parser.parse_args()

    cap_dir = Path(args.captures_dir)
    raw_dir = cap_dir / "raw"
    captures = json.loads((cap_dir / "captures.json").read_text(encoding="utf-8"))

    overrides = {}
    if args.overrides and Path(args.overrides).exists():
        overrides = json.loads(Path(args.overrides).read_text(encoding="utf-8"))

    out_pub = Path(args.out_public_dir)
    thumbs_dir = out_pub / "thumbs"
    avatars_dir = out_pub / "avatars"
    thumbs_dir.mkdir(parents=True, exist_ok=True)
    avatars_dir.mkdir(parents=True, exist_ok=True)

    manifest = []

    for entry in captures:
        if entry.get("error") or not entry.get("pngFile"):
            manifest.append({"kind": entry.get("kind"), "index": entry.get("index"), "error": entry.get("error")})
            continue

        img = Image.open(raw_dir / entry["pngFile"]).convert("RGBA")
        raw_bbox = alpha_bbox(img)

        base_key = (
            f"l2d-{entry['index']:03d}-{re.sub(r'[^a-zA-Z0-9_-]+', '_', entry['name'])}"
            if entry["kind"] == "live2d"
            else f"spine-{entry['index']:02d}-{re.sub(r'[^a-zA-Z0-9_-]+', '_', entry.get('id') or entry['name'])}"
        )

        ov = overrides.get(base_key) or {}
        if "avatarBox" in ov:
            avatar_box = tuple(int(v) for v in ov["avatarBox"])
            method, confidence = "manual-override", "high"
        else:
            avatar_box, method, confidence = estimate_head_box(entry, img, raw_bbox)

        if "focus" in ov or "coverScale" in ov:
            focus, cover_scale = compute_subject_focus(entry, raw_bbox, avatar_box)
            focus = ov.get("focus", focus)
            cover_scale = ov.get("coverScale", cover_scale)
        else:
            focus, cover_scale = compute_subject_focus(entry, raw_bbox, avatar_box)

        thumb_img = make_full_aspect_thumb(img, raw_bbox, max_side=args.max_thumb_side)
        avatar_img = make_avatar(img, avatar_box, out_size=128)

        thumb_path = thumbs_dir / f"{base_key}.webp"
        avatar_path = avatars_dir / f"{base_key}.webp"
        thumb_img.save(thumb_path, "WEBP", quality=88, method=4)
        avatar_img.save(avatar_path, "WEBP", quality=88, method=4)

        manifest.append({
            "kind": entry["kind"],
            "index": entry["index"],
            "name": entry["name"],
            "thumb": thumb_path.name,
            "thumbWidth": thumb_img.width,
            "thumbHeight": thumb_img.height,
            "avatar": avatar_path.name,
            "thumbSizeKb": round(thumb_path.stat().st_size / 1024, 2),
            "avatarSizeKb": round(avatar_path.stat().st_size / 1024, 2),
            "focus": focus,
            "coverScale": cover_scale,
            "avatarBox": list(avatar_box),
            "method": method,
            "confidence": confidence,
        })

    manifest_path = Path(args.out_manifest) if args.out_manifest else (out_pub / "manifest.json")
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    if args.out_manifest:
        compact = [
            {
                "kind": m["kind"],
                "index": m["index"],
                "thumb": m["thumb"],
                "avatar": m["avatar"],
                "focus": m["focus"],
                "coverScale": m["coverScale"],
            }
            for m in manifest
            if not m.get("error")
        ]
        manifest_path.write_text(json.dumps(compact, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    else:
        manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    if args.review_html:
        build_review_html(manifest, out_pub, Path(args.review_html))

    counts = {}
    for m in manifest:
        k = m.get("method", "error")
        counts[k] = counts.get(k, 0) + 1
    print(f"[done] processed {len(manifest)} models -> {out_pub} | methods={counts}")


if __name__ == "__main__":
    main()
