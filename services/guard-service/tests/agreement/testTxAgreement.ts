import { PaymentTransaction } from '@rosen-chains/abstract-chain';

import {
  ApprovedCandidate,
  CandidateTransaction,
} from '../../src/agreement/interfaces';
import TxAgreement from '../../src/agreement/txAgreement';

class TestTxAgreement extends TxAgreement {
  constructor() {
    super();
  }

  getTransactionQueue = (): PaymentTransaction[] => {
    return this.transactionQueue;
  };

  getTransactions = (): Map<string, CandidateTransaction> => {
    return this.transactions;
  };

  getEventAgreedTransactions = (): Map<string, string> => {
    return this.eventAgreedTransactions;
  };

  getAgreedColdStorageTransactions = (): Map<string, string> => {
    return this.agreedColdStorageTransactions;
  };

  getOrderAgreedTransactions = (): Map<string, string> => {
    return this.orderAgreedTransactions;
  };

  getTransactionApprovals = (): Map<string, string[]> => {
    return this.transactionApprovals;
  };

  getApprovedTransactions = (): ApprovedCandidate[] => {
    return this.approvedTransactions;
  };

  insertTransactions = (key: string, value: CandidateTransaction): void => {
    this.transactions.set(key, value);
  };

  insertTransactionintoQueue = (value: PaymentTransaction): void => {
    this.transactionQueue.push(value);
  };

  insertEventAgreedTransactions = (key: string, value: string): void => {
    this.eventAgreedTransactions.set(key, value);
  };

  insertAgreedColdStorageTransactions = (key: string, value: string): void => {
    this.agreedColdStorageTransactions.set(key, value);
  };

  insertOrderAgreedTransactions = (key: string, value: string): void => {
    this.orderAgreedTransactions.set(key, value);
  };

  insertTransactionApprovals = (key: string, value: string[]): void => {
    this.transactionApprovals.set(key, value);
  };

  insertApprovedTransactions = (value: ApprovedCandidate): void => {
    this.approvedTransactions.push(value);
  };

  callVerifyTransactionRequest = (tx: PaymentTransaction, creatorId: number) =>
    this.verifyTransactionRequest(tx, creatorId);

  callSetTxAsApproved = (tx: PaymentTransaction) => this.setTxAsApproved(tx);

  callUpdateEventOrOrderOfApprovedTx = (tx: PaymentTransaction) =>
    this.updateEventOrOrderOfApprovedTx(tx);

  getSigner = () => this.messageEnc;

  callSignCandidateMessage = (txDataHash: string, timestamp: number) =>
    this.signCandidateMessage(txDataHash, timestamp);

  callVerifyPayloadSignatureAndVersion = (
    payload: unknown,
    timestamp: number,
    publicKey: string,
    signature: string,
  ) =>
    this.verifyPayloadSignatureAndVersion(
      payload,
      timestamp,
      publicKey,
      signature,
    );
}

export default TestTxAgreement;
