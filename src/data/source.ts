import type { RawData, WriteOp } from '../domain/records'

/** Where records are kept: Firestore for real, memory for the demo and tests. */
export interface Source {
  /** Calls back with everything, now and after every change here or on the other phone. */
  subscribe(onData: (d: RawData) => void, onError: (e: Error & { code?: string }) => void): () => void
  /** Saves all of it or none of it. Resolves once the server has it, which offline can be hours later. */
  commit(ops: WriteOp[]): Promise<void>
  /** Resolves once the server has answered for everything written before now, including before a restart. */
  settled(): Promise<void>
}
