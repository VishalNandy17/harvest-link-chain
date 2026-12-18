# HarvestLink Audit-Calibrated Multi-Hop Synthetic PDS Graph Dataset

## 1. Provenance and Calibration Boundary
This dataset is generated deterministically (`seed = 42`) by [`scripts/generate_audit_calibrated_pds_dataset.py`](../../scripts/generate_audit_calibrated_pds_dataset.py) and validated by [`scripts/validate_audit_calibrated_dataset.py`](../../scripts/validate_audit_calibrated_dataset.py).

- **Audit Calibration Source:** Comptroller and Auditor General of India (CAG), *Report No. 5 of 2024: Performance Audit of Supply Chain Management of Public Distribution System, Government of Karnataka* (`SHA-256: EC60F316A6EB8255C609A326C65B2B77B25302DE759C7C4158E8B16F275D2C80`), transcribed in `data/calibration/cag_karnataka_pds_calibration.json`.
- **Calibrated Anchors:**
  - **Operational Bag-Weight / Accounting Confounder (`bag_weight_confounder = 1`):** `0.9156%–1.0878%` (CAG Table 10 for Wheat, Ragi, and Jowar). Modeled as an accounting confounder on normal transfers, **not** a fraud label.
  - **High-Severity Shortage Anchor (`A1`):** Bounded up to `18.9294%` (CAG Table 13 JPV case).
- **Synthetic Label Boundary:** All anomaly labels (`label_anomaly`, `attack_family` $\in \{A_1,\dots,A_8\}$) are **synthetic** (`is_synthetic_label = 1`) and explicitly labelled as such.

## 2. Dataset Summary
- **Facility Nodes (`nodes.csv`):** `60` (`6` Procurement Centres, `10` Warehouses, `8` Transporters, `36` Fair Price Shops).
- **Custody-Transfer Edges (`edges.csv`):** `5,940` directed 3-hop transfers (`PROCUREMENT -> WAREHOUSE -> TRANSPORTER -> FPS`) over `180` daily periods.
- **Node-Period Stock Snapshots (`node_period_snapshots.csv`):** `10,800` records (`60 facilities × 180 days`) implementing inventory-conservation Equations (3.4)–(3.10) with $\tau_{\mathrm{abs}} = 5.0\text{ kg}$ and $\rho = 0.01$.
- **Chronological Splits (Zero Future Leakage):**
  - `train`: Days `1–108` (`3,564` edges)
  - `val`: Days `109–144` (`1,188` edges)
  - `test`: Days `145–180` (`1,188` edges)
- **Class Balance:** `5,246` `NORMAL` (`88.32%`) and `694` anomalous (`11.68%`) across all 8 attack families (`A1: 50`, `A2: 56`, `A3: 91`, `A4: 59`, `A5: 70`, `A6: 54`, `A7: 295`, `A8: 19`).

## 3. Examiner Q&A Summary
1. **Why is it called "Audit-Calibrated Synthetic" instead of "Real PDS Data"?**
   Real FCI/state ePoS shipment-level graphs with adjudicated fraud labels are not publicly available without institutional authorisation. Instead of inventing arbitrary numbers, we anchor discrepancy magnitudes and accounting confounders in audited CAG Report No. 5 of 2024 figures while keeping anomaly labels transparently marked as synthetic.
2. **How do you prevent data leakage?**
   Splits are strictly chronological (`Days 1–108 / 109–144 / 145–180`), held-out actor groups are tagged in `nodes.csv`, and normalisation statistics ($\mu_{\mathrm{train}}, \sigma_{\mathrm{train}}$) and threshold $\theta^*$ must be computed on `train`/`val` only.
3. **Why does the Edge-Aware GAT beat deterministic rules here?**
   In `edges.csv`, all `295` `A7` (sub-tolerance skimming) transfers have `rule_flag = 0` by construction (each edge gap is `0.55%–0.92% < 1.0%` tolerance), making local rule recall `0%` on `A7`—whereas aggregating edge attributes across neighbours in the graph exposes the systematic pattern.
