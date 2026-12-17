import argparse
import hashlib
import io
import html
import json
import math
import os
import re
import sys
import tempfile
import time
from pathlib import Path

if os.name == "nt" and hasattr(os, "add_dll_directory"):
    _py_prefix = Path(sys.executable).resolve().parent
    for _dll_dir in (_py_prefix, _py_prefix / "Library" / "bin", _py_prefix / "Library" / "mingw-w64" / "bin"):
        if _dll_dir.is_dir():
            os.add_dll_directory(str(_dll_dir))

import numpy as np
from PIL import Image

try:
    from scipy.ndimage import binary_dilation
except ImportError:
    binary_dilation = None

CANVAS_SIZE = 1024
DS_FACTOR = 4
DS_SIZE = CANVAS_SIZE // DS_FACTOR  # 256x256 analysis grid

DEFAULT_THRESHOLDS = {
    "high": 0.78,
    "medium": 0.48,
}


def clamp(val: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, float(val)))


def make_base_key(entry: dict) -> str:
    # Captures from before the Live2D ID migration only have the original name.
    slug = re.sub(r"[^a-zA-Z0-9_-]+", "_", str(entry.get("id") or entry["name"]))
    if entry.get("kind") == "live2d":
        return f"l2d-{int(entry['index']):03d}-{slug}"
    return f"spine-{int(entry['index']):02d}-{slug}"


def alpha_bbox(alpha: np.ndarray, threshold: int = 8):
    mask = alpha > threshold
    ys = np.flatnonzero(mask.any(axis=1))
    xs = np.flatnonzero(mask.any(axis=0))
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


def make_avatar(img: Image.Image, box, out_size: int = 128) -> Image.Image:
    x0, y0, x1, y1 = [int(v) for v in box]
    w, h = max(1, x1 - x0), max(1, y1 - y0)
    side = max(w, h)
    sq = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    crop = img.crop((x0, y0, x1, y1))
    sq.paste(crop, ((side - w) // 2, (side - h) // 2))
    return sq.resize((out_size, out_size), Image.Resampling.LANCZOS)


def downsample_alpha(alpha_full: np.ndarray):
    """Return 256x256 max-pooled alpha (preserves fine hair/strands) and mean alpha (density)."""
    h, w = alpha_full.shape
    if h != CANVAS_SIZE or w != CANVAS_SIZE:
        pil_a = Image.fromarray(alpha_full).resize((CANVAS_SIZE, CANVAS_SIZE), Image.Resampling.BILINEAR)
        alpha_full = np.asarray(pil_a)
    reshaped = alpha_full.reshape(DS_SIZE, DS_FACTOR, DS_SIZE, DS_FACTOR)
    alpha_max = reshaped.max(axis=(1, 3))
    alpha_mean = reshaped.mean(axis=(1, 3)).astype(np.float32) / 255.0
    return alpha_max, alpha_mean


def box_dilate_3x3(mask: np.ndarray) -> np.ndarray:
    padded = np.pad(mask, 1, mode="constant", constant_values=False)
    h, w = mask.shape
    out = np.zeros_like(mask, dtype=bool)
    for dy in range(3):
        for dx in range(3):
            out |= padded[dy : dy + h, dx : dx + w]
    return out


def box_mean_filter(arr: np.ndarray, radius: int = 3) -> np.ndarray:
    """Fast box mean filter using 2D integral image (pure NumPy)."""
    h, w = arr.shape
    pad = np.pad(arr.astype(np.float64), ((radius, radius), (radius, radius)), mode="constant", constant_values=0.0)
    cs = np.pad(pad, ((1, 0), (1, 0)), mode="constant", constant_values=0.0)
    cs = cs.cumsum(axis=0).cumsum(axis=1)
    win = float((2 * radius + 1) ** 2)
    y0, y1 = 0, h
    x0, x1 = 0, w
    k = 2 * radius + 1
    total = cs[y0 + k : y1 + k, x0 + k : x1 + k] - cs[y0:y1, x0 + k : x1 + k] - cs[y0 + k : y1 + k, x0:x1] + cs[y0:y1, x0:x1]
    return (total / win).astype(np.float32)


def wavefront_connected(mask: np.ndarray, seeds_yx: list, max_iters: int = 320) -> np.ndarray:
    """8-connected flood fill from seeds inside boolean mask using vectorized NumPy dilation."""
    h, w = mask.shape
    visited = np.zeros((h, w), dtype=bool)
    frontier = np.zeros((h, w), dtype=bool)
    for sy, sx in seeds_yx:
        iy = max(0, min(h - 1, int(sy)))
        ix = max(0, min(w - 1, int(sx)))
        if mask[iy, ix]:
            frontier[iy, ix] = True
            visited[iy, ix] = True
        else:
            # Snap to nearest active pixel within 9x9 neighborhood
            y0, y1 = max(0, iy - 4), min(h, iy + 5)
            x0, x1 = max(0, ix - 4), min(w, ix + 5)
            ys, xs = np.where(mask[y0:y1, x0:x1])
            if len(xs) > 0:
                dists = (ys + y0 - iy) ** 2 + (xs + x0 - ix) ** 2
                bi = int(np.argmin(dists))
                sy2, sx2 = int(ys[bi] + y0), int(xs[bi] + x0)
                frontier[sy2, sx2] = True
                visited[sy2, sx2] = True

    if not frontier.any() or max_iters <= 0:
        return visited

    if binary_dilation is not None:
        # Preserve the same iteration limits as the NumPy implementation.
        return binary_dilation(frontier, structure=np.ones((3, 3), bool), iterations=max_iters, mask=mask)

    for _ in range(max_iters):
        expanded = box_dilate_3x3(frontier) & mask & (~visited)
        if not expanded.any():
            break
        visited |= expanded
        frontier = expanded
    return visited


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
        if bx + bw < 0 or by + bh < 0 or bx > CANVAS_SIZE or by > CANVAS_SIZE:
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
    s = max(64, min(CANVAS_SIZE, round(size)))
    x0 = round(cx - s * 0.5)
    y0 = round(cy - s * 0.5)
    if x0 < 0:
        x0 = 0
    if y0 < 0:
        y0 = 0
    if x0 + s > CANVAS_SIZE:
        x0 = max(0, CANVAS_SIZE - s)
    if y0 + s > CANVAS_SIZE:
        y0 = max(0, CANVAS_SIZE - s)
    return int(x0), int(y0), int(min(CANVAS_SIZE, x0 + s)), int(min(CANVAS_SIZE, y0 + s))


def normalize_spine_tilt(rot_vals: list) -> float:
    """Convert Spine head bone rotation degrees into upright deviation [-35, +35]."""
    deltas = []
    for deg in rot_vals:
        if deg is None:
            continue
        # Upright Spine bones typically orient +90 (pointing up) or 0 (horizontal)
        d90 = ((float(deg) - 90.0 + 180.0) % 360.0) - 180.0
        d0 = ((float(deg) + 180.0) % 360.0) - 180.0
        cand = d90 if abs(d90) <= abs(d0) else d0
        if abs(cand) <= 35.0:
            deltas.append(cand)
    if not deltas:
        return 0.0
    return clamp(sum(deltas) / len(deltas), -35.0, 35.0)


def eye_candidates(eyes):
    """Reject secondary characters and robustly trim outliers before separating eyes."""
    eyes = [b for b in eyes if not re.search(r"bird|manjuu|pet|mascot|reflection", b.get("id", ""), re.I)]
    if len(eyes) < 4:
        return eyes
    centers = np.array([(b["x"] + b["w"] / 2, b["y"] + b["h"] / 2) for b in eyes])
    deviation = np.abs(centers - np.median(centers, axis=0))
    limits = np.maximum([36, 24], 4 * np.median(deviation, axis=0))
    kept = [b for b, ok in zip(eyes, (deviation <= limits).all(axis=1)) if ok]
    return kept if len(kept) >= 2 else eyes


def analyze_head_landmarks(entry: dict, char_bbox, alpha_full: np.ndarray) -> dict:
    """Step 1 of avatar cropping: estimate head anchor, eye pair, yaw facing bias & roll tilt."""
    cx0, cy0, cx1, cy1 = char_bbox
    cw = max(1.0, float(cx1 - cx0))
    ch = max(1.0, float(cy1 - cy0))
    meta = entry.get("meta") or {}
    kind = entry.get("kind")

    yaw_bias = 0.0
    tilt_deg = 0.0
    eye_mid = None
    iod = 0.0
    has_eye_pair = False
    face_box = None

    if kind == "live2d":
        params = meta.get("headParams") or {}
        ax = params.get("ParamAngleX") if params.get("ParamAngleX") is not None else params.get("PARAM_ANGLE_X")
        az = params.get("ParamAngleZ") if params.get("ParamAngleZ") is not None else params.get("PARAM_ANGLE_Z")
        if ax is not None:
            yaw_bias = clamp(float(ax) / 30.0, -1.0, 1.0)
        if az is not None:
            tilt_deg = clamp(-float(az), -35.0, 35.0)

        eyes = eye_candidates(filter_valid_boxes(meta.get("eyeDrawableBoxes") or [], char_bbox))
        brows = filter_valid_boxes(meta.get("browDrawableBoxes") or [], char_bbox)
        mouths = filter_valid_boxes(meta.get("mouthDrawableBoxes") or [], char_bbox)
        faces = filter_valid_boxes(meta.get("faceDrawableBoxes") or [], char_bbox)
        hit_boxes = filter_valid_boxes(meta.get("hitAreaBoxes") or [], char_bbox)
        head_hits = [b for b in hit_boxes if re.search(r"head|face|hair", str(b.get("name", "")), re.I)]
        body_hits = [b for b in hit_boxes if re.search(r"body|torso|chest", str(b.get("name", "")), re.I)]

        # Reject misplaced eye drawables (e.g. pet/familiar/reflection eyes far from verified Head hitArea)
        if eyes and head_hits:
            hx0, hy0, hx1, hy1 = union_box(head_hits)
            hcx, hcy = (hx0 + hx1) * 0.5, (hy0 + hy1) * 0.5
            tol = max(72.0, max(hx1 - hx0, hy1 - hy0) * 1.45)
            eyes = [
                b
                for b in eyes
                if abs((b["x"] + b["w"] * 0.5) - hcx) <= tol and abs((b["y"] + b["h"] * 0.5) - hcy) <= tol
            ]
        elif eyes and body_hits:
            bx0, by0, bx1, by1 = union_box(body_hits)
            by_limit = by0 + (by1 - by0) * 0.65
            upper_body_eyes = [b for b in eyes if (b["y"] + b["h"] * 0.5) <= by_limit]
            if upper_body_eyes:
                eyes = upper_body_eyes
            elif (sum(b["y"] + b["h"] * 0.5 for b in eyes) / len(eyes)) > by_limit:
                eyes = []

        if eyes:
            eyes_upper = [b for b in eyes if (b["y"] + b["h"] * 0.5) <= cy0 + ch * 0.72]
            if eyes_upper:
                eyes = eyes_upper
            ys = sorted(b["y"] + b["h"] * 0.5 for b in eyes)
            med_y = ys[len(ys) // 2]
            core_eyes = [b for b in eyes if abs((b["y"] + b["h"] * 0.5) - med_y) <= max(40.0, ch * 0.14)]
            core_eyes = core_eyes or eyes
            ex0, ey0, ex1, ey1 = union_box(core_eyes)
            ew = max(10.0, ex1 - ex0)
            eh = max(8.0, ey1 - ey0)
            ex = (ex0 + ex1) * 0.5
            ey = (ey0 + ey1) * 0.5
            eye_mid = (ex, ey)

            # Separate left/right eye clusters for inter-ocular distance and head tilt
            xs_centers = [(b["x"] + b["w"] * 0.5, b["y"] + b["h"] * 0.5) for b in core_eyes]
            min_x = min(p[0] for p in xs_centers)
            max_x = max(p[0] for p in xs_centers)
            if max_x - min_x >= 12.0:
                # Split at the gap between clusters, ignoring counts of overlapping layers.
                ordered = sorted(p[0] for p in xs_centers)
                gap = int(np.argmax(np.diff(ordered)))
                mid_split = (ordered[gap] + ordered[gap + 1]) * 0.5
                left_pts = [p for p in xs_centers if p[0] <= mid_split]
                right_pts = [p for p in xs_centers if p[0] > mid_split]
                if left_pts and right_pts:
                    lx = sum(p[0] for p in left_pts) / len(left_pts)
                    ly = sum(p[1] for p in left_pts) / len(left_pts)
                    rx = sum(p[0] for p in right_pts) / len(right_pts)
                    ry = sum(p[1] for p in right_pts) / len(right_pts)
                    iod = math.hypot(rx - lx, ry - ly)
                    if iod >= 12.0:
                        has_eye_pair = True
                        tilt_deg = clamp(math.degrees(math.atan2(ry - ly, rx - lx)), -35.0, 35.0)
                        eye_mid = ((lx + rx) * 0.5, (ly + ry) * 0.5)

            if faces:
                near_faces = [b for b in faces if abs((b["y"] + b["h"] * 0.5) - eye_mid[1]) <= max(90.0, ch * 0.25)]
                if near_faces:
                    face_box = union_box(near_faces)
                    if abs(yaw_bias) < 0.05:
                        fcx = (face_box[0] + face_box[2]) * 0.5
                        fw = max(20.0, face_box[2] - face_box[0])
                        yaw_bias = clamp((eye_mid[0] - fcx) / (fw * 0.35), -0.85, 0.85)
            elif mouths and abs(yaw_bias) < 0.05:
                near_mouths = [b for b in mouths if abs((b["y"] + b["h"] * 0.5) - eye_mid[1]) <= max(90.0, ch * 0.2)]
                if near_mouths:
                    mx = sum(b["x"] + b["w"] * 0.5 for b in near_mouths) / len(near_mouths)
                    yaw_bias = clamp((mx - eye_mid[0]) / max(18.0, ew * 0.35), -0.75, 0.75)

            nom_r = max(iod * 1.12 if has_eye_pair else ew * 0.88, eh * 1.45, min(cw, ch) * 0.095, 38.0)
            nom_r = min(nom_r, max(cw, ch) * 0.36, 230.0)
            agreement = 0.5
            if head_hits:
                span = max(32, hx1 - hx0, hy1 - hy0)
                agreement = clamp(1 - math.hypot(eye_mid[0] - hcx, eye_mid[1] - hcy) / span, 0, 1)
                if has_eye_pair and not 0.12 <= iod / span <= 0.85:
                    agreement = 0
            return {
                "agreement": agreement,
                "anchor": eye_mid,
                "eye_mid": eye_mid,
                "iod": iod,
                "has_eye_pair": has_eye_pair,
                "face_box": face_box,
                "yaw_bias": yaw_bias,
                "tilt_deg": tilt_deg,
                "nom_face_r": nom_r,
                "source": "l2d-eyes",
                "landmark_score": 0.42 if has_eye_pair else 0.34,
                "brows_count": len(brows),
            }

        if head_hits:
            hx0, hy0, hx1, hy1 = union_box(head_hits)
            hw, hh = max(16.0, hx1 - hx0), max(16.0, hy1 - hy0)
            nom_r = max(42.0, min(max(hw, hh) * 0.58, max(cw, ch) * 0.36))
            anchor = ((hx0 + hx1) * 0.5, (hy0 + hy1) * 0.5)
            agreement = 0.5
            if body_hits:
                bx0, by0, bx1, by1 = union_box(body_hits)
                # Broad, overlapping body hit areas provide little independent evidence.
                dx = abs((bx0 + bx1) * 0.5 - anchor[0]) / max(hw, bx1 - bx0)
                dy = (by0 - anchor[1]) / hh
                agreement = clamp(1 - dx - 0.45 * abs(dy - 0.65), 0, 1)
            return {
                "agreement": agreement,
                "anchor": anchor,
                "eye_mid": None,
                "iod": 0.0,
                "has_eye_pair": False,
                "face_box": (hx0, hy0, hx1, hy1),
                "yaw_bias": yaw_bias,
                "tilt_deg": tilt_deg,
                "nom_face_r": nom_r,
                "source": "l2d-hitarea",
                "landmark_score": 0.28,
            }

        if faces:
            fx0, fy0, fx1, fy1 = union_box(faces)
            fw, fh = max(16.0, fx1 - fx0), max(16.0, fy1 - fy0)
            nom_r = max(42.0, min(max(fw, fh) * 0.62, max(cw, ch) * 0.36))
            anchor = ((fx0 + fx1) * 0.5, (fy0 + fy1) * 0.5)
            return {
                "anchor": anchor,
                "eye_mid": None,
                "iod": 0.0,
                "has_eye_pair": False,
                "face_box": (fx0, fy0, fx1, fy1),
                "yaw_bias": yaw_bias,
                "tilt_deg": tilt_deg,
                "nom_face_r": nom_r,
                "source": "l2d-face",
                "landmark_score": 0.30,
            }

    elif kind == "spine":
        bones = meta.get("headBones") or []
        in_bones = [b for b in bones if cx0 - 40 <= b["x"] <= cx1 + 40 and cy0 - 40 <= b["y"] <= cy1 + 40]
        eye_bones = [b for b in in_bones if re.search(r"eye|brow", b["name"], re.I)]
        face_bones = [b for b in in_bones if re.search(r"face|mouth|chin|nose", b["name"], re.I)]
        head_bones = [b for b in in_bones if re.search(r"head", b["name"], re.I)]
        neck_bones = [b for b in in_bones if re.search(r"neck", b["name"], re.I)]

        head_rot = normalize_spine_tilt([b.get("rotationDeg") for b in (head_bones or face_bones)])

        if eye_bones:
            ex = sum(b["x"] for b in eye_bones) / len(eye_bones)
            ey = sum(b["y"] for b in eye_bones) / len(eye_bones)
            eye_xs = [b["x"] for b in eye_bones]
            eye_span = max(eye_xs) - min(eye_xs) if len(eye_xs) >= 2 else 0.0
            if eye_span >= 12.0:
                has_eye_pair = True
                mid_x = (max(eye_xs) + min(eye_xs)) * 0.5
                lpts = [b for b in eye_bones if b["x"] <= mid_x]
                rpts = [b for b in eye_bones if b["x"] > mid_x]
                if lpts and rpts:
                    lx = sum(b["x"] for b in lpts) / len(lpts)
                    ly = sum(b["y"] for b in lpts) / len(lpts)
                    rx = sum(b["x"] for b in rpts) / len(rpts)
                    ry = sum(b["y"] for b in rpts) / len(rpts)
                    iod = math.hypot(rx - lx, ry - ly)
                    tilt_deg = clamp(math.degrees(math.atan2(ry - ly, rx - lx)), -35.0, 35.0)
                    ex, ey = (lx + rx) * 0.5, (ly + ry) * 0.5
            else:
                tilt_deg = head_rot

            if face_bones or head_bones:
                ref_bones = face_bones or head_bones
                hx_ref = sum(b["x"] for b in ref_bones) / len(ref_bones)
                yaw_bias = clamp((ex - hx_ref) / max(18.0, min(cw, ch) * 0.08), -0.85, 0.85)

            nom_r = max(iod * 2.25 if has_eye_pair else min(cw, ch) * 0.115, 52.0)
            nom_r = min(nom_r, max(cw, ch) * 0.34, 210.0)
            return {
                "anchor": (ex, ey),
                "eye_mid": (ex, ey),
                "iod": iod,
                "has_eye_pair": has_eye_pair,
                "face_box": None,
                "yaw_bias": yaw_bias,
                "tilt_deg": tilt_deg,
                "nom_face_r": nom_r,
                "source": "spine-eye-bone",
                "landmark_score": 0.40 if has_eye_pair else 0.33,
            }

        nom_r = clamp(min(cw, ch) * 0.11, 52.0, min(200.0, max(cw, ch) * 0.34))
        if face_bones:
            fx = sum(b["x"] for b in face_bones) / len(face_bones)
            fy = sum(b["y"] for b in face_bones) / len(face_bones)
            return {
                "anchor": (fx, fy),
                "eye_mid": None,
                "iod": 0.0,
                "has_eye_pair": False,
                "face_box": None,
                "yaw_bias": yaw_bias,
                "tilt_deg": head_rot,
                "nom_face_r": nom_r,
                "source": "spine-face-bone",
                "landmark_score": 0.30,
            }
        if head_bones:
            hx = sum(b["x"] for b in head_bones) / len(head_bones)
            hy = sum(b["y"] for b in head_bones) / len(head_bones)
            # Spine "head" bone origin sits near skull base/neck joint; shift up slightly toward crown center
            return {
                "anchor": (hx, max(cy0 + nom_r * 0.6, hy - nom_r * 0.42)),
                "eye_mid": None,
                "iod": 0.0,
                "has_eye_pair": False,
                "face_box": None,
                "yaw_bias": yaw_bias,
                "tilt_deg": head_rot,
                "nom_face_r": nom_r,
                "source": "spine-head-bone",
                "landmark_score": 0.24,
            }
        if neck_bones:
            nx = sum(b["x"] for b in neck_bones) / len(neck_bones)
            ny = sum(b["y"] for b in neck_bones) / len(neck_bones)
            return {
                "anchor": (nx, max(cy0 + nom_r * 0.7, ny - nom_r * 0.92)),
                "eye_mid": None,
                "iod": 0.0,
                "has_eye_pair": False,
                "face_box": None,
                "yaw_bias": yaw_bias,
                "tilt_deg": head_rot,
                "nom_face_r": nom_r,
                "source": "spine-neck-bone",
                "landmark_score": 0.16,
            }

    # Heuristic fallback: scan compact upper silhouette core along empirical head vertical band [16%..44%]
    nom_r = clamp(min(cw, ch) * 0.072, 46.0, min(140.0, max(cw, ch) * 0.22))
    band_y0 = int(clamp(round(cy0 + ch * 0.16), 0, CANVAS_SIZE - 2))
    band_y1 = int(clamp(round(cy0 + ch * 0.44), band_y0 + 2, CANVAS_SIZE))
    band = (alpha_full[band_y0:band_y1, int(cx0) : int(cx1)] > 24).astype(np.float32)
    upper_cx = (cx0 + cx1) * 0.5
    if band.sum() > 20:
        bx_coords = np.arange(int(cx0), int(cx1), dtype=np.float32)[None, :]
        upper_cx = float((band * bx_coords).sum() / band.sum())
    col_sum = band.sum(axis=0)
    if col_sum.max() > 0:
        win = max(9, int(nom_r * 1.4))
        kernel = np.ones(win, dtype=np.float32) / win
        smoothed = np.convolve(col_sum, kernel, mode="same")
        xs_cand = np.arange(int(cx0), int(cx1), dtype=np.float32)
        center_prior = 0.65 + 0.35 * np.exp(-0.5 * ((xs_cand - upper_cx) / max(64.0, cw * 0.22)) ** 2)
        peak_x = cx0 + float(np.argmax(smoothed * center_prior))
        # Find vertical center of densest head slice near peak_x
        px_l = max(0, int(round(peak_x - cx0 - nom_r * 0.65)))
        px_r = min(band.shape[1], int(round(peak_x - cx0 + nom_r * 0.65)))
        row_profile = band[:, px_l:px_r].mean(axis=1)
        head_slice = np.where(row_profile >= max(0.18, float(row_profile.max()) * 0.52))[0]
        anchor_y = float(band_y0 + head_slice.mean()) if len(head_slice) > 0 else cy0 + ch * 0.33
    else:
        peak_x = upper_cx
        anchor_y = cy0 + ch * 0.33
    anchor_y = clamp(anchor_y, cy0 + nom_r * 0.6, cy0 + ch * 0.46)
    return {
        "anchor": (peak_x, anchor_y),
        "eye_mid": None,
        "iod": 0.0,
        "has_eye_pair": False,
        "face_box": None,
        "yaw_bias": 0.0,
        "tilt_deg": 0.0,
        "nom_face_r": nom_r,
        "source": "heuristic-upper",
        "landmark_score": 0.10,
    }


def trace_head_alpha_contour(alpha_max_ds: np.ndarray, pose: dict, char_bbox) -> dict:
    """
    Step 2 & 3 of avatar cropping:
    Explore tight Alpha pixels around head anchor with neck-choke & width-jump guards
    so tight portrait framing captures face + close hair without ballooning onto large hats/wings/capes.
    """
    hx, hy = pose["anchor"]
    r = float(pose["nom_face_r"])
    cx0, cy0, cx1, cy1 = char_bbox

    # Convert to DS_SIZE=256 coordinates
    ds_hx = hx / DS_FACTOR
    ds_hy = hy / DS_FACTOR
    ds_r = max(8.0, r / DS_FACTOR)

    # Focused portrait ROI tightly bound to nominal face scale (curbs runaway cape/twin-tail bloat)
    roi_x0 = max(0, int(math.floor(max(cx0 / DS_FACTOR - 1, ds_hx - ds_r * 1.65))))
    roi_x1 = min(DS_SIZE, int(math.ceil(min(cx1 / DS_FACTOR + 1, ds_hx + ds_r * 1.65))))
    roi_y0 = max(0, int(math.floor(max(cy0 / DS_FACTOR - 1, ds_hy - ds_r * 1.75))))
    roi_y1 = min(DS_SIZE, int(math.ceil(min(cy1 / DS_FACTOR + 1, ds_hy + ds_r * 1.35))))

    if roi_x1 <= roi_x0 + 2 or roi_y1 <= roi_y0 + 2:
        return {
            "box": clamp_square_box(hx, hy, r * 2.48),
            "cohesion": 0.0,
            "contour_yaw": pose["yaw_bias"],
            "valid": False,
        }

    roi_alpha = alpha_max_ds[roi_y0:roi_y1, roi_x0:roi_x1]
    roi_mask = roi_alpha > 18

    # Neck-choke guard below chin level: prevent shoulders/armor from flooding sideways into head contour
    chin_search_start = max(0, int(round((ds_hy + ds_r * 0.50) - roi_y0)))
    head_band_y0 = max(0, int(round((ds_hy - ds_r * 0.4) - roi_y0)))
    head_band_y1 = min(roi_mask.shape[0], chin_search_start + 1)
    core_row_widths = roi_mask[head_band_y0:head_band_y1].sum(axis=1)
    ref_head_w = float(np.median(core_row_widths[core_row_widths > 0])) if (core_row_widths > 0).any() else ds_r * 2.0

    neck_min_w = ref_head_w
    cutoff_row = roi_mask.shape[0]
    for ry in range(chin_search_start, roi_mask.shape[0]):
        row_xs = np.where(roi_mask[ry])[0]
        if len(row_xs) == 0:
            cutoff_row = ry
            break
        rw = float(len(row_xs))
        if rw < neck_min_w:
            neck_min_w = rw
        if ry > chin_search_start + 1 and (rw > max(neck_min_w * 1.70, ref_head_w * 1.45) or rw > ds_r * 3.1):
            cutoff_row = ry
            break
    if cutoff_row < roi_mask.shape[0]:
        roi_mask[cutoff_row:, :] = False

    seed_y = int(round(ds_hy - roi_y0))
    seed_x = int(round(ds_hx - roi_x0))
    head_comp = wavefront_connected(roi_mask, [(seed_y, seed_x)], max_iters=110)
    if not head_comp.any():
        return {
            "box": (
                int(max(0, round(hx - r * 1.24))),
                int(max(0, round(hy - r * 1.20))),
                int(min(CANVAS_SIZE, round(hx + r * 1.24))),
                int(min(CANVAS_SIZE, round(hy + r * 1.28))),
            ),
            "cohesion": 0.2,
            "contour_yaw": pose["yaw_bias"],
            "valid": False,
        }

    ys, xs = np.where(head_comp)
    # Trim sparse flowing hair/ribbon filaments so core face & hairline determine portrait box
    col_counts = head_comp.sum(axis=0)
    max_col = max(1, int(col_counts.max()))
    core_cols = np.where(col_counts >= max(2, max_col * 0.24))[0]
    row_counts = head_comp.sum(axis=1)
    max_row = max(1, int(row_counts.max()))
    core_rows = np.where(row_counts >= max(2, max_row * 0.20))[0]

    bx0 = int(core_cols.min() if len(core_cols) > 0 else xs.min()) + roi_x0
    bx1 = int((core_cols.max() if len(core_cols) > 0 else xs.max()) + 1) + roi_x0
    by0 = int(core_rows.min() if len(core_rows) > 0 else ys.min()) + roi_y0
    by1 = int((core_rows.max() if len(core_rows) > 0 else ys.max()) + 1) + roi_y0

    fx0, fy0 = float(bx0 * DS_FACTOR), float(by0 * DS_FACTOR)
    fx1, fy1 = float(bx1 * DS_FACTOR), float(by1 * DS_FACTOR)

    tight_alpha = (roi_mask.sum() or 1)
    cohesion = clamp(float(head_comp.sum()) / float(tight_alpha), 0.0, 1.0)

    left_span = max(1.0, hx - fx0)
    right_span = max(1.0, fx1 - hx)
    contour_yaw = clamp((left_span - right_span) / max(24.0, (fx1 - fx0) * 0.65), -0.9, 0.9)

    return {
        "box": (fx0, fy0, fx1, fy1),
        "cohesion": cohesion,
        "contour_yaw": contour_yaw,
        "valid": True,
    }


def compose_adaptive_avatar_box(pose: dict, contour: dict, char_bbox) -> tuple:
    """
    Step 4 & 5 of avatar cropping:
    Compose a tight portrait-grade square crop empirically calibrated around face/hairline
    while anchoring eyes/face height cleanly and applying yaw/tilt framing balance.
    """
    cx0, cy0, cx1, cy1 = char_bbox
    cw = max(1.0, float(cx1 - cx0))
    ch = max(1.0, float(cy1 - cy0))
    hx, hy = pose["anchor"]
    nom_r = float(pose["nom_face_r"])
    fx0, fy0, fx1, fy1 = contour["box"]

    # Bound contour contribution tightly around nominal face radius (calibrated ~2.5x ratio)
    contour_w = clamp(fx1 - fx0, nom_r * 1.9, nom_r * 2.75)
    contour_h = clamp(fy1 - fy0, nom_r * 1.9, nom_r * 2.85)
    tilt_rad = math.radians(abs(pose["tilt_deg"]))
    tilt_scale = 1.0 + 0.08 * math.sin(tilt_rad)

    base_side = nom_r * 2.48
    contour_side = max(contour_w * 1.02, contour_h * 1.00)
    raw_side = (base_side * 0.68 + contour_side * 0.32) * tilt_scale

    min_side = max(96.0, nom_r * 2.0)
    max_reasonable = min(CANVAS_SIZE * 0.65, max(cw, ch) * 0.55, max(nom_r * 3.05, 290.0))
    side = clamp(raw_side, min_side, max(min_side, max_reasonable))
    near_crown = hy - cy0 < side * 0.5
    if pose["source"] == "l2d-hitarea" and not near_crown:
        # Oversized interaction boxes include hair/shoulders. Taper only the excess.
        side = max(96, side - 0.55 * max(0, side - ch * 0.21))
    elif pose["source"] == "l2d-eyes" and pose.get("has_eye_pair"):
        side = min(max(min_side, max_reasonable), side * 1.08)

    yaw = pose["yaw_bias"] if abs(pose["yaw_bias"]) >= 0.08 else contour["contour_yaw"] * 0.55

    # Anchor eye/head reference around upper ~43% of avatar square, mildly guided by tight hairline top
    anchor_based_top = hy - side * 0.43
    crown_based_top = fy0 - side * 0.06
    y0_ideal = anchor_based_top * 0.78 + crown_based_top * 0.22
    y0_ideal = clamp(y0_ideal, hy - side * 0.70, hy - side * 0.22)
    crop_cy = y0_ideal + side * 0.50
    if pose["source"] == "l2d-hitarea" and not near_crown:
        # A head interaction region often includes hair above the actual eye line.
        lower_extent = clamp((fy1 - hy) / side, 0.0, 0.5)
        crop_cy += side * lower_extent * 0.21 * contour["cohesion"]
    elif pose["source"] == "l2d-eyes" and side < ch * 0.35 and hy < cy0 + ch * 0.75:
        crop_cy += side * 0.05

    contour_cx = (fx0 + fx1) * 0.5
    base_cx = hx * 0.78 + contour_cx * 0.22
    crop_cx = base_cx + yaw * side * 0.04
    crop_cx = clamp(crop_cx, hx - side * 0.24, hx + side * 0.24)

    if abs(pose["tilt_deg"]) > 5.0:
        crop_cy -= math.sin(tilt_rad) * side * 0.025

    box = clamp_square_box(crop_cx, crop_cy, side)
    return box, {
        "effectiveYaw": round(yaw, 3),
        "tiltDeg": round(pose["tilt_deg"], 2),
        "contourBox": [round(fx0, 1), round(fy0, 1), round(fx1, 1), round(fy1, 1)],
        "contourCohesion": round(contour["cohesion"], 3),
    }


def compute_subject_focus(entry: dict, raw_bbox, avatar_box, pose: dict, alpha_full: np.ndarray, alpha_mean_ds: np.ndarray):
    """
    Upgraded full-illustration focus & poster zoom:
    Combines connected Alpha-weighted upper-torso centroid with empirically calibrated bust-up framing
    relative to calibrated head position and constant perceptual head-scale coverScale.
    """
    if raw_bbox is None:
        return {"x": 50.0, "y": 25.0}, 1.0, {"subjectRatio": 0.0, "accessoryRatio": 0.0, "mode": "empty"}

    rx0, ry0, rx1, ry1 = raw_bbox
    rw = max(1.0, float(rx1 - rx0))
    rh = max(1.0, float(ry1 - ry0))
    ax0, ay0, ax1, ay1 = avatar_box
    acx = (ax0 + ax1) * 0.5
    acy = (ay0 + ay1) * 0.5
    hx, hy = pose["anchor"]
    head_s = max(64.0, float(max(ax1 - ax0, ay1 - ay0)))

    total_alpha = alpha_mean_ds > 0.06
    total_mass = float(alpha_mean_ds[total_alpha].sum())
    if total_mass <= 1e-3:
        return {"x": 50.0, "y": 25.0}, 1.0, {"subjectRatio": 0.0, "accessoryRatio": 0.0, "mode": "empty"}

    # Core structural thickness filter drops faint aura & narrow detached weapon blades
    dense = alpha_mean_ds >= 0.22
    local_fill = box_mean_filter(dense.astype(np.float32), radius=3)
    core_mask = dense & (local_fill >= 0.28)

    seeds_yx = [(hy / DS_FACTOR, hx / DS_FACTOR)]
    meta = entry.get("meta") or {}
    if entry.get("kind") == "live2d":
        hit_boxes = filter_valid_boxes(meta.get("hitAreaBoxes") or [], raw_bbox)
        for hb in hit_boxes:
            if re.search(r"body|torso|chest|head", str(hb.get("name", "")), re.I):
                seeds_yx.append(((hb["y"] + hb["h"] * 0.5) / DS_FACTOR, (hb["x"] + hb["w"] * 0.5) / DS_FACTOR))
    elif entry.get("kind") == "spine":
        for tb in meta.get("torsoBones") or []:
            tx, ty = float(tb["x"]), float(tb["y"])
            if rx0 <= tx <= rx1 and ry0 <= ty <= ry1:
                seeds_yx.append((ty / DS_FACTOR, tx / DS_FACTOR))

    probe_x = int(clamp(round(hx / DS_FACTOR), 0, DS_SIZE - 1))
    probe_y0 = int(clamp(round(hy / DS_FACTOR), 0, DS_SIZE - 1))
    probe_y1 = int(clamp(round((hy + head_s * 1.45) / DS_FACTOR), probe_y0 + 1, DS_SIZE))
    for py in range(probe_y0, probe_y1):
        if core_mask[py, probe_x]:
            seeds_yx.append((py, probe_x))

    subject_mask = wavefront_connected(core_mask, seeds_yx, max_iters=280)
    subject_mass = float(alpha_mean_ds[subject_mask].sum())

    mode = "alpha-core-connected"
    if subject_mass < total_mass * 0.16:
        subject_mask = wavefront_connected(alpha_mean_ds >= 0.12, seeds_yx, max_iters=280)
        subject_mass = float(alpha_mean_ds[subject_mask].sum())
        mode = "alpha-dense-connected"

    if not subject_mask.any():
        subject_mask = total_alpha
        subject_mass = total_mass
        mode = "alpha-fallback"

    accessory_mass = max(0.0, total_mass - subject_mass)
    subject_ratio = clamp(subject_mass / total_mass, 0.0, 1.0)
    accessory_ratio = clamp(accessory_mass / total_mass, 0.0, 1.0)

    sy, sx = np.where(subject_mask)
    px_x = (sx.astype(np.float32) + 0.5) * DS_FACTOR
    px_y = (sy.astype(np.float32) + 0.5) * DS_FACTOR
    alpha_w = alpha_mean_ds[sy, sx]

    subj_x0, subj_x1 = float(px_x.min()), float(px_x.max())
    subj_y0, subj_y1 = float(px_y.min()), float(px_y.max())
    subj_w = max(32.0, subj_x1 - subj_x0)
    subj_h = max(64.0, subj_y1 - subj_y0)

    # Upper-body bust-up target empirically sits ~18% of character height below head center
    bust_target_y = clamp(acy + rh * 0.18, ry0 + rh * 0.10, ry0 + rh * 0.88)
    dy_norm = (px_y - bust_target_y) / max(64.0, rh * 0.24)
    portrait_prior = 0.20 + 0.80 * np.exp(-0.5 * (dy_norm ** 2))
    dx_norm = (px_x - acx) / max(64.0, rw * 0.28)
    horiz_prior = 0.30 + 0.70 * np.exp(-0.5 * (dx_norm ** 2))

    weights = alpha_w * portrait_prior * horiz_prior
    w_sum = float(weights.sum()) or 1.0
    core_fx = float((px_x * weights).sum() / w_sum)
    core_fy = float((px_y * weights).sum() / w_sum)

    # Blend connected core centroid tightly with bust-up head axis
    focus_x = acx * 0.68 + core_fx * 0.32
    focus_y = bust_target_y * 0.74 + core_fy * 0.26

    # Perceptual constant-head-scale zoom for 132x164 portrait poster cards (~28.5% of character height)
    # Keep zoom independent of the editor's choice of avatar padding.
    head_rh_ratio = clamp(2.48 * pose["nom_face_r"] / rh, 0.08, 0.50)
    base_zoom = 0.285 / head_rh_ratio
    if pose["source"] == "l2d-hitarea" and head_rh_ratio < 0.35:
        base_zoom = 0.75 * base_zoom + 0.25 * 1.5
    core_area_ratio = (subj_w * subj_h) / max(1.0, rw * rh)
    if core_area_ratio < 0.30 and accessory_ratio > 0.35:
        base_zoom = max(base_zoom, 1.45 + accessory_ratio * 0.75)
    # Snap nicely to 0.05 increments in [1.00 .. 2.35]
    cover_scale = round(round(clamp(base_zoom, 1.0, 2.35) * 20.0) / 20.0, 2)

    # Guard focus (fx, fy) against CSS object-fit: cover + transform: scale() clipping head out of 132x164 card:
    # Exact mapping: screen_u = u_frac * span_norm * scale - focus_frac * (span_norm * scale - 1.0)
    card_aspect = 132.0 / 164.0
    ch_norm = max(1.0, (rh / rw) * card_aspect)
    cw_norm = max(1.0, (rw / rh) / card_aspect)
    fy_frac = clamp((focus_y - ry0) / rh, 0.0, 1.0)
    fx_frac = clamp((focus_x - rx0) / rw, 0.0, 1.0)

    # Vertical safety: keep head crown (ay0) & face anchor inside top margin [3% .. 88%]
    eff_h = cover_scale * ch_norm
    if eff_h > 1.01:
        u_crown = clamp((ay0 - ry0) / rh, 0.0, 0.85)
        u_chin = clamp((ay1 - ry0) / rh, u_crown + 0.05, 1.0)
        max_fy = clamp((eff_h * u_crown - 0.03) / (eff_h - 1.0), 0.0, 1.0)
        min_fy = clamp((eff_h * u_chin - 0.90) / (eff_h - 1.0), 0.0, 1.0)
        if min_fy <= max_fy:
            fy_frac = clamp(fy_frac, min_fy, max_fy)
        else:
            fy_frac = max_fy

    # Horizontal safety: keep avatar box left/right edges inside [3% .. 97%] for edge scenes like buleisite_3
    eff_w = cover_scale * cw_norm
    if eff_w > 1.01:
        u_left = clamp((ax0 - rx0) / rw, 0.0, 0.95)
        u_right = clamp((ax1 - rx0) / rw, u_left + 0.04, 1.0)
        max_fx = clamp((eff_w * u_left - 0.03) / (eff_w - 1.0), 0.0, 1.0)
        min_fx = clamp((eff_w * u_right - 0.97) / (eff_w - 1.0), 0.0, 1.0)
        if min_fx <= max_fx:
            fx_frac = clamp(fx_frac, min_fx, max_fx)
        else:
            fx_frac = clamp((min_fx + max_fx) * 0.5, 0.0, 1.0)

    fx_pct = round(fx_frac * 100.0, 1)
    fy_pct = round(fy_frac * 100.0, 1)

    focus_meta = {
        "subjectRatio": round(subject_ratio, 3),
        "accessoryRatio": round(accessory_ratio, 3),
        "coreBBox": [round(subj_x0, 1), round(subj_y0, 1), round(subj_x1, 1), round(subj_y1, 1)],
        "mode": mode,
    }
    return {"x": fx_pct, "y": fy_pct}, cover_scale, focus_meta


def compute_confidence_score(
    pose: dict,
    contour: dict,
    avatar_box: tuple,
    alpha_full: np.ndarray,
    char_bbox,
    focus_meta: dict,
) -> float:
    """Compute numeric quality confidence score [0.0..1.0] for threshold routing."""
    if char_bbox is None:
        return 0.0

    ax0, ay0, ax1, ay1 = avatar_box
    side = max(1, ax1 - ax0)
    crop_alpha = alpha_full[ay0:ay1, ax0:ax1]
    if crop_alpha.size == 0:
        return 0.0

    source = pose.get("source", "heuristic-upper")
    has_eye_pair = bool(pose.get("has_eye_pair"))

    # 1. Landmark quality and agreement with independent regions (max 0.42).
    score_landmark = float(pose.get("landmark_score", 0.10))
    agreement = pose.get("agreement")
    if agreement is not None:
        score_landmark = 0.20 + 0.18 * agreement + 0.04 * has_eye_pair
    source_cap = 1.0
    if source in ("heuristic-upper", "empty"):
        source_cap = 0.44
    elif source == "spine-neck-bone":
        source_cap = 0.46
    elif source == "spine-head-bone" or (agreement is not None and agreement < 0.45):
        source_cap = 0.72
    elif not has_eye_pair and source != "l2d-hitarea":
        source_cap = 0.82

    # 2. Alpha contour & fill balance inside crop box (max 0.28)
    fill_ratio = float((crop_alpha > 20).mean())
    fill_score = 0.20 * clamp(1 - abs(fill_ratio - 0.78) / 0.78, 0, 1)
    cohesion_score = 0.08 * float(contour.get("cohesion", 0.0))
    score_contour = fill_score + cohesion_score

    # 3. Framing & boundary clipping sanity (max 0.20)
    hx, hy = pose["anchor"]
    rel_x = (hx - ax0) / side
    rel_y = (hy - ay0) / side
    anchor_in_safe = (0.16 <= rel_x <= 0.84) and (0.18 <= rel_y <= 0.74)
    score_framing = 0.20 - 0.35 * math.hypot(rel_x - 0.5, rel_y - 0.43) if anchor_in_safe else 0.08
    if not contour["valid"] or not anchor_in_safe:
        source_cap = min(source_cap, 0.46)
    if source == "l2d-hitarea":
        # Downweight estimates near the minimum face radius and unusually broad regions.
        relative_size = 2.48 * pose["nom_face_r"] / (char_bbox[3] - char_bbox[1])
        scale_risk = clamp((relative_size - 0.22) / 0.12, 0, 1)
        score_framing *= (1 - 0.7 * scale_risk) * (0.55 if pose["nom_face_r"] <= 42 else 1)
        if abs(pose["tilt_deg"]) > 20 or relative_size > 0.27:
            source_cap = min(source_cap, 0.76)
    # Penalize if head silhouette hits extreme canvas edges
    if (ax0 == 0 and (crop_alpha[:, 0] > 20).mean() > 0.25) or (ax1 == CANVAS_SIZE and (crop_alpha[:, -1] > 20).mean() > 0.25):
        score_framing -= 0.05
    if (ay0 == 0 and (crop_alpha[0, :] > 20).mean() > 0.25) or (ay1 == CANVAS_SIZE and (crop_alpha[-1, :] > 20).mean() > 0.25):
        score_framing -= 0.05
    if side < 96 or side > 620:
        score_framing -= 0.06
    score_framing = max(0.0, score_framing)

    # 4. Subject separation clarity (max 0.10)
    subj_ratio = float(focus_meta.get("subjectRatio", 0.5))
    raw_mass = int((alpha_full > 20).sum())
    if raw_mass < 2500:
        score_clarity = 0.0
    else:
        score_clarity = 0.10 * clamp(subj_ratio / 0.55, 0.2, 1.0)

    total = clamp(score_landmark + score_contour + score_framing + score_clarity, 0.0, source_cap)
    return round(total, 3)


def classify_confidence(score: float, thresholds: dict) -> tuple:
    if score >= float(thresholds["high"]):
        return "high", "auto"
    if score >= float(thresholds["medium"]):
        return "medium", "spot-check"
    return "low", "manual-queue"


def load_thresholds(args) -> dict:
    thresholds = dict(DEFAULT_THRESHOLDS)
    if args.thresholds_config and Path(args.thresholds_config).exists():
        cfg = json.loads(Path(args.thresholds_config).read_text(encoding="utf-8"))
        if "high" in cfg:
            thresholds["high"] = float(cfg["high"])
        if "medium" in cfg:
            thresholds["medium"] = float(cfg["medium"])
    if args.high_threshold is not None:
        thresholds["high"] = float(args.high_threshold)
    if args.medium_threshold is not None:
        thresholds["medium"] = float(args.medium_threshold)
    if not (0.0 < thresholds["medium"] < thresholds["high"] <= 1.0):
        raise ValueError(f"Invalid confidence thresholds: {thresholds} (require 0 < medium < high <= 1)")
    return thresholds


def safe_rel_url(target: Path, base: Path) -> str:
    try:
        return os.path.relpath(target, base).replace("\\", "/")
    except ValueError:
        return target.resolve().as_uri()


def build_review_html(
    manifest: list,
    raw_dir: Path,
    drafts_dir: Path,
    html_path: Path,
    thresholds: dict,
    initial_overrides: dict,
):
    html_path.parent.mkdir(parents=True, exist_ok=True)
    rel_raw = safe_rel_url(raw_dir, html_path.parent)
    rel_drafts = safe_rel_url(drafts_dir, html_path.parent)

    items_payload = []
    for m in manifest:
        if m.get("error"):
            items_payload.append({
                "baseKey": m.get("baseKey", f"err-{m.get('kind')}-{m.get('index')}"),
                "kind": m.get("kind", "live2d"),
                "index": m.get("index", 0),
                "name": m.get("name") or f"#{m.get('index')}",
                "error": m["error"],
                "route": "manual-queue",
                "confidence": "low",
                "confidenceScore": 0.0,
            })
            continue

        thumb_url = f"{rel_drafts}/thumbs/{m['thumb']}"
        avatar_url = f"{rel_drafts}/avatars/{m['avatar']}"
        raw_url = f"{rel_raw}/{m['pngFile']}" if m.get("pngFile") else thumb_url
        items_payload.append({
            "baseKey": m["baseKey"],
            "kind": m["kind"],
            "index": m["index"],
            "name": m["name"],
            "thumbUrl": thumb_url,
            "avatarUrl": avatar_url,
            "rawUrl": raw_url,
            "rawBBox": m["rawBBox"],
            "avatarBox": m["avatarBox"],
            "focus": m["focus"],
            "coverScale": m["coverScale"],
            "method": m["method"],
            "confidence": m["confidence"],
            "confidenceScore": m["confidenceScore"],
            "route": m["route"],
            "headPose": m.get("headPose") or {},
            "focusMeta": m.get("focusMeta") or {},
        })

    def safe_json(obj) -> str:
        return json.dumps(obj, ensure_ascii=False).replace("</", "<\\/")

    counts = {
        "total": len(items_payload),
        "high": sum(1 for x in items_payload if x.get("route") == "auto"),
        "medium": sum(1 for x in items_payload if x.get("route") == "spot-check"),
        "low": sum(1 for x in items_payload if x.get("route") == "manual-queue"),
        "override": sum(1 for x in items_payload if x.get("route") == "override"),
    }

    doc = f"""<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>MODEL ICON CALIBRATION // WORKBENCH ({counts['total']})</title>
  <style>
    :root {{
      --bg: #0c0e12;
      --panel: #13161c;
      --panel-2: #191d25;
      --border: #2a303c;
      --text: #e6e8ec;
      --muted: #8b94a5;
      --signal: #ffee00;
      --cyan: #22bbff;
      --ok: #4ade80;
      --warn: #fbbf24;
      --err: #f87171;
    }}
    * {{ box-sizing: border-box; }}
    html, body {{ margin: 0; padding: 0; height: 100%; background: var(--bg); color: var(--text); font: 12px/1.45 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }}
    body {{ display: flex; flex-direction: column; overflow: hidden; }}
    .topbar {{
      display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
      padding: 10px 14px; background: var(--panel); border-bottom: 1px solid var(--border);
    }}
    .brand {{ font-weight: 700; letter-spacing: .06em; color: var(--signal); margin-right: 6px; }}
    .thresh {{ color: var(--muted); font-size: 11px; border: 1px solid var(--border); padding: 3px 8px; }}
    .filters {{ display: flex; gap: 6px; flex-wrap: wrap; }}
    .btn {{
      background: var(--panel-2); color: var(--text); border: 1px solid var(--border);
      padding: 5px 10px; cursor: pointer; font: inherit; transition: background .1s, color .1s, border-color .1s;
    }}
    .btn:hover {{ border-color: var(--signal); color: var(--signal); }}
    .btn.active {{ background: var(--signal); color: #0a0a0a; border-color: var(--signal); font-weight: 700; }}
    .btn-cyan {{ border-color: rgba(34,187,255,.5); color: var(--cyan); }}
    .btn-cyan:hover {{ background: var(--cyan); color: #081018; border-color: var(--cyan); }}
    .btn-ok {{ border-color: rgba(74,222,128,.5); color: var(--ok); }}
    .btn-ok:hover {{ background: var(--ok); color: #05150a; border-color: var(--ok); }}
    .spacer {{ flex: 1; }}
    input[type="search"], input[type="number"] {{
      background: #0a0c0f; color: var(--text); border: 1px solid var(--border); padding: 5px 8px; font: inherit;
    }}
    .main {{ display: grid; grid-template-columns: 310px 1fr; flex: 1; min-height: 0; }}
    .sidebar {{
      border-right: 1px solid var(--border); background: var(--panel); display: flex; flex-direction: column; min-height: 0;
    }}
    .queue-head {{ padding: 8px 12px; border-bottom: 1px solid var(--border); display: flex; justify-content: space-between; color: var(--muted); font-size: 11px; }}
    .queue-list {{ overflow-y: auto; flex: 1; padding: 6px; display: flex; flex-direction: column; gap: 4px; }}
    .q-item {{
      display: grid; grid-template-columns: 40px 1fr auto; gap: 8px; align-items: center;
      padding: 6px 8px; background: var(--panel-2); border: 1px solid var(--border); cursor: pointer; text-align: left; color: inherit; font: inherit;
    }}
    .q-item:hover {{ border-color: #4b5568; }}
    .q-item.selected {{ border-color: var(--signal); background: #222618; }}
    .q-thumb {{
      width: 40px; height: 40px; border: 1px solid var(--border);
      background: repeating-conic-gradient(#232730 0% 25%, #191c22 0% 50%) 50% / 12px 12px;
      object-fit: contain;
    }}
    .q-name {{ font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }}
    .q-sub {{ color: var(--muted); font-size: 10px; }}
    .badge {{ padding: 2px 5px; font-size: 10px; border: 1px solid currentColor; text-transform: uppercase; }}
    .b-high {{ color: var(--ok); }}
    .b-medium {{ color: var(--cyan); }}
    .b-low {{ color: var(--err); }}
    .b-override {{ color: var(--signal); }}

    .workbench {{ overflow-y: auto; padding: 16px; display: grid; grid-template-columns: minmax(440px, 500px) 1fr; gap: 18px; align-content: start; }}
    .grid-view {{ overflow-y: auto; padding: 14px; display: none; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 10px; align-content: start; }}
    body.mode-grid .main {{ display: block; }}
    body.mode-grid .sidebar, body.mode-grid .workbench {{ display: none; }}
    body.mode-grid .grid-view {{ display: grid; height: calc(100vh - 58px); }}

    .stage-panel, .inspector {{ background: var(--panel); border: 1px solid var(--border); padding: 12px; }}
    .stage-title {{ display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }}
    .stage-wrap {{
      position: relative; width: 460px; height: 460px; max-width: 100%; aspect-ratio: 1 / 1;
      background: repeating-conic-gradient(#21252e 0% 25%, #171a20 0% 50%) 50% / 16px 16px;
      border: 1px solid var(--border); user-select: none; touch-action: none; overflow: hidden;
    }}
    .stage-wrap img {{ width: 100%; height: 100%; display: block; pointer-events: none; }}
    .raw-bbox-guide {{
      position: absolute; border: 1px dashed rgba(255,255,255,.28); pointer-events: none;
    }}
    .crop-box {{
      position: absolute; border: 2px solid var(--cyan); background: rgba(34,187,255,.08);
      cursor: move; box-shadow: 0 0 0 9999px rgba(0,0,0,.38);
    }}
    .crop-box.is-hidden-focus {{ pointer-events: none; opacity: 0.45; }}
    .crop-handle {{
      position: absolute; width: 12px; height: 12px; background: var(--cyan); border: 1px solid #04131c;
    }}
    .crop-handle[data-corner="nw"] {{ top: -6px; left: -6px; cursor: nwse-resize; }}
    .crop-handle[data-corner="ne"] {{ top: -6px; right: -6px; cursor: nesw-resize; }}
    .crop-handle[data-corner="sw"] {{ bottom: -6px; left: -6px; cursor: nesw-resize; }}
    .crop-handle[data-corner="se"] {{ bottom: -6px; right: -6px; cursor: nwse-resize; }}

    .focus-reticle {{
      position: absolute; width: 24px; height: 24px; margin: -12px 0 0 -12px;
      border: 2px solid var(--signal); border-radius: 50%; background: rgba(255,238,0,.18);
      cursor: grab; z-index: 4;
    }}
    .focus-reticle::before, .focus-reticle::after {{
      content: ""; position: absolute; background: var(--signal); left: 50%; top: 50%; transform: translate(-50%,-50%);
    }}
    .focus-reticle::before {{ width: 14px; height: 2px; }}
    .focus-reticle::after {{ width: 2px; height: 14px; }}
    .focus-reticle:active {{ cursor: grabbing; }}

    .stage-modes {{ display: flex; gap: 6px; margin-top: 8px; flex-wrap: wrap; align-items: center; }}
    .preview-row {{ display: grid; grid-template-columns: auto 1fr; gap: 14px; align-items: start; margin-top: 8px; }}
    .avatar-box {{ display: flex; flex-direction: column; gap: 6px; align-items: center; }}
    .avatar-canvas-lg {{
      width: 128px; height: 128px; border: 1px solid var(--cyan);
      background: repeating-conic-gradient(#232730 0% 25%, #191c22 0% 50%) 50% / 12px 12px;
    }}
    .avatar-canvas-sm {{
      width: 48px; height: 48px; border: 1px solid var(--border);
      background: repeating-conic-gradient(#232730 0% 25%, #191c22 0% 50%) 50% / 8px 8px;
    }}

    /* Real-time poster card matching showcase UI */
    .poster-preview-card {{
      position: relative; width: 100%; height: 92px; border: 1px solid var(--border); overflow: hidden;
      background: #101319; display: flex; align-items: flex-end; padding: 8px 10px;
    }}
    .poster-preview-card img.poster-bg {{
      position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: .92; pointer-events: none;
    }}
    .poster-preview-card .poster-shade {{
      position: absolute; inset: 0; background: linear-gradient(90deg, rgba(10,12,16,.88) 0%, rgba(10,12,16,.28) 65%, rgba(10,12,16,.4) 100%);
    }}
    .poster-preview-card .poster-meta {{ position: relative; z-index: 1; display: flex; align-items: center; gap: 8px; }}
    .poster-preview-card .poster-meta canvas {{ width: 32px; height: 32px; border: 1px solid var(--signal); }}

    .controls-grid {{ display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 12px; }}
    .field {{ display: flex; flex-direction: column; gap: 3px; font-size: 11px; color: var(--muted); }}
    .field input {{ width: 100%; }}
    .telemetry {{ margin-top: 10px; padding: 8px; background: #0d0f13; border: 1px solid var(--border); font-size: 11px; color: var(--muted); display: grid; gap: 3px; }}
    .actions-row {{ display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }}

    .grid-card {{ background: var(--panel); border: 1px solid var(--border); padding: 10px; cursor: pointer; }}
    .grid-card:hover {{ border-color: var(--signal); }}
    .grid-imgs {{ display: flex; gap: 8px; }}
    .grid-imgs > img, .grid-imgs .g-cover {{ width: 88px; height: 88px; border: 1px solid var(--border); background: #181b22; overflow: hidden; flex: none; }}
    .grid-imgs > img {{ object-fit: contain; display: block; }}
    .grid-imgs .g-cover img {{ width: 100%; height: 100%; object-fit: cover; display: block; border: 0; }}
    .status-toast {{ color: var(--ok); font-size: 11px; margin-left: 8px; }}
  </style>
</head>
<body>
  <div class="topbar">
    <span class="brand">CALIBRATION // WORKBENCH</span>
    <span class="thresh">HIGH &ge; {thresholds['high']:.2f} | MED &ge; {thresholds['medium']:.2f}</span>
    <div class="filters" id="filter-bar">
      <button class="btn active" data-f="all">ALL ({counts['total']})</button>
      <button class="btn" data-f="manual-queue">LOW QUEUE ({counts['low']})</button>
      <button class="btn" data-f="spot-check">MEDIUM SPOT-CHECK ({counts['medium']})</button>
      <button class="btn" data-f="auto">HIGH ({counts['high']})</button>
      <button class="btn" data-f="override">OVERRIDES (<span id="ovr-count">{counts['override']}</span>)</button>
      <button class="btn" data-f="spine">SPINE</button>
    </div>
    <input id="search-input" type="search" placeholder="Search name / key..." />
    <div class="spacer"></div>
    <button class="btn" id="toggle-view-btn">GRID VIEW</button>
    <button class="btn btn-cyan" id="import-btn">IMPORT overrides.json</button>
    <input id="import-file" type="file" accept="application/json" style="display:none" />
    <button class="btn btn-ok" id="save-btn">SAVE overrides.json</button>
    <button class="btn" id="copy-btn">COPY JSON</button>
    <span class="status-toast" id="toast"></span>
  </div>

  <div class="main">
    <aside class="sidebar">
      <div class="queue-head">
        <span id="queue-stat">SHOWING 0</span>
        <div>
          <button class="btn" id="prev-btn" style="padding:2px 7px">&uarr;</button>
          <button class="btn" id="next-btn" style="padding:2px 7px">&darr;</button>
        </div>
      </div>
      <div class="queue-list" id="queue-list"></div>
    </aside>

    <section class="workbench" id="workbench">
      <div class="stage-panel">
        <div class="stage-title">
          <strong id="active-title">Select a model</strong>
          <span class="badge" id="active-badge">-</span>
        </div>
        <div class="stage-wrap" id="stage">
          <img id="stage-raw-img" alt="raw capture" />
          <div class="raw-bbox-guide" id="raw-bbox-guide"></div>
          <div class="crop-box" id="crop-box">
            <div class="crop-handle" data-corner="nw"></div>
            <div class="crop-handle" data-corner="ne"></div>
            <div class="crop-handle" data-corner="sw"></div>
            <div class="crop-handle" data-corner="se"></div>
          </div>
          <div class="focus-reticle" id="focus-reticle" title="Drag to adjust illustration focus point"></div>
        </div>
        <div class="stage-modes">
          <span style="color:var(--muted)">LAYER:</span>
          <button class="btn active" data-layer="both">BOTH (CROP + FOCUS)</button>
          <button class="btn" data-layer="crop">CROP BOX ONLY</button>
          <button class="btn" data-layer="focus">FOCUS POINT ONLY</button>
        </div>
      </div>

      <div class="inspector">
        <div class="stage-title">
          <strong>LIVE OUTPUT PREVIEW</strong>
          <span style="color:var(--muted)" id="active-key"></span>
        </div>
        <div class="preview-row">
          <div class="avatar-box">
            <canvas class="avatar-canvas-lg" id="preview-avatar" width="128" height="128"></canvas>
            <div style="display:flex;gap:8px;align-items:center">
              <canvas class="avatar-canvas-sm" id="preview-avatar-sm" width="48" height="48"></canvas>
              <span style="color:var(--muted)">128px / 48px</span>
            </div>
          </div>
          <div style="display:flex;flex-direction:column;gap:8px">
            <div class="poster-preview-card" id="poster-preview-card">
              <img class="poster-bg" id="poster-bg-img" alt="poster cover preview" />
              <div class="poster-shade"></div>
              <div class="poster-meta">
                <canvas id="poster-mini-avatar" width="48" height="48"></canvas>
                <div>
                  <div id="poster-name" style="font-weight:700;color:#fff">-</div>
                  <div id="poster-sub" style="font-size:10px;color:#cbd5e1">-</div>
                </div>
              </div>
            </div>
            <div style="font-size:11px;color:var(--muted)">
              Drag blue box or 4 corners for 1:1 avatar crop. Drag yellow reticle (or click in FOCUS mode) to tune full illustration focus.
            </div>
          </div>
        </div>

        <div class="controls-grid">
          <label class="field">CROP X0 <input type="number" id="in-x0" min="0" max="1024" /></label>
          <label class="field">CROP Y0 <input type="number" id="in-y0" min="0" max="1024" /></label>
          <label class="field">CROP SIZE <input type="number" id="in-size" min="48" max="1024" /></label>
          <label class="field">FOCUS X (%) <input type="number" id="in-fx" min="0" max="100" step="0.1" /></label>
          <label class="field">FOCUS Y (%) <input type="number" id="in-fy" min="0" max="100" step="0.1" /></label>
          <label class="field">COVER SCALE <input type="number" id="in-scale" min="1" max="2.5" step="0.05" /></label>
        </div>

        <label class="field" style="margin-top:8px">
          <span>SCALE SLIDER (<span id="scale-readout">1.00</span>x)</span>
          <input type="range" id="in-scale-range" min="1" max="2.5" step="0.05" />
        </label>

        <div class="actions-row">
          <button class="btn btn-ok" id="approve-btn">MARK OVERRIDDEN / APPROVE</button>
          <button class="btn" id="reset-item-btn">RESET TO AUTO</button>
          <button class="btn" id="clear-storage-btn">CLEAR LOCAL DRAFTS</button>
        </div>

        <div class="telemetry" id="telemetry"></div>
      </div>
    </section>

    <section class="grid-view" id="grid-view"></section>
  </div>

  <script>
    const ITEMS = {safe_json(items_payload)};
    const INITIAL_OVERRIDES = {safe_json(initial_overrides)};
    const STORAGE_KEY = 'l2d-icon-calibration-overrides-v1';

    let overrides = {{}};
    try {{
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      overrides = saved && typeof saved === 'object' ? {{ ...INITIAL_OVERRIDES, ...saved }} : {{ ...INITIAL_OVERRIDES }};
    }} catch {{
      overrides = {{ ...INITIAL_OVERRIDES }};
    }}

    let activeFilter = 'all';
    let searchTerm = '';
    let selectedKey = ITEMS[0]?.baseKey || '';
    let activeLayer = 'both';
    let rawImageCache = new Map();

    const el = {{
      queueList: document.getElementById('queue-list'),
      queueStat: document.getElementById('queue-stat'),
      ovrCount: document.getElementById('ovr-count'),
      stage: document.getElementById('stage'),
      stageImg: document.getElementById('stage-raw-img'),
      rawGuide: document.getElementById('raw-bbox-guide'),
      cropBox: document.getElementById('crop-box'),
      reticle: document.getElementById('focus-reticle'),
      title: document.getElementById('active-title'),
      key: document.getElementById('active-key'),
      badge: document.getElementById('active-badge'),
      avLg: document.getElementById('preview-avatar'),
      avSm: document.getElementById('preview-avatar-sm'),
      posterBg: document.getElementById('poster-bg-img'),
      posterMini: document.getElementById('poster-mini-avatar'),
      posterName: document.getElementById('poster-name'),
      posterSub: document.getElementById('poster-sub'),
      telemetry: document.getElementById('telemetry'),
      gridView: document.getElementById('grid-view'),
      toast: document.getElementById('toast'),
      inX0: document.getElementById('in-x0'),
      inY0: document.getElementById('in-y0'),
      inSize: document.getElementById('in-size'),
      inFx: document.getElementById('in-fx'),
      inFy: document.getElementById('in-fy'),
      inScale: document.getElementById('in-scale'),
      inScaleRange: document.getElementById('in-scale-range'),
      scaleReadout: document.getElementById('scale-readout'),
    }};

    function showToast(msg) {{
      el.toast.textContent = msg;
      clearTimeout(showToast._t);
      showToast._t = setTimeout(() => {{ el.toast.textContent = ''; }}, 2600);
    }}

    function persistDrafts() {{
      try {{ localStorage.setItem(STORAGE_KEY, JSON.stringify(overrides)); }} catch {{}}
    }}

    function getState(item) {{
      const ov = overrides[item.baseKey];
      return {{
        avatarBox: ov?.avatarBox ? [...ov.avatarBox] : [...(item.avatarBox || [0, 0, 128, 128])],
        focus: ov?.focus ? {{ ...ov.focus }} : {{ ...(item.focus || {{ x: 50, y: 25 }}) }},
        coverScale: typeof ov?.coverScale === 'number' ? ov.coverScale : (item.coverScale || 1.0),
        isOverridden: Boolean(ov),
      }};
    }}

    function getFilteredItems() {{
      const q = searchTerm.trim().toLowerCase();
      return ITEMS.filter((item) => {{
        const st = getState(item);
        const effRoute = st.isOverridden ? 'override' : item.route;
        const okFilter =
          activeFilter === 'all' ||
          effRoute === activeFilter ||
          item.kind === activeFilter;
        if (!okFilter) return false;
        if (!q) return true;
        return item.name.toLowerCase().includes(q) || item.baseKey.toLowerCase().includes(q);
      }});
    }}

    function badgeInfo(item, st) {{
      if (item.error) return ['ERR', 'b-low'];
      if (st.isOverridden) return ['OVR 1.00', 'b-override'];
      const s = Number(item.confidenceScore || 0).toFixed(2);
      if (item.route === 'manual-queue') return ['LOW ' + s, 'b-low'];
      if (item.route === 'spot-check') return ['MED ' + s, 'b-medium'];
      return ['HIGH ' + s, 'b-high'];
    }}

    function renderQueue() {{
      const filtered = getFilteredItems();
      el.queueStat.textContent = `SHOWING ${{filtered.length}} / ${{ITEMS.length}}`;
      const ovCount = ITEMS.filter((x) => Boolean(overrides[x.baseKey])).length;
      el.ovrCount.textContent = String(ovCount);

      el.queueList.innerHTML = '';
      for (const item of filtered) {{
        const st = getState(item);
        const [bTxt, bCls] = badgeInfo(item, st);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'q-item' + (item.baseKey === selectedKey ? ' selected' : '');
        btn.dataset.key = item.baseKey;
        btn.innerHTML = `
          <img class="q-thumb" src="${{item.avatarUrl || ''}}" loading="lazy" alt="" />
          <div style="min-width:0">
            <div class="q-name">[${{item.kind.toUpperCase()}} #${{item.index}}] ${{item.name}}</div>
            <div class="q-sub">${{item.method || 'error'}} · focus ${{st.focus.x}}%,${{st.focus.y}}%</div>
          </div>
          <span class="badge ${{bCls}}">${{bTxt}}</span>
        `;
        btn.addEventListener('click', () => selectItem(item.baseKey));
        el.queueList.appendChild(btn);
      }}

      if (document.body.classList.contains('mode-grid')) {{
        renderGrid(filtered);
      }}
    }}

    function renderGrid(filtered) {{
      el.gridView.innerHTML = '';
      for (const item of filtered) {{
        if (item.error) continue;
        const st = getState(item);
        const [bTxt, bCls] = badgeInfo(item, st);
        const card = document.createElement('div');
        card.className = 'grid-card';
        card.innerHTML = `
          <div style="display:flex;justify-content:space-between;margin-bottom:6px">
            <strong>[${{item.kind.toUpperCase()}} #${{item.index}}] ${{item.name}}</strong>
            <span class="badge ${{bCls}}">${{bTxt}}</span>
          </div>
          <div class="grid-imgs">
            <img src="${{item.thumbUrl}}" loading="lazy" alt="thumb" />
            <div class="g-cover"><img src="${{item.thumbUrl}}" loading="lazy" style="object-position:${{st.focus.x}}% ${{st.focus.y}}%;transform-origin:${{st.focus.x}}% ${{st.focus.y}}%;transform:scale(${{st.coverScale}})" alt="cover" /></div>
            <img src="${{item.avatarUrl}}" loading="lazy" alt="avatar" />
          </div>
          <div style="color:var(--muted);font-size:10px;margin-top:6px">${{item.method}} · crop [${{st.avatarBox.join(',')}}]</div>
        `;
        card.addEventListener('click', () => {{
          document.body.classList.remove('mode-grid');
          document.getElementById('toggle-view-btn').textContent = 'GRID VIEW';
          selectItem(item.baseKey);
        }});
        el.gridView.appendChild(card);
      }}
    }}

    function drawAvatarCanvases(item, box) {{
      const [x0, y0, x1, y1] = box;
      const side = Math.max(1, x1 - x0);
      const targets = [
        [el.avLg.getContext('2d'), 128],
        [el.avSm.getContext('2d'), 48],
        [el.posterMini.getContext('2d'), 48],
      ];
      const img = rawImageCache.get(item.rawUrl);
      for (const [ctx, dim] of targets) {{
        ctx.clearRect(0, 0, dim, dim);
        if (img && img.complete && img.naturalWidth > 0) {{
          ctx.drawImage(img, x0, y0, side, side, 0, 0, dim, dim);
        }}
      }}
    }}

    function syncActiveUI() {{
      const item = ITEMS.find((x) => x.baseKey === selectedKey);
      if (!item || item.error) return;
      const st = getState(item);
      const [x0, y0, x1, y1] = st.avatarBox;
      const side = Math.max(48, x1 - x0);
      const [bTxt, bCls] = badgeInfo(item, st);

      el.title.textContent = `[${{item.kind.toUpperCase()}} #${{item.index}}] ${{item.name}}`;
      el.key.textContent = item.baseKey;
      el.badge.textContent = bTxt;
      el.badge.className = 'badge ' + bCls;

      // Position crop box on stage (% of 1024)
      el.cropBox.style.left = (x0 / 1024 * 100) + '%';
      el.cropBox.style.top = (y0 / 1024 * 100) + '%';
      el.cropBox.style.width = (side / 1024 * 100) + '%';
      el.cropBox.style.height = (side / 1024 * 100) + '%';
      el.cropBox.classList.toggle('is-hidden-focus', activeLayer === 'focus');

      const [rx0, ry0, rx1, ry1] = item.rawBBox || [0, 0, 1024, 1024];
      const rw = Math.max(1, rx1 - rx0);
      const rh = Math.max(1, ry1 - ry0);
      el.rawGuide.style.left = (rx0 / 1024 * 100) + '%';
      el.rawGuide.style.top = (ry0 / 1024 * 100) + '%';
      el.rawGuide.style.width = (rw / 1024 * 100) + '%';
      el.rawGuide.style.height = (rh / 1024 * 100) + '%';

      const fxPx = rx0 + (st.focus.x / 100) * rw;
      const fyPx = ry0 + (st.focus.y / 100) * rh;
      el.reticle.style.left = (fxPx / 1024 * 100) + '%';
      el.reticle.style.top = (fyPx / 1024 * 100) + '%';

      el.inX0.value = String(Math.round(x0));
      el.inY0.value = String(Math.round(y0));
      el.inSize.value = String(Math.round(side));
      el.inFx.value = String(st.focus.x);
      el.inFy.value = String(st.focus.y);
      el.inScale.value = String(st.coverScale);
      el.inScaleRange.value = String(st.coverScale);
      el.scaleReadout.textContent = Number(st.coverScale).toFixed(2);

      el.posterBg.src = item.thumbUrl;
      el.posterBg.style.objectPosition = `${{st.focus.x}}% ${{st.focus.y}}%`;
      el.posterBg.style.transformOrigin = `${{st.focus.x}}% ${{st.focus.y}}%`;
      el.posterBg.style.transform = `scale(${{st.coverScale}})`;
      el.posterName.textContent = item.name;
      el.posterSub.textContent = `focus (${{st.focus.x}}%, ${{st.focus.y}}%) · scale ${{st.coverScale}}x`;

      const pose = item.headPose || {{}};
      const fmeta = item.focusMeta || {{}};
      el.telemetry.innerHTML = `
        <div>ROUTE: <b>${{st.isOverridden ? 'override (manual)' : item.route}}</b> · METHOD: <b>${{item.method}}</b> · CONF: <b>${{item.confidenceScore}}</b></div>
        <div>POSE: yaw=${{pose.effectiveYaw ?? '-'}} · tilt=${{pose.tiltDeg ?? '-'}}° · cohesion=${{pose.contourCohesion ?? '-'}}</div>
        <div>FOCUS CORE: mode=${{fmeta.mode ?? '-'}} · subject=${{fmeta.subjectRatio ?? '-'}} · accessory=${{fmeta.accessoryRatio ?? '-'}}</div>
      `;

      drawAvatarCanvases(item, [x0, y0, x1, y1]);
    }}

    function saveItemOverride(item, nextBox, nextFocus, nextScale) {{
      overrides[item.baseKey] = {{
        avatarBox: nextBox.map((v) => Math.round(v)),
        focus: {{
          x: Number(Math.max(0, Math.min(100, nextFocus.x)).toFixed(1)),
          y: Number(Math.max(0, Math.min(100, nextFocus.y)).toFixed(1)),
        }},
        coverScale: Number(Math.max(1, Math.min(2.5, nextScale)).toFixed(2)),
      }};
      persistDrafts();
      syncActiveUI();
      // Update badge & subtitle in sidebar quickly
      const row = el.queueList.querySelector(`[data-key="${{CSS.escape(item.baseKey)}}"]`);
      if (row) {{
        const st = getState(item);
        const [bTxt, bCls] = badgeInfo(item, st);
        const badgeEl = row.querySelector('.badge');
        if (badgeEl) {{ badgeEl.textContent = bTxt; badgeEl.className = 'badge ' + bCls; }}
      }}
      el.ovrCount.textContent = String(ITEMS.filter((x) => Boolean(overrides[x.baseKey])).length);
    }}

    function selectItem(baseKey) {{
      selectedKey = baseKey;
      const item = ITEMS.find((x) => x.baseKey === baseKey);
      if (!item) return;

      document.querySelectorAll('.q-item').forEach((n) => n.classList.toggle('selected', n.dataset.key === baseKey));

      if (item.rawUrl) {{
        let cached = rawImageCache.get(item.rawUrl);
        if (!cached) {{
          cached = new Image();
          cached.onload = () => syncActiveUI();
          cached.src = item.rawUrl;
          rawImageCache.set(item.rawUrl, cached);
        }}
        el.stageImg.src = item.rawUrl;
      }}
      syncActiveUI();
    }}

    // Mouse/pointer drag handlers for crop move, corner resize, and focus reticle
    let dragOp = null;

    function clientToModel(e) {{
      const r = el.stage.getBoundingClientRect();
      const x = Math.max(0, Math.min(1024, ((e.clientX - r.left) / r.width) * 1024));
      const y = Math.max(0, Math.min(1024, ((e.clientY - r.top) / r.height) * 1024));
      return {{ x, y }};
    }}

    el.reticle.addEventListener('pointerdown', (e) => {{
      if (activeLayer === 'crop') return;
      e.preventDefault();
      e.stopPropagation();
      const item = ITEMS.find((x) => x.baseKey === selectedKey);
      if (!item) return;
      el.reticle.setPointerCapture(e.pointerId);
      dragOp = {{ type: 'focus', item, st: getState(item) }};
    }});

    el.stage.addEventListener('pointerdown', (e) => {{
      const item = ITEMS.find((x) => x.baseKey === selectedKey);
      if (!item || item.error) return;
      const st = getState(item);

      if (activeLayer === 'focus') {{
        e.preventDefault();
        const pt = clientToModel(e);
        const [rx0, ry0, rx1, ry1] = item.rawBBox || [0, 0, 1024, 1024];
        const fx = ((pt.x - rx0) / Math.max(1, rx1 - rx0)) * 100;
        const fy = ((pt.y - ry0) / Math.max(1, ry1 - ry0)) * 100;
        saveItemOverride(item, st.avatarBox, {{ x: fx, y: fy }}, st.coverScale);
        dragOp = {{ type: 'focus', item, st: getState(item) }};
        el.stage.setPointerCapture(e.pointerId);
        return;
      }}

      const handle = e.target.closest('.crop-handle');
      if (handle) {{
        e.preventDefault();
        el.stage.setPointerCapture(e.pointerId);
        dragOp = {{
          type: 'resize',
          corner: handle.dataset.corner,
          item,
          startBox: [...st.avatarBox],
          st,
        }};
        return;
      }}

      if (e.target.closest('.crop-box')) {{
        e.preventDefault();
        el.stage.setPointerCapture(e.pointerId);
        dragOp = {{
          type: 'move',
          item,
          startPt: clientToModel(e),
          startBox: [...st.avatarBox],
          st,
        }};
      }}
    }});

    window.addEventListener('pointermove', (e) => {{
      if (!dragOp) return;
      const pt = clientToModel(e);
      const item = dragOp.item;
      const st = getState(item);

      if (dragOp.type === 'move') {{
        const [x0, y0, x1, y1] = dragOp.startBox;
        const side = x1 - x0;
        const dx = pt.x - dragOp.startPt.x;
        const dy = pt.y - dragOp.startPt.y;
        const nx0 = Math.max(0, Math.min(1024 - side, x0 + dx));
        const ny0 = Math.max(0, Math.min(1024 - side, y0 + dy));
        saveItemOverride(item, [nx0, ny0, nx0 + side, ny0 + side], st.focus, st.coverScale);
      }} else if (dragOp.type === 'resize') {{
        const [x0, y0, x1, y1] = dragOp.startBox;
        let ax, ay, side;
        if (dragOp.corner === 'se') {{
          ax = x0; ay = y0;
          side = Math.max(pt.x - ax, pt.y - ay);
          side = Math.max(48, Math.min(side, 1024 - ax, 1024 - ay));
          saveItemOverride(item, [ax, ay, ax + side, ay + side], st.focus, st.coverScale);
        }} else if (dragOp.corner === 'nw') {{
          ax = x1; ay = y1;
          side = Math.max(ax - pt.x, ay - pt.y);
          side = Math.max(48, Math.min(side, ax, ay));
          saveItemOverride(item, [ax - side, ay - side, ax, ay], st.focus, st.coverScale);
        }} else if (dragOp.corner === 'ne') {{
          ax = x0; ay = y1;
          side = Math.max(pt.x - ax, ay - pt.y);
          side = Math.max(48, Math.min(side, 1024 - ax, ay));
          saveItemOverride(item, [ax, ay - side, ax + side, ay], st.focus, st.coverScale);
        }} else if (dragOp.corner === 'sw') {{
          ax = x1; ay = y0;
          side = Math.max(ax - pt.x, pt.y - ay);
          side = Math.max(48, Math.min(side, ax, 1024 - ay));
          saveItemOverride(item, [ax - side, ay, ax, ay + side], st.focus, st.coverScale);
        }}
      }} else if (dragOp.type === 'focus') {{
        const [rx0, ry0, rx1, ry1] = item.rawBBox || [0, 0, 1024, 1024];
        const fx = ((pt.x - rx0) / Math.max(1, rx1 - rx0)) * 100;
        const fy = ((pt.y - ry0) / Math.max(1, ry1 - ry0)) * 100;
        saveItemOverride(item, st.avatarBox, {{ x: fx, y: fy }}, st.coverScale);
      }}
    }});

    window.addEventListener('pointerup', () => {{ dragOp = null; }});

    function bindNumericInputs() {{
      const updateCrop = () => {{
        const item = ITEMS.find((x) => x.baseKey === selectedKey);
        if (!item) return;
        const st = getState(item);
        const side = Math.max(48, Math.min(1024, Number(el.inSize.value) || 128));
        const x0 = Math.max(0, Math.min(1024 - side, Number(el.inX0.value) || 0));
        const y0 = Math.max(0, Math.min(1024 - side, Number(el.inY0.value) || 0));
        saveItemOverride(item, [x0, y0, x0 + side, y0 + side], st.focus, st.coverScale);
      }};
      const updateFocus = (fromRange = false) => {{
        const item = ITEMS.find((x) => x.baseKey === selectedKey);
        if (!item) return;
        const st = getState(item);
        const fx = Number(el.inFx.value);
        const fy = Number(el.inFy.value);
        const sc = Number(fromRange ? el.inScaleRange.value : el.inScale.value) || 1;
        saveItemOverride(item, st.avatarBox, {{ x: isNaN(fx) ? st.focus.x : fx, y: isNaN(fy) ? st.focus.y : fy }}, sc);
      }};
      [el.inX0, el.inY0, el.inSize].forEach((n) => n.addEventListener('change', updateCrop));
      [el.inFx, el.inFy, el.inScale].forEach((n) => n.addEventListener('change', () => updateFocus(false)));
      el.inScaleRange.addEventListener('input', () => updateFocus(true));
    }}
    bindNumericInputs();

    document.getElementById('filter-bar').addEventListener('click', (e) => {{
      const b = e.target.closest('button[data-f]');
      if (!b) return;
      activeFilter = b.dataset.f;
      document.querySelectorAll('#filter-bar button[data-f]').forEach((x) => x.classList.toggle('active', x === b));
      renderQueue();
    }});

    document.querySelectorAll('.stage-modes button[data-layer]').forEach((b) => {{
      b.addEventListener('click', () => {{
        activeLayer = b.dataset.layer;
        document.querySelectorAll('.stage-modes button[data-layer]').forEach((x) => x.classList.toggle('active', x === b));
        syncActiveUI();
      }});
    }});

    document.getElementById('search-input').addEventListener('input', (e) => {{
      searchTerm = e.target.value;
      renderQueue();
    }});

    document.getElementById('toggle-view-btn').addEventListener('click', (e) => {{
      const gridOn = document.body.classList.toggle('mode-grid');
      e.target.textContent = gridOn ? 'WORKBENCH VIEW' : 'GRID VIEW';
      renderQueue();
    }});

    function stepQueue(delta) {{
      const filtered = getFilteredItems();
      if (!filtered.length) return;
      const idx = filtered.findIndex((x) => x.baseKey === selectedKey);
      const next = filtered[(idx + delta + filtered.length) % filtered.length];
      selectItem(next.baseKey);
    }}
    document.getElementById('prev-btn').addEventListener('click', () => stepQueue(-1));
    document.getElementById('next-btn').addEventListener('click', () => stepQueue(1));

    document.getElementById('approve-btn').addEventListener('click', () => {{
      const item = ITEMS.find((x) => x.baseKey === selectedKey);
      if (!item || item.error) return;
      const st = getState(item);
      saveItemOverride(item, st.avatarBox, st.focus, st.coverScale);
      renderQueue();
      showToast('Marked overridden -> queued for final output');
    }});

    document.getElementById('reset-item-btn').addEventListener('click', () => {{
      delete overrides[selectedKey];
      persistDrafts();
      renderQueue();
      syncActiveUI();
      showToast('Reset item to auto algorithm');
    }});

    document.getElementById('clear-storage-btn').addEventListener('click', () => {{
      overrides = {{ ...INITIAL_OVERRIDES }};
      localStorage.removeItem(STORAGE_KEY);
      renderQueue();
      syncActiveUI();
      showToast('Cleared unsaved local drafts');
    }});

    function buildExportJson() {{
      return JSON.stringify(overrides, null, 2) + '\\n';
    }}

    document.getElementById('save-btn').addEventListener('click', async () => {{
      const jsonText = buildExportJson();
      if (typeof window.showSaveFilePicker === 'function') {{
        try {{
          const handle = await window.showSaveFilePicker({{
            suggestedName: 'model-icon-overrides.json',
            types: [{{ description: 'JSON', accept: {{ 'application/json': ['.json'] }} }}],
          }});
          const w = await handle.createWritable();
          await w.write(jsonText);
          await w.close();
          showToast('Saved overrides.json');
          return;
        }} catch (err) {{
          if (err && err.name === 'AbortError') return;
        }}
      }}
      const blob = new Blob([jsonText], {{ type: 'application/json' }});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'model-icon-overrides.json';
      a.click();
      URL.revokeObjectURL(url);
      showToast('Downloaded model-icon-overrides.json');
    }});

    document.getElementById('copy-btn').addEventListener('click', async () => {{
      try {{
        await navigator.clipboard.writeText(buildExportJson());
        showToast('Copied overrides JSON');
      }} catch {{
        showToast('Clipboard blocked; use SAVE');
      }}
    }});

    document.getElementById('import-btn').addEventListener('click', () => {{
      document.getElementById('import-file').click();
    }});
    document.getElementById('import-file').addEventListener('change', async (e) => {{
      const f = e.target.files?.[0];
      if (!f) return;
      try {{
        const data = JSON.parse(await f.text());
        if (data && typeof data === 'object') {{
          overrides = {{ ...overrides, ...data }};
          persistDrafts();
          renderQueue();
          syncActiveUI();
          showToast('Imported overrides');
        }}
      }} catch {{
        showToast('Invalid JSON file');
      }}
      e.target.value = '';
    }});

    renderQueue();
    if (selectedKey) selectItem(selectedKey);
  </script>
</body>
</html>"""
    html_path.write_text(doc, encoding="utf-8")


def digest(data):
    return hashlib.sha256(data).hexdigest()


def json_bytes(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode("utf-8")


def atomic_write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        temp_path = Path(tmp.name)
        try:
            tmp.write(data)
            tmp.close()
            os.replace(temp_path, path)
        finally:
            tmp.close()
            temp_path.unlink(missing_ok=True)


def read_json(path, fallback):
    return json.loads(path.read_text(encoding="utf-8")) if path.is_file() else fallback


def validate_override(ov):
    if "avatarBox" in ov:
        x, y, u, v = ov["avatarBox"]
        if not (all(type(n) is int for n in (x, y, u, v)) and 0 <= x < u <= CANVAS_SIZE
                and 0 <= y < v <= CANVAS_SIZE and u - x == v - y):
            raise ValueError("invalid square avatarBox")
    if "focus" in ov and not all(0 <= ov["focus"][k] <= 100 for k in ("x", "y")):
        raise ValueError("invalid focus")
    if not 1 <= ov.get("coverScale", 1) <= 2.5:
        raise ValueError("invalid coverScale")


def analyze(entry, img):
    if img.size != (CANVAS_SIZE, CANVAS_SIZE):
        raise ValueError("expected 1024x1024 capture")
    alpha = np.asarray(img)[:, :, 3]
    bbox = alpha_bbox(alpha)
    if not bbox:
        raise ValueError("empty capture")
    maximum, mean = downsample_alpha(alpha)
    pose = analyze_head_landmarks(entry, bbox, alpha)
    contour = trace_head_alpha_contour(maximum, pose, bbox)
    box, head_pose = compose_adaptive_avatar_box(pose, contour, bbox)
    focus, scale, meta = compute_subject_focus(entry, bbox, box, pose, alpha, mean)
    score = compute_confidence_score(pose, contour, box, alpha, bbox, meta)
    return {
        "rawBBox": list(bbox), "avatarBox": list(box), "focus": focus, "coverScale": scale,
        "method": pose["source"], "confidenceScore": score, "headPose": head_pose, "focusMeta": meta,
    }


def process_item(entry, raw_dir, drafts, ov, thresholds, max_side, cache, version, stats):
    key = make_base_key(entry)
    validate_override(ov)
    raw = (raw_dir / entry["pngFile"]).read_bytes()
    image_id = digest(raw)
    source_id = digest(json_bytes([version, image_id, {**entry, "name": entry.get("id") or entry["name"]}]))
    img = None

    def image():
        nonlocal img
        if img is None:
            with Image.open(io.BytesIO(raw)) as original:
                img = original.convert("RGBA")
        return img

    if cache.get("source") != source_id:
        cache.update(source=source_id, analysis=analyze(entry, image()))
        stats["analyzed"] += 1
    auto = cache["analysis"]
    tier, route = classify_confidence(auto["confidenceScore"], thresholds)
    item = {
        "baseKey": key, "kind": entry["kind"], "index": entry["index"], "name": entry["name"],
        "pngFile": entry["pngFile"], **auto, "confidence": tier, "route": route,
        "reviewStatus": "override" if ov else "unreviewed",
        "thumb": key + ".webp", "avatar": key + ".webp",
    }

    def render(folder, params, create):
        path = drafts / folder / (key + ".webp")
        signature = digest(json_bytes([image_id, version, params]))
        previous = cache.get(folder, {})
        if (previous.get("key") != signature or not path.is_file()
                or digest(path.read_bytes()) != previous.get("hash")):
            out = create()
            buffer = io.BytesIO()
            out.save(buffer, "WEBP", quality=88, method=4)
            data = buffer.getvalue()
            atomic_write(path, data)
            cache[folder] = {"key": signature, "hash": digest(data), "size": list(out.size)}
            stats[folder] += 1
        return cache[folder]["size"], round(path.stat().st_size / 1024, 2)

    box = ov.get("avatarBox", auto["avatarBox"])
    item["renderedBox"] = box
    # Older approvals may include only a crop. Keep their poster anchored to the
    # approved face while retaining the independent automatic result for review.
    if box != auto["avatarBox"] and ("focus" not in ov or "coverScale" not in ov):
        partial = cache.get("partial", {})
        if partial.get("source") != source_id or partial.get("box") != box:
            alpha = np.asarray(image())[:, :, 3]
            pose = analyze_head_landmarks(entry, auto["rawBBox"], alpha)
            focus, scale, _ = compute_subject_focus(entry, auto["rawBBox"], box, pose, alpha, downsample_alpha(alpha)[1])
            partial = cache["partial"] = {"source": source_id, "box": box, "focus": focus, "coverScale": scale}
        item["cropDefaults"] = {"focus": partial["focus"], "coverScale": partial["coverScale"]}
    dims, item["thumbSizeKb"] = render("thumbs", [auto["rawBBox"], max_side],
                                       lambda: make_full_aspect_thumb(image(), auto["rawBBox"], max_side))
    item["thumbWidth"], item["thumbHeight"] = dims
    _, item["avatarSizeKb"] = render("avatars", box, lambda: make_avatar(image(), box))
    if box != auto["avatarBox"]:
        render("auto", auto["avatarBox"], lambda: make_avatar(image(), auto["avatarBox"]))
    return item


def publish(items, overrides, drafts, public, manifest_path, catalog):
    """Preflight every change. Replace files individually, commit the manifest last."""
    previous = read_json(manifest_path, [])
    merged = {(m["kind"], m["index"]): m for m in previous}
    if len(merged) != len(previous):
        raise ValueError("duplicate published model")
    changes = {}
    for item in items:
        key = item["baseKey"]
        ov = overrides.get(key, {})
        if item.get("error") or (item["route"] == "manual-queue" and not ov.get("avatarBox")):
            raise ValueError(f"{key}: capture failed or LOW crop not approved")
        identity = (item["kind"], item["index"])
        if catalog.get(identity) != key:
            raise ValueError(f"{key}: stale model index, recapture before publishing")
        result = {k: item[k] for k in ("kind", "index", "id", "thumb", "avatar", "focus", "coverScale")}
        if item.get("sourceHash"):
            result["sourceHash"] = item["sourceHash"]
        result.update(item.get("cropDefaults", {}))
        for k in ("focus", "coverScale"):
            if k in ov:
                result[k] = ov[k]
        merged[identity] = result
        for field in ("thumb", "avatar"):
            rel = Path(field + "s") / item[field]
            changes[public / rel] = (drafts / rel).read_bytes()

    for identity, item in merged.items():
        for field in ("thumb", "avatar"):
            path = public / (field + "s") / item[field]
            if identity not in catalog or item[field] != catalog[identity] + ".webp":
                raise ValueError(f"model catalog mismatch: {identity}")
            if path not in changes and not path.is_file():
                raise ValueError(f"missing published image: {path}")
    output = [merged[k] for k in sorted(merged)]
    if previous != output:
        changes[manifest_path] = json_bytes(output)
    backups = {}
    try:
        for path, data in changes.items():
            old = path.read_bytes() if path.exists() else None
            if old != data:
                atomic_write(path, data)
                backups[path] = old
    except BaseException:
        for path, old in reversed(backups.items()):
            if old is None:
                path.unlink(missing_ok=True)
            else:
                atomic_write(path, old)
        raise
    return len(output), len(backups)


def model_catalog():
    data_dir = Path(__file__).resolve().parents[1] / "src" / "data"
    return {
        (kind, i): make_base_key(dict(model, kind=kind, index=i))
        for kind in ("live2d", "spine")
        for i, model in enumerate(read_json(data_dir / f"{kind}-models.json", []))
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--captures-dir", required=True)
    parser.add_argument("--out-public-dir", required=True)
    parser.add_argument("--out-manifest", default="")
    parser.add_argument("--overrides", default="")
    parser.add_argument("--review-html", default="")
    parser.add_argument("--queue-manifest", default="")
    parser.add_argument("--drafts-dir", default="")
    parser.add_argument("--thresholds-config", default="")
    parser.add_argument("--high-threshold", type=float, default=None)
    parser.add_argument("--medium-threshold", type=float, default=None)
    parser.add_argument("--stage", choices=("generate", "finalize"), default="generate")
    parser.add_argument("--selection", help="Comma-separated engine:index entries in the active batch")
    parser.add_argument("--scope", type=json.loads, help="UI settings for the active batch")
    parser.add_argument("--max-thumb-side", type=int, default=320)
    args = parser.parse_args()

    started = time.perf_counter()
    thresholds = load_thresholds(args)
    cap_dir = Path(args.captures_dir)
    captures_path = cap_dir / "captures.json"
    raw_dir = cap_dir / "raw"
    captures_bytes = captures_path.read_bytes()
    captures = json.loads(captures_bytes)
    if args.selection is not None:
        selected = set(args.selection.split(","))
        captures = [entry for entry in captures if f"{entry['kind']}:{entry['index']}" in selected]
        if len(captures) != len(selected):
            raise ValueError("missing capture in selected batch")
    if not captures:
        raise ValueError("empty capture list")
    overrides = json.loads(Path(args.overrides).read_text(encoding="utf-8")) if args.overrides else {}
    public = Path(args.out_public_dir)
    manifest_path = Path(args.out_manifest) if args.out_manifest else public / "manifest.json"
    drafts = Path(args.drafts_dir) if args.drafts_dir else cap_dir / "review-drafts"
    queue_path = Path(args.queue_manifest) if args.queue_manifest else cap_dir / "review-queues.json"
    cache_path = drafts / "cache.json"
    if drafts.resolve() == public.resolve():
        raise ValueError("drafts must be separate from published files")
    cache = read_json(cache_path, {})
    version = digest(Path(__file__).read_bytes())
    stats = {"analyzed": 0, "thumbs": 0, "avatars": 0, "auto": 0}
    items, seen = [], set()
    for i, entry in enumerate(captures, 1):
        identity = entry["kind"], entry["index"]
        if identity in seen:
            raise ValueError(f"duplicate capture: {identity}")
        seen.add(identity)
        name = entry.get("name") or f"index-{entry['index']}"
        key = make_base_key(dict(entry, name=name))
        try:
            if entry.get("error") or not entry.get("pngFile"):
                raise ValueError(entry.get("error") or "missing pngFile")
            item = process_item(entry, raw_dir, drafts, overrides.get(key, {}), thresholds,
                                args.max_thumb_side, cache.setdefault(key, {}), version, stats)
        except (OSError, ValueError, KeyError, TypeError) as exc:
            item = {"baseKey": key, "kind": entry["kind"], "index": entry["index"], "name": name,
                    "error": str(exc), "confidenceScore": 0, "confidence": "low", "route": "manual-queue"}
        item["id"] = entry.get("id") or name
        if args.selection is not None and entry.get("fingerprint"):
            item["sourceHash"] = entry["fingerprint"]
        items.append(item)
        print(f"[gen] {i}/{len(captures)} {key} {item.get('error') or item['route']}", flush=True)

    fingerprint = digest(json_bytes([version, digest(captures_bytes), thresholds, args.max_thumb_side, args.scope,
                                     [(m["kind"], m["index"], m["id"]) for m in items],
                                     [cache.get(m["baseKey"], {}).get("source") for m in items]]))
    atomic_write(cache_path, json_bytes(cache))
    if args.stage == "finalize":
        if read_json(queue_path, {}).get("fingerprint") != fingerprint:
            raise ValueError("captures, selection, algorithm or thresholds changed; run Step 01 again")
        count, writes = publish(items, overrides, drafts, public, manifest_path, model_catalog())
        print(f"[publish] total={count} filesChanged={writes}")
    else:
        count = len(read_json(manifest_path, []))

    queues = {label: [m["baseKey"] for m in items if m["route"] == route] for label, route in
              [("autoHigh", "auto"), ("mediumSpotCheck", "spot-check"), ("lowManualQueue", "manual-queue")]}
    queues["override"] = [m["baseKey"] for m in items if m.get("reviewStatus") == "override"]
    summary = {"total": len(items), "published": count, "high": len(queues["autoHigh"]),
               "mediumSpotCheck": len(queues["mediumSpotCheck"]), "lowManualQueue": len(queues["lowManualQueue"]),
               "override": len(queues["override"]), "errors": sum("error" in m for m in items)}
    report = {"fingerprint": fingerprint, "captureHash": digest(captures_bytes), "thresholds": thresholds,
              "scope": args.scope,
              "summary": summary, "queues": queues, "items": items, "stats": stats}
    atomic_write(queue_path, json_bytes(report))
    if args.review_html:
        build_review_html(items, raw_dir, drafts, Path(args.review_html), thresholds, overrides)
    print(f"[done] {args.stage} {time.perf_counter() - started:.2f}s {stats} {summary}")


if __name__ == "__main__":
    main()
