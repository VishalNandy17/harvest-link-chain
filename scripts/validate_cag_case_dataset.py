"""Validate CAG case CSV schemas, arithmetic, provenance, and unknown handling."""

from __future__ import annotations

import csv
import hashlib
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data/validated_cag_case"
PDF = ROOT / "data/real_fci_raw/CAG_Karnataka_PDS_Supply_Chain_Audit_Report_2024_verified.pdf"
EXPECTED_SHA256 = "EC60F316A6EB8255C609A326C65B2B77B25302DE759C7C4158E8B16F275D2C80"


def read_csv(name: str, required: set[str]) -> list[dict[str, str]]:
    with (DATA / name).open(newline="", encoding="utf-8-sig") as handle:
        reader = csv.DictReader(handle)
        if not required.issubset(set(reader.fieldnames or [])):
            raise ValueError(f"{name}: required fields missing")
        rows = list(reader)
    if len(rows) != 2:
        raise ValueError(f"{name}: expected two commodity lines, found {len(rows)}")
    if any(None in row for row in rows):
        raise ValueError(f"{name}: malformed row with extra CSV columns")
    return rows


def main() -> None:
    digest = hashlib.sha256(PDF.read_bytes()).hexdigest().upper()
    if digest != EXPECTED_SHA256:
        raise SystemExit(f"Audit source hash mismatch: {digest}")

    nodes = read_csv("facility_nodes.csv", {"facility_id", "facility_type", "reporting_period"})
    stocks = read_csv("facility_stock_records.csv", {"facility_id", "commodity", "opening_stock", "inbound_quantity", "physical_closing_stock", "discrepancy_qtl", "anomaly_yes_no", "audit_source"})
    transfers = read_csv("transfer_shipments.csv", {"transfer_id", "lot_id", "source_facility_id", "target_facility_id", "dispatch_quantity", "dispatch_time", "received_quantity", "receipt_time", "unit"})
    evidence = read_csv("handover_evidence.csv", {"vehicle_or_carrier_ref", "seal_id", "weighment_slip_ref", "inspection_status", "moisture_percentage", "receiver_signoff_present", "source_observation_status"})
    verification = read_csv("blockchain_offline_verification.csv", {"contract_valid", "rule_flag", "transaction_or_event_reference", "offline_event_id", "sync_status", "source_observation_status"})
    outcomes = read_csv("audited_outcomes.csv", {"anomaly_yes_no", "anomaly_family", "fraud_confirmed", "audit_status", "audit_source"})

    if len({row["facility_id"] for row in nodes}) != 2:
        raise SystemExit("Expected two distinct pseudonymous facilities")
    if {row["facility_id"] for row in stocks} != {"CAG-KA-FPS-001"}:
        raise SystemExit("Stock observations must attach to the audited FPS node")

    expected = {"Rice": (4.30, 75.00, 79.30, 66.50, 12.80), "Ragi": (1.12, 75.00, 76.12, 59.50, 16.62)}
    for row in stocks:
        opening, inbound, available, physical, difference = expected[row["commodity"]]
        if abs(float(row["opening_stock"]) - opening) > 0.001:
            raise SystemExit(f"Opening balance mismatch: {row['commodity']}")
        if abs(float(row["inbound_quantity"]) - inbound) > 0.001:
            raise SystemExit(f"Invoice quantity mismatch: {row['commodity']}")
        if abs(float(row["expected_available_qtl"]) - available) > 0.001:
            raise SystemExit(f"Audit available-quantity mismatch: {row['commodity']}")
        if abs(float(row["physical_closing_stock"]) - physical) > 0.001:
            raise SystemExit(f"Physical quantity mismatch: {row['commodity']}")
        if abs(float(row["discrepancy_qtl"]) - difference) > 0.001:
            raise SystemExit(f"Shortage mismatch: {row['commodity']}")
        if row["outbound_quantity"] or row["beneficiary_distribution"] or row["permitted_loss"]:
            raise SystemExit("Unreported reconciliation inputs must remain blank")

    if round(sum(float(row["discrepancy_qtl"]) for row in stocks), 2) != 29.42:
        raise SystemExit("Combined shortage does not match CAG Table 13")
    for row in transfers:
        if row["dispatch_time"].strip() or row["received_quantity"].strip() or row["receipt_time"].strip() or row["lot_id"].strip():
            raise SystemExit("Unobserved transfer fields must remain blank")
    for row in evidence:
        if row["source_observation_status"] != "not_reported_in_source":
            raise SystemExit("Evidence unavailability must be explicit")
        if any(row[field].strip() for field in ("vehicle_or_carrier_ref", "seal_id", "weighment_slip_ref", "inspection_status", "moisture_percentage", "receiver_signoff_present", "evidence_completeness")):
            raise SystemExit("Do not infer absent handover evidence from an audit report that does not mention it")
    for row in verification:
        if row["source_observation_status"] != "not_reported_in_source" or any(row[field].strip() for field in ("contract_valid", "rule_flag", "transaction_or_event_reference", "offline_event_id", "sync_status")):
            raise SystemExit("Chain/offline checks are not reported in this case")
    for row in outcomes:
        if row["anomaly_yes_no"] != "1" or row["fraud_confirmed"] != "unknown" or row["anomaly_family"].strip():
            raise SystemExit("Label must mean observed discrepancy only; fraud and A1-A8 family remain unknown")

    print("VALID: source hash, 6 chart groups, 2 audited commodity lines, arithmetic, and unknown-label policy")
    print("LIMIT: one case only; not a train/test benchmark and not proof of fraud")


if __name__ == "__main__":
    main()
