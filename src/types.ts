export interface ExtractedField {
  label: string;
  value: string;
  category: 'entity' | 'identifier' | 'compliance' | 'contact';
  isMonospace?: boolean;
}

export interface ReferencedForm {
  code: string;
  title: string;
  purpose: string;
  urgency: 'immediate' | 'annual' | 'reference';
}

export interface RiskFlag {
  title: string;
  severity: 'critical' | 'warning' | 'info';
  detail: string;
}

export interface DocumentAnalysis {
  documentTitle: string;
  issuingAuthority: string;
  noticeCode: string;
  noticeDate: string;
  entityName: string;
  entityType: string;
  careOf: string;
  mailingAddress: string;
  primaryIdentifierLabel: string;
  primaryIdentifierValue: string;
  secondaryIdentifierLabel: string;
  secondaryIdentifierValue: string;
  executiveSummary: string;
  extractedFields: ExtractedField[];
  keyObligations: string[];
  referencedForms: ReferencedForm[];
  riskFlags: RiskFlag[];
  suggestedQuestions: string[];
}

export interface RoadmapStep {
  id: string;
  stepNumber: number;
  title: string;
  category: string;
  priority: 'high' | 'medium' | 'standard';
  timingWindow: string;
  formOrReference: string;
  actionSummary: string;
  verificationCriteria: string;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface StrategicDirective {
  id: string;
  title: string;
  priority: 'critical' | 'high' | 'standard';
  category: string;
  rationale: string;
  sourceCitations: string;
  completed: boolean;
  createdAt: string;
}

export interface DecisionVerdict {
  id: string;
  scenario: string;
  verdict: 'GO' | 'CONDITIONAL' | 'NO-GO';
  confidenceLevel?: 'High' | 'Moderate' | 'Low';
  keyAssumptions?: string;
  authorityBasis: string;
  gaps: string;
  nextStep: string;
  evaluatedAt: string;
}

export type UnLanguageCode = 'en' | 'fr' | 'es' | 'ar' | 'zh' | 'ru';

export type UnFrameworkId = 'unesco-gdc' | 'un-pki' | 'unodc-rol' | 'un-sdg';

export interface IntelligenceArtifact {
  id: string;
  title: string;
  artifactType: string;
  content: string;
  createdAt: string;
  language?: UnLanguageCode;
  unFrameworks?: UnFrameworkId[];
}

export interface AgentActionLog {
  tool: string;
  summary: string;
}

export interface CognitiveTurn {
  id: string;
  role: 'user' | 'intelligence';
  content: string;
  actionsExecuted?: AgentActionLog[];
  groundingSources?: GroundingSource[];
  timestamp: string;
  isError?: boolean;
}

export interface DocumentRecord {
  id: string;
  name: string;
  fileUrl: string;
  isDefault: boolean;
  pdfBase64?: string;
  pageCountLabel: string;
  uploadedAt: string;
  analysis: DocumentAnalysis;
  roadmap: RoadmapStep[];
}

export type CorpusDomain =
  | 'Entity & Tax Compliance'
  | 'Emergency & Command'
  | 'Technology & AI'
  | 'Leadership & Governance'
  | 'Safety & Corrections'
  | 'Legal & Law'
  | 'Communication & Media';

export type CorpusIssuer = 'IRS' | 'Edovo' | 'CypherWorx' | 'Uploaded';

export interface CorpusItem {
  id: string;
  fileName: string;
  fileUrl: string;
  pageNumber?: number;
  combinedPageStart?: number;
  title: string;
  issuer: CorpusIssuer;
  accreditation?: string;
  recipient: string;
  date: string;
  sortDate: string;
  status: 'Passed' | 'Needs Improvement' | 'Active Notice' | 'Indexed';
  domain: CorpusDomain;
  clockHours: number;
  ceus: number;
  code?: string;
  summary: string;
}

export interface CorpusPdfFile {
  id: string;
  fileName: string;
  fileUrl: string;
  issuer: CorpusIssuer;
  pageCount: number;
  category: string;
  summary: string;
  isUploaded?: boolean;
  pdfBase64?: string;
}

export interface NeuralAccessVerification {
  mode: 'entity-officer' | 'agency-email';
  agencyEmail?: string;
  verifiedLabel: string;
  verifiedAt: string;
  sessionToken: string;
  expiresAtIso: string;
}

export interface PqcEncryptedEnvelope {
  suite: 'ML-KEM-1024+X25519/HKDF-SHA-512/AES-256-GCM/ML-DSA-65+Ed25519';
  keyId: string;
  keyEpoch: number;
  sealedAtIso: string;
  aad: string;
  ivB64: string;
  authTagB64: string;
  ciphertextB64: string;
  ciphertextSha512: string;
  mlKemCiphertextB64: string;
  ephemeralX25519PubB64: string;
  mlDsaSignatureB64: string;
  ed25519SignatureB64: string;
  enclaveMeasurementSha512: string;
}

export interface EnclaveValidationReceipt {
  valid: boolean;
  dispatchId: string;
  keyId: string;
  keyEpoch: number;
  keyStatus: 'ACTIVE' | 'RETIRED' | 'UNKNOWN';
  checks: {
    enclaveMeasurementMatch: boolean;
    mlDsa65SignatureValid: boolean;
    ed25519SignatureValid: boolean;
    hybridKemAndAeadValid: boolean;
    keyNotExpired: boolean;
  };
  validatedAtIso: string;
  enclaveNote: string;
}

export interface KeyRotationAuditEntry {
  epoch: number;
  keyId: string;
  previousKeyId: string | null;
  rotatedAtIso: string;
  reason: string;
  actor: string;
  mlKemFingerprint: string;
  mlDsaFingerprint: string;
  chainHashSha512: string;
}

export interface EnclaveStatusSummary {
  enclaveType: string;
  activeKeyId: string;
  activeEpoch: number;
  rotatedAtIso: string;
  autoRotationMaxAgeHours: number;
  retiredEpochCount: number;
  algorithms: {
    kem: string;
    aead: string;
    kdf: string;
    signatures: string;
  };
  activeFingerprints: {
    mlKem1024Sha256: string;
    x25519Sha256: string;
    mlDsa65Sha256: string;
    ed25519Sha256: string;
  };
  enclaveMeasurementSha512: string;
  rotationAuditLog: KeyRotationAuditEntry[];
}

export interface SignedRotationReport {
  reportVersion: '1.0';
  reportId: string;
  generatedAtIso: string;
  generatedBy: string;
  entity: {
    name: string;
    ein: string;
    nameControl: string;
  };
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
  publicVerificationKeys: {
    mlDsa65PublicKeyB64: string;
    ed25519PublicKeySpkiB64: string;
    mlDsa65FingerprintSha256: string;
    ed25519FingerprintSha256: string;
  };
  canonicalPayloadSha512: string;
  signatures: {
    mlDsa65SignatureB64: string;
    ed25519SignatureB64: string;
  };
}

export interface RotationReportVerificationResult {
  valid: boolean;
  reportId: string;
  signingKeyId: string;
  signingEpoch: number;
  checks: {
    canonicalHashMatch: boolean;
    mlDsa65SignatureValid: boolean;
    ed25519SignatureValid: boolean;
    auditChainValid: boolean;
    knownEnclaveEpoch: boolean;
  };
  verifiedAtIso: string;
  summary: string;
}

export interface SignedBadgeConfirmationReport {
  reportVersion: '1.0';
  reportId: string;
  generatedAtIso: string;
  generatedBy: string;
  entity: {
    name: string;
    ein: string;
    nameControl: string;
  };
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
  publicVerificationKeys: {
    mlDsa65PublicKeyB64: string;
    ed25519PublicKeySpkiB64: string;
    mlDsa65FingerprintSha256: string;
    ed25519FingerprintSha256: string;
  };
  canonicalPayloadSha512: string;
  signatures: {
    mlDsa65SignatureB64: string;
    ed25519SignatureB64: string;
  };
}

export interface BadgeReportVerificationResult {
  valid: boolean;
  reportId: string;
  signingKeyId: string;
  signingEpoch: number;
  checks: {
    canonicalHashMatch: boolean;
    mlDsa65SignatureValid: boolean;
    ed25519SignatureValid: boolean;
    enclaveMeasurementMatch: boolean;
    knownEnclaveEpoch: boolean;
  };
  verifiedAtIso: string;
  summary: string;
}

export interface CryptographicVerificationLogEntry {
  id: string;
  timestampIso: string;
  eventType:
    | 'key-rotation'
    | 'dispatch-seal'
    | 'dispatch-validation'
    | 'dispatch-reseal'
    | 'rotation-report-verify'
    | 'badge-report-verify'
    | 'broadcast-seal'
    | 'stress-test';
  targetId: string;
  keyId: string;
  keyEpoch: number;
  valid: boolean;
  summary: string;
}

export interface DailyEnclaveBackupSnapshot {
  snapshotVersion: '1.0';
  snapshotId: string;
  snapshotDateUtc: string;
  createdAtIso: string;
  trigger: 'daily-auto' | 'manual';
  triggeredBy: string;
  entity: {
    name: string;
    ein: string;
    nameControl: string;
  };
  enclaveStateSummary: EnclaveStatusSummary;
  verificationLogCount: number;
  verificationLogs: CryptographicVerificationLogEntry[];
  signingKeyId: string;
  signingEpoch: number;
  signingAlgorithms: 'ML-DSA-65+Ed25519';
  publicVerificationKeys: {
    mlDsa65PublicKeyB64: string;
    ed25519PublicKeySpkiB64: string;
    mlDsa65FingerprintSha256: string;
    ed25519FingerprintSha256: string;
  };
  canonicalPayloadSha512: string;
  signatures: {
    mlDsa65SignatureB64: string;
    ed25519SignatureB64: string;
  };
}

export interface DailyBackupSummary {
  snapshotId: string;
  snapshotDateUtc: string;
  createdAtIso: string;
  trigger: 'daily-auto' | 'manual';
  triggeredBy: string;
  activeEpoch: number;
  verificationLogCount: number;
  byteLength: number;
}

export type BroadcastPrecedence = 'ROUTINE' | 'PRIORITY' | 'IMMEDIATE';

export interface NeuralBroadcastItem {
  id: string;
  broadcastId: string;
  title: string;
  channel: string;
  targetAgency: string;
  classificationBanner: string;
  precedence: BroadcastPrecedence;
  scriptText: string;
  boundCredentialCount: number;
  status: 'ACTIVE' | 'ARCHIVED';
  publishedAtIso: string;
  publishedBy: string;
  sourceDispatchId?: string;
  keyId: string;
  keyEpoch: number;
  payloadSha512: string;
  mlDsa65SignatureB64: string;
  ed25519SignatureB64: string;
}

export type EnclaveTelemetryOperation =
  | 'poll'
  | 'seal'
  | 'validate'
  | 'reseal'
  | 'rotate'
  | 'report'
  | 'badge-report'
  | 'backup'
  | 'broadcast'
  | 'stress-test';

export interface EnclaveTelemetryMetadata {
  operation: EnclaveTelemetryOperation;
  packetBytes: number;
  enclaveLatencyMs: number;
  keyEpoch: number;
  valid: boolean;
  recordedAtMs: number;
}

export type TelemetryOperationalMode = 'non-simulation' | 'simulation' | 'inactive';

export interface EnclaveTelemetrySample extends EnclaveTelemetryMetadata {
  id: string;
  timestampMs: number;
  clientRttMs?: number;
  detail?: string;
  mode?: 'non-simulation' | 'simulation';
}

export interface NeuralCommunicationDispatch {
  id: string;
  dispatchId: string;
  classificationBanner: string;
  channel: string;
  targetAgency: string;
  subject: string;
  executiveBrief: string;
  fullMarkdown: string;
  citedCredentialCodes: string[];
  boundCredentialCount: number;
  language: UnLanguageCode;
  verifiedBy: string;
  createdAt: string;
  pqcEnvelope?: PqcEncryptedEnvelope;
  lastValidation?: EnclaveValidationReceipt;
}

export interface UnifiedApiServiceEntry {
  id: string;
  name: string;
  category:
    | 'AI Engine'
    | 'Public Open Data'
    | 'Master Corpus'
    | 'Cryptographic Enclave'
    | 'Communications';
  endpoint: string;
  modelOrProtocol: string;
  status: 'ACTIVE' | 'PAID_KEY_REQUIRED' | 'DEGRADED';
  latencyMs: number | null;
  recordCount?: number | null;
  detail: string;
}

export interface UnifiedApiHubSnapshot {
  generatedAtIso: string;
  activeAiModel: 'gemini-4-hydrogen';
  ttsModel: 'gemini-3.8-flash-lite-tts';
  neonStatus: {
    model: 'gemini-4-neon';
    active: boolean;
    reason: string;
  };
  corpus: {
    totalFiles: number;
    totalPages: number;
    byteLength: number;
  };
  enclave: {
    activeKeyId: string;
    activeEpoch: number;
    backupSnapshotCount: number;
    verificationLogCount: number;
    broadcastCount: number;
  };
  services: UnifiedApiServiceEntry[];
}

export interface UnifiedSynthesisResult {
  reply: string;
  activeModel: string;
  neonNote: string;
  combinedSources: {
    corpusPages: number;
    corpusFiles: number;
    femaRecords: number;
    dojRecords: number;
    fccRecords?: number;
    enclaveEpoch: number;
    enclaveKeyId: string;
    backupSnapshots: number;
    broadcasts: number;
  };
  timingsMs: {
    corpus: number;
    fema: number;
    doj: number;
    fcc?: number;
    enclave: number;
    ai: number;
    total: number;
  };
  groundingSources: GroundingSource[];
  actionsExecuted: AgentActionLog[];
}

export interface StressTestNodeResult {
  nodeId: string;
  nodeTitle: string;
  anchorCode: string;
  roundsCompleted: number;
  roundsPassed: number;
  totalPacketBytes: number;
  avgLatencyMs: number;
  minLatencyMs: number;
  maxLatencyMs: number;
  sha512CiphertextVerified: number;
  sha512PlaintextRoundTripVerified: number;
  mlDsa65Verified: number;
  ed25519Verified: number;
  hybridKemAeadVerified: number;
  nodeAggregateSha512: string;
  lastReceiptDispatchId: string;
  status: 'VERIFIED' | 'FAILED';
}

export interface CryptographicStressTestReport {
  reportVersion: '1.0';
  stressTestId: string;
  executedAtIso: string;
  executedBy: string;
  active: boolean;
  savedToLocalizedStorage: boolean;
  mode: 'simulation';
  roundsPerNode: number;
  totalNodesTested: number;
  totalOperationsExecuted: number;
  allHashesVerified: boolean;
  allSignaturesVerified: boolean;
  overallStatus: 'PASSED' | 'FAILED';
  totalDurationMs: number;
  totalBytesProcessed: number;
  masterHashChainSha512: string;
  signingKeyId: string;
  signingEpoch: number;
  signingAlgorithms: 'ML-DSA-65+Ed25519';
  enclaveMeasurementSha512: string;
  nodeResults: StressTestNodeResult[];
  publicVerificationKeys: {
    mlDsa65PublicKeyB64: string;
    ed25519PublicKeySpkiB64: string;
    mlDsa65FingerprintSha256: string;
    ed25519FingerprintSha256: string;
  };
  canonicalPayloadSha512: string;
  signatures: {
    mlDsa65SignatureB64: string;
    ed25519SignatureB64: string;
  };
}

export type CommOverrideTarget = 'communications' | 'neuralcommgov' | 'all';

export type CommOverrideAction =
  | 'flash-broadcast'
  | 'channel-reroute'
  | 'telemetry-mode'
  | 'key-rotate'
  | 'bind-all'
  | 'open-hub'
  | 'clear-override'
  | 'help';

export interface ActiveCommOverrideState {
  active: boolean;
  target: CommOverrideTarget;
  action: CommOverrideAction;
  commandText: string;
  reason: string;
  forcedChannel?: string;
  forcedAgency?: string;
  forcedPrecedence?: BroadcastPrecedence;
  forcedTelemetryMode?: TelemetryOperationalMode;
  activatedAtIso: string;
  activatedBy: string;
}

export interface CommOverrideAuditEntry {
  id: string;
  timestampIso: string;
  commandText: string;
  target: CommOverrideTarget;
  action: CommOverrideAction;
  status: 'EXECUTED' | 'AUTH_REQUIRED' | 'CLEARED' | 'INFO';
  summary: string;
  actor: string;
}

export type BurnNoticeSeverity = 'CRITICAL' | 'HIGH' | 'ADVISORY';

export type BurnNoticeStatus =
  | 'ACTIVE'
  | 'UNDER_REVIEW'
  | 'CONTAINED'
  | 'RESCINDED'
  | 'ARCHIVED';

export type BurnNoticeTargetType =
  | 'dispatch'
  | 'credential'
  | 'document'
  | 'channel'
  | 'external-source'
  | 'key-epoch'
  | 'entity-notice';

export type BurnNoticeReason =
  | 'compromised'
  | 'superseded'
  | 'revoked'
  | 'spoofed'
  | 'unverified-source'
  | 'expired';

export type BurnNoticeIssuerStatus = 'ACTIVE' | 'SUSPENDED' | 'RETIRED';

export interface BurnNoticeIssuer {
  id: string;
  name: string;
  role: string;
  unit: string;
  authorityBasis: string;
  contactRef: string;
  status: BurnNoticeIssuerStatus;
  createdAtIso: string;
}

export interface BurnNoticeTimelineEvent {
  id: string;
  timestampIso: string;
  actor: string;
  action: 'ISSUED' | 'STATUS_CHANGED' | 'ACKNOWLEDGED' | 'UPDATED';
  fromStatus?: BurnNoticeStatus;
  toStatus?: BurnNoticeStatus;
  note: string;
}

export interface BurnNoticeRecord {
  id: string;
  noticeCode: string;
  title: string;
  severity: BurnNoticeSeverity;
  status: BurnNoticeStatus;
  targetType: BurnNoticeTargetType;
  targetRef: string;
  reason: BurnNoticeReason;
  issuerId: string;
  issuerName: string;
  issuerUnit: string;
  affectedScope: string;
  summary: string;
  requiredAction: string;
  issuedAtIso: string;
  reviewDueDate: string;
  updatedAtIso: string;
  acknowledgedBy: string[];
  integrityHash: string;
  timeline: BurnNoticeTimelineEvent[];
}

export type AgencyJurisdiction = 'federal' | 'state' | 'local' | 'oversight';

export type AgencyPartnerStatus = 'ACTIVE' | 'PAUSED' | 'OFFBOARDED';

export type AgencyDeliveryStatus = 'PENDING' | 'SENT' | 'ACKNOWLEDGED' | 'ESCALATED';

export interface AgencyPartner {
  id: string;
  name: string;
  acronym: string;
  jurisdiction: AgencyJurisdiction;
  division: string;
  liaisonName: string;
  contactChannel: string;
  status: AgencyPartnerStatus;
  notes: string;
  createdAtIso: string;
}

export interface AgencyDeliveryReceipt {
  agencyId: string;
  agencyName: string;
  agencyAcronym: string;
  status: AgencyDeliveryStatus;
  sentAtIso?: string;
  acknowledgedAtIso?: string;
  updatedAtIso: string;
  liaisonNote: string;
}

export interface AgencyBurnNoticeRecord {
  id: string;
  noticeCode: string;
  title: string;
  severity: BurnNoticeSeverity;
  status: BurnNoticeStatus;
  targetType: BurnNoticeTargetType;
  targetRef: string;
  reason: BurnNoticeReason;
  issuerId: string;
  issuerName: string;
  issuerUnit: string;
  recipientAgencyIds: string[];
  receipts: AgencyDeliveryReceipt[];
  distributionChannel: string;
  summary: string;
  requiredAction: string;
  effectiveDate: string;
  reviewDueDate: string;
  issuedAtIso: string;
  updatedAtIso: string;
  integrityHash: string;
  linkedInternalNoticeCode?: string;
  tags?: string[];
  timeline: BurnNoticeTimelineEvent[];
}
