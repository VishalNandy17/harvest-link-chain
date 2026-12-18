export interface CertificatePayload {
  lotId: string;
  productName: string;
  quantity: string;
  source: string;
  purchaseDate: string;
  farmerShare?: string;
  commitmentHash: string;
  farmTx?: string;
  distributorTx?: string;
  retailTx?: string;
  contractAddress?: string;
  verifyUrl?: string;
}

export function downloadVerificationCertificate(data: CertificatePayload) {
  const issuedAt = new Date().toLocaleString('en-IN', { hour12: true });
  const contractAddr = data.contractAddress || '0x9E9a23A7a549F569e36ae1594e5C1A34397d9A0B';
  const verifyUrl = data.verifyUrl || `${window.location.origin}/tracking`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>HarvestLink Verification Certificate — ${data.lotId}</title>
<style>
  body { font-family: 'Segoe UI', Tahoma, sans-serif; background: #f8fafc; color: #0f172a; margin: 0; padding: 32px; }
  .cert { max-width: 780px; margin: 0 auto; background: #fff; border: 3px solid #166534; border-radius: 12px; padding: 36px; box-shadow: 0 10px 30px rgba(0,0,0,0.08); }
  .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #dcfce7; padding-bottom: 16px; margin-bottom: 24px; }
  .brand { font-size: 24px; font-weight: 800; color: #166534; }
  .badge { background: #dcfce7; color: #166534; padding: 6px 14px; border-radius: 999px; font-weight: 700; font-size: 12px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 24px; }
  .field { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; }
  .label { font-size: 11px; text-transform: uppercase; color: #64748b; font-weight: 700; }
  .val { font-size: 15px; font-weight: 600; margin-top: 4px; word-break: break-word; }
  .chain-box { background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 16px; margin-bottom: 20px; }
  .mono { font-family: Consolas, monospace; font-size: 12px; color: #1e293b; word-break: break-all; }
  .footer { display: flex; justify-content: space-between; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 14px; }
</style>
</head>
<body>
  <div class="cert">
    <div class="header">
      <div>
        <div class="brand">HarvestLink Supply-Chain Certificate</div>
        <div style="font-size:13px;color:#475569;">Verifiable Public Distribution System &amp; Food Traceability</div>
      </div>
      <div class="badge">VERIFIED AUTHENTIC</div>
    </div>

    <div class="grid">
      <div class="field"><div class="label">Lot / Batch Identifier</div><div class="val">${data.lotId}</div></div>
      <div class="field"><div class="label">Commodity / Product</div><div class="val">${data.productName} (${data.quantity})</div></div>
      <div class="field"><div class="label">Custody Route</div><div class="val">${data.source}</div></div>
      <div class="field"><div class="label">Verification Date</div><div class="val">${data.purchaseDate}</div></div>
    </div>

    <div class="chain-box">
      <div style="font-weight:700;color:#166534;margin-bottom:8px;">Ethereum Sepolia &amp; Cryptographic Commitment Proof</div>
      <div style="margin-bottom:6px;"><span class="label">Contract Address:</span> <span class="mono">${contractAddr}</span></div>
      <div style="margin-bottom:6px;"><span class="label">Commitment Hash:</span> <span class="mono">${data.commitmentHash}</span></div>
      ${data.farmTx ? `<div style="margin-bottom:4px;"><span class="label">Farm TX:</span> <span class="mono">${data.farmTx}</span></div>` : ''}
      ${data.distributorTx ? `<div style="margin-bottom:4px;"><span class="label">Distributor TX:</span> <span class="mono">${data.distributorTx}</span></div>` : ''}
      ${data.retailTx ? `<div><span class="label">Retail TX:</span> <span class="mono">${data.retailTx}</span></div>` : ''}
    </div>

    <div class="footer">
      <div>Issued: ${issuedAt}</div>
      <div>Verify at: ${verifyUrl}</div>
    </div>
  </div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `HarvestLink_Certificate_${data.lotId.replace(/[^a-zA-Z0-9_-]/g, '_')}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
