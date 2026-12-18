# Real PDS audit observations and simulator calibration

## Downloaded source

The source PDF is the Comptroller and Auditor General of India's **Report No. 5 of 2024**, *Performance Audit of Supply Chain Management of Public Distribution System*, Government of Karnataka. It covers the year ended March 2022 and includes audited PDS stock/reconciliation findings.

- Official source: https://cag.gov.in/uploads/download_audit_report/2023/Public-Distribution-System-Report-5-English-0675bfdfa295c34.77186163.pdf
- Local raw PDF: `data/real_fci_raw/CAG_Karnataka_PDS_Supply_Chain_Audit_Report_2024_verified.pdf`
- SHA-256: `EC60F316A6EB8255C609A326C65B2B77B25302DE759C7C4158E8B16F275D2C80`
- Extracted, source-linked observations: `data/calibration/cag_karnataka_pds_audit_observations.csv`
- Machine-readable calibration notes: `data/calibration/cag_karnataka_pds_calibration.json`

The CSV is a manually transcribed subset of CAG Tables 10, 12 and 13. Printed report pages and PDF page numbers are retained per row so each value can be checked against the source. The raw PDF is retained to make this transcription auditable.

## What the observations support

1. Table 10 reports gross, net and bag-weight totals for Jowar, Ragi and Wheat in FY 2021-22. The bag-weight/accounting discrepancy is about 0.916%–1.088% of gross quantity. This is evidence of an operational accounting issue; it is not a clean-normal baseline and not a fraud label.
2. Table 12 reports physical stock shortages in 21 sampled FPS (870.75 qtl total) and excess stock in 24 sampled FPS (560.60 qtl total), compared with FIST records. These are audit-observed discrepancies, not adjudicated fraud labels.
3. Table 13 gives one JPV case with expected stock 155.42 qtl and physical stock 126 qtl: 29.42 qtl (18.9294%) short. The report says the shortage was later recouped/replaced. Use this only as a high-severity scenario anchor, not a general distribution or final fraud determination.

## Calibration boundary

These actual, independently audited observations ground discrepancy magnitudes and accounting-confounder scenarios. They do **not** provide linked FCI shipment edges, route durations, handover evidence, normal measurement-noise distributions, or confirmed fraud outcomes. Therefore this work is audit-informed simulator calibration; it does not constitute training or external validation on real shipment data.

The public FCI IISFM API documentation describes depot/commodity/date issue, dispatch, gain and loss records, but the API host timed out during command-line retrieval in this environment. The data.gov.in FCI catalog listed its ZIP/API controls as unavailable when inspected. No FCI raw stock series is claimed as downloaded or used here.
