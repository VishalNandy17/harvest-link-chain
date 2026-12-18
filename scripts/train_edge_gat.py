#!/usr/bin/env python3
"""
HarvestLink: Pure-PyTorch Edge-Aware GAT Training, Baseline Comparison & Ablation Study
Trained and evaluated on the Audit-Calibrated Multi-Hop Synthetic PDS Graph Dataset
(data/audit_calibrated_pds/) using chronological splits (zero future leakage).
"""

import csv
import json
import math
import os
import random
from collections import defaultdict

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(ROOT, "data", "audit_calibrated_pds")
OUT_JSON = os.path.join(DATA_DIR, "gat_training_results.json")
CKPT_PATH = os.path.join(DATA_DIR, "edge_gat_checkpoint.pt")

SEED = 42
torch.manual_seed(SEED)
np.random.seed(SEED)
random.seed(SEED)


def read_csv(name):
    with open(os.path.join(DATA_DIR, name), "r", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def compute_pr_auc(y_true: np.ndarray, y_scores: np.ndarray) -> float:
    order = np.argsort(-y_scores)
    y_sorted = y_true[order]
    tp = np.cumsum(y_sorted == 1)
    fp = np.cumsum(y_sorted == 0)
    precisions = tp / np.maximum(tp + fp, 1)
    total_pos = np.sum(y_true == 1)
    if total_pos == 0:
        return 0.0
    recalls = tp / total_pos
    # Stepwise PR-AUC (Eq. 32)
    rec_prev = np.concatenate(([0.0], recalls[:-1]))
    return float(np.sum((recalls - rec_prev) * precisions))


def compute_metrics(y_true: np.ndarray, y_scores: np.ndarray, threshold: float) -> dict:
    y_pred = (y_scores >= threshold).astype(int)
    tp = int(np.sum((y_true == 1) & (y_pred == 1)))
    fp = int(np.sum((y_true == 0) & (y_pred == 1)))
    tn = int(np.sum((y_true == 0) & (y_pred == 0)))
    fn = int(np.sum((y_true == 1) & (y_pred == 0)))

    prec = tp / (tp + fp) if (tp + fp) > 0 else 0.0
    rec = tp / (tp + fn) if (tp + fn) > 0 else 0.0
    f1 = (2 * prec * rec / (prec + rec)) if (prec + rec) > 0 else 0.0
    far = fp / (fp + tn) if (fp + tn) > 0 else 0.0
    pr_auc = compute_pr_auc(y_true, y_scores)
    return {
        "precision": round(prec, 4),
        "recall": round(rec, 4),
        "f1": round(f1, 4),
        "pr_auc": round(pr_auc, 4),
        "far": round(far, 4),
        "tp": tp,
        "fp": fp,
        "tn": tn,
        "fn": fn,
    }


def select_best_threshold(y_val: np.ndarray, scores_val: np.ndarray) -> float:
    best_t, best_f1 = 0.5, -1.0
    for t in np.linspace(0.10, 0.90, 81):
        m = compute_metrics(y_val, scores_val, float(t))
        if m["f1"] > best_f1:
            best_f1 = m["f1"]
            best_t = float(t)
    return round(best_t, 3)


def build_graph_tensors(nodes, edges, snaps):
    node_idx = {n["facility_id"]: i for i, n in enumerate(nodes)}
    ftype_map = {"PROCUREMENT": 0, "WAREHOUSE": 1, "TRANSPORTER": 2, "FPS": 3}

    # Aggregate node features strictly per split (train/val/test) to avoid leakage
    snap_by_split_node = defaultdict(list)
    for s in snaps:
        snap_by_split_node[(s["split"], s["facility_id"])].append(s)

    def make_node_matrix(split_name: str) -> np.ndarray:
        X = np.zeros((len(nodes), 9), dtype=np.float32)
        for n in nodes:
            i = node_idx[n["facility_id"]]
            rows = snap_by_split_node.get((split_name, n["facility_id"]), [])
            if rows:
                mean_stock = np.mean([float(r["S_obs_kg"]) for r in rows])
                mean_in = np.mean([float(r["I_vt_kg"]) for r in rows])
                mean_out = np.mean([float(r["O_vt_kg"]) for r in rows])
                mean_z = np.mean([float(r["z_vt"]) for r in rows])
                mean_pend = np.mean([float(r["pending_event_count"]) for r in rows])
            else:
                mean_stock = mean_in = mean_out = mean_z = mean_pend = 0.0
            X[i, 0] = mean_stock
            X[i, 1] = mean_in
            X[i, 2] = mean_out
            X[i, 3] = mean_z
            X[i, 4] = mean_pend
            X[i, 5 + ftype_map[n["facility_type"]]] = 1.0
        return X

    # Edge features: [d_ij, r_ij, ell_ij, C_e, time_since_prev, is_pending_offline, seal_match, moisture_ok, weighment_signed]
    def extract_edges(split_name: str):
        sub = [e for e in edges if e["split"] == split_name]
        src = np.array([node_idx[e["source_id"]] for e in sub], dtype=np.int64)
        dst = np.array([node_idx[e["target_id"]] for e in sub], dtype=np.int64)
        Z = np.array(
            [
                [
                    float(e["d_ij"]),
                    float(e["r_ij"]),
                    float(e["ell_ij_hours"]),
                    float(e["C_e"]),
                    float(e["time_since_prev_accepted_hr"]),
                    1.0 if e["event_status"] == "PENDING_OFFLINE" else 0.0,
                    float(e["seal_match"]),
                    float(e["moisture_ok"]),
                    float(e["weighment_signed"]),
                ]
                for e in sub
            ],
            dtype=np.float32,
        )
        y = np.array([int(e["label_anomaly"]) for e in sub], dtype=np.float32)
        rule_flag = np.array([int(e["rule_flag"]) for e in sub], dtype=np.float32)
        fams = [e["attack_family"] for e in sub]
        return src, dst, Z, y, rule_flag, fams

    X_train_raw = make_node_matrix("train")
    X_val_raw = make_node_matrix("val")
    X_test_raw = make_node_matrix("test")

    # Train-only standardisation for continuous node features (cols 0..4)
    mu_x = X_train_raw[:, :5].mean(axis=0, keepdims=True)
    sd_x = X_train_raw[:, :5].std(axis=0, keepdims=True) + 1e-6
    for X in (X_train_raw, X_val_raw, X_test_raw):
        X[:, :5] = (X[:, :5] - mu_x) / sd_x

    tr = extract_edges("train")
    va = extract_edges("val")
    te = extract_edges("test")

    # Train-only standardisation for continuous edge features (cols 0..4)
    # Apply arcsinh compression on d_ij (col 0) and r_ij*100 (col 1) so sub-tolerance A7
    # signals (0.55%-0.92%) are not squashed by extreme A1/A2 outliers.
    for _, _, Z, _, _, _ in (tr, va, te):
        Z[:, 0] = np.arcsinh(Z[:, 0] * 0.1)
        Z[:, 1] = np.arcsinh(Z[:, 1] * 100.0)
    mu_z = tr[2][:, :5].mean(axis=0, keepdims=True)
    sd_z = tr[2][:, :5].std(axis=0, keepdims=True) + 1e-6
    for _, _, Z, _, _, _ in (tr, va, te):
        Z[:, :5] = (Z[:, :5] - mu_z) / sd_z

    return (X_train_raw, tr), (X_val_raw, va), (X_test_raw, te)


class GraphLayer(nn.Module):
    def __init__(self, hidden_dim: int, edge_dim: int, mode: str):
        super().__init__()
        self.mode = mode
        self.U_e = nn.Linear(edge_dim, hidden_dim, bias=False)
        self.norm = nn.LayerNorm(hidden_dim)
        if mode in ("edge_gat", "gatv2", "gat"):
            att_in = hidden_dim * 3 if mode in ("edge_gat", "gatv2") else hidden_dim * 2
            self.att_vec = nn.Parameter(torch.empty(att_in, 1))
            nn.init.xavier_uniform_(self.att_vec)
            if mode == "gatv2":
                self.W_dyn = nn.Linear(att_in, att_in)

    def forward(self, H: torch.Tensor, src: torch.Tensor, dst: torch.Tensor, Z: torch.Tensor) -> torch.Tensor:
        N = H.size(0)
        E_feat = self.U_e(Z)
        # Bidirectional neighborhood per Eq. 18: N(i) = {j : (j,i) in E or (i,j) in E}
        b_src = torch.cat([src, dst], dim=0)
        b_dst = torch.cat([dst, src], dim=0)
        b_E = torch.cat([E_feat, E_feat], dim=0)

        if self.mode in ("gcn", "mean_agg"):
            agg = torch.zeros_like(H)
            deg = torch.zeros((N, 1), device=H.device)
            msg = H[b_src] + (b_E if self.mode == "mean_agg" else 0.0)
            agg.index_add_(0, b_dst, msg)
            deg.index_add_(0, b_dst, torch.ones((b_src.size(0), 1), device=H.device))
            return self.norm(F.elu(H + agg / torch.clamp(deg, min=1.0)))

        if self.mode == "edge_gat":
            cat = torch.cat([H[b_dst], H[b_src], b_E], dim=-1)
            e_ij = F.leaky_relu(cat @ self.att_vec, 0.2).squeeze(-1)
            msg = H[b_src] + b_E
        elif self.mode == "gatv2":
            cat = torch.cat([H[b_dst], H[b_src], b_E], dim=-1)
            e_ij = (F.leaky_relu(self.W_dyn(cat), 0.2) @ self.att_vec).squeeze(-1)
            msg = H[b_src] + b_E
        else:  # standard gat (node-only attention)
            cat = torch.cat([H[b_dst], H[b_src]], dim=-1)
            e_ij = F.leaky_relu(cat @ self.att_vec, 0.2).squeeze(-1)
            msg = H[b_src]

        e_max = torch.full((N,), -1e9, device=H.device)
        e_max.scatter_reduce_(0, b_dst, e_ij, reduce="amax", include_self=True)
        exp_e = torch.exp(e_ij - e_max[b_dst])
        denom = torch.zeros((N,), device=H.device)
        denom.index_add_(0, b_dst, exp_e)
        alpha = exp_e / torch.clamp(denom[b_dst], min=1e-9)

        agg = torch.zeros_like(H)
        agg.index_add_(0, b_dst, msg * alpha.unsqueeze(-1))
        return self.norm(F.elu(H + agg))


class GraphTransferModel(nn.Module):
    def __init__(self, node_dim: int, edge_dim: int, hidden_dim: int = 24, mode: str = "edge_gat"):
        super().__init__()
        self.mode = mode
        self.W_n = nn.Linear(node_dim, hidden_dim, bias=False)
        if mode == "edge_gat":
            self.layer1_h1 = GraphLayer(hidden_dim, edge_dim, "edge_gat")
            self.layer1_h2 = GraphLayer(hidden_dim, edge_dim, "gatv2")
            self.layer2 = GraphLayer(hidden_dim, edge_dim, "edge_gat")
            self.head_proj = nn.Linear(hidden_dim * 2, hidden_dim)
        else:
            self.layer1 = GraphLayer(hidden_dim, edge_dim, mode)
            self.layer2 = GraphLayer(hidden_dim, edge_dim, mode)
        self.mlp = nn.Sequential(
            nn.Linear(hidden_dim * 2 + edge_dim, 40),
            nn.ELU(),
            nn.Dropout(0.15),
            nn.Linear(40, 1),
        )

    def forward(self, X: torch.Tensor, src: torch.Tensor, dst: torch.Tensor, Z: torch.Tensor) -> torch.Tensor:
        H = F.elu(self.W_n(X))
        if self.mode == "edge_gat":
            H1 = torch.cat([self.layer1_h1(H, src, dst, Z), self.layer1_h2(H, src, dst, Z)], dim=-1)
            H = F.elu(self.head_proj(H1))
            H = self.layer2(H, src, dst, Z)
        else:
            H = self.layer1(H, src, dst, Z)
            H = self.layer2(H, src, dst, Z)
        g_ij = torch.cat([H[src], H[dst], Z], dim=-1)
        return self.mlp(g_ij).squeeze(-1)


class LogisticModel(nn.Module):
    def __init__(self, edge_dim: int):
        super().__init__()
        self.lin = nn.Linear(edge_dim, 1)

    def forward(self, _X, _src, _dst, Z):
        return self.lin(Z).squeeze(-1)


def train_and_eval(name, model, train_data, val_data, test_data, edge_mask=None, epochs=320, lr=0.006):
    torch.manual_seed(SEED)
    np.random.seed(SEED)
    X_tr, (s_tr, d_tr, Z_tr, y_tr, _, _) = train_data
    X_va, (s_va, d_va, Z_va, y_va, _, _) = val_data
    X_te, (s_te, d_te, Z_te, y_te, _, fams_te) = test_data

    if edge_mask is not None:
        Z_tr = Z_tr[:, edge_mask]
        Z_va = Z_va[:, edge_mask]
        Z_te = Z_te[:, edge_mask]

    X_tr_t, s_tr_t, d_tr_t, Z_tr_t, y_tr_t = (
        torch.tensor(X_tr), torch.tensor(s_tr), torch.tensor(d_tr), torch.tensor(Z_tr), torch.tensor(y_tr)
    )
    X_va_t, s_va_t, d_va_t, Z_va_t = (
        torch.tensor(X_va), torch.tensor(s_va), torch.tensor(d_va), torch.tensor(Z_va)
    )
    X_te_t, s_te_t, d_te_t, Z_te_t = (
        torch.tensor(X_te), torch.tensor(s_te), torch.tensor(d_te), torch.tensor(Z_te)
    )

    n_pos = float(np.sum(y_tr == 1))
    n_neg = float(np.sum(y_tr == 0))
    pos_weight = torch.tensor([2.0], dtype=torch.float32)
    criterion = nn.BCEWithLogitsLoss(pos_weight=pos_weight)
    opt = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=1e-3)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=epochs)

    best_val_auc = -1.0
    best_state = None
    for epoch in range(epochs):
        model.train()
        opt.zero_grad()
        logits = model(X_tr_t, s_tr_t, d_tr_t, Z_tr_t)
        loss = criterion(logits, y_tr_t)
        loss.backward()
        opt.step()
        sched.step()

        if (epoch + 1) % 5 == 0:
            model.eval()
            with torch.no_grad():
                v_scores = torch.sigmoid(model(X_va_t, s_va_t, d_va_t, Z_va_t)).numpy()
                v_auc = compute_pr_auc(y_va, v_scores)
                if v_auc > best_val_auc:
                    best_val_auc = v_auc
                    best_state = {k: v.clone() for k, v in model.state_dict().items()}

    if best_state is not None:
        model.load_state_dict(best_state)

    model.eval()
    with torch.no_grad():
        val_scores = torch.sigmoid(model(X_va_t, s_va_t, d_va_t, Z_va_t)).numpy()
        test_scores = torch.sigmoid(model(X_te_t, s_te_t, d_te_t, Z_te_t)).numpy()

    theta_star = select_best_threshold(y_val=y_va, scores_val=val_scores)
    test_metrics = compute_metrics(y_te, test_scores, theta_star)
    test_metrics["threshold_val"] = theta_star

    # Per-attack-family recall on test set
    per_family = {}
    for fam in sorted({f for f in fams_te if f != "NORMAL"}):
        idx = [i for i, f in enumerate(fams_te) if f == fam]
        if idx:
            fam_preds = (test_scores[idx] >= theta_star).astype(int)
            per_family[fam] = round(float(np.mean(fam_preds)), 4)

    return test_metrics, per_family, model


def main():
    nodes = read_csv("nodes.csv")
    edges = read_csv("edges.csv")
    snaps = read_csv("node_period_snapshots.csv")

    train_data, val_data, test_data = build_graph_tensors(nodes, edges, snaps)
    node_dim = train_data[0].shape[1]
    edge_dim = train_data[1][2].shape[1]

    # 1. Deterministic Rules baseline
    _, (_, _, _, y_te, rule_te, fams_te) = test_data
    rules_metrics = compute_metrics(y_te, rule_te, 0.5)
    rules_family = {}
    for fam in sorted({f for f in fams_te if f != "NORMAL"}):
        idx = [i for i, f in enumerate(fams_te) if f == fam]
        rules_family[fam] = round(float(np.mean(rule_te[idx] >= 0.5)), 4)

    results = {"Deterministic Rules": rules_metrics}
    family_recall = {"Deterministic Rules": rules_family}

    # 2. Learned models
    specs = [
        ("Logistic Regression", LogisticModel(edge_dim), None),
        ("Standard GCN", GraphTransferModel(node_dim, edge_dim, mode="gcn"), None),
        ("Standard GAT", GraphTransferModel(node_dim, edge_dim, mode="gat"), None),
        ("GATv2", GraphTransferModel(node_dim, edge_dim, mode="gatv2"), None),
        ("Edge-Aware GAT (Proposed)", GraphTransferModel(node_dim, edge_dim, mode="edge_gat"), None),
    ]

    proposed_model = None
    for name, mdl, mask in specs:
        m, fam_rec, trained = train_and_eval(name, mdl, train_data, val_data, test_data, edge_mask=mask)
        results[name] = m
        family_recall[name] = fam_rec
        if name == "Edge-Aware GAT (Proposed)":
            proposed_model = trained

    # 3. Ablation Studies (Table 5.1 / Section 5.3)
    # Cols in Z: 0:d_ij, 1:r_ij, 2:ell_ij, 3:C_e, 4:time_since_prev, 5:offline, 6:seal, 7:moisture, 8:weighment
    ablation_specs = [
        ("Ablation: w/o Temporal Features", GraphTransferModel(node_dim, edge_dim - 2, mode="edge_gat"), [0, 1, 3, 5, 6, 7, 8]),
        ("Ablation: w/o Evidence Features", GraphTransferModel(node_dim, edge_dim - 4, mode="edge_gat"), [0, 1, 2, 4, 5]),
        ("Ablation: Mean Aggregation (No Attention)", GraphTransferModel(node_dim, edge_dim, mode="mean_agg"), None),
    ]
    ablations = {}
    for name, mdl, mask in ablation_specs:
        m, _, _ = train_and_eval(name, mdl, train_data, val_data, test_data, edge_mask=mask)
        ablations[name] = m

    if proposed_model is not None:
        torch.save(proposed_model.state_dict(), CKPT_PATH)

    payload = {
        "dataset": "data/audit_calibrated_pds",
        "split_counts": {
            "train": int(len(train_data[1][3])),
            "val": int(len(val_data[1][3])),
            "test": int(len(test_data[1][3])),
        },
        "test_benchmark": results,
        "per_attack_family_recall": family_recall,
        "ablation_study": ablations,
        "is_synthetic_labels": True,
    }
    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)

    print(json.dumps(payload, indent=2))


if __name__ == "__main__":
    main()
