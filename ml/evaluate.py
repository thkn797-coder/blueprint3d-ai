import argparse
import json
import time
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort
import torch


def clean_binary_mask(mask: np.ndarray) -> np.ndarray:
    k_close = cv2.getStructuringElement(cv2.MORPH_RECT, (3, 3))
    # Avoid even-sized (e.g. 2x2) MORPH_OPEN because OpenCV shifts the mask by (+1, +1) px.
    return cv2.morphologyEx(mask, cv2.MORPH_CLOSE, k_close)


def evaluate_mask_quality(mask: np.ndarray):
    total = mask.shape[0] * mask.shape[1]
    fg_ratio = float(cv2.countNonZero(mask)) / max(1, total)
    contours, hierarchy = cv2.findContours(mask.copy(), cv2.RETR_CCOMP, cv2.CHAIN_APPROX_SIMPLE)
    min_room_area = max(225.0, total * 0.0055)
    room_count = 0
    if hierarchy is not None:
        h = hierarchy[0]
        for i in range(len(contours)):
            if h[i][3] >= 0:
                area = cv2.contourArea(contours[i])
                if min_room_area <= area < total * 0.9:
                    room_count += 1
    score = (50 - abs(fg_ratio - 0.14) * 80) if 0.03 <= fg_ratio <= 0.40 else -40
    score += (40 + min(room_count, 12) * 5) if room_count >= 1 else -50
    return score


def baseline_segment(img_bgr: np.ndarray) -> np.ndarray:
    gray = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY)
    blurred = cv2.GaussianBlur(gray, (3, 3), 0)
    mean_val = float(np.mean(blurred))

    # 1. Otsu
    flag = (cv2.THRESH_BINARY | cv2.THRESH_OTSU) if mean_val < 110 else (cv2.THRESH_BINARY_INV | cv2.THRESH_OTSU)
    _, m_otsu = cv2.threshold(blurred, 0, 255, flag)
    m_otsu = clean_binary_mask(m_otsu)

    # 2. Adaptive
    atype = cv2.THRESH_BINARY if mean_val < 110 else cv2.THRESH_BINARY_INV
    m_adap = cv2.adaptiveThreshold(blurred, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, atype, 21, 7)
    m_adap = clean_binary_mask(m_adap)

    # 3. Dark-line
    hsv = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2HSV)
    if mean_val < 110:
        m_dark = cv2.inRange(hsv, np.array([0, 0, 175]), np.array([180, 90, 255]))
    else:
        m_dark = cv2.inRange(hsv, np.array([0, 0, 0]), np.array([180, 255, 115]))
    m_dark = clean_binary_mask(m_dark)

    candidates = [
        (evaluate_mask_quality(m_otsu), m_otsu),
        (evaluate_mask_quality(m_adap), m_adap),
        (evaluate_mask_quality(m_dark), m_dark),
    ]
    candidates.sort(key=lambda x: x[0], reverse=True)
    return candidates[0][1]


def count_rooms_and_area(mask: np.ndarray):
    # Bridge door gaps (~11..17 px at 256 scale) before RETR_CCOMP room counting
    k_door = cv2.getStructuringElement(cv2.MORPH_RECT, (19, 19))
    closed = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, k_door)
    total = mask.shape[0] * mask.shape[1]
    min_room_area = max(225.0, total * 0.0055)
    contours, hierarchy = cv2.findContours(closed, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_SIMPLE)
    rooms = 0
    area_sum = 0.0
    if hierarchy is not None:
        h = hierarchy[0]
        for i in range(len(contours)):
            if h[i][3] >= 0:
                area = cv2.contourArea(contours[i])
                if min_room_area <= area < total * 0.88:
                    rooms += 1
                    area_sum += area
    return rooms, area_sum


def pixel_metrics(pred_bin: np.ndarray, gt_bin: np.ndarray):
    tp = float(np.logical_and(pred_bin, gt_bin).sum())
    fp = float(np.logical_and(pred_bin, ~gt_bin).sum())
    fn = float(np.logical_and(~pred_bin, gt_bin).sum())
    iou = tp / max(1.0, tp + fp + fn)
    prec = tp / max(1.0, tp + fp)
    rec = tp / max(1.0, tp + fn)
    f1 = (2 * prec * rec) / max(1e-9, prec + rec)
    return iou, f1, prec, rec


def save_failure_strip(img_bgr, gt_mask, base_mask, unet_mask, out_path: Path):
    gt_c = cv2.cvtColor(gt_mask, cv2.COLOR_GRAY2BGR)
    base_c = cv2.cvtColor(base_mask, cv2.COLOR_GRAY2BGR)
    unet_c = cv2.cvtColor(unet_mask, cv2.COLOR_GRAY2BGR) if unet_mask is not None else np.zeros_like(img_bgr)
    strip = np.hstack([img_bgr, gt_c, base_c, unet_c])
    cv2.imwrite(str(out_path), strip)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--data-dir", default="ml/data")
    parser.add_argument("--onnx", default="public/models/unet_walls.onnx")
    parser.add_argument("--ckpt", default="ml/checkpoints/best_unet.pt")
    parser.add_argument("--out-json", default="public/results.json")
    parser.add_argument("--failures-dir", default="public/failures")
    args = parser.parse_args()

    test_dir = Path(args.data_dir) / "test"
    with open(test_dir / "meta.json", "r", encoding="utf-8") as f:
        meta = json.load(f)

    sess = None
    onnx_path = Path(args.onnx)
    if onnx_path.exists():
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 1
        sess = ort.InferenceSession(str(onnx_path), opts, providers=["CPUExecutionProvider"])

    ckpt_info = {}
    if Path(args.ckpt).exists():
        ck = torch.load(args.ckpt, map_location="cpu", weights_only=True)
        ckpt_info = {
            "epochsTrained": int(ck.get("epoch", 0)),
            "trainingMinutes": round(float(ck.get("elapsed_min", 0.0)), 2),
        }

    base_stats = []
    unet_stats = []
    failures_dir = Path(args.failures_dir)
    failures_dir.mkdir(parents=True, exist_ok=True)

    items = meta["items"]
    for idx, item in enumerate(items):
        fname = item["file"]
        img_bgr = cv2.imread(str(test_dir / "images" / fname), cv2.IMREAD_COLOR)
        gt_mask = cv2.imread(str(test_dir / "masks" / fname), cv2.IMREAD_GRAYSCALE)
        gt_bin = gt_mask > 127
        gt_rooms = int(item["room_count"])
        gt_area = max(1.0, float(item["interior_area_256"]))

        # Baseline
        t0 = time.perf_counter()
        b_mask = baseline_segment(img_bgr)
        b_ms = (time.perf_counter() - t0) * 1000.0
        b_iou, b_f1, b_prec, b_rec = pixel_metrics(b_mask > 127, gt_bin)
        b_rooms, b_area = count_rooms_and_area(b_mask)
        b_area_err = abs(b_area - gt_area) / gt_area * 100.0
        base_stats.append((idx, b_iou, b_f1, b_prec, b_rec, b_rooms == gt_rooms, b_area_err, b_ms, img_bgr, gt_mask, b_mask))

        # U-Net ONNX
        u_mask = None
        if sess is not None:
            t1 = time.perf_counter()
            gray = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255.0
            inp = gray[np.newaxis, np.newaxis, :, :]
            logits = sess.run(["logits"], {"input": inp})[0][0, 0]
            probs = 1.0 / (1.0 + np.exp(-logits))
            u_mask = (probs >= 0.5).astype(np.uint8) * 255
            u_ms = (time.perf_counter() - t1) * 1000.0
            u_iou, u_f1, u_prec, u_rec = pixel_metrics(u_mask > 127, gt_bin)
            u_rooms, u_area = count_rooms_and_area(u_mask)
            u_area_err = abs(u_area - gt_area) / gt_area * 100.0
            unet_stats.append((idx, u_iou, u_f1, u_prec, u_rec, u_rooms == gt_rooms, u_area_err, u_ms, u_mask))

    def summarize(stats):
        return {
            "iou": round(float(np.mean([s[1] for s in stats])), 4),
            "f1": round(float(np.mean([s[2] for s in stats])), 4),
            "precision": round(float(np.mean([s[3] for s in stats])), 4),
            "recall": round(float(np.mean([s[4] for s in stats])), 4),
            "roomCountAccuracy": round(float(np.mean([1.0 if s[5] else 0.0 for s in stats])), 4),
            "areaMapePct": round(float(np.mean([s[6] for s in stats])), 2),
            "meanMsCpu": round(float(np.mean([s[7] for s in stats])), 2),
        }

    failures = []
    base_sorted = sorted(base_stats, key=lambda s: s[1])[:5]
    for rank, s in enumerate(base_sorted):
        idx = s[0]
        u_m = unet_stats[idx][8] if unet_stats else None
        out_img = failures_dir / f"baseline_worst_{rank + 1}.png"
        save_failure_strip(s[8], s[9], s[10], u_m, out_img)
        failures.append({
            "method": "Baseline",
            "caseIndex": rank,
            "iou": round(float(s[1]), 4),
            "imagePath": f"/failures/baseline_worst_{rank + 1}.png",
        })

    if unet_stats:
        unet_sorted = sorted(unet_stats, key=lambda s: s[1])[:5]
        for rank, s in enumerate(unet_sorted):
            idx = s[0]
            b_row = base_stats[idx]
            out_img = failures_dir / f"unet_worst_{rank + 1}.png"
            save_failure_strip(b_row[8], b_row[9], b_row[10], s[8], out_img)
            failures.append({
                "method": "U-Net",
                "caseIndex": rank,
                "iou": round(float(s[1]), 4),
                "imagePath": f"/failures/unet_worst_{rank + 1}.png",
            })

    payload = {
        "datasetNote": f"Synthetic, held-out test split of {len(items)} images (256x256)",
        "testSize": len(items),
        "seeds": {"train": 42, "val": 1042, "test": meta["seed"]},
        "epochsTrained": ckpt_info.get("epochsTrained", 0),
        "trainingMinutes": ckpt_info.get("trainingMinutes", 0),
        "unetStatus": "U-Net trained & evaluated" if unet_stats else "U-Net not trained",
        "baseline": summarize(base_stats),
        "unet": summarize(unet_stats) if unet_stats else None,
        "failures": failures,
    }

    out_json = Path(args.out_json)
    out_json.parent.mkdir(parents=True, exist_ok=True)
    with open(out_json, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)

    print("Evaluation summary written to", out_json)
    print(json.dumps({"baseline": payload["baseline"], "unet": payload["unet"]}, indent=2))


if __name__ == "__main__":
    main()
