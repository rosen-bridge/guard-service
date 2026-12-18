import { Transaction } from 'dcr-ts';

class Serializer {
  /**
   * serializes a Decred Transaction into full (prefix + witness) wire bytes
   * @param tx Decred transaction instance
   */
  static serialize = (tx: Transaction): Uint8Array => {
    return tx.serialize();
  };

  /**
   * deserializes full Decred wire bytes into a Transaction instance
   * @param txBytes full serialized transaction bytes
   */
  static deserialize = (txBytes: Uint8Array): Transaction => {
    return Transaction.fromBytes(
      txBytes instanceof Uint8Array ? txBytes : new Uint8Array(txBytes),
    );
  };
}

export default Serializer;
