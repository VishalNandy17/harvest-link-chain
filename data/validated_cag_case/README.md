# CAG-audited PDS case dataset

## Scope

This is a small, source-checked case dataset transcribed from the joint physical verification (JPV) example in Table 13 of CAG Karnataka Report No. 5 of 2024. It contains two commodity lines (rice and ragi) from one audit case, not two independent shipment trips. It is suitable for schema/ETL demonstration and audit-traceability review. It is **not large or diverse enough to train or evaluate a GAT**.

## Source and identity handling

- Official report: <https://cag.gov.in/uploads/download_audit_report/2023/Public-Distribution-System-Report-5-English-0675bfdfa295c34.77186163.pdf>
- Downloaded source copy: `../real_fci_raw/CAG_Karnataka_PDS_Supply_Chain_Audit_Report_2024_verified.pdf`
- SHA-256: `EC60F316A6EB8255C609A326C65B2B77B25302DE759C7C4158E8B16F275D2C80`
- Source location: printed page 28, Table 13; PDF page 52.
- Facility IDs and transfer IDs are stable pseudonyms created for this dataset. They are not source system IDs.

## Files

- `facility_nodes.csv`: the WSD and FPS named in the audit narrative, pseudonymized.
- `facility_stock_records.csv`: opening balances, invoice-declared inbound quantities, observed physical stock, and derived shortage for each commodity.
- `transfer_shipments.csv`: invoice-declared issue quantities. A physical dispatch time, independently measured receipt, lot ID, and unit-level receipt event are not reported, so those cells are blank.
- `handover_evidence.csv`: chart fields with `source_observation_status=not_reported_in_source`. Blank means the report does not provide the field; it does not prove the operator failed to capture it.
- `blockchain_offline_verification.csv`: same provenance rule for chain/offline fields. The report does not describe blockchain or offline-sync evidence for this incident.
- `audited_outcomes.csv`: `anomaly_yes_no=1` means a physical stock discrepancy was observed by audit. `fraud_confirmed=unknown`; `anomaly_family` is blank because no A1–A8 adjudication is given.

## Derived values

| Commodity | Opening balance (qtl) | Invoice issue (qtl) | Stock available per audit calculation (qtl) | Physical stock (qtl) | Difference (qtl) |
|---|---:|---:|---:|---:|---:|
| Rice | 4.30 | 75.00 | 79.30 | 66.50 | 12.80 |
| Ragi | 1.12 | 75.00 | 76.12 | 59.50 | 16.62 |
| Total | 5.42 | 150.00 | 155.42 | 126.00 | 29.42 |

The CAG narrative says the shortage was later recouped/replaced. That follow-up is retained in the audit status; the data do not call this a final fraud finding. `expected_available_qtl` follows the audit's comparison of previous closing balance plus the 2 September invoice. Beneficiary sales between invoice and JPV are not separately itemized in the report and are not invented here.

## Validation

Run `python scripts/validate_cag_case_dataset.py`. The script checks the source file hash, CSV column counts, derived arithmetic, unknown-field policy, and the distinction between observed discrepancy and adjudicated fraud. Passing validates the transcription and schema only, not population prevalence or model performance.
