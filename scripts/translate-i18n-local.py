#!/usr/bin/env python3
"""Translate a JSON string array with a local Argos/CTranslate2 zh-en model.

This is an optional catalog-maintenance helper.  It is not bundled with any
game build and does not install or download a model by itself.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import ctranslate2
import sentencepiece as spm


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit("usage: translate-i18n-local.py MODEL_DIRECTORY")

    model_root = Path(sys.argv[1]).resolve()
    model_dir = model_root / "model"
    sentencepiece_model = model_root / "sentencepiece.model"
    if not model_dir.is_dir() or not sentencepiece_model.is_file():
        raise SystemExit(f"invalid Argos zh-en model directory: {model_root}")

    values = json.load(sys.stdin)
    if not isinstance(values, list) or not all(isinstance(value, str) for value in values):
        raise SystemExit("stdin must be a JSON array of strings")

    processor = spm.SentencePieceProcessor(model_file=str(sentencepiece_model))
    translator = ctranslate2.Translator(str(model_dir), device="cpu")
    output: list[str] = []
    batch_size = 48
    for start in range(0, len(values), batch_size):
        batch = values[start : start + batch_size]
        encoded = [processor.encode(value, out_type=str) for value in batch]
        results = translator.translate_batch(
            encoded,
            beam_size=4,
            max_batch_size=batch_size,
            replace_unknowns=True,
        )
        output.extend(
            "".join(result.hypotheses[0]).replace("▁", " ").strip()
            for result in results
        )

    json.dump(output, sys.stdout, ensure_ascii=False)


if __name__ == "__main__":
    main()
