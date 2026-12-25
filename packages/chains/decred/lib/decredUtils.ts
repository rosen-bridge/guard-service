import { dcrToAtoms, OutPoint, Transaction, TxInput } from 'dcr-ts';

const PREFIX_INPUT_SIZE = 41; // 32B prevHash + 4B prevIndex + 1B prevTree + 4B sequence
const WITNESS_P2PKH_INPUT_SIZE = 125; // 8B valueIn + 4B blockHeight + 4B blockIndex + 1B len + 108B max P2PKH sigScript
const STAKE_OR_TREASURY_OPCODES = new Set([
  0xba, 0xbb, 0xbc, 0xbd, 0xc1, 0xc2, 0xc3,
]);
const STAKE_OR_TREASURY_PREFIX_REGEX = /^(ba|bb|bc|bd|c1|c2|c3)/i;
const MAX_SCIENTIFIC_EXPONENT = 20;
const MAX_DECIMAL_STRING_LENGTH = 64;
const MAX_DECRED_COINS = 21_000_000;
const MAX_DECRED_ATOMS = 2_100_000_000_000_000n;

/**
 * computes compact-size varint byte length for non-negative integer n
 * @param n length value
 */
export const varIntLen = (n: number): number => {
  if (n < 0xfd) return 1;
  if (n <= 0xffff) return 3;
  return 5;
};

/**
 * converts an OutPoint's 32-byte internal LE hash into display-order hex txid
 * @param outPoint transaction input outpoint
 */
export const outPointTxId = (outPoint: OutPoint): string => {
  const reversed = new Uint8Array(outPoint.hash.length);
  for (let i = 0; i < outPoint.hash.length; i++) {
    reversed[i] = outPoint.hash[outPoint.hash.length - 1 - i];
  }
  return Buffer.from(reversed).toString('hex');
};

/**
 * formats a Decred transaction input outpoint as `{txId}.{index}`
 * @param input transaction input
 */
export const getTxInputBoxId = (input: TxInput): string => {
  return `${outPointTxId(input.previousOutPoint)}.${input.previousOutPoint.index}`;
};

/**
 * returns true if the transaction has at least one input and all inputs carry non-empty signatureScripts
 * @param tx Decred transaction
 */
export const isTxSigned = (tx: Transaction): boolean => {
  return (
    tx.inputs.length > 0 &&
    tx.inputs.every((input) => input.signatureScript.length > 0)
  );
};

/**
 * checks whether an output script starts with a Decred stake or treasury opcode
 * @param pkScript raw output script bytes
 */
export const isStakeOrTreasuryScriptBytes = (pkScript: Uint8Array): boolean => {
  return pkScript.length > 0 && STAKE_OR_TREASURY_OPCODES.has(pkScript[0]);
};

/**
 * checks whether a hex output script starts with a Decred stake or treasury opcode
 * @param scriptPubKeyHex hex-encoded output script
 */
export const isStakeOrTreasuryScriptHex = (
  scriptPubKeyHex: string,
): boolean => {
  return STAKE_OR_TREASURY_PREFIX_REGEX.test(scriptPubKeyHex);
};

/**
 * computes serialized byte size of a single Decred output from its pkScript length
 * @param scriptLen pkScript byte length
 */
export const outputSerializedSize = (scriptLen: number): number =>
  8 + 2 + varIntLen(scriptLen) + scriptLen;

/**
 * estimates the worst-case signed wire size (bytes) of a Decred transaction from input count, output count, and total serialized output bytes
 * @param inputCount number of P2PKH inputs
 * @param outputCount number of outputs
 * @param outputsSize sum of serialized byte sizes across all outputs
 */
export const estimateSignedTxSizeFromOutputBytes = (
  inputCount: number,
  outputCount: number,
  outputsSize: number,
): number => {
  return (
    4 +
    varIntLen(inputCount) +
    inputCount * PREFIX_INPUT_SIZE +
    varIntLen(outputCount) +
    outputsSize +
    4 +
    4 +
    varIntLen(inputCount) +
    inputCount * WITNESS_P2PKH_INPUT_SIZE
  );
};

/**
 * estimates the worst-case signed wire size (bytes) of a Decred transaction from input count and output script lengths
 * @param inputCount number of P2PKH inputs
 * @param outputScriptLengths byte length of each output pkScript
 */
export const estimateSignedTxSizeForCounts = (
  inputCount: number,
  outputScriptLengths: Array<number>,
): number => {
  let outputsSize = 0;
  for (const len of outputScriptLengths) {
    outputsSize += outputSerializedSize(len);
  }
  return estimateSignedTxSizeFromOutputBytes(
    inputCount,
    outputScriptLengths.length,
    outputsSize,
  );
};

/**
 * estimates the worst-case signed wire size (bytes) of a Decred transaction
 * @param tx Decred transaction (unsigned or signed)
 */
export const estimateSignedTxSize = (tx: Transaction): number => {
  return estimateSignedTxSizeForCounts(
    tx.inputs.length,
    tx.outputs.map((out) => out.pkScript.length),
  );
};

/**
 * estimates required transaction fee in atoms from worst-case signed wire size and fee ratio (atoms/byte)
 * @param tx Decred transaction
 * @param feeRatio fee rate in atoms per byte
 */
export const estimateTxFee = (tx: Transaction, feeRatio: number): bigint => {
  return BigInt(Math.ceil(estimateSignedTxSize(tx) * feeRatio));
};

/**
 * strips redundant trailing fractional zeros beyond 8 decimal places while preserving
 * non-zero sub-atom digits so dcrToAtoms still rejects sub-atom precision
 * @param decimal plain decimal string
 */
const normalizeDecimalTrailingZeros = (decimal: string): string => {
  const match = /^(\+?\d+)\.(\d+)$/.exec(decimal);
  if (!match) {
    return decimal;
  }
  const [, intPart, fracPart] = match;
  if (fracPart.length <= 8) {
    return decimal;
  }
  const trimmedFrac = fracPart.replace(/0+$/, '');
  return trimmedFrac.length === 0 ? intPart : `${intPart}.${trimmedFrac}`;
};

/**
 * expands a non-negative scientific-notation decimal string into plain decimal form
 * @param value trimmed numeric string
 */
const expandScientificNotation = (value: string): string => {
  const match = /^\+?(\d+)(?:\.(\d+))?[eE]([+-]?\d+)$/.exec(value);
  if (!match) {
    return value;
  }
  const [, intPart, fracPart = '', expStr] = match;
  const digits = intPart + fracPart;
  const exponent = Number(expStr);
  if (
    !Number.isSafeInteger(exponent) ||
    Math.abs(exponent) > MAX_SCIENTIFIC_EXPONENT
  ) {
    throw new Error(`Invalid DCR amount exponent: ${value}`);
  }
  const decimalPos = intPart.length + exponent;
  if (decimalPos <= 0) {
    return `0.${'0'.repeat(-decimalPos)}${digits}`;
  }
  if (decimalPos >= digits.length) {
    return `${digits}${'0'.repeat(decimalPos - digits.length)}`;
  }
  return `${digits.slice(0, decimalPos)}.${digits.slice(decimalPos)}`;
};

/**
 * converts a DCR coin amount (float or decimal/scientific string) into exact bigint atoms
 * @param value DCR amount in coins
 */
export const dcrAmountToAtomsBigInt = (value: number | string): bigint => {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0 || value > MAX_DECRED_COINS) {
      throw new Error(`Invalid DCR numeric amount: ${value}`);
    }
    const atoms = dcrToAtoms(value.toFixed(8));
    if (atoms > MAX_DECRED_ATOMS || Number(atoms) / 1e8 !== value) {
      throw new Error(`Invalid or sub-atom DCR numeric amount: ${value}`);
    }
    return atoms;
  }
  const trimmed = value.trim();
  if (
    trimmed.length === 0 ||
    trimmed.length > MAX_DECIMAL_STRING_LENGTH ||
    trimmed.startsWith('-')
  ) {
    throw new Error(`Invalid DCR string amount: ${value}`);
  }
  const expanded = /[eE]/.test(trimmed)
    ? expandScientificNotation(trimmed)
    : trimmed;
  const atoms = dcrToAtoms(normalizeDecimalTrailingZeros(expanded));
  if (atoms < 0n || atoms > MAX_DECRED_ATOMS) {
    throw new Error(`DCR string amount out of range: ${value}`);
  }
  return atoms;
};
