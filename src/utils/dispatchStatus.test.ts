import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deriveDispatchStatus,
  getDispatchStatusClasses,
  summarizeStoredDispatches,
} from './dispatchStatus';
import { NeuralCommunicationDispatch } from '../types';

function makeDispatch(
  overrides: Partial<NeuralCommunicationDispatch> = {}
): NeuralCommunicationDispatch {
  return {
    id: 'nc-1',
    dispatchId: 'JBEG-GOV-1001',
    classificationBanner: 'OFFICIAL GOVERNMENT ACCESS ONLY',
    channel: 'Inter-Agency Executive Dispatch',
    targetAgency: 'Texas Department of Public Safety (TX DPS / CSA)',
    subject: 'Test Dispatch',
    executiveBrief: 'Brief summary.',
    fullMarkdown: '# Dispatch',
    citedCredentialCodes: ['JDHDD0K'],
    boundCredentialCount: 39,
    language: 'en',
    verifiedBy: 'Entity Officer (EIN 43-3387304)',
    createdAt: '08:00 PM',
    pqcEnvelope: {
      suite: 'ML-KEM-1024+X25519/HKDF-SHA-512/AES-256-GCM/ML-DSA-65+Ed25519',
      keyId: 'PQC-JBEG-0001-TEST',
      keyEpoch: 1,
      sealedAtIso: '2026-12-16T20:00:00.000Z',
      aad: 'test-aad',
      ivB64: 'AA==',
      authTagB64: 'AA==',
      ciphertextB64: 'AA==',
      ciphertextSha512: 'abc',
      mlKemCiphertextB64: 'AA==',
      ephemeralX25519PubB64: 'AA==',
      mlDsaSignatureB64: 'AA==',
      ed25519SignatureB64: 'AA==',
      enclaveMeasurementSha512: 'def',
    },
    lastValidation: {
      valid: true,
      dispatchId: 'JBEG-GOV-1001',
      keyId: 'PQC-JBEG-0001-TEST',
      keyEpoch: 1,
      keyStatus: 'ACTIVE',
      checks: {
        enclaveMeasurementMatch: true,
        mlDsa65SignatureValid: true,
        ed25519SignatureValid: true,
        hybridKemAndAeadValid: true,
        keyNotExpired: true,
      },
      validatedAtIso: '2026-12-16T20:00:00.000Z',
      enclaveNote: 'Verified.',
    },
    ...overrides,
  };
}

test('deriveDispatchStatus prioritizes transient validating/resealing and lifecycle transitions', () => {
  const dispatch = makeDispatch();

  const validating = deriveDispatchStatus(dispatch, { isValidating: true, activeEpoch: 1 });
  assert.equal(validating.code, 'validating');
  assert.equal(validating.tone, 'blue');
  assert.equal(validating.isSpinning, true);

  const resealing = deriveDispatchStatus(dispatch, { isResealing: true, activeEpoch: 1 });
  assert.equal(resealing.code, 'resealing');
  assert.equal(resealing.isSpinning, true);

  const newlyCreated = deriveDispatchStatus(dispatch, { isNewlyCreated: true, activeEpoch: 1 });
  assert.equal(newlyCreated.code, 'newly-dispatched');
  assert.equal(newlyCreated.shortLabel, 'New Dispatch');
  assert.equal(newlyCreated.tone, 'emerald');

  const settled = deriveDispatchStatus(dispatch, { isNewlyCreated: false, activeEpoch: 1 });
  assert.equal(settled.code, 'verified-active');
  assert.equal(settled.label, 'Enclave Verified · Epoch #1');

  const retiredAfterRotation = deriveDispatchStatus(dispatch, {
    isNewlyCreated: true,
    activeEpoch: 2,
  });
  assert.equal(retiredAfterRotation.code, 'retired-epoch');
  assert.equal(retiredAfterRotation.tone, 'amber');
  assert.match(retiredAfterRotation.label, /Retired Epoch #1/);
});

test('deriveDispatchStatus handles failed validation, sealed-only, and unsealed records', () => {
  const invalid = makeDispatch({
    lastValidation: {
      valid: false,
      dispatchId: 'JBEG-GOV-1001',
      keyId: 'PQC-JBEG-0001-TEST',
      keyEpoch: 1,
      keyStatus: 'UNKNOWN',
      checks: {
        enclaveMeasurementMatch: false,
        mlDsa65SignatureValid: true,
        ed25519SignatureValid: true,
        hybridKemAndAeadValid: true,
        keyNotExpired: true,
      },
      validatedAtIso: '2026-12-16T20:00:00.000Z',
      enclaveNote: 'Mismatch.',
    },
  });
  assert.equal(deriveDispatchStatus(invalid, { activeEpoch: 1 }).code, 'action-required');
  assert.equal(deriveDispatchStatus(invalid, { activeEpoch: 1 }).tone, 'red');

  const sealedOnly = makeDispatch({ lastValidation: undefined });
  assert.equal(deriveDispatchStatus(sealedOnly, { activeEpoch: 1 }).code, 'sealed');

  const unsealed = makeDispatch({ pqcEnvelope: undefined, lastValidation: undefined });
  assert.equal(deriveDispatchStatus(unsealed).code, 'recorded');
  assert.match(getDispatchStatusClasses('emerald'), /emerald/);
  assert.match(getDispatchStatusClasses('amber'), /amber/);
});

test('summarizeStoredDispatches counts total, verified, and retired/flagged dispatches accurately', () => {
  const activeDispatch = makeDispatch({ id: 'nc-a', dispatchId: 'JBEG-GOV-1001' });
  const retiredDispatch = makeDispatch({
    id: 'nc-b',
    dispatchId: 'JBEG-GOV-1002',
    pqcEnvelope: {
      ...makeDispatch().pqcEnvelope!,
      keyEpoch: 1,
    },
  });

  const summaryEpoch1 = summarizeStoredDispatches([activeDispatch, retiredDispatch], 1);
  assert.equal(summaryEpoch1.totalCount, 2);
  assert.equal(summaryEpoch1.verifiedCount, 2);
  assert.equal(summaryEpoch1.retiredOrFlaggedCount, 0);
  assert.deepEqual(summaryEpoch1.dispatchIds, ['JBEG-GOV-1001', 'JBEG-GOV-1002']);

  const summaryEpoch2 = summarizeStoredDispatches([activeDispatch, retiredDispatch], 2);
  assert.equal(summaryEpoch2.totalCount, 2);
  assert.equal(summaryEpoch2.verifiedCount, 0);
  assert.equal(summaryEpoch2.retiredOrFlaggedCount, 2);
});
