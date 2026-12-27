import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ml_kem1024 } from '@noble/post-quantum/ml-kem.js';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import {
  BadgeReportVerificationResult,
  BroadcastPrecedence,
  CryptographicStressTestReport,
  CryptographicVerificationLogEntry,
  DailyBackupSummary,
  DailyEnclaveBackupSnapshot,
  EnclaveStatusSummary,
  EnclaveValidationReceipt,
  KeyRotationAuditEntry,
  NeuralBroadcastItem,
  PqcEncryptedEnvelope,
  RotationReportVerificationResult,
  SignedBadgeConfirmationReport,
  SignedRotationReport,
  StressTestNodeResult,
  TelemetryOperationalMode,
} from '../types';

const CRYPTO_SUITE =
  'ML-KEM-1024+X25519/HKDF-SHA-512/AES-256-GCM/ML-DSA-65+Ed25519' as const;
const AUTO_ROTATION_MAX_AGE_HOURS = 12;
const TOKEN_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours
const SNAPSHOT_DIR = path.resolve(process.cwd(), '.enclave-snapshots');
const BROADCAST_FILE_NAME = 'broadcast-board.json';
const STRESS_TEST_FILE_NAME = 'stress-test-latest.json';
const MAX_VERIFICATION_LOGS = 250;
const MAX_SNAPSHOT_FILES = 30;

const GOVERNMENT_NEURAL_NODES = [
  {
    nodeId: 'Inter-Agency Executive Dispatch',
    nodeTitle: 'Inter-Agency Executive Dispatch',
    anchorCode: 'JDHDD0K · 55DLE9K · KD5KVDK',
    targetAgency: 'U.S. Federal & Texas State Partner Agencies',
  },
  {
    nodeId: 'Corrections & Law Enforcement Training Directive',
    nodeTitle: 'Corrections & Law Enforcement Training Directive',
    anchorCode: 'MDP68HK · RAKK7UK · LDN368K',
    targetAgency: 'Texas Department of Criminal Justice (TDCJ) & TX DPS',
  },
  {
    nodeId: 'FEMA / NIMS Emergency Command Briefing',
    nodeTitle: 'FEMA / NIMS Emergency Command Briefing',
    anchorCode: 'N96L8TK · PKK17UK · A8PMDZK',
    targetAgency: 'FEMA Region 6 / Texas TDEM',
  },
  {
    nodeId: 'AI & Cyber Governance Transmittal',
    nodeTitle: 'AI & Cyber Governance Transmittal',
    anchorCode: 'Intro to AI · Python · RAKK7UK',
    targetAgency: 'U.S. Department of Justice (DOJ / OJP) & IRS TE/GE',
  },
  {
    nodeId: 'Signal Traffic & Encrypted Dispatch Operations',
    nodeTitle: 'Signal Traffic & Encrypted Dispatch Operations',
    anchorCode: 'N96L8TK · PKK17UK · RAKK7UK · 55DLE9K',
    targetAgency: 'Authorized Digital Network & ICS-205 Operations',
  },
] as const;

interface EnclaveKeyEpoch {
  epoch: number;
  keyId: string;
  createdAtIso: string;
  createdAtMs: number;
  status: 'ACTIVE' | 'RETIRED';
  // Post-Quantum KEM (NIST FIPS 203 ML-KEM-1024)
  mlKemPublicKey: Uint8Array;
  mlKemSecretKey: Uint8Array | null;
  // Classical KEM (X25519)
  x25519PublicKeyDer: Buffer;
  x25519PrivateKeyDer: Buffer | null;
  // Post-Quantum Digital Signature (NIST FIPS 204 ML-DSA-65)
  mlDsaPublicKey: Uint8Array;
  mlDsaSecretKey: Uint8Array | null;
  // Classical Digital Signature (Ed25519)
  ed25519PublicKeyDer: Buffer;
  ed25519PrivateKeyDer: Buffer | null;
  measurementSha512: string;
}

export interface SessionClaims {
  sub: string;
  mode: 'entity-officer' | 'agency-email';
  verifiedBy: string;
  issuedAt: number;
  exp: number;
  jti: string;
}

function sha256Fingerprint(bytes: Uint8Array | Buffer): string {
  return crypto
    .createHash('sha256')
    .update(bytes)
    .digest('hex')
    .slice(0, 24)
    .match(/.{1,4}/g)!
    .join(':');
}

function constantTimeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    // Perform dummy comparison to avoid leaking length timing noticeably
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

class QuantumKeyEnclave {
  private readonly sessionSigningKey: Buffer;
  private readonly epochs = new Map<string, EnclaveKeyEpoch>();
  private readonly auditLog: KeyRotationAuditEntry[] = [];
  private readonly verificationLogs: CryptographicVerificationLogEntry[] = [];
  private broadcasts: NeuralBroadcastItem[] = [];
  private latestStressTest: CryptographicStressTestReport | null = null;
  private dailyBackupTimer: NodeJS.Timeout | null = null;
  private nextDailyBackupIso: string = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  private activeKeyId = '';
  private currentEpochNum = 0;

  constructor() {
    const envSecret = process.env.ENCLAVE_SESSION_SECRET;
    this.sessionSigningKey =
      envSecret && envSecret.trim().length >= 32
        ? crypto.createHash('sha256').update(envSecret).digest()
        : crypto.randomBytes(32);

    this.ensureSnapshotDir();
    this.broadcasts = this.loadBroadcastsFromDisk();
    this.latestStressTest = this.loadStressTestFromDisk();
    this.rotateKeys('Initial enclave key generation on boot', 'System Enclave Boot');
    this.ensureDailyBackupSnapshot('daily-auto', 'Daily Automated Enclave Scheduler');
    this.startAutomatedDailyBackups();
  }

  private ensureSnapshotDir(): void {
    try {
      if (!fs.existsSync(SNAPSHOT_DIR)) {
        fs.mkdirSync(SNAPSHOT_DIR, { recursive: true });
      }
    } catch {
      // Non-fatal if localized disk directory cannot be created
    }
  }

  private resolveConfinedSnapshotPath(fileName: string): string {
    const safeName = path.basename(fileName);
    const resolved = path.resolve(SNAPSHOT_DIR, safeName);
    if (!resolved.startsWith(SNAPSHOT_DIR + path.sep)) {
      throw new Error('Invalid snapshot path outside localized storage directory.');
    }
    return resolved;
  }

  private recordVerificationLog(
    entry: Omit<CryptographicVerificationLogEntry, 'id' | 'timestampIso'>
  ): void {
    const record: CryptographicVerificationLogEntry = {
      ...entry,
      id: `VLOG-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      timestampIso: new Date().toISOString(),
    };
    this.verificationLogs.unshift(record);
    if (this.verificationLogs.length > MAX_VERIFICATION_LOGS) {
      this.verificationLogs.length = MAX_VERIFICATION_LOGS;
    }
  }

  public getVerificationLogs(): CryptographicVerificationLogEntry[] {
    return this.verificationLogs.map((item) => ({ ...item }));
  }

  private computeEpochMeasurement(
    keyId: string,
    epoch: number,
    mlKemPub: Uint8Array,
    x25519Pub: Buffer,
    mlDsaPub: Uint8Array,
    ed25519Pub: Buffer
  ): string {
    return crypto
      .createHash('sha512')
      .update(CRYPTO_SUITE)
      .update(`|${keyId}|${epoch}|node:${process.version}|openssl:${process.versions.openssl}|`)
      .update(mlKemPub)
      .update(x25519Pub)
      .update(mlDsaPub)
      .update(ed25519Pub)
      .digest('hex');
  }

  public rotateKeys(reason: string, actor: string): KeyRotationAuditEntry {
    const previousKeyId = this.activeKeyId || null;
    if (previousKeyId) {
      const prev = this.epochs.get(previousKeyId);
      if (prev) {
        prev.status = 'RETIRED';
        // Immediately zeroize retired signing secret keys so no new signatures can ever be forged under retired epochs
        if (prev.mlDsaSecretKey) {
          prev.mlDsaSecretKey.fill(0);
          prev.mlDsaSecretKey = null;
        }
        if (prev.ed25519PrivateKeyDer) {
          prev.ed25519PrivateKeyDer.fill(0);
          prev.ed25519PrivateKeyDer = null;
        }
      }
    }

    const nextEpoch = this.currentEpochNum + 1;
    const suffix = crypto.randomBytes(4).toString('hex').toUpperCase();
    const keyId = `PQC-JBEG-${String(nextEpoch).padStart(4, '0')}-${suffix}`;
    const createdAtMs = Date.now();
    const createdAtIso = new Date(createdAtMs).toISOString();

    const mlKemKeys = ml_kem1024.keygen();
    const x25519Keys = crypto.generateKeyPairSync('x25519', {
      publicKeyEncoding: { type: 'spki', format: 'der' },
      privateKeyEncoding: { type: 'pkcs8', format: 'der' },
    });

    const mlDsaKeys = ml_dsa65.keygen();
    const ed25519Keys = crypto.generateKeyPairSync('ed25519', {
      publicKeyEncoding: { type: 'spki', format: 'der' },
      privateKeyEncoding: { type: 'pkcs8', format: 'der' },
    });

    const measurementSha512 = this.computeEpochMeasurement(
      keyId,
      nextEpoch,
      mlKemKeys.publicKey,
      x25519Keys.publicKey,
      mlDsaKeys.publicKey,
      ed25519Keys.publicKey
    );

    const record: EnclaveKeyEpoch = {
      epoch: nextEpoch,
      keyId,
      createdAtIso,
      createdAtMs,
      status: 'ACTIVE',
      mlKemPublicKey: mlKemKeys.publicKey,
      mlKemSecretKey: mlKemKeys.secretKey,
      x25519PublicKeyDer: x25519Keys.publicKey,
      x25519PrivateKeyDer: x25519Keys.privateKey,
      mlDsaPublicKey: mlDsaKeys.publicKey,
      mlDsaSecretKey: mlDsaKeys.secretKey,
      ed25519PublicKeyDer: ed25519Keys.publicKey,
      ed25519PrivateKeyDer: ed25519Keys.privateKey,
      measurementSha512,
    };

    this.epochs.set(keyId, record);
    this.activeKeyId = keyId;
    this.currentEpochNum = nextEpoch;

    const prevChainHash =
      this.auditLog.length > 0
        ? this.auditLog[0].chainHashSha512
        : 'GENESIS_JBEG_ENCLAVE_43_3387304';

    const mlKemFingerprint = sha256Fingerprint(mlKemKeys.publicKey);
    const mlDsaFingerprint = sha256Fingerprint(mlDsaKeys.publicKey);
    const chainHashSha512 = crypto
      .createHash('sha512')
      .update(`${prevChainHash}|${nextEpoch}|${keyId}|${createdAtIso}|${reason}|${actor}|${measurementSha512}`)
      .digest('hex');

    const auditEntry: KeyRotationAuditEntry = {
      epoch: nextEpoch,
      keyId,
      previousKeyId,
      rotatedAtIso: createdAtIso,
      reason,
      actor,
      mlKemFingerprint,
      mlDsaFingerprint,
      chainHashSha512,
    };

    this.auditLog.unshift(auditEntry);
    if (this.auditLog.length > 100) {
      this.auditLog.length = 100;
    }

    this.recordVerificationLog({
      eventType: 'key-rotation',
      targetId: keyId,
      keyId,
      keyEpoch: nextEpoch,
      valid: true,
      summary: `${reason} (${actor})`,
    });

    return auditEntry;
  }

  private ensureFreshActiveEpoch(): EnclaveKeyEpoch {
    const active = this.epochs.get(this.activeKeyId);
    const maxAgeMs = AUTO_ROTATION_MAX_AGE_HOURS * 60 * 60 * 1000;
    if (!active || Date.now() - active.createdAtMs > maxAgeMs) {
      this.rotateKeys('Scheduled automatic key epoch rotation', 'Enclave Policy Timer');
    }
    return this.epochs.get(this.activeKeyId)!;
  }

  public getStatusSummary(): EnclaveStatusSummary {
    const active = this.ensureFreshActiveEpoch();
    const retiredCount = Array.from(this.epochs.values()).filter(
      (e) => e.status === 'RETIRED'
    ).length;

    return {
      enclaveType: 'Isolated Software Cryptographic Enclave (Node.js Process Memory)',
      activeKeyId: active.keyId,
      activeEpoch: active.epoch,
      rotatedAtIso: active.createdAtIso,
      autoRotationMaxAgeHours: AUTO_ROTATION_MAX_AGE_HOURS,
      retiredEpochCount: retiredCount,
      algorithms: {
        kem: 'Hybrid ML-KEM-1024 (NIST FIPS 203) + X25519 ECDH',
        aead: 'AES-256-GCM (96-bit random nonce + AAD binding)',
        kdf: 'HKDF-SHA-512',
        signatures: 'Dual Hybrid ML-DSA-65 (NIST FIPS 204) + Ed25519',
      },
      activeFingerprints: {
        mlKem1024Sha256: sha256Fingerprint(active.mlKemPublicKey),
        x25519Sha256: sha256Fingerprint(active.x25519PublicKeyDer),
        mlDsa65Sha256: sha256Fingerprint(active.mlDsaPublicKey),
        ed25519Sha256: sha256Fingerprint(active.ed25519PublicKeyDer),
      },
      enclaveMeasurementSha512: active.measurementSha512,
      rotationAuditLog: this.auditLog,
    };
  }

  public verifyAuditChainIntegrity(entries: KeyRotationAuditEntry[] = this.auditLog): boolean {
    if (entries.length === 0) return false;
    const chronological = [...entries].reverse();
    let prevHash = 'GENESIS_JBEG_ENCLAVE_43_3387304';

    for (let i = 0; i < chronological.length; i++) {
      const entry = chronological[i];
      const epochRec = this.epochs.get(entry.keyId);
      if (!epochRec) {
        return false;
      }
      if (i === 0 && entry.epoch !== 1) {
        // When trimmed beyond 100 rotations, verify continuity from previous known link if available
        prevHash = entry.chainHashSha512;
        continue;
      }
      const expected = crypto
        .createHash('sha512')
        .update(
          `${prevHash}|${entry.epoch}|${entry.keyId}|${entry.rotatedAtIso}|${entry.reason}|${entry.actor}|${epochRec.measurementSha512}`
        )
        .digest('hex');
      if (!constantTimeEquals(expected, entry.chainHashSha512)) {
        return false;
      }
      prevHash = entry.chainHashSha512;
    }
    return true;
  }

  private buildCanonicalReportPayload(report: {
    reportVersion: '1.0';
    reportId: string;
    generatedAtIso: string;
    generatedBy: string;
    entity: { name: string; ein: string; nameControl: string };
    enclaveType: string;
    activeKeyId: string;
    activeEpoch: number;
    enclaveMeasurementSha512: string;
    totalRotationsRecorded: number;
    chainIntegrityVerified: boolean;
    rotationAuditLog: KeyRotationAuditEntry[];
    signingKeyId: string;
    signingEpoch: number;
    signingAlgorithms: 'ML-DSA-65+Ed25519';
  }): string {
    return JSON.stringify({
      reportVersion: report.reportVersion,
      reportId: report.reportId,
      generatedAtIso: report.generatedAtIso,
      generatedBy: report.generatedBy,
      entity: report.entity,
      enclaveType: report.enclaveType,
      activeKeyId: report.activeKeyId,
      activeEpoch: report.activeEpoch,
      enclaveMeasurementSha512: report.enclaveMeasurementSha512,
      totalRotationsRecorded: report.totalRotationsRecorded,
      chainIntegrityVerified: report.chainIntegrityVerified,
      rotationAuditLog: report.rotationAuditLog,
      signingKeyId: report.signingKeyId,
      signingEpoch: report.signingEpoch,
      signingAlgorithms: report.signingAlgorithms,
    });
  }

  public exportSignedRotationReport(actor: string): SignedRotationReport {
    const active = this.ensureFreshActiveEpoch();
    if (!active.mlDsaSecretKey || !active.ed25519PrivateKeyDer) {
      throw new Error('Active enclave signing keys unavailable.');
    }

    const generatedAtIso = new Date().toISOString();
    const reportId = `JBEG-KRL-${Date.now().toString(36).toUpperCase()}-${crypto
      .randomBytes(2)
      .toString('hex')
      .toUpperCase()}`;
    const chainIntegrityVerified = this.verifyAuditChainIntegrity(this.auditLog);
    const rotationAuditLogCopy = this.auditLog.map((e) => ({ ...e }));

    const basePayload = {
      reportVersion: '1.0' as const,
      reportId,
      generatedAtIso,
      generatedBy: actor,
      entity: {
        name: 'JON BRAMMER ENTERPRISE GOVERNMENT',
        ein: '43-3387304',
        nameControl: 'JONB',
      },
      enclaveType: 'Isolated Software Cryptographic Enclave (Node.js Process Memory)',
      activeKeyId: active.keyId,
      activeEpoch: active.epoch,
      enclaveMeasurementSha512: active.measurementSha512,
      totalRotationsRecorded: rotationAuditLogCopy.length,
      chainIntegrityVerified,
      rotationAuditLog: rotationAuditLogCopy,
      signingKeyId: active.keyId,
      signingEpoch: active.epoch,
      signingAlgorithms: 'ML-DSA-65+Ed25519' as const,
    };

    const canonicalJson = this.buildCanonicalReportPayload(basePayload);
    const canonicalPayloadSha512 = crypto
      .createHash('sha512')
      .update(canonicalJson, 'utf8')
      .digest('hex');
    const digestBytes = Buffer.from(canonicalPayloadSha512, 'utf8');

    const mlDsaSig = ml_dsa65.sign(digestBytes, active.mlDsaSecretKey);
    const ed25519Sig = crypto.sign(
      null,
      digestBytes,
      crypto.createPrivateKey({
        key: active.ed25519PrivateKeyDer,
        format: 'der',
        type: 'pkcs8',
      })
    );

    return {
      ...basePayload,
      publicVerificationKeys: {
        mlDsa65PublicKeyB64: Buffer.from(active.mlDsaPublicKey).toString('base64'),
        ed25519PublicKeySpkiB64: active.ed25519PublicKeyDer.toString('base64'),
        mlDsa65FingerprintSha256: sha256Fingerprint(active.mlDsaPublicKey),
        ed25519FingerprintSha256: sha256Fingerprint(active.ed25519PublicKeyDer),
      },
      canonicalPayloadSha512,
      signatures: {
        mlDsa65SignatureB64: Buffer.from(mlDsaSig).toString('base64'),
        ed25519SignatureB64: ed25519Sig.toString('base64'),
      },
    };
  }

  public verifySignedRotationReport(
    report: SignedRotationReport
  ): RotationReportVerificationResult {
    const verifiedAtIso = new Date().toISOString();

    const canonicalJson = this.buildCanonicalReportPayload({
      reportVersion: report.reportVersion,
      reportId: report.reportId,
      generatedAtIso: report.generatedAtIso,
      generatedBy: report.generatedBy,
      entity: report.entity,
      enclaveType: report.enclaveType,
      activeKeyId: report.activeKeyId,
      activeEpoch: report.activeEpoch,
      enclaveMeasurementSha512: report.enclaveMeasurementSha512,
      totalRotationsRecorded: report.totalRotationsRecorded,
      chainIntegrityVerified: report.chainIntegrityVerified,
      rotationAuditLog: report.rotationAuditLog,
      signingKeyId: report.signingKeyId,
      signingEpoch: report.signingEpoch,
      signingAlgorithms: report.signingAlgorithms,
    });

    const recomputedSha512 = crypto
      .createHash('sha512')
      .update(canonicalJson, 'utf8')
      .digest('hex');

    const canonicalHashMatch = constantTimeEquals(
      recomputedSha512,
      String(report.canonicalPayloadSha512 || '')
    );

    const digestBytes = Buffer.from(recomputedSha512, 'utf8');
    let mlDsa65SignatureValid = false;
    try {
      const mlDsaPub = Uint8Array.from(
        Buffer.from(report.publicVerificationKeys.mlDsa65PublicKeyB64, 'base64')
      );
      const mlDsaSig = Uint8Array.from(
        Buffer.from(report.signatures.mlDsa65SignatureB64, 'base64')
      );
      mlDsa65SignatureValid = ml_dsa65.verify(mlDsaSig, digestBytes, mlDsaPub);
    } catch {
      mlDsa65SignatureValid = false;
    }

    let ed25519SignatureValid = false;
    try {
      const edPub = crypto.createPublicKey({
        key: Buffer.from(report.publicVerificationKeys.ed25519PublicKeySpkiB64, 'base64'),
        format: 'der',
        type: 'spki',
      });
      ed25519SignatureValid = crypto.verify(
        null,
        digestBytes,
        edPub,
        Buffer.from(report.signatures.ed25519SignatureB64, 'base64')
      );
    } catch {
      ed25519SignatureValid = false;
    }

    const epochRec = this.epochs.get(report.signingKeyId);
    const knownEnclaveEpoch = Boolean(
      epochRec &&
        constantTimeEquals(
          sha256Fingerprint(epochRec.mlDsaPublicKey),
          sha256Fingerprint(
            Buffer.from(report.publicVerificationKeys.mlDsa65PublicKeyB64, 'base64')
          )
        )
    );

    const auditChainValid =
      Array.isArray(report.rotationAuditLog) &&
      report.rotationAuditLog.length > 0 &&
      (knownEnclaveEpoch ? this.verifyAuditChainIntegrity(report.rotationAuditLog) : Boolean(report.chainIntegrityVerified));

    const valid =
      canonicalHashMatch &&
      mlDsa65SignatureValid &&
      ed25519SignatureValid &&
      auditChainValid;

    const result: RotationReportVerificationResult = {
      valid,
      reportId: report.reportId,
      signingKeyId: report.signingKeyId,
      signingEpoch: report.signingEpoch,
      checks: {
        canonicalHashMatch,
        mlDsa65SignatureValid,
        ed25519SignatureValid,
        auditChainValid,
        knownEnclaveEpoch,
      },
      verifiedAtIso,
      summary: valid
        ? 'Signed rotation report verified: SHA-512 canonical payload, ML-DSA-65 (FIPS 204), Ed25519 signatures, and hash-chained rotation ledger are intact.'
        : 'Verification failed: canonical digest, post-quantum/classical signature, or rotation hash chain did not validate.',
    };

    this.recordVerificationLog({
      eventType: 'rotation-report-verify',
      targetId: report.reportId || 'UNKNOWN-REPORT',
      keyId: report.signingKeyId || this.activeKeyId,
      keyEpoch: Number.isFinite(report.signingEpoch) ? report.signingEpoch : this.currentEpochNum,
      valid,
      summary: result.summary,
    });

    return result;
  }

  private buildCanonicalBadgeReportPayload(report: {
    reportVersion: '1.0';
    reportId: string;
    generatedAtIso: string;
    generatedBy: string;
    entity: { name: string; ein: string; nameControl: string };
    enclaveType: string;
    activeKeyId: string;
    activeEpoch: number;
    enclaveMeasurementSha512: string;
    badgeScopeClarification: {
      summary: string;
      verifiedSources: string[];
      boundaries: string[];
      boundCredentialCount: number;
      totalSystemCredentials: number;
    };
    confirmationStatus: {
      confirmed: boolean;
      confirmedAt: string | null;
      confirmedBy: string | null;
    };
    operationalModeStatus: {
      activeMode: TelemetryOperationalMode;
      nonSimulationActive: boolean;
      simulationActive: boolean;
    };
    signingKeyId: string;
    signingEpoch: number;
    signingAlgorithms: 'ML-DSA-65+Ed25519';
  }): string {
    return JSON.stringify({
      reportVersion: report.reportVersion,
      reportId: report.reportId,
      generatedAtIso: report.generatedAtIso,
      generatedBy: report.generatedBy,
      entity: report.entity,
      enclaveType: report.enclaveType,
      activeKeyId: report.activeKeyId,
      activeEpoch: report.activeEpoch,
      enclaveMeasurementSha512: report.enclaveMeasurementSha512,
      badgeScopeClarification: report.badgeScopeClarification,
      confirmationStatus: report.confirmationStatus,
      operationalModeStatus: report.operationalModeStatus,
      signingKeyId: report.signingKeyId,
      signingEpoch: report.signingEpoch,
      signingAlgorithms: report.signingAlgorithms,
    });
  }

  public exportSignedBadgeConfirmationReport(params: {
    actor: string;
    confirmation: {
      confirmed: boolean;
      confirmedAt: string | null;
      confirmedBy: string | null;
    };
    operationalMode: TelemetryOperationalMode;
    boundCredentialCount: number;
    totalSystemCredentials: number;
  }): SignedBadgeConfirmationReport {
    const active = this.ensureFreshActiveEpoch();
    if (!active.mlDsaSecretKey || !active.ed25519PrivateKeyDer) {
      throw new Error('Active enclave signing keys unavailable.');
    }

    const generatedAtIso = new Date().toISOString();
    const reportId = `JBEG-BCR-${Date.now().toString(36).toUpperCase()}-${crypto
      .randomBytes(2)
      .toString('hex')
      .toUpperCase()}`;

    const totalCreds = Math.max(0, Math.min(500, Math.floor(params.totalSystemCredentials || 0)));
    const boundCreds = Math.max(0, Math.min(totalCreds, Math.floor(params.boundCredentialCount || 0)));
    const confirmed = Boolean(params.confirmation?.confirmed);
    const confirmedAt =
      confirmed && typeof params.confirmation?.confirmedAt === 'string'
        ? params.confirmation.confirmedAt.trim().slice(0, 80)
        : null;
    const confirmedBy =
      confirmed && typeof params.confirmation?.confirmedBy === 'string'
        ? params.confirmation.confirmedBy.trim().slice(0, 140)
        : confirmed
        ? params.actor
        : null;

    const basePayload = {
      reportVersion: '1.0' as const,
      reportId,
      generatedAtIso,
      generatedBy: params.actor,
      entity: {
        name: 'JON BRAMMER ENTERPRISE GOVERNMENT',
        ein: '43-3387304',
        nameControl: 'JONB',
      },
      enclaveType: 'Isolated Software Cryptographic Enclave (Node.js Process Memory)',
      activeKeyId: active.keyId,
      activeEpoch: active.epoch,
      enclaveMeasurementSha512: active.measurementSha512,
      badgeScopeClarification: {
        summary:
          'Application digital seals, credential counts, and gate confirmations are software attestations anchored to IRS Notice CP575E and verified training records, distinct from physical law-enforcement badges or federal clearances.',
        verifiedSources: [
          'IRS Notice CP575E (EIN 43-3387304 / Name Control JONB)',
          '39 Verified Edovo & CypherWorx Training Certificates (36 Passed, 3 Needs Improvement, IACET CEUs)',
        ],
        boundaries: [
          'Does not constitute a sworn physical badge, federal clearance, or live CJIS/NCIC network accreditation.',
          'Diagnostic Simulation mode executes isolated browser WebCrypto checks without mutating server enclave key epochs.',
        ],
        boundCredentialCount: boundCreds,
        totalSystemCredentials: totalCreds,
      },
      confirmationStatus: {
        confirmed,
        confirmedAt,
        confirmedBy,
      },
      operationalModeStatus: {
        activeMode: params.operationalMode,
        nonSimulationActive: params.operationalMode === 'non-simulation',
        simulationActive: params.operationalMode === 'simulation',
      },
      signingKeyId: active.keyId,
      signingEpoch: active.epoch,
      signingAlgorithms: 'ML-DSA-65+Ed25519' as const,
    };

    const canonicalJson = this.buildCanonicalBadgeReportPayload(basePayload);
    const canonicalPayloadSha512 = crypto
      .createHash('sha512')
      .update(canonicalJson, 'utf8')
      .digest('hex');
    const digestBytes = Buffer.from(canonicalPayloadSha512, 'utf8');

    const mlDsaSig = ml_dsa65.sign(digestBytes, active.mlDsaSecretKey);
    const ed25519Sig = crypto.sign(
      null,
      digestBytes,
      crypto.createPrivateKey({
        key: active.ed25519PrivateKeyDer,
        format: 'der',
        type: 'pkcs8',
      })
    );

    return {
      ...basePayload,
      publicVerificationKeys: {
        mlDsa65PublicKeyB64: Buffer.from(active.mlDsaPublicKey).toString('base64'),
        ed25519PublicKeySpkiB64: active.ed25519PublicKeyDer.toString('base64'),
        mlDsa65FingerprintSha256: sha256Fingerprint(active.mlDsaPublicKey),
        ed25519FingerprintSha256: sha256Fingerprint(active.ed25519PublicKeyDer),
      },
      canonicalPayloadSha512,
      signatures: {
        mlDsa65SignatureB64: Buffer.from(mlDsaSig).toString('base64'),
        ed25519SignatureB64: ed25519Sig.toString('base64'),
      },
    };
  }

  public verifySignedBadgeConfirmationReport(
    report: SignedBadgeConfirmationReport
  ): BadgeReportVerificationResult {
    const verifiedAtIso = new Date().toISOString();

    const canonicalJson = this.buildCanonicalBadgeReportPayload({
      reportVersion: report.reportVersion,
      reportId: report.reportId,
      generatedAtIso: report.generatedAtIso,
      generatedBy: report.generatedBy,
      entity: report.entity,
      enclaveType: report.enclaveType,
      activeKeyId: report.activeKeyId,
      activeEpoch: report.activeEpoch,
      enclaveMeasurementSha512: report.enclaveMeasurementSha512,
      badgeScopeClarification: report.badgeScopeClarification,
      confirmationStatus: report.confirmationStatus,
      operationalModeStatus: report.operationalModeStatus,
      signingKeyId: report.signingKeyId,
      signingEpoch: report.signingEpoch,
      signingAlgorithms: report.signingAlgorithms,
    });

    const recomputedSha512 = crypto
      .createHash('sha512')
      .update(canonicalJson, 'utf8')
      .digest('hex');

    const canonicalHashMatch = constantTimeEquals(
      recomputedSha512,
      String(report.canonicalPayloadSha512 || '')
    );

    const digestBytes = Buffer.from(recomputedSha512, 'utf8');
    let mlDsa65SignatureValid = false;
    try {
      const mlDsaPub = Uint8Array.from(
        Buffer.from(report.publicVerificationKeys.mlDsa65PublicKeyB64, 'base64')
      );
      const mlDsaSig = Uint8Array.from(
        Buffer.from(report.signatures.mlDsa65SignatureB64, 'base64')
      );
      mlDsa65SignatureValid = ml_dsa65.verify(mlDsaSig, digestBytes, mlDsaPub);
    } catch {
      mlDsa65SignatureValid = false;
    }

    let ed25519SignatureValid = false;
    try {
      const edPub = crypto.createPublicKey({
        key: Buffer.from(report.publicVerificationKeys.ed25519PublicKeySpkiB64, 'base64'),
        format: 'der',
        type: 'spki',
      });
      ed25519SignatureValid = crypto.verify(
        null,
        digestBytes,
        edPub,
        Buffer.from(report.signatures.ed25519SignatureB64, 'base64')
      );
    } catch {
      ed25519SignatureValid = false;
    }

    const epochRec = this.epochs.get(report.signingKeyId);
    const knownEnclaveEpoch = Boolean(
      epochRec &&
        constantTimeEquals(
          sha256Fingerprint(epochRec.mlDsaPublicKey),
          sha256Fingerprint(
            Buffer.from(report.publicVerificationKeys.mlDsa65PublicKeyB64, 'base64')
          )
        )
    );

    const enclaveMeasurementMatch = epochRec
      ? constantTimeEquals(
          String(report.enclaveMeasurementSha512 || ''),
          epochRec.measurementSha512
        )
      : typeof report.enclaveMeasurementSha512 === 'string' &&
        report.enclaveMeasurementSha512.length === 128;

    const valid =
      canonicalHashMatch &&
      mlDsa65SignatureValid &&
      ed25519SignatureValid &&
      enclaveMeasurementMatch;

    const result: BadgeReportVerificationResult = {
      valid,
      reportId: report.reportId,
      signingKeyId: report.signingKeyId,
      signingEpoch: report.signingEpoch,
      checks: {
        canonicalHashMatch,
        mlDsa65SignatureValid,
        ed25519SignatureValid,
        enclaveMeasurementMatch,
        knownEnclaveEpoch,
      },
      verifiedAtIso,
      summary: valid
        ? 'Signed badge & confirmation status package verified: SHA-512 canonical payload, ML-DSA-65 (FIPS 204), Ed25519 signatures, and enclave measurement are intact.'
        : 'Verification failed: canonical digest, post-quantum/classical signature, or enclave measurement did not validate.',
    };

    this.recordVerificationLog({
      eventType: 'badge-report-verify',
      targetId: report.reportId || 'UNKNOWN-BADGE-REPORT',
      keyId: report.signingKeyId || this.activeKeyId,
      keyEpoch: Number.isFinite(report.signingEpoch) ? report.signingEpoch : this.currentEpochNum,
      valid,
      summary: result.summary,
    });

    return result;
  }

  public issueSessionToken(
    mode: 'entity-officer' | 'agency-email',
    verifiedBy: string,
    sub: string
  ): { token: string; expiresAtIso: string } {
    const issuedAt = Date.now();
    const exp = issuedAt + TOKEN_TTL_MS;
    const claims: SessionClaims = {
      sub,
      mode,
      verifiedBy,
      issuedAt,
      exp,
      jti: crypto.randomBytes(12).toString('hex'),
    };
    const payloadB64 = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
    const sig = crypto
      .createHmac('sha512', this.sessionSigningKey)
      .update(payloadB64)
      .digest('base64url');
    return {
      token: `${payloadB64}.${sig}`,
      expiresAtIso: new Date(exp).toISOString(),
    };
  }

  public verifySessionToken(authHeader?: string): SessionClaims | null {
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    const rawToken = authHeader.slice('Bearer '.length).trim();
    const parts = rawToken.split('.');
    if (parts.length !== 2) return null;

    const [payloadB64, sigB64] = parts;
    const expectedSig = crypto
      .createHmac('sha512', this.sessionSigningKey)
      .update(payloadB64)
      .digest('base64url');

    if (!constantTimeEquals(sigB64, expectedSig)) {
      return null;
    }

    try {
      const parsed = JSON.parse(
        Buffer.from(payloadB64, 'base64url').toString('utf8')
      ) as SessionClaims;
      if (!parsed || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  private buildTranscriptBytes(input: {
    dispatchId: string;
    classificationBanner: string;
    targetAgency: string;
    subject: string;
    ciphertextSha512: string;
    keyId: string;
    sealedAtIso: string;
  }): Buffer {
    return Buffer.from(
      [
        input.dispatchId,
        input.classificationBanner,
        input.targetAgency,
        input.subject,
        input.ciphertextSha512,
        input.keyId,
        input.sealedAtIso,
      ].join('|'),
      'utf8'
    );
  }

  public sealDispatch(params: {
    dispatchId: string;
    classificationBanner: string;
    targetAgency: string;
    subject: string;
    executiveBrief: string;
    fullMarkdown: string;
    skipAuditLog?: boolean;
  }): PqcEncryptedEnvelope {
    const active = this.ensureFreshActiveEpoch();
    if (!active.mlDsaSecretKey || !active.ed25519PrivateKeyDer) {
      throw new Error('Active enclave signing keys unavailable.');
    }

    // 1. Post-quantum encapsulation (ML-KEM-1024)
    const kemOut = ml_kem1024.encapsulate(active.mlKemPublicKey);

    // 2. Classical encapsulation (Ephemeral X25519 ECDH)
    const ephX25519 = crypto.generateKeyPairSync('x25519', {
      publicKeyEncoding: { type: 'spki', format: 'der' },
      privateKeyEncoding: { type: 'pkcs8', format: 'der' },
    });
    const x25519Shared = crypto.diffieHellman({
      privateKey: crypto.createPrivateKey({
        key: ephX25519.privateKey,
        format: 'der',
        type: 'pkcs8',
      }),
      publicKey: crypto.createPublicKey({
        key: active.x25519PublicKeyDer,
        format: 'der',
        type: 'spki',
      }),
    });
    ephX25519.privateKey.fill(0);

    // 3. Hybrid Key Derivation via HKDF-SHA-512
    const ikm = Buffer.concat([Buffer.from(kemOut.sharedSecret), x25519Shared]);
    const aad = `${params.dispatchId}|${active.keyId}|${params.targetAgency}`;
    const info = Buffer.from(`JB-EG-GOV-NEURAL-V1|${aad}`, 'utf8');
    const salt = crypto.createHash('sha256').update(active.measurementSha512).digest();
    const cek = Buffer.from(crypto.hkdfSync('sha512', ikm, salt, info, 32));
    ikm.fill(0);
    x25519Shared.fill(0);

    // 4. Authenticated Symmetric Encryption (AES-256-GCM)
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', cek, iv);
    cipher.setAAD(Buffer.from(aad, 'utf8'));
    const plaintext = Buffer.from(
      JSON.stringify({
        executiveBrief: params.executiveBrief,
        fullMarkdown: params.fullMarkdown,
      }),
      'utf8'
    );
    const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const authTag = cipher.getAuthTag();
    cek.fill(0);

    const ciphertextSha512 = crypto.createHash('sha512').update(encrypted).digest('hex');
    const sealedAtIso = new Date().toISOString();

    // 5. Dual Hybrid Signatures (ML-DSA-65 + Ed25519)
    const transcript = this.buildTranscriptBytes({
      dispatchId: params.dispatchId,
      classificationBanner: params.classificationBanner,
      targetAgency: params.targetAgency,
      subject: params.subject,
      ciphertextSha512,
      keyId: active.keyId,
      sealedAtIso,
    });

    const mlDsaSig = ml_dsa65.sign(transcript, active.mlDsaSecretKey);
    const ed25519Sig = crypto.sign(
      null,
      transcript,
      crypto.createPrivateKey({
        key: active.ed25519PrivateKeyDer,
        format: 'der',
        type: 'pkcs8',
      })
    );

    const envelope: PqcEncryptedEnvelope = {
      suite: CRYPTO_SUITE,
      keyId: active.keyId,
      keyEpoch: active.epoch,
      sealedAtIso,
      aad,
      ivB64: iv.toString('base64'),
      authTagB64: authTag.toString('base64'),
      ciphertextB64: encrypted.toString('base64'),
      ciphertextSha512,
      mlKemCiphertextB64: Buffer.from(kemOut.cipherText).toString('base64'),
      ephemeralX25519PubB64: ephX25519.publicKey.toString('base64'),
      mlDsaSignatureB64: Buffer.from(mlDsaSig).toString('base64'),
      ed25519SignatureB64: ed25519Sig.toString('base64'),
      enclaveMeasurementSha512: active.measurementSha512,
    };

    if (!params.skipAuditLog) {
      this.recordVerificationLog({
        eventType: 'dispatch-seal',
        targetId: params.dispatchId,
        keyId: active.keyId,
        keyEpoch: active.epoch,
        valid: true,
        summary: `Sealed dispatch ${params.dispatchId} for ${params.targetAgency} under ${active.keyId}.`,
      });
    }

    return envelope;
  }

  public validateEnvelope(params: {
    dispatchId: string;
    classificationBanner: string;
    targetAgency: string;
    subject: string;
    envelope: PqcEncryptedEnvelope;
    skipAuditLog?: boolean;
  }): {
    receipt: EnclaveValidationReceipt;
    decrypted?: { executiveBrief: string; fullMarkdown: string };
  } {
    const { envelope } = params;
    const epochRecord = this.epochs.get(envelope.keyId);
    const validatedAtIso = new Date().toISOString();

    if (!epochRecord) {
      return {
        receipt: {
          valid: false,
          dispatchId: params.dispatchId,
          keyId: envelope.keyId,
          keyEpoch: envelope.keyEpoch,
          keyStatus: 'UNKNOWN',
          checks: {
            enclaveMeasurementMatch: false,
            mlDsa65SignatureValid: false,
            ed25519SignatureValid: false,
            hybridKemAndAeadValid: false,
            keyNotExpired: false,
          },
          validatedAtIso,
          enclaveNote:
            'Key epoch was not found in the active server enclave (likely generated before a server restart). Re-seal or generate a new dispatch under the active key epoch.',
        },
      };
    }

    const enclaveMeasurementMatch = constantTimeEquals(
      envelope.enclaveMeasurementSha512,
      epochRecord.measurementSha512
    );

    const encrypted = Buffer.from(envelope.ciphertextB64, 'base64');
    const actualCiphertextHash = crypto.createHash('sha512').update(encrypted).digest('hex');
    const transcript = this.buildTranscriptBytes({
      dispatchId: params.dispatchId,
      classificationBanner: params.classificationBanner,
      targetAgency: params.targetAgency,
      subject: params.subject,
      ciphertextSha512: actualCiphertextHash,
      keyId: envelope.keyId,
      sealedAtIso: envelope.sealedAtIso,
    });

    let mlDsa65SignatureValid = false;
    try {
      mlDsa65SignatureValid = ml_dsa65.verify(
        Uint8Array.from(Buffer.from(envelope.mlDsaSignatureB64, 'base64')),
        transcript,
        epochRecord.mlDsaPublicKey
      );
    } catch {
      mlDsa65SignatureValid = false;
    }

    let ed25519SignatureValid = false;
    try {
      ed25519SignatureValid = crypto.verify(
        null,
        transcript,
        crypto.createPublicKey({
          key: epochRecord.ed25519PublicKeyDer,
          format: 'der',
          type: 'spki',
        }),
        Buffer.from(envelope.ed25519SignatureB64, 'base64')
      );
    } catch {
      ed25519SignatureValid = false;
    }

    let hybridKemAndAeadValid = false;
    let decrypted: { executiveBrief: string; fullMarkdown: string } | undefined;

    if (epochRecord.mlKemSecretKey && epochRecord.x25519PrivateKeyDer) {
      try {
        const kemShared = ml_kem1024.decapsulate(
          Uint8Array.from(Buffer.from(envelope.mlKemCiphertextB64, 'base64')),
          epochRecord.mlKemSecretKey
        );
        const x25519Shared = crypto.diffieHellman({
          privateKey: crypto.createPrivateKey({
            key: epochRecord.x25519PrivateKeyDer,
            format: 'der',
            type: 'pkcs8',
          }),
          publicKey: crypto.createPublicKey({
            key: Buffer.from(envelope.ephemeralX25519PubB64, 'base64'),
            format: 'der',
            type: 'spki',
          }),
        });

        const ikm = Buffer.concat([Buffer.from(kemShared), x25519Shared]);
        const expectedAad = `${params.dispatchId}|${envelope.keyId}|${params.targetAgency}`;
        const info = Buffer.from(`JB-EG-GOV-NEURAL-V1|${expectedAad}`, 'utf8');
        const salt = crypto.createHash('sha256').update(epochRecord.measurementSha512).digest();
        const cek = Buffer.from(crypto.hkdfSync('sha512', ikm, salt, info, 32));
        ikm.fill(0);
        x25519Shared.fill(0);

        const decipher = crypto.createDecipheriv(
          'aes-256-gcm',
          cek,
          Buffer.from(envelope.ivB64, 'base64')
        );
        decipher.setAAD(Buffer.from(expectedAad, 'utf8'));
        decipher.setAuthTag(Buffer.from(envelope.authTagB64, 'base64'));
        const decryptedBuf = Buffer.concat([decipher.update(encrypted), decipher.final()]);
        cek.fill(0);

        decrypted = JSON.parse(decryptedBuf.toString('utf8'));
        hybridKemAndAeadValid = true;
      } catch {
        hybridKemAndAeadValid = false;
      }
    }

    const keyNotExpired = epochRecord.status === 'ACTIVE';
    const valid =
      enclaveMeasurementMatch &&
      mlDsa65SignatureValid &&
      ed25519SignatureValid &&
      hybridKemAndAeadValid;

    const receipt: EnclaveValidationReceipt = {
      valid,
      dispatchId: params.dispatchId,
      keyId: envelope.keyId,
      keyEpoch: epochRecord.epoch,
      keyStatus: epochRecord.status,
      checks: {
        enclaveMeasurementMatch,
        mlDsa65SignatureValid,
        ed25519SignatureValid,
        hybridKemAndAeadValid,
        keyNotExpired,
      },
      validatedAtIso,
      enclaveNote: valid
        ? keyNotExpired
          ? 'Verified inside Node.js software enclave using NIST FIPS 203 ML-KEM-1024 + X25519 + AES-256-GCM and FIPS 204 ML-DSA-65 + Ed25519.'
          : 'Cryptographic envelope and signatures are authentic, sealed under a retired key epoch. Consider re-sealing under the current active key epoch.'
        : 'Enclave validation failed: one or more post-quantum signatures, AEAD authentication tags, or enclave measurements did not verify.',
    };

    if (!params.skipAuditLog) {
      this.recordVerificationLog({
        eventType: 'dispatch-validation',
        targetId: params.dispatchId,
        keyId: envelope.keyId,
        keyEpoch: epochRecord.epoch,
        valid,
        summary: receipt.enclaveNote,
      });
    }

    return {
      receipt,
      decrypted,
    };
  }

  private buildCanonicalBackupPayload(snapshot: {
    snapshotVersion: '1.0';
    snapshotId: string;
    snapshotDateUtc: string;
    createdAtIso: string;
    trigger: 'daily-auto' | 'manual';
    triggeredBy: string;
    entity: { name: string; ein: string; nameControl: string };
    enclaveStateSummary: EnclaveStatusSummary;
    verificationLogCount: number;
    verificationLogs: CryptographicVerificationLogEntry[];
    signingKeyId: string;
    signingEpoch: number;
    signingAlgorithms: 'ML-DSA-65+Ed25519';
  }): string {
    return JSON.stringify({
      snapshotVersion: snapshot.snapshotVersion,
      snapshotId: snapshot.snapshotId,
      snapshotDateUtc: snapshot.snapshotDateUtc,
      createdAtIso: snapshot.createdAtIso,
      trigger: snapshot.trigger,
      triggeredBy: snapshot.triggeredBy,
      entity: snapshot.entity,
      enclaveStateSummary: snapshot.enclaveStateSummary,
      verificationLogCount: snapshot.verificationLogCount,
      verificationLogs: snapshot.verificationLogs,
      signingKeyId: snapshot.signingKeyId,
      signingEpoch: snapshot.signingEpoch,
      signingAlgorithms: snapshot.signingAlgorithms,
    });
  }

  public exportDailyBackupSnapshot(
    trigger: 'daily-auto' | 'manual',
    actor: string
  ): DailyEnclaveBackupSnapshot {
    const active = this.ensureFreshActiveEpoch();
    if (!active.mlDsaSecretKey || !active.ed25519PrivateKeyDer) {
      throw new Error('Active enclave signing keys unavailable.');
    }

    const createdAtIso = new Date().toISOString();
    const snapshotDateUtc = createdAtIso.slice(0, 10);
    const snapshotId = `JBEG-BKP-${snapshotDateUtc.replace(/-/g, '')}-${Date.now()
      .toString(36)
      .toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const enclaveStateSummary = this.getStatusSummary();
    const logsCopy = this.getVerificationLogs();

    const basePayload = {
      snapshotVersion: '1.0' as const,
      snapshotId,
      snapshotDateUtc,
      createdAtIso,
      trigger,
      triggeredBy: actor,
      entity: {
        name: 'JON BRAMMER ENTERPRISE GOVERNMENT',
        ein: '43-3387304',
        nameControl: 'JONB',
      },
      enclaveStateSummary,
      verificationLogCount: logsCopy.length,
      verificationLogs: logsCopy,
      signingKeyId: active.keyId,
      signingEpoch: active.epoch,
      signingAlgorithms: 'ML-DSA-65+Ed25519' as const,
    };

    const canonicalJson = this.buildCanonicalBackupPayload(basePayload);
    const canonicalPayloadSha512 = crypto
      .createHash('sha512')
      .update(canonicalJson, 'utf8')
      .digest('hex');
    const digestBytes = Buffer.from(canonicalPayloadSha512, 'utf8');

    const mlDsaSig = ml_dsa65.sign(digestBytes, active.mlDsaSecretKey);
    const ed25519Sig = crypto.sign(
      null,
      digestBytes,
      crypto.createPrivateKey({
        key: active.ed25519PrivateKeyDer,
        format: 'der',
        type: 'pkcs8',
      })
    );

    return {
      ...basePayload,
      publicVerificationKeys: {
        mlDsa65PublicKeyB64: Buffer.from(active.mlDsaPublicKey).toString('base64'),
        ed25519PublicKeySpkiB64: active.ed25519PublicKeyDer.toString('base64'),
        mlDsa65FingerprintSha256: sha256Fingerprint(active.mlDsaPublicKey),
        ed25519FingerprintSha256: sha256Fingerprint(active.ed25519PublicKeyDer),
      },
      canonicalPayloadSha512,
      signatures: {
        mlDsa65SignatureB64: Buffer.from(mlDsaSig).toString('base64'),
        ed25519SignatureB64: ed25519Sig.toString('base64'),
      },
    };
  }

  public listDailyBackupSnapshots(): DailyBackupSummary[] {
    this.ensureSnapshotDir();
    try {
      const files = fs
        .readdirSync(SNAPSHOT_DIR)
        .filter((name) => /^JBEG-BKP-[A-Z0-9-]+\.json$/.test(name));
      const summaries: DailyBackupSummary[] = [];
      for (const fileName of files) {
        try {
          const fullPath = this.resolveConfinedSnapshotPath(fileName);
          const raw = fs.readFileSync(fullPath, 'utf8');
          const parsed = JSON.parse(raw) as DailyEnclaveBackupSnapshot;
          if (parsed && typeof parsed.snapshotId === 'string') {
            summaries.push({
              snapshotId: parsed.snapshotId,
              snapshotDateUtc: parsed.snapshotDateUtc,
              createdAtIso: parsed.createdAtIso,
              trigger: parsed.trigger,
              triggeredBy: parsed.triggeredBy,
              activeEpoch: parsed.enclaveStateSummary?.activeEpoch ?? parsed.signingEpoch,
              verificationLogCount: parsed.verificationLogCount ?? 0,
              byteLength: Buffer.byteLength(raw, 'utf8'),
            });
          }
        } catch {
          // Skip malformed snapshot file
        }
      }
      return summaries.sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
    } catch {
      return [];
    }
  }

  public readDailyBackupSnapshot(snapshotId: string): DailyEnclaveBackupSnapshot | null {
    if (!/^JBEG-BKP-[A-Z0-9-]+$/.test(snapshotId)) {
      return null;
    }
    try {
      const fullPath = this.resolveConfinedSnapshotPath(`${snapshotId}.json`);
      if (!fs.existsSync(fullPath)) return null;
      const raw = fs.readFileSync(fullPath, 'utf8');
      return JSON.parse(raw) as DailyEnclaveBackupSnapshot;
    } catch {
      return null;
    }
  }

  public ensureDailyBackupSnapshot(
    trigger: 'daily-auto' | 'manual',
    actor: string
  ): DailyEnclaveBackupSnapshot {
    this.ensureSnapshotDir();
    const todayUtc = new Date().toISOString().slice(0, 10);
    if (trigger === 'daily-auto') {
      const existing = this.listDailyBackupSnapshots().find(
        (s) => s.snapshotDateUtc === todayUtc
      );
      if (existing) {
        const loaded = this.readDailyBackupSnapshot(existing.snapshotId);
        if (loaded) return loaded;
      }
    }

    const snapshot = this.exportDailyBackupSnapshot(trigger, actor);
    try {
      const fullPath = this.resolveConfinedSnapshotPath(`${snapshot.snapshotId}.json`);
      fs.writeFileSync(fullPath, JSON.stringify(snapshot, null, 2), 'utf8');
      const all = this.listDailyBackupSnapshots();
      if (all.length > MAX_SNAPSHOT_FILES) {
        for (const stale of all.slice(MAX_SNAPSHOT_FILES)) {
          try {
            const stalePath = this.resolveConfinedSnapshotPath(`${stale.snapshotId}.json`);
            if (fs.existsSync(stalePath)) fs.unlinkSync(stalePath);
          } catch {
            // Ignore cleanup failure
          }
        }
      }
    } catch {
      // Non-fatal if disk write fails; caller still receives full snapshot JSON
    }
    return snapshot;
  }

  public getBackupScheduleInfo(): { nextScheduledRunIso: string; storageLocationLabel: string } {
    return {
      nextScheduledRunIso: this.nextDailyBackupIso,
      storageLocationLabel: 'Localized Enclave Snapshots (.enclave-snapshots/) + Browser localStorage',
    };
  }

  private startAutomatedDailyBackups(): void {
    if (this.dailyBackupTimer) return;
    const intervalMs = 24 * 60 * 60 * 1000;
    this.dailyBackupTimer = setInterval(() => {
      this.nextDailyBackupIso = new Date(Date.now() + intervalMs).toISOString();
      this.ensureDailyBackupSnapshot('daily-auto', 'Daily Automated Enclave Scheduler');
    }, intervalMs);
    if (typeof this.dailyBackupTimer.unref === 'function') {
      this.dailyBackupTimer.unref();
    }
  }

  private loadBroadcastsFromDisk(): NeuralBroadcastItem[] {
    this.ensureSnapshotDir();
    try {
      const fullPath = this.resolveConfinedSnapshotPath(BROADCAST_FILE_NAME);
      if (!fs.existsSync(fullPath)) return [];
      const raw = fs.readFileSync(fullPath, 'utf8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as NeuralBroadcastItem[]) : [];
    } catch {
      return [];
    }
  }

  private saveBroadcastsToDisk(): void {
    this.ensureSnapshotDir();
    try {
      const fullPath = this.resolveConfinedSnapshotPath(BROADCAST_FILE_NAME);
      fs.writeFileSync(fullPath, JSON.stringify(this.broadcasts, null, 2), 'utf8');
    } catch {
      // Non-fatal if localized disk write fails
    }
  }

  public listBroadcastBulletins(): NeuralBroadcastItem[] {
    return this.broadcasts.map((item) => ({ ...item }));
  }

  public publishBroadcastBulletin(params: {
    title: string;
    channel: string;
    targetAgency: string;
    classificationBanner: string;
    precedence: BroadcastPrecedence;
    scriptText: string;
    boundCredentialCount: number;
    publishedBy: string;
    sourceDispatchId?: string;
  }): NeuralBroadcastItem {
    const active = this.ensureFreshActiveEpoch();
    if (!active.mlDsaSecretKey || !active.ed25519PrivateKeyDer) {
      throw new Error('Active enclave signing keys unavailable.');
    }

    const publishedAtIso = new Date().toISOString();
    const broadcastId = `JBEG-BC-${Date.now().toString(36).toUpperCase()}-${crypto
      .randomBytes(2)
      .toString('hex')
      .toUpperCase()}`;

    const canonical = JSON.stringify({
      broadcastId,
      title: params.title,
      channel: params.channel,
      targetAgency: params.targetAgency,
      classificationBanner: params.classificationBanner,
      precedence: params.precedence,
      scriptText: params.scriptText,
      boundCredentialCount: params.boundCredentialCount,
      publishedAtIso,
      publishedBy: params.publishedBy,
      sourceDispatchId: params.sourceDispatchId ?? null,
      keyId: active.keyId,
      keyEpoch: active.epoch,
    });

    const payloadSha512 = crypto.createHash('sha512').update(canonical, 'utf8').digest('hex');
    const digestBytes = Buffer.from(payloadSha512, 'utf8');
    const mlDsaSig = ml_dsa65.sign(digestBytes, active.mlDsaSecretKey);
    const ed25519Sig = crypto.sign(
      null,
      digestBytes,
      crypto.createPrivateKey({
        key: active.ed25519PrivateKeyDer,
        format: 'der',
        type: 'pkcs8',
      })
    );

    const item: NeuralBroadcastItem = {
      id: `bc-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      broadcastId,
      title: params.title,
      channel: params.channel,
      targetAgency: params.targetAgency,
      classificationBanner: params.classificationBanner,
      precedence: params.precedence,
      scriptText: params.scriptText,
      boundCredentialCount: params.boundCredentialCount,
      status: 'ACTIVE',
      publishedAtIso,
      publishedBy: params.publishedBy,
      ...(params.sourceDispatchId ? { sourceDispatchId: params.sourceDispatchId } : {}),
      keyId: active.keyId,
      keyEpoch: active.epoch,
      payloadSha512,
      mlDsa65SignatureB64: Buffer.from(mlDsaSig).toString('base64'),
      ed25519SignatureB64: ed25519Sig.toString('base64'),
    };

    this.broadcasts.unshift(item);
    if (this.broadcasts.length > 50) {
      this.broadcasts.length = 50;
    }
    this.saveBroadcastsToDisk();

    this.recordVerificationLog({
      eventType: 'broadcast-seal',
      targetId: broadcastId,
      keyId: active.keyId,
      keyEpoch: active.epoch,
      valid: true,
      summary: `Published ${params.precedence} neural broadcast "${params.title.slice(0, 60)}" for ${params.targetAgency}.`,
    });

    return item;
  }

  public setBroadcastBulletinStatus(
    id: string,
    status: 'ACTIVE' | 'ARCHIVED'
  ): NeuralBroadcastItem | null {
    const idx = this.broadcasts.findIndex((b) => b.id === id || b.broadcastId === id);
    if (idx === -1) return null;
    this.broadcasts[idx] = { ...this.broadcasts[idx], status };
    this.saveBroadcastsToDisk();
    return this.broadcasts[idx];
  }

  private loadStressTestFromDisk(): CryptographicStressTestReport | null {
    this.ensureSnapshotDir();
    try {
      const fullPath = this.resolveConfinedSnapshotPath(STRESS_TEST_FILE_NAME);
      if (!fs.existsSync(fullPath)) return null;
      const raw = fs.readFileSync(fullPath, 'utf8');
      const parsed = JSON.parse(raw) as CryptographicStressTestReport;
      return parsed && typeof parsed.stressTestId === 'string' ? parsed : null;
    } catch {
      return null;
    }
  }

  private saveStressTestToDisk(report: CryptographicStressTestReport): boolean {
    this.ensureSnapshotDir();
    try {
      const fullPath = this.resolveConfinedSnapshotPath(STRESS_TEST_FILE_NAME);
      fs.writeFileSync(fullPath, JSON.stringify(report, null, 2), 'utf8');
      return true;
    } catch {
      return false;
    }
  }

  public getLatestStressTestReport(): CryptographicStressTestReport | null {
    return this.latestStressTest ? { ...this.latestStressTest } : null;
  }

  public setStressTestActiveState(active: boolean): CryptographicStressTestReport | null {
    if (!this.latestStressTest) return null;
    const updated: CryptographicStressTestReport = {
      ...this.latestStressTest,
      active,
    };
    updated.savedToLocalizedStorage = this.saveStressTestToDisk(updated);
    this.latestStressTest = updated;
    return { ...updated };
  }

  public runCryptographicStressTest(params: {
    actor: string;
    roundsPerNode?: number;
    save?: boolean;
    active?: boolean;
  }): CryptographicStressTestReport {
    const activeEpoch = this.ensureFreshActiveEpoch();
    if (!activeEpoch.mlDsaSecretKey || !activeEpoch.ed25519PrivateKeyDer) {
      throw new Error('Active enclave signing keys unavailable.');
    }

    const roundsPerNode = Math.min(Math.max(Math.floor(params.roundsPerNode ?? 3), 1), 5);
    const shouldSave = params.save !== false;
    const shouldBeActive = params.active !== false;
    const tTotal0 = performance.now();

    const executedAtIso = new Date().toISOString();
    const stressTestId = `JBEG-STRESS-${Date.now().toString(36).toUpperCase()}-${crypto
      .randomBytes(2)
      .toString('hex')
      .toUpperCase()}`;

    const nodeResults: StressTestNodeResult[] = [];
    let totalBytesProcessed = 0;

    for (let nIdx = 0; nIdx < GOVERNMENT_NEURAL_NODES.length; nIdx++) {
      const node = GOVERNMENT_NEURAL_NODES[nIdx];
      let roundsPassed = 0;
      let nodeBytes = 0;
      let sha512CiphertextVerified = 0;
      let sha512PlaintextRoundTripVerified = 0;
      let mlDsa65Verified = 0;
      let ed25519Verified = 0;
      let hybridKemAeadVerified = 0;
      const roundLatencies: number[] = [];
      let lastReceiptDispatchId = '';
      let rollingNodeHash = `NODE-SEED|${stressTestId}|${node.nodeId}`;

      for (let round = 1; round <= roundsPerNode; round++) {
        const tRound0 = performance.now();
        const dispatchId = `${stressTestId}-N${nIdx + 1}-R${round}`;
        const classificationBanner =
          'OFFICIAL GOVERNMENT ACCESS ONLY — CRYPTOGRAPHIC STRESS SIMULATION';
        const subject = `Stress Simulation Round ${round}/${roundsPerNode} · ${node.nodeTitle}`;
        const executiveBrief = `Node ${node.nodeTitle} (${node.anchorCode}) cryptographic stress verification round ${round} under ${activeEpoch.keyId}.`;
        const fullMarkdown = [
          `# ${subject}`,
          `- Entity: JON BRAMMER ENTERPRISE GOVERNMENT (EIN 43-3387304 / JONB)`,
          `- Node Channel: ${node.nodeId}`,
          `- Target Agency: ${node.targetAgency}`,
          `- Anchor Credentials: ${node.anchorCode}`,
          `- Enclave Epoch: #${activeEpoch.epoch} (${activeEpoch.keyId})`,
          `- Entropy Checksum: ${crypto.randomBytes(32).toString('hex')}`,
        ].join('\n');

        const expectedPlaintextSha512 = crypto
          .createHash('sha512')
          .update(JSON.stringify({ executiveBrief, fullMarkdown }), 'utf8')
          .digest('hex');

        const envelope = this.sealDispatch({
          dispatchId,
          classificationBanner,
          targetAgency: node.targetAgency,
          subject,
          executiveBrief,
          fullMarkdown,
          skipAuditLog: true,
        });

        const validation = this.validateEnvelope({
          dispatchId,
          classificationBanner,
          targetAgency: node.targetAgency,
          subject,
          envelope,
          skipAuditLog: true,
        });

        const recomputedCiphertextSha512 = crypto
          .createHash('sha512')
          .update(Buffer.from(envelope.ciphertextB64, 'base64'))
          .digest('hex');
        const ciphertextHashOk = constantTimeEquals(
          recomputedCiphertextSha512,
          envelope.ciphertextSha512
        );

        let plaintextHashOk = false;
        if (validation.decrypted) {
          const roundTripSha512 = crypto
            .createHash('sha512')
            .update(
              JSON.stringify({
                executiveBrief: validation.decrypted.executiveBrief,
                fullMarkdown: validation.decrypted.fullMarkdown,
              }),
              'utf8'
            )
            .digest('hex');
          plaintextHashOk = constantTimeEquals(roundTripSha512, expectedPlaintextSha512);
        }

        if (ciphertextHashOk) sha512CiphertextVerified++;
        if (plaintextHashOk) sha512PlaintextRoundTripVerified++;
        if (validation.receipt.checks.mlDsa65SignatureValid) mlDsa65Verified++;
        if (validation.receipt.checks.ed25519SignatureValid) ed25519Verified++;
        if (validation.receipt.checks.hybridKemAndAeadValid) hybridKemAeadVerified++;

        const roundPassed =
          validation.receipt.valid && ciphertextHashOk && plaintextHashOk;
        if (roundPassed) roundsPassed++;

        const b64Parts = [
          envelope.ciphertextB64,
          envelope.mlKemCiphertextB64,
          envelope.ephemeralX25519PubB64,
          envelope.mlDsaSignatureB64,
          envelope.ed25519SignatureB64,
          envelope.ivB64,
          envelope.authTagB64,
        ];
        const pktBytes = b64Parts.reduce(
          (sum, p) => sum + Buffer.from(p, 'base64').byteLength,
          0
        );
        nodeBytes += pktBytes;
        totalBytesProcessed += pktBytes;

        const roundMs = Math.max(0.01, Math.round((performance.now() - tRound0) * 100) / 100);
        roundLatencies.push(roundMs);
        lastReceiptDispatchId = dispatchId;

        rollingNodeHash = crypto
          .createHash('sha512')
          .update(
            `${rollingNodeHash}|${dispatchId}|${recomputedCiphertextSha512}|${expectedPlaintextSha512}|${roundPassed}`
          )
          .digest('hex');
      }

      const avgLatencyMs =
        Math.round(
          (roundLatencies.reduce((s, v) => s + v, 0) / Math.max(1, roundLatencies.length)) * 100
        ) / 100;

      const nodeVerified =
        roundsPassed === roundsPerNode &&
        sha512CiphertextVerified === roundsPerNode &&
        sha512PlaintextRoundTripVerified === roundsPerNode &&
        mlDsa65Verified === roundsPerNode &&
        ed25519Verified === roundsPerNode &&
        hybridKemAeadVerified === roundsPerNode;

      nodeResults.push({
        nodeId: node.nodeId,
        nodeTitle: node.nodeTitle,
        anchorCode: node.anchorCode,
        roundsCompleted: roundsPerNode,
        roundsPassed,
        totalPacketBytes: nodeBytes,
        avgLatencyMs,
        minLatencyMs: Math.min(...roundLatencies),
        maxLatencyMs: Math.max(...roundLatencies),
        sha512CiphertextVerified,
        sha512PlaintextRoundTripVerified,
        mlDsa65Verified,
        ed25519Verified,
        hybridKemAeadVerified,
        nodeAggregateSha512: rollingNodeHash,
        lastReceiptDispatchId,
        status: nodeVerified ? 'VERIFIED' : 'FAILED',
      });
    }

    const totalDurationMs = Math.max(
      0.01,
      Math.round((performance.now() - tTotal0) * 100) / 100
    );
    const allHashesVerified = nodeResults.every(
      (n) =>
        n.sha512CiphertextVerified === n.roundsCompleted &&
        n.sha512PlaintextRoundTripVerified === n.roundsCompleted
    );
    const allSignaturesVerified = nodeResults.every(
      (n) =>
        n.mlDsa65Verified === n.roundsCompleted &&
        n.ed25519Verified === n.roundsCompleted &&
        n.hybridKemAeadVerified === n.roundsCompleted
    );
    const overallStatus: 'PASSED' | 'FAILED' =
      allHashesVerified && allSignaturesVerified ? 'PASSED' : 'FAILED';

    const masterHashChainSha512 = crypto
      .createHash('sha512')
      .update(
        nodeResults.map((n) => `${n.nodeId}:${n.nodeAggregateSha512}`).join('|'),
        'utf8'
      )
      .digest('hex');

    const basePayload = {
      reportVersion: '1.0' as const,
      stressTestId,
      executedAtIso,
      executedBy: params.actor,
      mode: 'simulation' as const,
      roundsPerNode,
      totalNodesTested: nodeResults.length,
      totalOperationsExecuted: nodeResults.length * roundsPerNode,
      allHashesVerified,
      allSignaturesVerified,
      overallStatus,
      totalDurationMs,
      totalBytesProcessed,
      masterHashChainSha512,
      signingKeyId: activeEpoch.keyId,
      signingEpoch: activeEpoch.epoch,
      signingAlgorithms: 'ML-DSA-65+Ed25519' as const,
      enclaveMeasurementSha512: activeEpoch.measurementSha512,
      nodeResults,
    };

    const canonicalPayloadSha512 = crypto
      .createHash('sha512')
      .update(JSON.stringify(basePayload), 'utf8')
      .digest('hex');
    const digestBytes = Buffer.from(canonicalPayloadSha512, 'utf8');

    const mlDsaSig = ml_dsa65.sign(digestBytes, activeEpoch.mlDsaSecretKey);
    const ed25519Sig = crypto.sign(
      null,
      digestBytes,
      crypto.createPrivateKey({
        key: activeEpoch.ed25519PrivateKeyDer,
        format: 'der',
        type: 'pkcs8',
      })
    );

    const report: CryptographicStressTestReport = {
      ...basePayload,
      active: shouldBeActive,
      savedToLocalizedStorage: false,
      publicVerificationKeys: {
        mlDsa65PublicKeyB64: Buffer.from(activeEpoch.mlDsaPublicKey).toString('base64'),
        ed25519PublicKeySpkiB64: activeEpoch.ed25519PublicKeyDer.toString('base64'),
        mlDsa65FingerprintSha256: sha256Fingerprint(activeEpoch.mlDsaPublicKey),
        ed25519FingerprintSha256: sha256Fingerprint(activeEpoch.ed25519PublicKeyDer),
      },
      canonicalPayloadSha512,
      signatures: {
        mlDsa65SignatureB64: Buffer.from(mlDsaSig).toString('base64'),
        ed25519SignatureB64: ed25519Sig.toString('base64'),
      },
    };

    if (shouldSave) {
      report.savedToLocalizedStorage = this.saveStressTestToDisk(report);
    }

    this.latestStressTest = report;

    this.recordVerificationLog({
      eventType: 'stress-test',
      targetId: stressTestId,
      keyId: activeEpoch.keyId,
      keyEpoch: activeEpoch.epoch,
      valid: overallStatus === 'PASSED',
      summary: `Stress simulation across ${nodeResults.length} neural nodes (${nodeResults.length * roundsPerNode} cycles): ${overallStatus}, SHA-512 & PQC signatures verified (${totalDurationMs} ms).`,
    });

    return report;
  }
}

export const quantumEnclave = new QuantumKeyEnclave();

export function verifyGovGateCredentials(gate: unknown): {
  authorized: boolean;
  verifiedBy: string;
  subject: string;
  mode: 'entity-officer' | 'agency-email';
  reason?: string;
} {
  if (!gate || typeof gate !== 'object') {
    return {
      authorized: false,
      verifiedBy: '',
      subject: '',
      mode: 'entity-officer',
      reason: 'Government-only access verification credentials are required.',
    };
  }

  const g = gate as {
    mode?: string;
    agencyEmail?: string;
    einInput?: string;
    nameControlInput?: string;
  };

  if (g.mode === 'entity-officer') {
    const cleanEin = typeof g.einInput === 'string' ? g.einInput.trim() : '';
    const cleanCtrl =
      typeof g.nameControlInput === 'string' ? g.nameControlInput.trim().toUpperCase() : '';
    const expectedEin = process.env.GOV_ENTITY_EIN?.trim() || '43-3387304';
    const expectedCtrl = process.env.GOV_ENTITY_CONTROL?.trim().toUpperCase() || 'JONB';

    if (constantTimeEquals(cleanEin, expectedEin) && constantTimeEquals(cleanCtrl, expectedCtrl)) {
      return {
        authorized: true,
        verifiedBy: 'Verified Entity Officer (EIN 43-3387304 / JONB)',
        subject: 'jon-william-brammer-ein-43-3387304',
        mode: 'entity-officer',
      };
    }
    return {
      authorized: false,
      verifiedBy: '',
      subject: '',
      mode: 'entity-officer',
      reason: 'Entity verification failed: EIN and Name Control must match IRS Notice CP575E.',
    };
  }

  if (g.mode === 'agency-email') {
    const email = typeof g.agencyEmail === 'string' ? g.agencyEmail.trim().toLowerCase() : '';
    const isGovDomain =
      /^[^\s@]+@[^\s@]+\.(gov|mil|gov\.[a-z]{2}|[a-z]{2}\.us|state\.[a-z]{2}\.us)$/i.test(email);
    if (!isGovDomain) {
      return {
        authorized: false,
        verifiedBy: '',
        subject: '',
        mode: 'agency-email',
        reason:
          'Public/commercial email domains are blocked. Enter an official government address (.gov, .mil, or .state.*.us) or verify as Entity Officer.',
      };
    }
    return {
      authorized: true,
      verifiedBy: `Government Domain (${email})`,
      subject: email,
      mode: 'agency-email',
    };
  }

  return {
    authorized: false,
    verifiedBy: '',
    subject: '',
    mode: 'entity-officer',
    reason: 'Unsupported verification mode.',
  };
}
