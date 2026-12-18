#!/usr/bin/env python3
"""
Generate the Audit-Calibrated Multi-Hop Synthetic PDS Graph Dataset for HarvestLink.

Grounds discrepancy magnitudes and accounting-confounder scenarios in real
audited observations from CAG India Report No. 5 of 2024 (Government of Karnataka),
while explicitly marking all anomaly labels (A1-A8) as synthetic.
"""

import csv
import hashlib
import json
import math
import os
import random
from collections import defaultdict
from datetime import datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CALIB_JSON = os.path.join(ROOT, "data", "calibration", "cag_karnataka_pds_calibration.json")
OUT_DIR = os.path.join(ROOT, "data", "audit_calibrated_pds")

SEED = 42
NUM_DAYS = 180
TRAIN_END_DAY = 108   # 60% chronological
VAL_END_DAY = 144     # 20% chronological (Days 109-144); Test = Days 145-180 (20%)

TAU_ABS_KG = 5.0
RHO_REL = 0.01
EPS = 1e-6


def stable_hash(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:16]


def load_calibration():
    with open(CALIB_JSON, "r", encoding="utf-8") as f:
        return json.load(f)


def build_nodes(rng: random.Random):
    nodes = []
    # 6 Procurement, 10 Warehouses, 8 Transporters, 36 FPS = 60 facilities
    specs = [
        ("PROCUREMENT", 6),
        ("WAREHOUSE", 10),
        ("TRANSPORTER", 8),
        ("FPS", 36),
    ]
    idx = 0
    for ftype, count in specs:
        for k in range(count):
            idx += 1
            nid = f"{ftype[:3]}-{k+1:03d}"
            # Assign held-out actor group: ~70% core, ~15% val_heldout, ~15% test_heldout
            if k == count - 1 and count >= 6:
                actor_split = "test_heldout"
            elif k == count - 2 and count >= 8:
                actor_split = "val_heldout"
            else:
                actor_split = "core"
            nodes.append({
                "facility_id": nid,
                "facility_type": ftype,
                "district_cluster": f"DIST-{(k % 3) + 1}",
                "actor_split_group": actor_split,
                "base_capacity_kg": 50000.0 if ftype == "WAREHOUSE" else (25000.0 if ftype == "PROCUREMENT" else 8000.0),
            })
    return nodes


def assign_split(day: int, src_node: dict, dst_node: dict) -> str:
    if day <= TRAIN_END_DAY:
        if src_node["actor_split_group"] == "core" and dst_node["actor_split_group"] == "core":
            return "train"
        return "train"  # core operational stream; held-out actors become active in val/test
    if day <= VAL_END_DAY:
        return "val"
    return "test"


def compute_evidence_completeness(fields_valid: list[int]) -> float:
    assert len(fields_valid) == 12
    return round(sum(fields_valid) / 12.0, 4)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    rng = random.Random(SEED)
    calib = load_calibration()

    bag_disc_range = calib["calibration_points"]["audited_bag_weight_accounting_discrepancy_pct_of_gross"]["range_pct"]
    jpv_anchor_pct = calib["calibration_points"]["audited_fps_physical_shortage_case_pct_of_expected_stock"]["combined"]

    nodes = build_nodes(rng)
    node_map = {n["facility_id"]: n for n in nodes}
    procs = [n for n in nodes if n["facility_type"] == "PROCUREMENT"]
    whs = [n for n in nodes if n["facility_type"] == "WAREHOUSE"]
    trans = [n for n in nodes if n["facility_type"] == "TRANSPORTER"]
    fpss = [n for n in nodes if n["facility_type"] == "FPS"]

    # Designate specific actors/pairs for relational attacks A3, A7, A8
    a7_skimming_wh = whs[2]["facility_id"]
    a7_skimming_tr = trans[1]["facility_id"]
    a8_collusive_pair = (whs[4]["facility_id"], trans[3]["facility_id"])
    a8_collusive_pair_2 = (trans[5]["facility_id"], fpss[24]["facility_id"])
    a3_skimming_node = whs[1]["facility_id"]

    commodities = ["Wheat", "Rice", "Ragi", "Jowar"]
    start_date = datetime(2026, 1, 1, 6, 0, tzinfo=timezone.utc)

    edges = []
    reusable_doc_hashes = []
    last_accepted_time = {}
    lot_counter = 1000
    transfer_counter = 0

    # Track node-period stock and flows for Eq. (3.4)-(3.10)
    node_stock = {n["facility_id"]: (12000.0 if n["facility_type"] == "WAREHOUSE" else 2500.0) for n in nodes}
    node_snapshots = []

    for day in range(1, NUM_DAYS + 1):
        day_inbound = defaultdict(float)
        day_outbound = defaultdict(float)
        day_issue = defaultdict(float)
        day_loss = defaultdict(float)
        day_pending = defaultdict(int)

        # Generate ~34 multi-hop transfers per day (~6,120 total edges)
        num_lots_today = 11
        for _ in range(num_lots_today):
            lot_counter += 1
            lot_id = f"LOT-2026-{lot_counter:05d}"
            comm = rng.choice(commodities)

            p = rng.choice(procs)
            w = rng.choice(whs)
            tr = rng.choice(trans)
            f = rng.choice(fpss)

            # 3-hop chain: Procurement -> Warehouse -> Transporter -> FPS
            hops = [
                (p, w, rng.uniform(2500.0, 6000.0), rng.uniform(3.0, 10.0)),
                (w, tr, rng.uniform(1200.0, 3200.0), rng.uniform(1.5, 6.0)),
                (tr, f, rng.uniform(600.0, 1800.0), rng.uniform(2.0, 12.0)),
            ]

            for src, dst, q_disp, base_dur in hops:
                transfer_counter += 1
                tid = f"TX-{transfer_counter:06d}"
                q_disp = round(q_disp, 2)
                split = assign_split(day, src, dst)

                # Default normal parameters
                attack_family = "NORMAL"
                label = 0
                bag_confounder = 0
                dur = max(0.5, rng.gauss(base_dur, 0.8))
                # Normal benign scale noise strictly within tolerance
                noise_rel = rng.gauss(0.0, 0.0022)
                noise_rel = max(-0.0045, min(0.0045, noise_rel))
                q_rec = round(q_disp * (1.0 - noise_rel), 2)

                # 12-field handover checklist (all 12 valid by default; occasional minor missing field)
                fields = [1] * 12
                if rng.random() < 0.04:
                    fields[rng.choice([3, 9])] = 0  # occasional carrier/timestamp omission
                seal_match = 1
                moisture_ok = 1
                weighment_signed = 1
                doc_hash = stable_hash(f"{tid}-{lot_id}-{day}")
                offline_synced = 1 if rng.random() < 0.14 else 0
                event_status = "PENDING_OFFLINE" if (offline_synced and rng.random() < 0.08) else "CONFIRMED"

                # Audit-informed bag-weight confounder (~2.5% of normal transfers exhibit ~0.92%-1.09% CAG Table 10 discrepancy)
                if rng.random() < 0.025:
                    bag_confounder = 1
                    conf_pct = rng.uniform(bag_disc_range[0], bag_disc_range[1]) / 100.0
                    q_rec = round(q_disp * (1.0 - conf_pct), 2)

                # Inject synthetic attack families (~8.5% overall)
                roll = rng.random()
                if (src["facility_id"], dst["facility_id"]) in (a8_collusive_pair, a8_collusive_pair_2) and rng.random() < 0.72:
                    attack_family = "A8"
                    label = 1
                    eta = rng.uniform(0.007, 0.022)
                    q_rec = round(q_disp * (1.0 - eta), 2)
                    fields[4] = 0
                    seal_match = 0
                elif src["facility_id"] in (a7_skimming_wh, a7_skimming_tr) and rng.random() < 0.65:
                    attack_family = "A7"
                    label = 1
                    # Strictly below rho=0.01 per edge so local deterministic rule misses it
                    eta = rng.uniform(0.0055, 0.0092)
                    q_rec = round(q_disp * (1.0 - eta), 2)
                elif src["facility_id"] == a3_skimming_node and rng.random() < 0.40:
                    attack_family = "A3"
                    label = 1
                    eta = rng.uniform(0.015, 0.045)
                    q_rec = round(q_disp * (1.0 - eta), 2)
                elif roll < 0.055:
                    fam = rng.choice(["A1", "A2", "A4", "A5", "A6"])
                    attack_family = fam
                    label = 1
                    if fam == "A1":  # Phantom dispatch / shortfall (anchored up to CAG JPV 18.9% severity)
                        eta = rng.uniform(0.04, jpv_anchor_pct / 100.0)
                        q_rec = round(q_disp * (1.0 - eta), 2)
                        fields[7] = 0
                        weighment_signed = 0
                    elif fam == "A2":  # En-route hijacking (shortfall + unusual duration)
                        eta = rng.uniform(0.03, 0.14)
                        q_rec = round(q_disp * (1.0 - eta), 2)
                        dur = round(base_dur * rng.uniform(2.4, 4.2), 2)
                    elif fam == "A4":  # Moisture adulteration
                        moisture_ok = 0
                        fields[8] = 0
                        fields[10] = 0
                        q_rec = round(q_disp * (1.0 + rng.uniform(0.002, 0.015)), 2)
                    elif fam == "A5":  # Seal compromise
                        seal_match = 0
                        fields[4] = 0
                        fields[11] = 0
                        eta = rng.uniform(0.008, 0.03)
                        q_rec = round(q_disp * (1.0 - eta), 2)
                    elif fam == "A6":  # Recycled delivery slips
                        if reusable_doc_hashes:
                            doc_hash = rng.choice(reusable_doc_hashes)
                        fields[9] = 0
                        fields[10] = 0
                        fields[11] = 0
                        eta = rng.uniform(0.006, 0.025)
                        q_rec = round(q_disp * (1.0 - eta), 2)

                if len(reusable_doc_hashes) < 40 and label == 0:
                    reusable_doc_hashes.append(doc_hash)

                d_ij = round(q_disp - q_rec, 4)
                r_ij = round(d_ij / max(q_disp, EPS), 6)
                c_e = compute_evidence_completeness(fields)
                tau_edge = max(TAU_ABS_KG, RHO_REL * q_disp)
                rule_flag = 1 if abs(d_ij) > tau_edge else 0

                disp_dt = start_date + timedelta(days=day - 1, hours=rng.uniform(0, 8))
                rec_dt = disp_dt + timedelta(hours=dur)
                prev_t = last_accepted_time.get(src["facility_id"], disp_dt - timedelta(hours=24))
                time_since_prev = round(max(0.1, (disp_dt - prev_t).total_seconds() / 3600.0), 2)
                if event_status == "CONFIRMED":
                    last_accepted_time[src["facility_id"]] = disp_dt

                edges.append({
                    "transfer_id": tid,
                    "period_t": day,
                    "split": split,
                    "lot_id": lot_id,
                    "commodity": comm,
                    "source_id": src["facility_id"],
                    "target_id": dst["facility_id"],
                    "source_type": src["facility_type"],
                    "target_type": dst["facility_type"],
                    "q_disp_kg": q_disp,
                    "q_rec_kg": q_rec,
                    "d_ij": d_ij,
                    "r_ij": r_ij,
                    "ell_ij_hours": round(dur, 2),
                    "time_since_prev_accepted_hr": time_since_prev,
                    "event_status": event_status,
                    "offline_synced": offline_synced,
                    "doc_hash": doc_hash,
                    "seal_match": seal_match,
                    "moisture_ok": moisture_ok,
                    "weighment_signed": weighment_signed,
                    "C_e": c_e,
                    "rule_flag": rule_flag,
                    "bag_weight_confounder": bag_confounder,
                    "label_anomaly": label,
                    "attack_family": attack_family,
                    "is_synthetic_label": 1,
                })

                day_outbound[src["facility_id"]] += q_disp
                day_inbound[dst["facility_id"]] += q_rec
                if event_status == "PENDING_OFFLINE":
                    day_pending[src["facility_id"]] += 1

        # Update node-period stock snapshots using Eq. (3.4)-(3.10)
        for n in nodes:
            fid = n["facility_id"]
            s_prev = round(node_stock[fid], 2)
            in_q = round(day_inbound[fid], 2)
            out_q = round(day_outbound[fid], 2)
            iss_q = round(rng.uniform(200.0, 900.0), 2) if n["facility_type"] == "FPS" else 0.0
            loss_q = round(rng.uniform(0.0, 4.0), 2) if (in_q > 0 or out_q > 0) else 0.0
            s_exp = round(max(0.0, s_prev + in_q - out_q - iss_q - loss_q), 2)
            # Observed physical count includes small measurement noise
            s_obs = round(max(0.0, s_exp + rng.gauss(0.0, 1.5)), 2)
            delta = round(s_exp - s_obs, 2)
            tau = round(max(TAU_ABS_KG, RHO_REL * s_exp), 2)
            z_vt = round(abs(delta) / max(s_exp, EPS), 6)
            a_rule = 1 if abs(delta) > tau else 0
            node_stock[fid] = s_obs

            node_snapshots.append({
                "facility_id": fid,
                "period_t": day,
                "split": "train" if day <= TRAIN_END_DAY else ("val" if day <= VAL_END_DAY else "test"),
                "S_prev_obs_kg": s_prev,
                "I_vt_kg": in_q,
                "O_vt_kg": out_q,
                "B_vt_kg": iss_q,
                "L_vt_kg": loss_q,
                "S_exp_kg": s_exp,
                "S_obs_kg": s_obs,
                "Delta_vt_kg": delta,
                "tau_vt_kg": tau,
                "z_vt": z_vt,
                "pending_event_count": day_pending[fid],
                "a_rule_vt": a_rule,
            })

    # Write CSVs
    def write_csv(filename, rows):
        path = os.path.join(OUT_DIR, filename)
        with open(path, "w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
            writer.writeheader()
            writer.writerows(rows)
        return path

    write_csv("nodes.csv", nodes)
    write_csv("edges.csv", edges)
    write_csv("node_period_snapshots.csv", node_snapshots)

    # Summary statistics for examiner verification
    split_counts = defaultdict(int)
    fam_counts = defaultdict(int)
    anom_count = 0
    for e in edges:
        split_counts[e["split"]] += 1
        fam_counts[e["attack_family"]] += 1
        anom_count += e["label_anomaly"]

    summary = {
        "dataset_name": "HarvestLink Audit-Calibrated Multi-Hop Synthetic PDS Graph Dataset",
        "seed": SEED,
        "calibration_source": calib["source"]["title"],
        "calibration_report_no": calib["source"]["report_number"],
        "calibration_pdf_sha256": calib["source"]["sha256"],
        "num_nodes": len(nodes),
        "num_edges": len(edges),
        "num_node_period_snapshots": len(node_snapshots),
        "num_periods_days": NUM_DAYS,
        "chronological_splits": {
            "train_days": f"1-{TRAIN_END_DAY}",
            "val_days": f"{TRAIN_END_DAY+1}-{VAL_END_DAY}",
            "test_days": f"{VAL_END_DAY+1}-{NUM_DAYS}",
            "edge_counts": dict(split_counts),
        },
        "anomaly_rate": round(anom_count / len(edges), 4),
        "attack_family_counts": dict(sorted(fam_counts.items())),
        "tolerances": {"tau_abs_kg": TAU_ABS_KG, "rho_rel": RHO_REL},
        "is_synthetic_labels": True,
    }
    with open(os.path.join(OUT_DIR, "dataset_summary.json"), "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)

    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
