import { NeuralCommunicationDispatch } from '../types';

export type DispatchStatusTone = 'emerald' | 'blue' | 'amber' | 'red' | 'slate';

export type DispatchStatusCode =
  | 'validating'
  | 'resealing'
  | 'newly-dispatched'
  | 'verified-active'
  | 'retired-epoch'
  | 'action-required'
  | 'sealed'
  | 'recorded';

export interface DispatchStatusBadgeMeta {
  code: DispatchStatusCode;
  label: string;
  shortLabel: string;
  tone: DispatchStatusTone;
  isSpinning: boolean;
}

export interface DeriveDispatchStatusOptions {
  activeEpoch?: number | null;
  isNewlyCreated?: boolean;
  isValidating?: boolean;
  isResealing?: boolean;
}

export function deriveDispatchStatus(
  dispatch: NeuralCommunicationDispatch,
  options: DeriveDispatchStatusOptions = {}
): DispatchStatusBadgeMeta {
  const {
    activeEpoch = null,
    isNewlyCreated = false,
    isValidating = false,
    isResealing = false,
  } = options;

  if (isValidating) {
    return {
      code: 'validating',
      label: 'Validating in Enclave',
      shortLabel: 'Validating',
      tone: 'blue',
      isSpinning: true,
    };
  }

  if (isResealing) {
    return {
      code: 'resealing',
      label: 'Re-Sealing Active Key',
      shortLabel: 'Re-Sealing',
      tone: 'blue',
      isSpinning: true,
    };
  }

  if (
    dispatch.pqcEnvelope &&
    typeof activeEpoch === 'number' &&
    dispatch.pqcEnvelope.keyEpoch !== activeEpoch
  ) {
    return {
      code: 'retired-epoch',
      label: `Retired Epoch #${dispatch.pqcEnvelope.keyEpoch}`,
      shortLabel: 'Retired Epoch',
      tone: 'amber',
      isSpinning: false,
    };
  }

  if (dispatch.lastValidation && !dispatch.lastValidation.valid) {
    return {
      code: 'action-required',
      label: 'Validation Action Required',
      shortLabel: 'Action Required',
      tone: 'red',
      isSpinning: false,
    };
  }

  if (dispatch.lastValidation?.keyStatus === 'RETIRED') {
    return {
      code: 'retired-epoch',
      label: `Retired Epoch #${dispatch.lastValidation.keyEpoch}`,
      shortLabel: 'Retired Epoch',
      tone: 'amber',
      isSpinning: false,
    };
  }

  if (isNewlyCreated) {
    return {
      code: 'newly-dispatched',
      label: 'Newly Dispatched · Verified',
      shortLabel: 'New Dispatch',
      tone: 'emerald',
      isSpinning: false,
    };
  }

  if (dispatch.lastValidation?.valid) {
    return {
      code: 'verified-active',
      label: `Enclave Verified · Epoch #${dispatch.lastValidation.keyEpoch}`,
      shortLabel: 'Verified',
      tone: 'emerald',
      isSpinning: false,
    };
  }

  if (dispatch.pqcEnvelope) {
    return {
      code: 'sealed',
      label: `PQC Sealed · Epoch #${dispatch.pqcEnvelope.keyEpoch}`,
      shortLabel: 'Sealed',
      tone: 'blue',
      isSpinning: false,
    };
  }

  return {
    code: 'recorded',
    label: 'Recorded Dispatch',
    shortLabel: 'Recorded',
    tone: 'slate',
    isSpinning: false,
  };
}

export function getDispatchStatusClasses(tone: DispatchStatusTone): string {
  switch (tone) {
    case 'emerald':
      return 'border-emerald-200 bg-emerald-50 text-emerald-800';
    case 'blue':
      return 'border-blue-200 bg-blue-50 text-blue-800';
    case 'amber':
      return 'border-amber-200 bg-amber-50 text-amber-900';
    case 'red':
      return 'border-red-200 bg-red-50 text-red-800';
    case 'slate':
    default:
      return 'border-slate-200 bg-slate-100 text-slate-700';
  }
}

export interface StoredDispatchSummary {
  totalCount: number;
  verifiedCount: number;
  retiredOrFlaggedCount: number;
  dispatchIds: string[];
}

export function summarizeStoredDispatches(
  dispatches: NeuralCommunicationDispatch[],
  activeEpoch?: number | null
): StoredDispatchSummary {
  let verifiedCount = 0;
  let retiredOrFlaggedCount = 0;

  for (const dispatch of dispatches) {
    const status = deriveDispatchStatus(dispatch, { activeEpoch });
    if (status.code === 'verified-active' || status.code === 'newly-dispatched') {
      verifiedCount++;
    } else if (status.code === 'retired-epoch' || status.code === 'action-required') {
      retiredOrFlaggedCount++;
    }
  }

  return {
    totalCount: dispatches.length,
    verifiedCount,
    retiredOrFlaggedCount,
    dispatchIds: dispatches.map((d) => d.dispatchId),
  };
}
