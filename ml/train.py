import argparse
import csv
import os
import random
import time
from pathlib import Path

import cv2
import numpy as np
import torch
import torch.nn as nn
from torch.utils.data import DataLoader, Dataset

from model import WallUNet


class FloorPlanDataset(Dataset):
    def __init__(self, split_dir: Path, augment: bool = False):
        self.img_paths = sorted((split_dir / "images").glob("*.png"))
        self.mask_paths = sorted((split_dir / "masks").glob("*.png"))
        assert len(self.img_paths) == len(self.mask_paths) and len(self.img_paths) > 0
        self.augment = augment

    def __len__(self) -> int:
        return len(self.img_paths)

    def __getitem__(self, idx: int):
        img = cv2.imread(str(self.img_paths[idx]), cv2.IMREAD_GRAYSCALE)
        mask = cv2.imread(str(self.mask_paths[idx]), cv2.IMREAD_GRAYSCALE)

        if self.augment:
            k = random.randint(0, 3)
            if k > 0:
                img = np.rot90(img, k).copy()
                mask = np.rot90(mask, k).copy()
            if random.random() < 0.5:
                img = np.fliplr(img).copy()
                mask = np.fliplr(mask).copy()
            if random.random() < 0.4:
                alpha = random.uniform(0.88, 1.12)
                beta = random.uniform(-14, 14)
                img = np.clip(img.astype(np.float32) * alpha + beta, 0, 255).astype(np.uint8)

        x = torch.from_numpy(img.astype(np.float32) / 255.0).unsqueeze(0)
        y = torch.from_numpy((mask > 127).astype(np.float32)).unsqueeze(0)
        return x, y


def soft_dice_loss(logits: torch.Tensor, targets: torch.Tensor, eps: float = 1e-6) -> torch.Tensor:
    probs = torch.sigmoid(logits)
    inter = (probs * targets).sum(dim=(1, 2, 3))
    union = probs.sum(dim=(1, 2, 3)) + targets.sum(dim=(1, 2, 3))
    dice = (2.0 * inter + eps) / (union + eps)
    return 1.0 - dice.mean()


def batch_iou(logits: torch.Tensor, targets: torch.Tensor) -> float:
    preds = (torch.sigmoid(logits) >= 0.5).float()
    inter = (preds * targets).sum().item()
    union = ((preds + targets) > 0).float().sum().item()
    return inter / max(union, 1.0)


def save_training_curve(rows, out_path: Path):
    w, h = 640, 360
    canvas = np.full((h, w, 3), 255, dtype=np.uint8)
    pad = 45
    cv2.rectangle(canvas, (pad, pad), (w - pad, h - pad), (210, 215, 225), 1)
    if len(rows) < 2:
        cv2.imwrite(str(out_path), canvas)
        return

    max_ep = max(r["epoch"] for r in rows)
    def to_pt(ep, val):
        px = int(pad + (ep - 1) / max(1, max_ep - 1) * (w - 2 * pad))
        py = int(h - pad - max(0.0, min(1.0, val)) * (h - 2 * pad))
        return (px, py)

    for i in range(1, len(rows)):
        cv2.line(canvas, to_pt(rows[i - 1]["epoch"], rows[i - 1]["val_iou"]), to_pt(rows[i]["epoch"], rows[i]["val_iou"]), (220, 80, 30), 2)
        cv2.line(canvas, to_pt(rows[i - 1]["epoch"], min(1.0, rows[i - 1]["train_loss"])), to_pt(rows[i]["epoch"], min(1.0, rows[i]["train_loss"])), (60, 140, 60), 2)

    cv2.putText(canvas, "Val IoU (blue) & Train Loss (green)", (pad, 26), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (30, 40, 55), 1)
    cv2.imwrite(str(out_path), canvas)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--data-dir", default="ml/data")
    parser.add_argument("--epochs", type=int, default=16)
    parser.add_argument("--batch-size", type=int, default=16)
    parser.add_argument("--max-minutes", type=float, default=20.0)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--resume", action="store_true", help="Resume from ml/checkpoints/best_unet.pt if present")
    args = parser.parse_args()

    torch.manual_seed(args.seed)
    np.random.seed(args.seed)
    random.seed(args.seed)
    torch.set_num_threads(os.cpu_count() or 4)

    data_root = Path(args.data_dir)
    train_ds = FloorPlanDataset(data_root / "train", augment=True)
    val_ds = FloorPlanDataset(data_root / "val", augment=False)

    train_loader = DataLoader(train_ds, batch_size=args.batch_size, shuffle=True, num_workers=0)
    val_loader = DataLoader(val_ds, batch_size=args.batch_size, shuffle=False, num_workers=0)

    model = WallUNet(base_ch=16)
    param_count = sum(p.numel() for p in model.parameters())
    print(f"WallUNet params: {param_count:,} | CPU threads: {torch.get_num_threads()}")

    bce = nn.BCEWithLogitsLoss()
    opt = torch.optim.Adam(model.parameters(), lr=1e-3)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=args.epochs)

    ckpt_dir = Path("ml/checkpoints")
    ckpt_dir.mkdir(parents=True, exist_ok=True)
    best_path = ckpt_dir / "best_unet.pt"

    best_iou = -1.0
    stale_epochs = 0
    start_epoch = 1
    elapsed_offset_min = 0.0
    log_rows = []

    if args.resume and best_path.exists():
        ck = torch.load(best_path, map_location="cpu", weights_only=True)
        model.load_state_dict(ck["model_state"])
        best_iou = float(ck.get("val_iou", -1.0))
        prev_epoch = int(ck.get("epoch", 0))
        elapsed_offset_min = float(ck.get("elapsed_min", 0.0))
        start_epoch = prev_epoch + 1
        for _ in range(prev_epoch):
            sched.step()
        log_rows.append({
            "epoch": prev_epoch,
            "train_loss": 0.0,
            "val_loss": 0.0,
            "val_iou": round(best_iou, 5),
            "elapsed_min": round(elapsed_offset_min, 2),
        })
        print(f"Resumed {best_path} from epoch {prev_epoch} (val_iou={best_iou:.4f}, elapsed={elapsed_offset_min:.2f} min)")

    start_time = time.time()
    max_seconds = args.max_minutes * 60.0

    for epoch in range(start_epoch, args.epochs + 1):
        if time.time() - start_time > max_seconds:
            print(f"Time budget ({args.max_minutes} min) reached; stopping at epoch {epoch - 1}.")
            break

        model.train()
        train_loss_sum = 0.0
        n_batches = 0
        for x, y in train_loader:
            if time.time() - start_time > max_seconds:
                break
            opt.zero_grad()
            logits = model(x)
            loss = 0.5 * bce(logits, y) + 0.5 * soft_dice_loss(logits, y)
            loss.backward()
            opt.step()
            train_loss_sum += loss.item()
            n_batches += 1

        sched.step()
        train_loss = train_loss_sum / max(1, n_batches)

        model.eval()
        val_inter = 0.0
        val_union = 0.0
        val_loss_sum = 0.0
        with torch.no_grad():
            for x, y in val_loader:
                logits = model(x)
                loss = 0.5 * bce(logits, y) + 0.5 * soft_dice_loss(logits, y)
                val_loss_sum += loss.item()
                preds = (torch.sigmoid(logits) >= 0.5).float()
                val_inter += (preds * y).sum().item()
                val_union += ((preds + y) > 0).float().sum().item()

        val_iou = val_inter / max(1.0, val_union)
        val_loss = val_loss_sum / max(1, len(val_loader))
        elapsed_min = elapsed_offset_min + (time.time() - start_time) / 60.0

        print(
            f"Epoch {epoch:02d}/{args.epochs} | train_loss={train_loss:.4f} | val_loss={val_loss:.4f} | val_iou={val_iou:.4f} | {elapsed_min:.1f} min"
        )
        log_rows.append({
            "epoch": epoch,
            "train_loss": round(train_loss, 5),
            "val_loss": round(val_loss, 5),
            "val_iou": round(val_iou, 5),
            "elapsed_min": round(elapsed_min, 2),
        })

        if val_iou > best_iou + 1e-4:
            best_iou = val_iou
            stale_epochs = 0
            torch.save(
                {
                    "model_state": model.state_dict(),
                    "epoch": epoch,
                    "val_iou": val_iou,
                    "elapsed_min": elapsed_min,
                    "seed": args.seed,
                },
                best_path,
            )
        else:
            stale_epochs += 1
            if stale_epochs >= 3:
                print(f"Early stopping after {stale_epochs} stale epochs.")
                break

    with open("ml/train_log.csv", "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=["epoch", "train_loss", "val_loss", "val_iou", "elapsed_min"])
        writer.writeheader()
        writer.writerows(log_rows)

    save_training_curve(log_rows, Path("ml/train_curve.png"))
    print(f"Training complete. Best val IoU = {best_iou:.4f}. Saved {best_path}")


if __name__ == "__main__":
    main()
