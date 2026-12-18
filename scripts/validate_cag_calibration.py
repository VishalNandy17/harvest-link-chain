"""Validate the transcribed CAG observations and their calibration arithmetic."""

from __future__ import annotations

import csv
import hashlib
import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
CSV_PATH = ROOT / "data/calibration/cag_karnataka_pds_audit_observations.csv"
CONFIG_PATH = ROOT / "data/calibration/cag_karnataka_pds_calibration.json"


def main() -> None:
    config = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    source_path = ROOT / config["source"]["downloaded_file"]
    digest = hashlib.sha256(source_path.read_bytes()).hexdigest().upper()
    expected_digest = config["source"]["sha256"].upper()
    if digest != expected_digest:
        raise SystemExit(f"Source PDF SHA-256 mismatch: {digest}")

    with CSV_PATH.open(newline="", encoding="utf-8-sig") as handle:
        rows = list(csv.DictReader(handle))
    if len(rows) != 11:
        raise SystemExit(f"Expected 11 extracted observations, found {len(rows)}")
    if any(not row["record_id"] for row in rows):
        raise SystemExit("Blank observation row found")

    by_id = {row["record_id"]: row for row in rows}
    if len(by_id) != len(rows):
        raise SystemExit("Duplicate record_id found")

    # Table 10: verify reported gross/net difference and the derived percent.
    bag_rows = [row for row in rows if row["record_type"] == "bag_weight_accounting_aggregate"]
    for row in bag_rows:
        gross = float(row["expected_or_gross_qtl"])
        net = float(row["observed_or_net_qtl"])
        gap = float(row["discrepancy_qtl"])
        pct = float(row["relative_discrepancy_pct"])
        if abs((gross - net) - gap) > 0.02:
            raise SystemExit(f"Gross/net arithmetic mismatch: {row['record_id']}")
        if abs((gap / gross * 100) - pct) > 0.0001:
            raise SystemExit(f"Relative discrepancy mismatch: {row['record_id']}")

    short = sum(float(row["discrepancy_qtl"]) for row in rows if row["record_id"].startswith("T12-") and row["direction"] == "shortage")
    excess = sum(float(row["discrepancy_qtl"]) for row in rows if row["record_id"].startswith("T12-") and row["direction"] == "excess")
    if abs(short - 870.75) > 0.001 or abs(excess - 560.60) > 0.001:
        raise SystemExit(f"Table 12 aggregate mismatch: shortages={short}, excess={excess}")

    total = by_id["T13-TOTAL-SHORT"]
    rice = by_id["T13-RICE-SHORT"]
    ragi = by_id["T13-RAGI-SHORT"]
    if abs(float(rice["discrepancy_qtl"]) + float(ragi["discrepancy_qtl"]) - float(total["discrepancy_qtl"])) > 0.001:
        raise SystemExit("Table 13 commodity shortages do not sum to the reported total")
    ratio = float(total["discrepancy_qtl"]) / float(total["expected_or_gross_qtl"]) * 100
    if abs(ratio - float(total["relative_discrepancy_pct"])) > 0.0001:
        raise SystemExit("Table 13 relative shortfall mismatch")

    print(json.dumps({
        "status": "validated_transcription_arithmetic_and_source_integrity",
        "source_sha256": digest,
        "rows": len(rows),
        "table10_rows_checked": len(bag_rows),
        "table12_shortage_qtl": round(short, 2),
        "table12_excess_qtl": round(excess, 2),
        "table13_total_shortfall_pct": round(ratio, 4),
        "does_not_validate": ["population prevalence", "fraud labels", "model accuracy", "real-shipment generalisation"],
    }, indent=2))


if __name__ == "__main__":
    main()
