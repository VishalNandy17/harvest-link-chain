import React, { useRef } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Download, QrCode, ExternalLink, Printer } from 'lucide-react';
import { QRCodeSVG, QRCodeCanvas } from 'qrcode.react';

interface QRCodeGeneratorProps {
  data: string;
  title?: string;
  description?: string;
  size?: number;
  showDialog?: boolean;
  onClose?: () => void;
  metadata?: {
    lotId?: string;
    commodity?: string;
    custodian?: string;
    network?: string;
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function extractRefId(payload: string): string {
  try {
    if (payload.startsWith('http')) {
      const url = new URL(payload);
      const parts = url.pathname.split('/').filter(Boolean);
      return parts[parts.length - 1]?.slice(0, 22) || 'BATCH-VERIFIED';
    }
  } catch {
    // ignore URL parse error
  }
  return payload.slice(0, 22) || 'LOT-VERIFIED';
}

export const QRCodeGenerator: React.FC<QRCodeGeneratorProps> = ({
  data,
  title = "QR Code",
  description = "Scan this QR code to verify authenticity",
  size = 200,
  showDialog,
  onClose,
  metadata,
}) => {
  const canvasRef = useRef<HTMLDivElement>(null);

  // If used as a modal dialog and showDialog is false, do not render anything on page
  if (showDialog !== undefined && !showDialog) {
    return null;
  }

  const downloadQRCode = () => {
    if (!data) return;
    const qrCanvas = canvasRef.current?.querySelector('canvas');
    if (!qrCanvas) return;

    const W = 960;
    const H = 1320;
    const out = document.createElement('canvas');
    out.width = W;
    out.height = H;
    const ctx = out.getContext('2d');
    if (!ctx) return;

    // Outer background
    ctx.fillStyle = '#eef2f6';
    ctx.fillRect(0, 0, W, H);

    const cardX = 48;
    const cardY = 44;
    const cardW = W - 96;
    const cardH = H - 88;

    // Card drop shadow
    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.14)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 14;
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 28);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();

    // Card border
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 28);
    ctx.strokeStyle = '#dbe4ee';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Top forest-emerald header band (clipped to card top corners)
    ctx.save();
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 28);
    ctx.clip();
    const grad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + 170);
    grad.addColorStop(0, '#0b3b2c');
    grad.addColorStop(1, '#14532d');
    ctx.fillStyle = grad;
    ctx.fillRect(cardX, cardY, cardW, 176);

    // Subtle accent bar at very top
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(cardX, cardY, cardW, 6);
    ctx.restore();

    // Brand emblem circle
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.arc(cardX + 68, cardY + 92, 30, 0, Math.PI * 2);
    ctx.fill();
    // Shield/leaf glyph
    ctx.strokeStyle = '#86efac';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cardX + 68, cardY + 74);
    ctx.lineTo(cardX + 82, cardY + 82);
    ctx.lineTo(cardX + 80, cardY + 98);
    ctx.quadraticCurveTo(cardX + 68, cardY + 110, cardX + 68, cardY + 110);
    ctx.quadraticCurveTo(cardX + 68, cardY + 110, cardX + 56, cardY + 98);
    ctx.lineTo(cardX + 54, cardY + 82);
    ctx.closePath();
    ctx.stroke();

    // Brand title & subtitle
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 32px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('HARVESTLINK', cardX + 114, cardY + 84);
    ctx.fillStyle = '#bbf7d0';
    ctx.font = '600 16px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('DIGITAL CUSTODY & TRACEABILITY RECEIPT', cardX + 114, cardY + 114);

    // Verified badge pill on header right
    const badgeW = 196;
    const badgeH = 42;
    const badgeX = cardX + cardW - badgeW - 36;
    const badgeY = cardY + 71;
    drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, 21);
    ctx.fillStyle = 'rgba(34, 197, 94, 0.20)';
    ctx.fill();
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#dcfce7';
    ctx.font = '700 15px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('VERIFIED ON-CHAIN', badgeX + badgeW / 2, badgeY + 26);

    // Document title & description
    ctx.textAlign = 'center';
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 30px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(title.slice(0, 40), W / 2, cardY + 236);

    ctx.fillStyle = '#475569';
    ctx.font = '400 18px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(description.slice(0, 68), W / 2, cardY + 270);

    // QR Scan Frame
    const frameSize = 448;
    const frameX = (W - frameSize) / 2;
    const frameY = cardY + 308;
    drawRoundedRect(ctx, frameX, frameY, frameSize, frameSize, 24);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Draw high-res QR code centered inside frame
    const qrDrawSize = 392;
    ctx.drawImage(qrCanvas, frameX + 28, frameY + 28, qrDrawSize, qrDrawSize);

    // Corner scanner brackets
    const bLen = 28;
    ctx.strokeStyle = '#15803d';
    ctx.lineWidth = 4;
    const corners = [
      [frameX + 12, frameY + 12, 1, 1],
      [frameX + frameSize - 12, frameY + 12, -1, 1],
      [frameX + 12, frameY + frameSize - 12, 1, -1],
      [frameX + frameSize - 12, frameY + frameSize - 12, -1, -1],
    ];
    for (const [cx, cy, dx, dy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx, cy + dy * bLen);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + dx * bLen, cy);
      ctx.stroke();
    }

    ctx.fillStyle = '#15803d';
    ctx.font = '700 14px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('SCAN QR TO INSPECT PROVENANCE & AUDIT TRAIL', W / 2, frameY + frameSize + 34);

    // Perforated receipt tear line
    const tearY = frameY + frameSize + 68;
    ctx.save();
    ctx.setLineDash([10, 8]);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cardX + 24, tearY);
    ctx.lineTo(cardX + cardW - 24, tearY);
    ctx.stroke();
    ctx.restore();

    // Semicircular side notches
    ctx.fillStyle = '#eef2f6';
    ctx.beginPath();
    ctx.arc(cardX, tearY, 18, -Math.PI / 2, Math.PI / 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cardX + cardW, tearY, 18, Math.PI / 2, (Math.PI * 3) / 2);
    ctx.fill();

    // Metadata Grid (2x2)
    const gridX = cardX + 44;
    const gridY = tearY + 36;
    const boxW = (cardW - 108) / 2;
    const boxH = 88;
    const refId = metadata?.lotId || extractRefId(data);
    const issuedStr = new Date().toLocaleString('en-IN', { hour12: true });
    const fields = [
      { label: 'REFERENCE / LOT ID', value: refId },
      { label: 'ISSUED TIMESTAMP (IST)', value: issuedStr },
      { label: 'LEDGER NETWORK', value: metadata?.network || 'Ethereum Sepolia (11155111)' },
      { label: 'INTEGRITY ENGINE', value: metadata?.commodity || 'Smart Contract + Edge-GAT' },
    ];

    ctx.textAlign = 'left';
    fields.forEach((f, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const bx = gridX + col * (boxW + 20);
      const by = gridY + row * (boxH + 16);
      drawRoundedRect(ctx, bx, by, boxW, boxH, 12);
      ctx.fillStyle = '#f8fafc';
      ctx.fill();
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#64748b';
      ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(f.label, bx + 16, by + 28);

      ctx.fillStyle = '#0f172a';
      ctx.font = '600 18px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(f.value.slice(0, 28), bx + 16, by + 60);
    });

    // Verification URI box
    const uriY = gridY + 2 * (boxH + 16) + 4;
    drawRoundedRect(ctx, gridX, uriY, cardW - 88, 92, 12);
    ctx.fillStyle = '#f0fdf4';
    ctx.fill();
    ctx.strokeStyle = '#bbf7d0';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#166534';
    ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('VERIFICATION URI / CRYPTOGRAPHIC PAYLOAD', gridX + 16, uriY + 26);

    ctx.fillStyle = '#1e293b';
    ctx.font = '500 14px Consolas, monospace';
    const line1 = data.slice(0, 68);
    const line2 = data.slice(68, 136);
    ctx.fillText(line1, gridX + 16, uriY + 52);
    if (line2) {
      ctx.fillText(line2, gridX + 16, uriY + 74);
    }

    // Footer bar
    const footY = cardY + cardH - 42;
    ctx.fillStyle = '#64748b';
    ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('HARVESTLINK PDS • TAMPER-EVIDENT SUPPLY CHAIN PASS', gridX, footY);
    ctx.textAlign = 'right';
    ctx.font = '600 13px Consolas, monospace';
    ctx.fillText(`RCPT-${refId.slice(0, 10).toUpperCase()}`, cardX + cardW - 44, footY);

    const url = out.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = url;
    link.download = `HarvestLink-Receipt-${refId.replace(/[^a-zA-Z0-9_-]/g, '_')}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const printQRCode = () => {
    window.print();
  };

  const QRCodeContent = () => (
    <div className="flex flex-col items-center space-y-4 py-2">
      <div className="flex items-center space-x-2 text-green-700">
        <QrCode className="h-5 w-5" />
        <h3 className="text-lg font-semibold">{title}</h3>
      </div>
      
      {!data ? (
        <div className="flex flex-col items-center justify-center w-52 h-52 border-2 border-dashed border-gray-300 rounded-xl bg-gray-50/50 p-4 text-center">
          <QrCode className="h-10 w-10 text-gray-400 mb-2 stroke-1" />
          <p className="text-sm font-medium text-gray-600">No Lot Selected</p>
          <p className="text-xs text-gray-400 mt-1">Select or create a crop produce lot to view its verification QR code.</p>
        </div>
      ) : (
        <div className="text-center bg-white p-4 rounded-xl border shadow-sm">
          <QRCodeSVG 
            value={data} 
            size={size} 
            level="H" 
            includeMargin={true}
            className="mx-auto"
          />
          {/* Hidden Canvas for crisp PNG downloads */}
          <div ref={canvasRef} className="hidden">
            <QRCodeCanvas value={data} size={420} level="H" includeMargin={false} />
          </div>
          <p className="text-xs font-mono text-gray-500 mt-3 max-w-xs break-all bg-gray-50 px-2 py-1 rounded border">
            {data}
          </p>
        </div>
      )}
      
      {data && (
        <div className="flex flex-wrap gap-2 justify-center pt-2">
          <Button 
            variant="outline" 
            onClick={downloadQRCode}
            className="flex items-center space-x-1.5 text-xs h-9 bg-white"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download Receipt PNG</span>
          </Button>

          <Button 
            variant="outline" 
            onClick={printQRCode}
            className="flex items-center space-x-1.5 text-xs h-9 bg-white"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print Label</span>
          </Button>

          {data.startsWith('http') && (
            <Button 
              variant="outline"
              asChild
              className="flex items-center space-x-1.5 text-xs h-9 bg-white text-green-700 hover:text-green-800"
            >
              <a href={data} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Verify URL</span>
              </a>
            </Button>
          )}
        </div>
      )}
    </div>
  );

  if (showDialog !== undefined) {
    return (
      <Dialog open={showDialog} onOpenChange={onClose}>
        <DialogContent className="max-w-md bg-white">
          <DialogHeader>
            <DialogTitle className="text-center">{title}</DialogTitle>
            <DialogDescription className="text-center">{description}</DialogDescription>
          </DialogHeader>
          <QRCodeContent />
          <DialogFooter className="sm:justify-center">
            <Button variant="secondary" onClick={onClose} className="w-full sm:w-auto">
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  // Only render card if data is present or inline use
  if (!data) return null;

  return (
    <Card className="w-full max-w-md mx-auto my-4 shadow-sm border-green-100">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center space-x-2 text-base">
          <QrCode className="h-4 w-4 text-green-600" />
          <span>{title}</span>
        </CardTitle>
        <CardDescription className="text-xs">{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <QRCodeContent />
      </CardContent>
    </Card>
  );
};

export default QRCodeGenerator;
