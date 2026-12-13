interface Threshold {
  low: bigint;
  high: bigint;
}

interface ColdStorageMultipliersConfig {
  low: number;
  high: number;
}

interface ColdStorageThresholdOverrideConfig {
  tokenId: string;
  low?: number;
  high?: number;
  enabled?: boolean;
}

interface ColdStorageThresholds {
  default: Threshold;
  overrides: Record<string, Threshold>;
  disabledTokens: string[];
}

export {
  Threshold,
  ColdStorageThresholds,
  ColdStorageMultipliersConfig,
  ColdStorageThresholdOverrideConfig,
};
