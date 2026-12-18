export const DECRED_CHAIN = 'decred';
export const DCR = 'dcr';

export const DECRED_TX_VERSION = 1;
export const DECRED_SCRIPT_VERSION = 0;
export const DECRED_TX_TREE_REGULAR = 0;
export const DECRED_SIGHASH_ALL = 0x01;
export const DECRED_NO_EXPIRY = 0;

// Wire size constants (no SegWit witness discount on Decred)
export const DECRED_TX_BASE_SIZE = 15;
export const DECRED_INPUT_SIZE = 166;
export const DECRED_OUTPUT_SIZE = 36;
export const DECRED_MAX_STANDARD_TX_SIZE = 100_000;

// Safe floor above the 6,030-atom P2PKH dust threshold at 10 atoms/byte
export const MINIMUM_UTXO_VALUE = 10_000n;
export const CONFIRMATION_TARGET = 6;
export const DECRED_MINIMUM_FEE_RATIO = 10;
export const TSS_SIGNATURE_SIZE = 64;
