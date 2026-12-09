# HV-72: complete a read operation once when auto-skipping a non-recoverable ledger

## Commit message written by the run

HV-72: complete a read operation once when auto-skipping a non-recoverable ledger

OpReadEntry.readEntriesFailed always called readOperationCompleted, and the
auto-skip branch then continued the same operation through
checkReadCompletion, which completes it again. pendingReadOps went negative.
Only complete the operation in the branches that finish it.
