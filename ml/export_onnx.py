import argparse
from pathlib import Path

import numpy as np
import onnx
import onnxruntime as ort
import torch

from model import WallUNet


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--ckpt", default="ml/checkpoints/best_unet.pt")
    parser.add_argument("--out", default="public/models/unet_walls.onnx")
    args = parser.parse_args()

    ckpt = torch.load(args.ckpt, map_location="cpu", weights_only=True)
    model = WallUNet(base_ch=16)
    model.load_state_dict(ckpt["model_state"])
    model.eval()

    dummy = torch.randn(1, 1, 256, 256, dtype=torch.float32)
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)

    torch.onnx.export(
        model,
        dummy,
        str(out_path),
        input_names=["input"],
        output_names=["logits"],
        opset_version=17,
        do_constant_folding=True,
        dynamo=False,
    )

    # Ensure single self-contained ONNX file (no external .data sidecar)
    onnx_model = onnx.load(str(out_path))
    onnx.checker.check_model(onnx_model)
    onnx.save(onnx_model, str(out_path))

    size_mb = out_path.stat().st_size / (1024 * 1024)
    print(f"Exported ONNX to {out_path} ({size_mb:.2f} MB)")
    assert size_mb < 25.0, f"ONNX file exceeds 25 MB limit: {size_mb:.2f} MB"

    with torch.no_grad():
        torch_out = model(dummy).numpy()

    sess = ort.InferenceSession(str(out_path), providers=["CPUExecutionProvider"])
    ort_out = sess.run(["logits"], {"input": dummy.numpy()})[0]
    max_diff = float(np.max(np.abs(torch_out - ort_out)))
    print(f"PyTorch vs ONNX Runtime max abs diff: {max_diff:.6f}")
    assert max_diff < 1e-3, f"ONNX numerical mismatch: {max_diff}"


if __name__ == "__main__":
    main()
