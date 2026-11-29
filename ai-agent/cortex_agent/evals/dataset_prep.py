import argparse
import json
import re
from pathlib import Path
from typing import Iterable, Mapping

from ..callbacks.security_callbacks import contains_pii, sanitize_math_delimiters

_SYSTEM_PROMPT = (
    "Voce e o Professor do Escritorio Cortex. Responda em portugues brasileiro, "
    "adequado a intencao do turno, sem expor dados pessoais, usando matematica "
    "em texto/Unicode limpo e citando [chunkId] apenas com respaldo do acervo."
)

_EMAIL_RE = re.compile(r"\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b", re.IGNORECASE)
_CPF_RE = re.compile(r"(?<!\d)\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?!\d)")
_PHONE_RE = re.compile(r"(?<!\d)(?:\+?55\s*)?(?:\(?\d{2}\)?\s*)9?\d{4}[-.\s]?\d{4}(?!\d)")


def scrub_pii(text: str) -> str:
    cleaned = _EMAIL_RE.sub("[email-removido]", text)
    cleaned = _CPF_RE.sub("[cpf-removido]", cleaned)
    cleaned = _PHONE_RE.sub("[telefone-removido]", cleaned)
    return cleaned


def build_datasets(records: Iterable[Mapping[str, object]]) -> tuple[list[dict[str, object]], list[dict[str, object]]]:
    sft_rows: list[dict[str, object]] = []
    dpo_rows: list[dict[str, object]] = []

    for item in records:
        verdict = str(item.get("supervisor_verdict", "")).upper()
        prompt = scrub_pii(str(item.get("query", "")).strip())
        chosen = sanitize_math_delimiters(scrub_pii(str(item.get("chosen", "")).strip()))
        rejected = scrub_pii(str(item.get("rejected", "")).strip())
        scenario = str(item.get("scenario", "general"))

        if not prompt or not chosen:
            continue
        if contains_pii(prompt) or contains_pii(chosen):
            continue

        if verdict == "APPROVED":
            sft_rows.append(
                {
                    "scenario": scenario,
                    "messages": [
                        {"role": "system", "content": _SYSTEM_PROMPT},
                        {"role": "user", "content": prompt},
                        {"role": "assistant", "content": chosen},
                    ],
                }
            )
            if rejected and not contains_pii(rejected):
                dpo_rows.append(
                    {
                        "scenario": scenario,
                        "prompt": prompt,
                        "chosen": chosen,
                        "rejected": rejected,
                    }
                )
    return sft_rows, dpo_rows


def records_from_conversational_seeds(seed_file: Path | None = None) -> list[dict[str, object]]:
    path = seed_file or (Path(__file__).resolve().parent / "conversational_seeds.json")
    payload = json.loads(path.read_text(encoding="utf-8"))
    records: list[dict[str, object]] = []
    for seed in payload.get("seeds", []):
        fixture = seed.get("fixture", {})
        expected = seed.get("expected", {})
        rejected = fixture.get("rejected_draft") or fixture.get("raw_latex_draft") or ""
        records.append(
            {
                "scenario": seed.get("scenario", "general"),
                "query": seed.get("query", ""),
                "supervisor_verdict": expected.get("supervisor_verdict", "APPROVED"),
                "chosen": fixture.get("professor_draft", ""),
                "rejected": rejected,
            }
        )
    return records


def export_jsonl(
    records: Iterable[Mapping[str, object]],
    out_dir: Path,
) -> dict[str, Path]:
    sft_rows, dpo_rows = build_datasets(records)
    out_dir.mkdir(parents=True, exist_ok=True)
    sft_path = out_dir / "sft_chat.jsonl"
    dpo_path = out_dir / "dpo_preferences.jsonl"

    sft_path.write_text(
        "\n".join(json.dumps(row, ensure_ascii=False) for row in sft_rows) + ("\n" if sft_rows else ""),
        encoding="utf-8",
    )
    dpo_path.write_text(
        "\n".join(json.dumps(row, ensure_ascii=False) for row in dpo_rows) + ("\n" if dpo_rows else ""),
        encoding="utf-8",
    )
    return {"sft": sft_path, "dpo": dpo_path}


def main() -> int:
    parser = argparse.ArgumentParser(description="Prepara datasets SFT e DPO limpos para LoRA/QLoRA.")
    parser.add_argument("--input", type=Path, help="JSON opcional com registros auditados.")
    parser.add_argument(
        "--out-dir",
        type=Path,
        default=Path(__file__).resolve().parents[2] / ".local-data" / "datasets",
        help="Diretorio de saida (padrao: .local-data/datasets fora do Git).",
    )
    args = parser.parse_args()
    records = (
        json.loads(args.input.read_text(encoding="utf-8"))
        if args.input
        else records_from_conversational_seeds()
    )
    paths = export_jsonl(records, args.out_dir)
    print(json.dumps({"sft": str(paths["sft"]), "dpo": str(paths["dpo"])}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
