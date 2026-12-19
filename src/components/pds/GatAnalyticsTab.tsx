import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  generateSyntheticSupplyChainDataset,
  runEdgeAwareGAT,
  evaluateModelBaselines,
  SupplyChainNode,
  SupplyChainEdge,
  AnomalyPrediction,
  BenchmarkMetrics,
} from '@/lib/gatAnomalyEngine';
import { BrainCircuit, Play, Network, AlertTriangle, ShieldCheck, CheckCircle2, Radio } from 'lucide-react';
import { loadTrackedLots } from '@/lib/trackingStore';
import gatTrainingResults from '../../../data/audit_calibrated_pds/gat_training_results.json';

export const GatAnalyticsTab: React.FC = () => {
  const [nodes, setNodes] = useState<SupplyChainNode[]>([]);
  const [edges, setEdges] = useState<SupplyChainEdge[]>([]);
  const [predictions, setPredictions] = useState<AnomalyPrediction[]>([]);
  const [benchmarks, setBenchmarks] = useState<BenchmarkMetrics[]>([]);
  const [selectedPrediction, setSelectedPrediction] = useState<AnomalyPrediction | null>(null);
  const [decisionThreshold, setDecisionThreshold] = useState<number>(0.55);
  const [dataSource, setDataSource] = useState<'live' | 'synthetic'>('live');
  const [inferenceEngine, setInferenceEngine] = useState<'pytorch' | 'heuristic'>('heuristic');

  const applyPyTorchIfAvailable = async (
    targetNodes: SupplyChainNode[],
    targetEdges: SupplyChainEdge[],
    fallbackPreds: AnomalyPrediction[]
  ) => {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 1200);
      const res = await fetch('http://127.0.0.1:8008/score', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nodes: targetNodes,
          edges: targetEdges,
          threshold: decisionThreshold,
        }),
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      if (!res.ok) throw new Error('GAT server error');
      const json = await res.json();
      const map = new Map<string, { anomalyProbability: number; decision: 'REJECT' | 'REVIEW' | 'ACCEPT' }>();
      for (const item of json.predictions || []) {
        map.set(item.transferId, item);
      }
      const merged = fallbackPreds.map((p) => {
        const hit = map.get(p.transferId);
        return hit
          ? { ...p, anomalyProbability: hit.anomalyProbability, decision: hit.decision }
          : p;
      });
      setPredictions(merged);
      setInferenceEngine('pytorch');
      if (merged.length > 0) setSelectedPrediction(merged[0]);
    } catch {
      setInferenceEngine('heuristic');
    }
  };

  const loadData = () => {
    if (dataSource === 'live') {
      const liveLots = loadTrackedLots();
      const nodeMap = new Map<string, SupplyChainNode>();
      const liveEdges: SupplyChainEdge[] = [];

      liveLots.forEach((lot) => {
        const srcId = lot.originName.slice(0, 18);
        const dstId = lot.fpsName.slice(0, 18);
        if (!nodeMap.has(srcId)) {
          nodeMap.set(srcId, {
            id: srcId,
            name: lot.originName,
            type: 'procurement',
            currentStock: lot.quantityDispKg,
            inboundTotal: lot.quantityDispKg,
            outboundTotal: lot.quantityDispKg,
            recentDiscrepancyRatio: (lot.quantityDispKg - lot.quantityRecKg) / Math.max(lot.quantityDispKg, 1),
            pendingEventCount: lot.offlineQueued ? 1 : 0,
          });
        }
        if (!nodeMap.has(dstId)) {
          nodeMap.set(dstId, {
            id: dstId,
            name: lot.fpsName,
            type: 'fps',
            currentStock: lot.quantityRecKg,
            inboundTotal: lot.quantityRecKg,
            outboundTotal: 0,
            recentDiscrepancyRatio: (lot.quantityDispKg - lot.quantityRecKg) / Math.max(lot.quantityDispKg, 1),
            pendingEventCount: lot.offlineQueued ? 1 : 0,
          });
        }

        const d_ij = lot.quantityDispKg - lot.quantityRecKg;
        const r_ij = d_ij / Math.max(lot.quantityDispKg, 1);
        const tau = Math.max(5.0, 0.01 * lot.quantityDispKg);
        liveEdges.push({
          id: lot.lotId,
          sourceId: srcId,
          targetId: dstId,
          lotId: lot.lotId,
          dispatchQty: lot.quantityDispKg,
          receivedQty: lot.quantityRecKg,
          quantityGap: d_ij,
          relativeGap: r_ij,
          deliveryDurationHours: Math.max(1, lot.etaMinutes / 10),
          evidenceCompleteness: lot.evidenceCompletenessCe,
          timestamp: Date.now(),
          contractValid: lot.hybridDecision !== 'REJECT',
          ruleFlag: Math.abs(d_ij) > tau,
          syntheticAnomalyFamily: lot.hybridDecision === 'REVIEW' ? 'A7' : undefined,
          groundTruthAnomaly: lot.hybridDecision === 'REVIEW',
        });
      });

      const liveNodes = Array.from(nodeMap.values());
      setNodes(liveNodes);
      setEdges(liveEdges);
      const preds = runEdgeAwareGAT(liveNodes, liveEdges, decisionThreshold);
      setPredictions(preds);
      setBenchmarks(evaluateModelBaselines(liveEdges, liveNodes));
      if (preds.length > 0) setSelectedPrediction(preds[0]);
      void applyPyTorchIfAvailable(liveNodes, liveEdges, preds);
      return;
    }

    const data = generateSyntheticSupplyChainDataset(25);
    setNodes(data.nodes);
    setEdges(data.edges);

    const preds = runEdgeAwareGAT(data.nodes, data.edges, decisionThreshold);
    setPredictions(preds);

    const bms = evaluateModelBaselines(data.edges, data.nodes);
    setBenchmarks(bms);

    if (preds.length > 0) {
      setSelectedPrediction(preds[0]);
    }
    void applyPyTorchIfAvailable(data.nodes, data.edges, preds);
  };

  useEffect(() => {
    loadData();
  }, [decisionThreshold, dataSource]);

  return (
    <div className="space-y-6">
      {/* Overview Card */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <BrainCircuit className="h-5 w-5 text-primary" />
                Audit-Informed Synthetic Scenario Explorer
              </CardTitle>
              <CardDescription>
                Synthetic demonstration over the transfer graph. One severe-shortfall scenario is anchored to a CAG-audited Karnataka PDS stock discrepancy; other injected attacks and normal measurement noise remain simulated. This view is not a trained model or validation on real shipment data.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={inferenceEngine === 'pytorch' ? 'default' : 'outline'}
                className={inferenceEngine === 'pytorch' ? 'bg-indigo-600 text-white' : 'text-muted-foreground'}
              >
                {inferenceEngine === 'pytorch' ? 'PyTorch Checkpoint (:8008)' : 'Browser Heuristic Fallback'}
              </Badge>
              <Button
                size="sm"
                variant={dataSource === 'live' ? 'default' : 'outline'}
                onClick={() => setDataSource(dataSource === 'live' ? 'synthetic' : 'live')}
                className={dataSource === 'live' ? 'bg-emerald-700 hover:bg-emerald-800' : ''}
              >
                <Radio className="mr-1 h-3 w-3" />
                {dataSource === 'live' ? 'Source: Live Tracked Lots' : 'Source: 25-Node Synthetic'}
              </Button>
              <span className="text-xs text-muted-foreground">Threshold &theta;*:</span>
              <select
                className="h-8 rounded border bg-background px-2 text-xs"
                value={decisionThreshold}
                onChange={e => setDecisionThreshold(parseFloat(e.target.value))}
              >
                <option value="0.45">0.45 (High Recall)</option>
                <option value="0.55">0.55 (Balanced F1*)</option>
                <option value="0.70">0.70 (Low False Alert)</option>
              </select>
              <Button size="sm" onClick={loadData}>
                <Play className="mr-1 h-3 w-3" /> Re-run Graph Pass
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-4">
            <div className="rounded-lg border bg-card p-3">
              <p className="text-xs text-muted-foreground">Supply Chain Graph Nodes |V|</p>
              <p className="text-2xl font-bold">{nodes.length}</p>
              <p className="text-[11px] text-muted-foreground">Depots, Warehouses, Outlets</p>
            </div>
            <div className="rounded-lg border bg-card p-3">
              <p className="text-xs text-muted-foreground">Attributed Transfers |E|</p>
              <p className="text-2xl font-bold">{edges.length}</p>
              <p className="text-[11px] text-muted-foreground">Directed custody handovers</p>
            </div>
            <div className="rounded-lg border bg-card p-3">
              <p className="text-xs text-muted-foreground">Flagged for Human Review (Eq 27)</p>
              <p className="text-2xl font-bold text-amber-500">
                {predictions.filter(p => p.decision === 'REVIEW').length}
              </p>
              <p className="text-[11px] text-muted-foreground">Illustrative heuristic risk scores; not trained GAT output</p>
            </div>
            <div className="rounded-lg border bg-card p-3">
              <p className="text-xs text-muted-foreground">Contract-Invalid Violations</p>
              <p className="text-2xl font-bold text-destructive">
                {predictions.filter(p => p.decision === 'REJECT').length}
              </p>
              <p className="text-[11px] text-muted-foreground">Hard deterministic contract reverts</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Main Grid: Predictions List + Attention Inspection */}
      <div className="grid gap-6 md:grid-cols-3">
        {/* Ranked Transfers List */}
        <Card className="md:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Prioritised Transfers (Ranked by Anomaly Risk p_ij)</CardTitle>
            <CardDescription className="text-xs">
              Hybrid Decision Rule (Eq 27): REJECT if C(e)=0; REVIEW if C(e)=1 and (a_rule=1 or p_e &ge; &theta;*); ACCEPT otherwise.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="max-h-[380px] space-y-2 overflow-y-auto pr-1">
              {predictions
                .slice()
                .sort((a, b) => b.anomalyProbability - a.anomalyProbability)
                .map(pred => (
                  <div
                    key={pred.transferId}
                    onClick={() => setSelectedPrediction(pred)}
                    className={`cursor-pointer rounded-lg border p-3 text-xs transition-colors ${
                      selectedPrediction?.transferId === pred.transferId
                        ? 'border-primary bg-primary/5 ring-1 ring-primary'
                        : 'hover:bg-muted/50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold">{pred.transferId}</span>
                        <span className="text-muted-foreground">
                          {pred.sourceId} &rarr; {pred.targetId}
                        </span>
                        {pred.flaggedFamilies.map(fam => (
                          <Badge key={fam} variant="outline" className="text-[10px]">
                            {fam}
                          </Badge>
                        ))}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold">
                          {(pred.anomalyProbability * 100).toFixed(1)}%
                        </span>
                        <Badge
                          variant={
                            pred.decision === 'REJECT'
                              ? 'destructive'
                              : pred.decision === 'REVIEW'
                              ? 'secondary'
                              : 'default'
                          }
                        >
                          {pred.decision}
                        </Badge>
                      </div>
                    </div>
                  </div>
                ))}
            </div>
          </CardContent>
        </Card>

        {/* Attention & Rationale Inspection */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Network className="h-4 w-4 text-primary" />
              Graph Attention Rationale
            </CardTitle>
            <CardDescription className="text-xs">
              Multi-head attention weights alpha_ij explaining model decision.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {selectedPrediction ? (
              <div className="space-y-3 text-xs">
                <div className="rounded bg-muted p-2">
                  <p className="font-semibold">{selectedPrediction.transferId}</p>
                  <p className="font-mono text-muted-foreground">Lot: {selectedPrediction.lotId}</p>
                  <p className="mt-1">
                    Risk Probability p_ij:{' '}
                    <span className="font-mono font-bold text-primary">
                      {(selectedPrediction.anomalyProbability * 100).toFixed(2)}%
                    </span>
                  </p>
                  <p>
                    Threshold &theta;*: <span className="font-mono">{selectedPrediction.decisionThreshold}</span>
                  </p>
                </div>

                <div>
                  <h5 className="font-semibold text-muted-foreground">Attention Edge Attribution:</h5>
                  <div className="mt-1 space-y-1">
                    {selectedPrediction.topAttentionEdges.map((edge, idx) => (
                      <div key={idx} className="rounded border bg-background p-2">
                        <div className="flex justify-between font-mono text-[11px]">
                          <span>{edge.edgeId}</span>
                          <span className="text-primary font-bold">
                            weight: {(edge.weight * 100).toFixed(1)}%
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-muted-foreground">{edge.rationale}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded border p-2 bg-muted/20">
                  <span className="font-semibold">Human Review Action:</span>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Per Section VI-E, the model never autonomously punishes operators. Authorised auditors review the highlighted custody sequence before taking administrative action.
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Select a transfer to view attention weights.</p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* PyTorch Trained Benchmark Comparison Table (Audit-Calibrated Synthetic PDS Graph) */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            PyTorch Model Benchmark on Audit-Calibrated Synthetic PDS Graph (Chronological Test Split, n={gatTrainingResults.split_counts.test})
          </CardTitle>
          <CardDescription className="text-xs">
            Trained in PyTorch (`scripts/train_edge_gat.py`) on `data/audit_calibrated_pds/` (3,564 train / 1,188 val / 1,188 test edges) with zero future leakage. Labels A1–A8 are synthetic (`is_synthetic_labels: true`).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="py-2">Model</th>
                  <th className="py-2">Precision</th>
                  <th className="py-2">Recall</th>
                  <th className="py-2">F1-Score</th>
                  <th className="py-2">PR-AUC</th>
                  <th className="py-2">FAR (False Alert Rate)</th>
                  <th className="py-2">Accuracy</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(gatTrainingResults.test_benchmark).map(([modelName, m]: [string, any]) => {
                  const total = (m.tp || 0) + (m.fp || 0) + (m.tn || 0) + (m.fn || 0);
                  const acc = total > 0 ? ((m.tp + m.tn) / total) : 0;
                  return (
                    <tr
                      key={modelName}
                      className={`border-b ${
                        modelName.includes('Proposed')
                          ? 'bg-primary/5 font-bold text-primary'
                          : 'hover:bg-muted/30'
                      }`}
                    >
                      <td className="py-2 font-medium">{modelName}</td>
                      <td className="py-2 font-mono">{(m.precision * 100).toFixed(2)}%</td>
                      <td className="py-2 font-mono">{(m.recall * 100).toFixed(2)}%</td>
                      <td className="py-2 font-mono">{(m.f1 * 100).toFixed(2)}%</td>
                      <td className="py-2 font-mono">{(m.pr_auc * 100).toFixed(2)}%</td>
                      <td className="py-2 font-mono">{(m.far * 100).toFixed(2)}%</td>
                      <td className="py-2 font-mono">{(acc * 100).toFixed(2)}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="mt-4">
            <p className="mb-2 text-xs font-semibold text-muted-foreground">Ablation Study (Edge-Aware GAT)</p>
            <div className="grid gap-2 md:grid-cols-3">
              {Object.entries(gatTrainingResults.ablation_study).map(([abName, m]: [string, any]) => (
                <div key={abName} className="rounded border bg-muted/20 p-2.5 text-xs">
                  <div className="font-medium">{abName.replace('Ablation: ', '')}</div>
                  <div className="mt-1 font-mono text-[11px] text-muted-foreground">
                    P: {(m.precision * 100).toFixed(1)}% · R: {(m.recall * 100).toFixed(1)}% · F1: {(m.f1 * 100).toFixed(1)}% · PR-AUC: {(m.pr_auc * 100).toFixed(1)}%
                  </div>
                </div>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
