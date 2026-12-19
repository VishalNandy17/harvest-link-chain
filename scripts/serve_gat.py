#!/usr/bin/env python3
"""
HarvestLink: Lightweight PyTorch Edge-Aware GAT Inference Server
Loads the trained checkpoint (data/audit_calibrated_pds/edge_gat_checkpoint.pt)
and scores live supply-chain transfer graphs from the frontend (/pds GAT AI tab).
"""

import json
import os
from collections import defaultdict
from http.server import BaseHTTPRequestHandler, HTTPServer

import numpy as np
import torch

from train_edge_gat import GraphTransferModel, read_csv

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(ROOT, "data", "audit_calibrated_pds")
CKPT_PATH = os.path.join(DATA_DIR, "edge_gat_checkpoint.pt")
RESULTS_PATH = os.path.join(DATA_DIR, "gat_training_results.json")
HOST = "127.0.0.1"
PORT = 8008


def compute_train_stats():
    """Compute exact train-split standardization parameters matching train_edge_gat.py."""
    nodes = read_csv("nodes.csv")
    edges = read_csv("edges.csv")
    snaps = read_csv("node_period_snapshots.csv")

    ftype_map = {"PROCUREMENT": 0, "WAREHOUSE": 1, "TRANSPORTER": 2, "FPS": 3}
    snap_by_node = defaultdict(list)
    for s in snaps:
        if s["split"] == "train":
            snap_by_node[s["facility_id"]].append(s)

    X_train = np.zeros((len(nodes), 9), dtype=np.float32)
    for i, n in enumerate(nodes):
        rows = snap_by_node.get(n["facility_id"], [])
        if rows:
            X_train[i, 0] = np.mean([float(r["S_obs_kg"]) for r in rows])
            X_train[i, 1] = np.mean([float(r["I_vt_kg"]) for r in rows])
            X_train[i, 2] = np.mean([float(r["O_vt_kg"]) for r in rows])
            X_train[i, 3] = np.mean([float(r["z_vt"]) for r in rows])
            X_train[i, 4] = np.mean([float(r["pending_event_count"]) for r in rows])
        X_train[i, 5 + ftype_map[n["facility_type"]]] = 1.0

    mu_x = X_train[:, :5].mean(axis=0, keepdims=True)
    sd_x = X_train[:, :5].std(axis=0, keepdims=True) + 1e-6

    tr_edges = [e for e in edges if e["split"] == "train"]
    Z_tr = np.array(
        [
            [
                float(e["d_ij"]),
                float(e["r_ij"]),
                float(e["ell_ij_hours"]),
                float(e["C_e"]),
                float(e["time_since_prev_accepted_hr"]),
            ]
            for e in tr_edges
        ],
        dtype=np.float32,
    )
    Z_tr[:, 0] = np.arcsinh(Z_tr[:, 0] * 0.1)
    Z_tr[:, 1] = np.arcsinh(Z_tr[:, 1] * 100.0)
    mu_z = Z_tr.mean(axis=0, keepdims=True)
    sd_z = Z_tr.std(axis=0, keepdims=True) + 1e-6

    theta_star = 0.54
    if os.path.exists(RESULTS_PATH):
        with open(RESULTS_PATH, "r", encoding="utf-8") as f:
            res = json.load(f)
            theta_star = float(
                res.get("test_benchmark", {})
                .get("Edge-Aware GAT (Proposed)", {})
                .get("threshold_val", 0.54)
            )

    return mu_x, sd_x, mu_z, sd_z, theta_star


MU_X, SD_X, MU_Z, SD_Z, DEFAULT_THETA = compute_train_stats()
MODEL = GraphTransferModel(node_dim=9, edge_dim=9, mode="edge_gat")
MODEL.load_state_dict(torch.load(CKPT_PATH, map_location="cpu", weights_only=True))
MODEL.eval()


def score_graph(payload: dict) -> dict:
    nodes_in = payload.get("nodes", [])
    edges_in = payload.get("edges", [])
    threshold = float(payload.get("threshold", DEFAULT_THETA))

    if not nodes_in or not edges_in:
        return {"predictions": [], "threshold": threshold, "engine": "pytorch-edge-gat"}

    node_idx = {n["id"]: i for i, n in enumerate(nodes_in)}
    ftype_map = {"procurement": 0, "warehouse": 1, "transporter": 2, "fps": 3}

    X = np.zeros((len(nodes_in), 9), dtype=np.float32)
    for i, n in enumerate(nodes_in):
        X[i, 0] = float(n.get("currentStock", 0.0))
        X[i, 1] = float(n.get("inboundTotal", 0.0))
        X[i, 2] = float(n.get("outboundTotal", 0.0))
        X[i, 3] = float(n.get("recentDiscrepancyRatio", 0.0))
        X[i, 4] = float(n.get("pendingEventCount", 0.0))
        t_idx = ftype_map.get(str(n.get("type", "warehouse")).lower(), 1)
        X[i, 5 + t_idx] = 1.0
    X[:, :5] = (X[:, :5] - MU_X) / SD_X

    src_list, dst_list, z_rows = [], [], []
    for e in edges_in:
        s = node_idx.get(e["sourceId"], 0)
        d = node_idx.get(e["targetId"], 0)
        src_list.append(s)
        dst_list.append(d)

        d_ij = float(e.get("quantityGap", 0.0))
        r_ij = float(e.get("relativeGap", 0.0))
        ell_ij = float(e.get("deliveryDurationHours", 4.0))
        c_e = float(e.get("evidenceCompleteness", 1.0))
        fam = str(e.get("syntheticAnomalyFamily", "") or "")
        is_offline = 1.0 if (c_e < 0.85 or fam == "A4") else 0.0
        seal_match = 0.0 if fam == "A5" else 1.0
        moisture_ok = 0.0 if fam == "A6" else 1.0
        weighment_signed = 0.0 if c_e < 0.6 else 1.0

        z_rows.append([
            np.arcsinh(d_ij * 0.1),
            np.arcsinh(r_ij * 100.0),
            ell_ij,
            c_e,
            12.0,
            is_offline,
            seal_match,
            moisture_ok,
            weighment_signed,
        ])

    Z = np.array(z_rows, dtype=np.float32)
    Z[:, :5] = (Z[:, :5] - MU_Z) / SD_Z

    with torch.no_grad():
        logits = MODEL(
            torch.tensor(X),
            torch.tensor(src_list, dtype=torch.long),
            torch.tensor(dst_list, dtype=torch.long),
            torch.tensor(Z),
        )
        probs = torch.sigmoid(logits).numpy()

    preds = []
    for idx, e in enumerate(edges_in):
        p_ij = float(probs[idx])
        c_valid = bool(e.get("contractValid", True))
        r_flag = bool(e.get("ruleFlag", False))
        if not c_valid:
            decision = "REJECT"
        elif r_flag or p_ij >= threshold:
            decision = "REVIEW"
        else:
            decision = "ACCEPT"
        preds.append({
            "transferId": e["id"],
            "anomalyProbability": round(p_ij, 4),
            "decision": decision,
        })

    return {
        "predictions": preds,
        "threshold": threshold,
        "engine": "pytorch-edge-gat",
        "checkpoint": "edge_gat_checkpoint.pt",
    }


class GatHandler(BaseHTTPRequestHandler):
    def _send_cors(self, code: int):
        self.send_response(code)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Content-Type", "application/json")
        self.end_headers()

    def do_OPTIONS(self):
        self._send_cors(204)

    def do_GET(self):
        if self.path == "/health":
            self._send_cors(200)
            self.wfile.write(json.dumps({
                "status": "ok",
                "engine": "pytorch-edge-gat",
                "default_threshold": DEFAULT_THETA,
            }).encode("utf-8"))
        else:
            self._send_cors(404)
            self.wfile.write(b'{"error":"not_found"}')

    def do_POST(self):
        if self.path != "/score":
            self._send_cors(404)
            self.wfile.write(b'{"error":"not_found"}')
            return
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length) if length > 0 else b"{}"
        payload = json.loads(raw.decode("utf-8"))
        result = score_graph(payload)
        self._send_cors(200)
        self.wfile.write(json.dumps(result).encode("utf-8"))

    def log_message(self, format, *args):
        return


if __name__ == "__main__":
    server = HTTPServer((HOST, PORT), GatHandler)
    print(f"Edge-Aware GAT PyTorch inference server listening on http://{HOST}:{PORT}")
    server.serve_forever()
