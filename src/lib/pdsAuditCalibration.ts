/**
 * Audit-derived scenario anchors, transcribed from CAG Karnataka Report 5 of 2024.
 * These are operational discrepancy observations, not confirmed fraud labels.
 */
export const PDS_AUDIT_CALIBRATION = {
  source: 'CAG Karnataka PDS Supply Chain Performance Audit, Report 5 of 2024',
  sourceUrl:
    'https://cag.gov.in/uploads/download_audit_report/2023/Public-Distribution-System-Report-5-English-0675bfdfa295c34.77186163.pdf',
  highSeverityStockShortfallRatio: 0.189294,
  commodityStockShortfallRatios: {
    rice: 0.161412,
    ragi: 0.218339,
  },
  bagWeightAccountingDiscrepancyRatioRange: [0.009156, 0.010878] as const,
  bagWeightAccountingDiscrepancyRatioMedian: 0.009966,
} as const;
