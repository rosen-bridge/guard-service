class MaxActiveNonceExceededError extends Error {
  constructor(
    surpassedNonce: number,
    currentNonce: number,
    maxActiveNonceLengthLimmit: number,
  ) {
    super(
      `MaxActiveNonceExceededError: Nonce [${surpassedNonce}] exceeds the active nonce range [${currentNonce}, ${
        currentNonce + maxActiveNonceLengthLimmit
      })`,
    );
  }
}

export { MaxActiveNonceExceededError };
