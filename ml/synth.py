import argparse
import json
import math
import os
import random
from pathlib import Path
from typing import List, Tuple

import cv2
import numpy as np


ROOM_LABELS = [
    "Living", "Kitchen", "Bed 1", "Bed 2", "Bath", "Hall", "Dining", "Study", "Utility"
]


def split_rect_bsp(
    rng: random.Random,
    x: int,
    y: int,
    w: int,
    h: int,
    min_size: int = 88,
    depth: int = 0,
    max_depth: int = 3,
) -> List[Tuple[int, int, int, int]]:
    can_split_h = h >= min_size * 2
    can_split_v = w >= min_size * 2
    if depth >= max_depth or (not can_split_h and not can_split_v):
        return [(x, y, w, h)]
    if depth >= 2 and rng.random() < 0.25:
        return [(x, y, w, h)]

    if can_split_h and can_split_v:
        split_vert = w > h * 1.15 or (h <= w * 1.15 and rng.random() < 0.5)
    else:
        split_vert = can_split_v

    if split_vert:
        cut = rng.randint(min_size, w - min_size)
        return split_rect_bsp(rng, x, y, cut, h, min_size, depth + 1, max_depth) + split_rect_bsp(
            rng, x + cut, y, w - cut, h, min_size, depth + 1, max_depth
        )
    else:
        cut = rng.randint(min_size, h - min_size)
        return split_rect_bsp(rng, x, y, w, cut, min_size, depth + 1, max_depth) + split_rect_bsp(
            rng, x, y + cut, w, h - cut, min_size, depth + 1, max_depth
        )


def generate_plan_pair(rng: random.Random, np_rng: np.random.Generator):
    size = 512
    blueprint_mode = rng.random() < 0.14

    if blueprint_mode:
        bg_color = (rng.randint(120, 165), rng.randint(50, 90), rng.randint(15, 45))  # BGR navy blue
        wall_color = (rng.randint(225, 255), rng.randint(225, 255), rng.randint(225, 255))
        annot_color = (195, 215, 240)
    else:
        base = rng.randint(232, 255)
        bg_color = (base - rng.randint(0, 10), base - rng.randint(0, 8), base)
        dark = rng.randint(12, 65)
        wall_color = (dark, dark + rng.randint(0, 12), dark + rng.randint(0, 15))
        annot_color = (rng.randint(95, 155), rng.randint(95, 155), rng.randint(95, 155))

    img = np.full((size, size, 3), bg_color, dtype=np.uint8)
    mask = np.zeros((size, size), dtype=np.uint8)

    margin_x = rng.randint(46, 86)
    margin_y = rng.randint(46, 86)
    plan_w = size - 2 * margin_x
    plan_h = size - 2 * margin_y
    wall_t = rng.randint(6, 13)

    rooms = split_rect_bsp(rng, margin_x, margin_y, plan_w, plan_h, min_size=84, max_depth=3)

    # Optional colored floor tints or hatching
    use_room_tints = (not blueprint_mode) and rng.random() < 0.35
    for idx, (rx, ry, rw, rh) in enumerate(rooms):
        if use_room_tints:
            tint = (
                rng.randint(215, 248),
                rng.randint(220, 250),
                rng.randint(220, 252),
            )
            cv2.rectangle(img, (rx, ry), (rx + rw, ry + rh), tint, -1)
        elif rng.random() < 0.15:
            # Subtle tile hatching inside room
            step = rng.randint(14, 24)
            for gx in range(rx + step, rx + rw, step):
                cv2.line(img, (gx, ry), (gx, ry + rh), (218, 222, 228), 1)
            for gy in range(ry + step, ry + rh, step):
                cv2.line(img, (rx, gy), (rx + rw, gy), (218, 222, 228), 1)

    # Draw walls into both img and wall-only mask
    for rx, ry, rw, rh in rooms:
        cv2.rectangle(img, (rx, ry), (rx + rw, ry + rh), wall_color, wall_t)
        cv2.rectangle(mask, (rx, ry), (rx + rw, ry + rh), 255, wall_t)

    # Punch doors (gaps + optional swing arcs) and windows (thin double lines)
    for rx, ry, rw, rh in rooms:
        # Door on bottom or right edge if room is large enough
        if rw > 95 and rng.random() < 0.7:
            door_w = rng.randint(22, 34)
            dx = rng.randint(rx + 18, rx + rw - door_w - 18)
            dy = ry + rh
            # Clear wall gap in BOTH img and mask
            cv2.rectangle(
                img,
                (dx, dy - wall_t // 2 - 2),
                (dx + door_w, dy + wall_t // 2 + 2),
                bg_color,
                -1,
            )
            cv2.rectangle(
                mask,
                (dx, dy - wall_t // 2 - 2),
                (dx + door_w, dy + wall_t // 2 + 2),
                0,
                -1,
            )
            # Draw door leaf + optional arc ONLY on img (never in wall mask!)
            cv2.line(img, (dx, dy), (dx, dy - door_w), annot_color, 1)
            if rng.random() < 0.75:
                cv2.ellipse(
                    img,
                    (dx, dy),
                    (door_w, door_w),
                    0,
                    270,
                    360,
                    annot_color,
                    1,
                )

        # Window on top or left edge
        if rw > 105 and rng.random() < 0.55:
            win_w = rng.randint(28, 48)
            wx = rng.randint(rx + 18, rx + rw - win_w - 18)
            wy = ry
            cv2.rectangle(
                img,
                (wx, wy - wall_t // 2 - 1),
                (wx + win_w, wy + wall_t // 2 + 1),
                bg_color,
                -1,
            )
            cv2.rectangle(
                mask,
                (wx, wy - wall_t // 2 - 1),
                (wx + win_w, wy + wall_t // 2 + 1),
                0,
                -1,
            )
            cv2.line(img, (wx, wy - 2), (wx + win_w, wy - 2), wall_color, 1)
            cv2.line(img, (wx, wy + 2), (wx + win_w, wy + 2), wall_color, 1)

    # Furniture rectangles + text labels inside rooms (only in img, NOT mask)
    for idx, (rx, ry, rw, rh) in enumerate(rooms):
        if rw > 95 and rh > 95 and rng.random() < 0.65:
            fw = rng.randint(22, max(24, rw // 3))
            fh = rng.randint(18, max(20, rh // 3))
            fx = rng.randint(rx + wall_t + 6, rx + rw - fw - wall_t - 6)
            fy = rng.randint(ry + wall_t + 6, ry + rh - fh - wall_t - 6)
            cv2.rectangle(img, (fx, fy), (fx + fw, fy + fh), annot_color, 1)

        if rng.random() < 0.85:
            label = ROOM_LABELS[idx % len(ROOM_LABELS)]
            cx = rx + rw // 2 - 22
            cy = ry + rh // 2
            cv2.putText(
                img,
                label,
                (max(rx + 8, cx), cy),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.38,
                annot_color,
                1,
                cv2.LINE_AA,
            )
            if rng.random() < 0.6:
                dim_txt = f"{rw/50:.1f}x{rh/50:.1f}m"
                cv2.putText(
                    img,
                    dim_txt,
                    (max(rx + 8, cx - 2), cy + 14),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.32,
                    annot_color,
                    1,
                    cv2.LINE_AA,
                )

    # Outer dimension lines with ticks
    if rng.random() < 0.8:
        dim_y = max(16, margin_y - 22)
        cv2.line(img, (margin_x, dim_y), (margin_x + plan_w, dim_y), annot_color, 1)
        cv2.line(img, (margin_x, dim_y - 5), (margin_x, dim_y + 5), annot_color, 1)
        cv2.line(img, (margin_x + plan_w, dim_y - 5), (margin_x + plan_w, dim_y + 5), annot_color, 1)
        cv2.putText(
            img,
            f"{plan_w/50:.1f} m",
            (size // 2 - 20, dim_y - 5),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.38,
            annot_color,
            1,
        )

    # Slight rotation + perspective warp applied identically to img and mask
    if rng.random() < 0.55:
        angle = rng.uniform(-3.0, 3.0)
        M_rot = cv2.getRotationMatrix2D((size / 2, size / 2), angle, 1.0)
        img = cv2.warpAffine(img, M_rot, (size, size), borderValue=bg_color)
        mask = cv2.warpAffine(mask, M_rot, (size, size), flags=cv2.INTER_NEAREST, borderValue=0)

    if rng.random() < 0.25:
        jitter = 10.0
        src = np.float32([[0, 0], [size, 0], [size, size], [0, size]])
        dst = src + np.float32(
            [[rng.uniform(-jitter, jitter), rng.uniform(-jitter, jitter)] for _ in range(4)]
        )
        Mp = cv2.getPerspectiveTransform(src, dst)
        img = cv2.warpPerspective(img, Mp, (size, size), borderValue=bg_color)
        mask = cv2.warpPerspective(mask, Mp, (size, size), flags=cv2.INTER_NEAREST, borderValue=0)

    # Downscale 512 -> 256 with INTER_AREA
    img_256 = cv2.resize(img, (256, 256), interpolation=cv2.INTER_AREA)
    mask_256 = cv2.resize(mask, (256, 256), interpolation=cv2.INTER_AREA)
    _, mask_256 = cv2.threshold(mask_256, 80, 255, cv2.THRESH_BINARY)

    # Blur, noise, and JPEG artifacts on img_256 only
    if rng.random() < 0.4:
        img_256 = cv2.GaussianBlur(img_256, (3, 3), 0)
    if rng.random() < 0.6:
        sigma = rng.uniform(2.0, 8.0)
        noise = np_rng.normal(0, sigma, img_256.shape)
        img_256 = np.clip(img_256.astype(np.float32) + noise, 0, 255).astype(np.uint8)
    if rng.random() < 0.7:
        q = rng.randint(58, 94)
        _, enc = cv2.imencode(".jpg", img_256, [int(cv2.IMWRITE_JPEG_QUALITY), q])
        img_256 = cv2.imdecode(enc, cv2.IMREAD_COLOR)

    # Ground-truth room count & interior area at 256 scale
    gt_interior_area_256 = sum(
        max(0, (rw - wall_t) * (rh - wall_t)) / 4.0 for (_, _, rw, rh) in rooms
    )
    return img_256, mask_256, len(rooms), float(gt_interior_area_256)


def generate_split(out_dir: Path, count: int, seed: int):
    img_dir = out_dir / "images"
    mask_dir = out_dir / "masks"
    img_dir.mkdir(parents=True, exist_ok=True)
    mask_dir.mkdir(parents=True, exist_ok=True)

    rng = random.Random(seed)
    np_rng = np.random.default_rng(seed)
    meta = []

    for i in range(count):
        img_256, mask_256, room_count, area_256 = generate_plan_pair(rng, np_rng)
        fname = f"{i:05d}.png"
        cv2.imwrite(str(img_dir / fname), img_256)
        cv2.imwrite(str(mask_dir / fname), mask_256)
        meta.append({
            "file": fname,
            "room_count": room_count,
            "interior_area_256": area_256,
        })

    with open(out_dir / "meta.json", "w", encoding="utf-8") as f:
        json.dump({"seed": seed, "count": count, "items": meta}, f)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--data-dir", default="ml/data")
    parser.add_argument("--train", type=int, default=1500)
    parser.add_argument("--val", type=int, default=300)
    parser.add_argument("--test", type=int, default=400)
    parser.add_argument("--train-seed", type=int, default=42)
    parser.add_argument("--val-seed", type=int, default=1042)
    parser.add_argument("--test-seed", type=int, default=2042)
    args = parser.parse_args()

    root = Path(args.data_dir)
    print(f"Generating train={args.train}, val={args.val}, test={args.test} into {root}...")
    generate_split(root / "train", args.train, args.train_seed)
    generate_split(root / "val", args.val, args.val_seed)
    generate_split(root / "test", args.test, args.test_seed)
    print("Synthetic dataset generation complete.")


if __name__ == "__main__":
    main()
