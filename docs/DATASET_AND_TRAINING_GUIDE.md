# HarvestLink: Simple & Complete Guide to Datasets, Features, Labels, and Model Training

This document explains—in plain, examiner-ready language—**what each dataset in HarvestLink is, how every feature and label works, and exactly how the Edge-Aware GAT model is trained and evaluated**.

---

## 1. Why There Are Three Data Folders (And How Each One Is Used)

In `d:\harvest-link-chain\data\`, each folder has one clear, non-overlapping job:

| Folder | What It Contains | Real or Synthetic? | Exact Purpose |
| :--- | :--- | :--- | :--- |
| **`data/calibration/`** | 12 audit observations from **CAG Karnataka Report No. 5 of 2024** (`SHA-256: EC60F316...`) | **100% Real** (Government audit numbers) | **Calibrates the simulator** with real-world discrepancy scales (e.g., `0.92%–1.09%` bag-weight discrepancy; `18.93%` JPV shortage). |
| **`data/validated_cag_case/`** | 1 audited JPV incident (Rice + Ragi at one FPS) | **100% Real** (transcribed from CAG Table 13) | **Tests the database schema & ETL checks** (`validate_cag_case_dataset.py`). Too small (2 rows) for ML training. |
| **`data/audit_calibrated_pds/`** | `nodes.csv` (60), `edges.csv` (5,940), `node_period_snapshots.csv` (10,800) | **Audit-Calibrated Synthetic** (`is_synthetic_label = 1`) | **Used to train, validate, and test** the Edge-Aware GAT and compare it against Rules, LogReg, Random Forest, GCN, GAT, and GATv2. |

> **Key point for examiners:** Real FCI/ePoS shipment graphs with confirmed fraud labels are not publicly available. Instead of inventing random numbers, we anchored our synthetic generator in **real CAG audit figures** and transparently marked every anomaly label as synthetic.

---

## 2. What Each File in `data/audit_calibrated_pds/` Contains

### A. `nodes.csv` (60 Supply-Chain Facilities)
Every row is one facility (`6` Procurement Centres, `10` Warehouses, `8` Transporters, `36` Fair Price Shops).
- **`facility_id` / `facility_type`:** Unique ID (e.g., `PRO-001`, `WAR-005`) and its role.
- **`actor_split_group`:** Tags facilities as `core`, `val_heldout`, or `test_heldout` so we can test whether the model generalises to **unseen facilities**.
- **`district_cluster` / `base_capacity_kg`:** District grouping (`DIST-1..3`) and storage capacity.

### B. `edges.csv` (5,940 Custody Transfers Over 180 Days)
Every row is one shipment (`PROCUREMENT → WAREHOUSE → TRANSPORTER → FPS`) for a commodity (`Wheat`, `Rice`, `Ragi`, `Jowar`) in `kg`.

**1. Identifiers & Split:**
- `transfer_id`, `lot_id`, `period_t` (Day 1–180), `source_id`, `target_id`.
- `split`: Strict time-based split — `train` (Days 1–108, 3,564 rows), `val` (Days 109–144, 1,188 rows), `test` (Days 145–180, 1,188 rows).

**2. Transfer Features (What the Model Looks At):**
- `q_disp_kg`, `q_rec_kg`: Dispatched vs. received weight (kg).
- `d_ij`, `r_ij`: Weight gap ($q^{\mathrm{disp}} - q^{\mathrm{rec}}$) and relative gap ($d_{ij} / q^{\mathrm{disp}}$).
- `ell_ij_hours`: Transit duration in hours (catches delayed/hijacked trucks).
- `time_since_prev_accepted_hr`: Hours since the sender's last confirmed transfer.
- `event_status` / `offline_synced`: Whether the event was `CONFIRMED` or queued offline.
- `C_e` (**12-Field Evidence Completeness**, `0.0` to `1.0`): Fraction of 12 handover fields present & valid (sender/receiver IDs, shipment ID, carrier, `seal_match`, dispatch/receipt qty, `weighment_signed`, `moisture_ok`, timestamp, `doc_hash`, signature).

**3. Rule Signal & Labels:**
- `rule_flag` (`0`/`1`): Deterministic threshold check — `1` if $|d_{ij}| > \max(5\text{ kg}, 1\% \times q^{\mathrm{disp}})$.
- `bag_weight_confounder` (`0`/`1`): `111` **normal** transfers given the real CAG Table 10 bag-weight accounting discrepancy (`0.92%–1.09%`) so the model learns not to confuse normal accounting noise with fraud.
- `label_anomaly` (`0`/`1`): Ground-truth target (`0 = NORMAL` [5,246 rows], `1 = ANOMALY` [694 rows]).
- `attack_family`: Specific synthetic class (`NORMAL`, `A1`–`A8`).

### C. `node_period_snapshots.csv` (10,800 Daily Facility Stock Records)
One row per `(facility_id, period_t)` giving each node's stock state:
- `S_prev_obs_kg`, `I_vt_kg` (inbound), `O_vt_kg` (outbound), `B_vt_kg` (FPS issue), `L_vt_kg` (approved loss).
- `S_exp_kg` (expected closing stock), `S_obs_kg` (physical count), `Delta_vt_kg` ($S^{\mathrm{exp}} - S^{\mathrm{obs}}$), `z_vt` (relative discrepancy), `pending_event_count`, and `a_rule_vt` (facility-level rule flag).

---

## 3. The 8 Synthetic Attack Families (`A1`–`A8`)

| Family | Count | What Happens in the Data | Why Deterministic Rules Struggle |
| :--- | :---: | :--- | :--- |
| **A1 Phantom dispatch** | 50 | Large shortfall (`4%–18.93%`), `weighment_signed = 0` | Rules catch large gaps; borderline ones need context. |
| **A2 En-route hijacking** | 56 | Shortfall (`3%–14%`) + `2.4x–4.2x` longer transit time | Rules ignore transit duration ($\ell_{ij}$). |
| **A3 Quantity skimming** | 91 | Repeated `1.5%–4.5%` gaps from `WAR-002` | Rules treat each shipment in isolation. |
| **A4 Moisture adulteration** | 59 | `moisture_ok = 0`, weight slightly inflated (`+0.2%–1.5%`) | Weight looks fine, so quantity rules miss it. |
| **A5 Seal compromise** | 70 | `seal_match = 0`, missing signature, lower $C_e$ | Rules do not check seal/evidence fields. |
| **A6 Recycled slips** | 54 | Reused `doc_hash`, lower $C_e$ | Per-shipment quantity rules see nothing unusual. |
| **A7 Sub-tolerance skim** | 295 | **Every edge is `0.55%–0.92% < 1%` (`rule_flag = 0`)** | **Rules have 0% recall**; only graph aggregation sees the pattern. |
| **A8 Collusive laundering** | 19 | Fixed pairs (`WAR-005→TRA-004`, `TRA-006→FPS-025`) with correlated gaps | Single-edge rules cannot relate repeated pair behaviour. |

---

## 4. How the Edge-Aware GAT Model Is Trained (Step by Step)

1. **Chronological Graph Construction:**
   - Build temporal graph $G_t = (V, E_t, X_t, Z_t)$ using only events with timestamp $\le t$ (never future events).
   - **Node features ($X_t$):** Normalised stock, inbound/outbound totals, $z_{v,t}$, `pending_event_count`, one-hot `facility_type`.
   - **Edge features ($Z_t$):** $[d_{ij}, r_{ij}, \ell_{ij}, C_e, \Delta t_{\mathrm{prev}}, \text{event\_status}]$.
   - **Privacy:** Zero personal data (no names, phones, Aadhaar, or addresses) is ever included.
2. **Train-Only Standardisation (Zero Leakage):**
   - Compute mean $\mu_{\mathrm{train}}$ and std $\sigma_{\mathrm{train}}$ **only on `train` (Days 1–108)**, then apply $\tilde{x} = (x - \mu_{\mathrm{train}})/\sigma_{\mathrm{train}}$ to `train`, `val`, and `test`.
3. **Edge-Conditioned Message Passing:**
   - Each GAT layer uses both node embeddings ($h_i, h_j$) **and** edge features ($z_{ij}$) to compute attention weights $\alpha^{(l,k)}_{ij}$ and aggregate neighbour messages.
4. **Transfer Classification & Weighted Loss:**
   - Concatenate endpoint embeddings and scaled edge features: $g_{ij} = [h^{(L)}_i \| h^{(L)}_j \| \tilde{z}_{ij}]$.
   - Pass $g_{ij}$ through an MLP + sigmoid to output anomaly probability $p_{ij} \in (0, 1)$.
   - Train with **weighted binary cross-entropy** (weighting `label_anomaly = 1` higher since anomalies are only `11.68%` of edges).
5. **Validation Threshold Selection ($\theta^*$):**
   - Select $\theta^*$ (e.g., $\theta^* = 0.55$) **on `val` (Days 109–144)** to maximise validation F1 (never tune on `test`).
6. **Final Evaluation & Hybrid Decision (`test`, Days 145–180):**
   - Evaluate Precision, Recall, F1, PR-AUC, and False Alert Rate on `test` and per attack family (`A1`–`A8`).
   - In production/hybrid mode:
     - **`REJECT`** if smart-contract rules fail ($C(e) = 0$).
     - **`REVIEW`** if contract-valid, but `rule_flag == 1` OR $p_{ij} \ge \theta^*$ (routed to human auditor with top-attention edges).
     - **`ACCEPT`** otherwise.

> **Golden Rule:** The GAT **never** overrides the smart contract and **never** automatically punishes an operator—it only ranks suspicious transfers for human review.
