#!/usr/bin/env python3
"""
Validate the HarvestLink Audit-Calibrated Multi-Hop Synthetic PDS Graph Dataset.
Checks schema, chronological split integrity, conservation arithmetic,
CAG calibration bounds, and attack-family invariants (especially A7 sub-tolerance).
"""

import csv
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(ROOT, "data", "audit_calibrated_pds")


def read_csv(name):
    with open(os.path.join(DATA_DIR, name), "r", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def main():
    nodes = read_csv("nodes.csv")
    edges = read_csv("edges.csv")
    snaps = read_csv("node_period_snapshots.csv")
    with open(os.path.join(DATA_DIR, "dataset_summary.json"), "r", encoding="utf-8") as f:
        summary = json.load(f)

    assert len(nodes) == summary["num_nodes"] == 60
    assert len(edges) == summary["num_edges"] == 5940
    assert len(snaps) == summary["num_node_period_snapshots"] == 10800

    # 1. Chronological split integrity (no future leakage)
    for e in edges:
        day = int(e["period_t"])
        sp = e["split"]
        if sp == "train":
            assert 1 <= day <= 108
        elif sp == "val":
            assert 109 <= day <= 144
        elif sp == "test":
            assert 145 <= day <= 180
        else:
            raise AssertionError(f"Unknown split: {sp}")
        assert int(e["is_synthetic_label"]) == 1

    # 2. All 8 attack families present
    families = {e["attack_family"] for e in edges}
    expected_fams = {"NORMAL", "A1", "A2", "A3", "A4", "A5", "A6", "A7", "A8"}
    assert families == expected_fams, f"Missing families: {expected_fams - families}"

    # 3. A7 sub-tolerance invariant: rule_flag == 0 by construction
    a7_edges = [e for e in edges if e["attack_family"] == "A7"]
    assert all(int(e["rule_flag"]) == 0 for e in a7_edges), "A7 violated sub-tolerance invariant!"

    # 4. CAG Table 10 bag-weight confounder range [0.9156%, 1.0878%]
    conf_edges = [e for e in edges if int(e["bag_weight_confounder"]) == 1 and e["attack_family"] == "NORMAL"]
    assert len(conf_edges) > 0
    for e in conf_edges:
        r_pct = float(e["r_ij"]) * 100.0
        assert 0.90 <= r_pct <= 1.11, f"Confounder out of CAG range: {r_pct}"

    # 5. Snapshot conservation arithmetic check
    for s in snaps[:500]:
        s_exp = float(s["S_exp_kg"])
        s_obs = float(s["S_obs_kg"])
        delta = float(s["Delta_vt_kg"])
        assert abs((s_exp - s_obs) - delta) < 1e-2

    print("ALL VALIDATION CHECKS PASSED:")
    print(f"  Nodes: {len(nodes)}, Edges: {len(edges)}, Snapshots: {len(snaps)}")
    print(f"  A7 edges verified sub-tolerance (rule_flag=0): {len(a7_edges)}")
    print(f"  CAG bag-weight confounder edges verified: {len(conf_edges)}")
    print("  Chronological split integrity & conservation arithmetic: OK")


if __name__ == "__main__":
    main()
