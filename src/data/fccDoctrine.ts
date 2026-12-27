export interface FccDoctrineSection {
  id: string;
  title: string;
  authority: string;
  summary: string;
  principles: string[];
  jbEgMapping: string;
}

export type FccTechniqueCategory =
  | 'plain-language'
  | 'accessibility'
  | 'public-safety'
  | 'multi-channel'
  | 'regulatory'
  | 'trust-security';

export interface FccCommunicationTechnique {
  id: string;
  name: string;
  category: FccTechniqueCategory;
  categoryLabel: string;
  authority: string;
  principle: string;
  executionRule: string;
  jbEgCode: string;
  applyPrompt: string;
}

export interface FccPublicRelease {
  documentNumber: string;
  title: string;
  type: string;
  publicationDate: string;
  url: string;
  pdfUrl: string | null;
  abstract: string;
}

export interface FccBandComplianceMeta {
  bandId: string;
  rulePart: string;
  serviceClass: string;
  authorizationRequirement: string;
  operationalTechnique: string;
}

export const FCC_TECHNIQUE_CATEGORIES: Array<{
  id: FccTechniqueCategory | 'all';
  label: string;
}> = [
  { id: 'all', label: 'All' },
  { id: 'plain-language', label: 'Plain Language' },
  { id: 'accessibility', label: 'Accessibility' },
  { id: 'public-safety', label: 'Public Safety' },
  { id: 'multi-channel', label: 'Multi-Channel' },
  { id: 'regulatory', label: 'Regulatory' },
  { id: 'trust-security', label: 'Trust & Hygiene' },
];

export const PUBLIC_FCC_DOCTRINE_SECTIONS: FccDoctrineSection[] = [
  {
    id: 'fcc-strategic-goals',
    title: 'FCC Strategic Communications Goals & Public Interest Mandate',
    authority: 'Communications Act of 1934 (47 U.S.C.) · FCC Strategic Plan',
    summary:
      'Public federal framework guiding how communications infrastructure, messaging, and digital services advance broadband access, universal service, public safety, consumer protection, and spectrum stewardship.',
    principles: [
      'Digital Inclusion & Connectivity: Ensure critical institutional messaging remains reachable across broadband, voice, and low-bandwidth channels.',
      'Public Interest & Transparency: Frame official communications around verifiable facts, statutory authority, and clear public benefit.',
      'Consumer Protection & Source Trust: Prevent deceptive messaging, caller/sender spoofing, and misleading claims using verifiable sender identity and audit trails.',
      'Resilient & Innovative Spectrum Use: Promote disciplined, non-interfering communications workflows aligned with modern emergency and digital ecosystems.',
    ],
    jbEgMapping:
      'Directly aligns JON BRAMMER ENTERPRISE GOVERNMENT credentials: Business Communication (JDHDD0K), Organizational Communication (55DLE9K), Media & Social Media Best Practices (9FR4VNK), and CP575E entity identity (EIN 43-3387304).',
  },
  {
    id: 'fcc-plain-language-access',
    title: 'Plain-Language, Accessible & Multilingual Messaging Strategy',
    authority: 'Plain Writing Act of 2010 · 47 CFR Part 79 · Section 504 / 508',
    summary:
      'FCC communication standards ensuring official notices, advisories, and public briefings are concise, scannable, accessible to people with disabilities, and available in multilingual formats.',
    principles: [
      'Lead With the Action (Inverted Pyramid): State what happened, who is affected, and the required action in the first two sentences before technical background.',
      'Active Voice & Scannable Structure: Use short sentences, everyday terms, numbered steps, and unambiguous dates/deadlines without unexplained jargon.',
      'Accessible Media & Captioning Equivalents: Pair audio briefings with readable transcripts, captions, descriptive headings, and keyboard-navigable layouts.',
      'Multilingual Parity: Deliver consistent meaning across diverse communities while preserving statutory identifiers (EIN, form codes, certificate IDs) verbatim.',
    ],
    jbEgMapping:
      'Reinforces Safety Communication & Training Techniques (22882XK), Beyond Email (K72KDKK), Virtual Teams Communication (KD5KVDK), and DocuLedger’s 6-language UN Official Languages switcher.',
  },
  {
    id: 'fcc-pshsb-alerting',
    title: 'Public Safety Alerting & Spectrum Governance (PSHSB / EAS / WEA)',
    authority: 'FCC Public Safety & Homeland Security Bureau · 47 CFR Parts 11, 15, 90 & 97',
    summary:
      'Unclassified FCC operational doctrine for emergency alerting, interagency interoperability, and lawful radio-frequency spectrum discipline during incidents and routine government operations.',
    principles: [
      '5-Element Alert Composition (WEA / EAS Standard): Include Source Authority, Hazard/Event, Location, Recommended Action, and Expiration/Update Time in plain text.',
      'Tiered Message Precedence: Reserve Emergency/Immediate alerts for life-safety or urgent compliance deadlines; route standard updates as Priority or Routine.',
      'Redundant Multi-Channel Delivery: Combine digital text, executive bulletins, audio briefings, and documented web notices so single-channel outages cannot silence critical messages.',
      'Strict Spectrum & Licensing Boundary: Follow Part 15 unlicensed limits for low-power equipment and never transmit on licensed Part 90 public-safety or Part 97 bands without formal FCC authorization.',
    ],
    jbEgMapping:
      'Bridges Executive ICS (N96L8TK), ICS-100 (PKK17UK), and Creating a Safety Program (A8PMDZK) with Neural GovComm’s broadcast precedence tiers and RF Transceiver compliance notices.',
  },
  {
    id: 'fcc-open-data-rulemaking',
    title: 'FCC Public Notice, Rulemaking & Open Data Transparency',
    authority: 'FCC Federal Register Filings · ECFS Public Dockets · opendata.fcc.gov',
    summary:
      'Public procedural architecture for tracking Notices of Proposed Rulemaking (NPRMs), Report & Orders, public comment windows, and consumer advisories without restricted bureau access.',
    principles: [
      'Verify Against Primary Federal Records: Cite exact Federal Register document numbers, publication dates, and official govinfo.gov PDF links.',
      'Separate Comment Periods & Final Rules: Clearly distinguish Proposed Rules (open for public comment) from Final Rules and binding compliance obligations.',
      'Transparent Attribution & Audit Logs: Document who authorized, drafted, and reviewed each external communication before dissemination.',
      'Strict Unclassified Boundary: Operates solely on public Federal Register / opendata.fcc.gov APIs—never restricted NORS, DIRS, or internal FCC enforcement systems.',
    ],
    jbEgMapping:
      'Powered by JB-EG Core’s live public FCC Federal Register lookup tool (`query_fcc_public_releases`) and combined Master PDF verification loop.',
  },
];

export const PUBLIC_FCC_TECHNIQUES: FccCommunicationTechnique[] = [
  {
    id: 'fcc-tech-inverted-pyramid',
    name: 'Inverted-Pyramid Plain Language',
    category: 'plain-language',
    categoryLabel: 'Plain Language',
    authority: 'Plain Writing Act · FCC Consumer Guides',
    principle: 'Place the core decision, obligation, or public action in the opening lines.',
    executionRule:
      'Open with a 2-sentence executive action summary in active voice, define every acronym on first use, and list deadlines with exact calendar dates.',
    jbEgCode: 'JDHDD0K · K72KDKK',
    applyPrompt:
      'Rewrite our key IRS CP575E obligations and upcoming compliance priorities using the FCC Inverted-Pyramid Plain Language technique: lead with required actions, active voice, exact dates, and zero unexplained jargon.',
  },
  {
    id: 'fcc-tech-wea-5-element',
    name: '5-Element Alert Composition (WEA / EAS)',
    category: 'public-safety',
    categoryLabel: 'Public Safety',
    authority: 'FCC 47 CFR Part 10 / Part 11 · PSHSB',
    principle: 'Standardize urgent bulletins with five concise, actionable elements.',
    executionRule:
      'Include (1) Verified Source, (2) Event/Issue, (3) Affected Scope/Location, (4) Clear Action Step, and (5) Expiration/Next Update Window.',
    jbEgCode: 'N96L8TK · PKK17UK',
    applyPrompt:
      'Draft a concise operational readiness bulletin using the FCC 5-Element WEA/EAS alert technique (Source, Event, Scope, Action, Next Update) mapped to JON BRAMMER ENTERPRISE GOVERNMENT (EIN 43-3387304, Austin TX).',
  },
  {
    id: 'fcc-tech-accessible-parity',
    name: 'Accessible & Transcript-First Parity',
    category: 'accessibility',
    categoryLabel: 'Accessibility',
    authority: '47 CFR Part 79 · Section 504 / 508',
    principle: 'Make every brief equally clear in text, audio transcript, and assistive layouts.',
    executionRule:
      'Pair every spoken audio brief with a structured plain-text transcript, semantic headings, high-contrast labels, and non-visual status indicators.',
    jbEgCode: '22882XK · 55DLE9K',
    applyPrompt:
      'Evaluate our current communication outputs and artifacts against FCC Accessibility & Transcript-First Parity standards (text equivalents for audio, clear heading hierarchy, and plain-language readability).',
  },
  {
    id: 'fcc-tech-multilingual-reach',
    name: 'Multilingual & Audience-Segmented Delivery',
    category: 'accessibility',
    categoryLabel: 'Accessibility',
    authority: 'FCC Multilingual Outreach · 6 UN Languages',
    principle: 'Tailor vocabulary to the recipient group while keeping core identifiers exact.',
    executionRule:
      'Adapt tone and reading level for regulators, agency executives, field teams, or the public while keeping EIN 43-3387304, JONB, and certificate codes verbatim.',
    jbEgCode: 'KD5KVDK · 9FR4VNK',
    applyPrompt:
      'Create an audience-segmented communication matrix (Federal Regulators, State Agency Partners, Corrections/Field Staff, Public Community) using FCC Multilingual Outreach and Plain-Language techniques.',
  },
  {
    id: 'fcc-tech-multichannel-redundancy',
    name: 'Redundant Multi-Channel Cascade',
    category: 'multi-channel',
    categoryLabel: 'Multi-Channel',
    authority: 'FCC Network Resiliency & PSHSB Best Practices',
    principle: 'Never rely on a single medium for critical government or safety communications.',
    executionRule:
      'Sequence delivery across (1) signed written dispatch, (2) spoken executive audio brief, (3) structured ledger/bulletin record, and (4) verified public update channel.',
    jbEgCode: '55DLE9K · K72KDKK',
    applyPrompt:
      'Design a 4-tier FCC Redundant Multi-Channel Communication Cascade uniting Business Communication (JDHDD0K), Beyond Email (K72KDKK), Virtual Teams (KD5KVDK), and ICS-205 plain-text standards (N96L8TK).',
  },
  {
    id: 'fcc-tech-notice-comment',
    name: 'Rulemaking Notice-and-Comment Rigor',
    category: 'regulatory',
    categoryLabel: 'Regulatory',
    authority: 'FCC ECFS · Administrative Procedure Act',
    principle: 'Separate proposed rules, public comment windows, and final binding mandates.',
    executionRule:
      'Cite the Federal Register document number, rule type (Proposed Rule vs. Rule vs. Notice), publication date, and direct public URL before recommending action.',
    jbEgCode: 'EWT9VNK · LDN368K',
    applyPrompt:
      'Query live public FCC Federal Register documents via `query_fcc_public_releases`, separate Proposed Rules from Final Rules/Notices, and summarize any communications, spectrum, or public-safety implications for JB-EG.',
  },
  {
    id: 'fcc-tech-source-auth-trust',
    name: 'Verified Sender Identity & Anti-Spoofing Trust',
    category: 'trust-security',
    categoryLabel: 'Trust & Hygiene',
    authority: 'FCC Robocall / STIR-SHAKEN Trust Principles',
    principle: 'Prove message origin cryptographically and strip deceptive or urgent-bait phrasing.',
    executionRule:
      'Attach verifiable entity identity (EIN 43-3387304 / JONB), active key epoch signature metadata, and clear official contact verification instructions to every outbound dispatch.',
    jbEgCode: 'RAKK7UK · JDHDD0K',
    applyPrompt:
      'Map FCC Verified Sender Identity & Anti-Spoofing Trust principles (analogous to STIR/SHAKEN authentication) to our Post-Quantum Enclave signatures, IRS Pub 4557 safeguards, and RAKK7UK InfoSec controls.',
  },
];

export const FCC_BAND_COMPLIANCE_MAP: Record<string, FccBandComplianceMeta> = {
  'VHF-TACTICAL': {
    bandId: 'VHF-TACTICAL',
    rulePart: '47 CFR Part 90 (Public Safety Pool)',
    serviceClass: 'Licensed Land Mobile / Tactical',
    authorizationRequirement: 'Requires active FCC station license or partner agency MOU; receive-only monitoring permitted.',
    operationalTechnique: 'Use NIMS plain-text 5-element alerting & concise call-sign ID.',
  },
  'SAT-EMERGENCY': {
    bandId: 'SAT-EMERGENCY',
    rulePart: '47 CFR Part 80 / Part 87 (406 MHz Beacon)',
    serviceClass: 'Emergency Position-Indicating / Distress',
    authorizationRequirement: 'Simulation only — actual transmissions strictly restricted to registered life-safety beacons.',
    operationalTechnique: 'Reserve strictly for Immediate/Emergency distress precedence.',
  },
  'ENCLAVE-24': {
    bandId: 'ENCLAVE-24',
    rulePart: '47 CFR Part 15 Subpart C (ISM 2.4 GHz)',
    serviceClass: 'Unlicensed Spread-Spectrum / Local Digital',
    authorizationRequirement: 'Permitted under Part 15 certified device power/emission limits without individual license.',
    operationalTechnique: 'Apply FHSS interference avoidance & verified sender crypto-signing.',
  },
  'NEURAL-58': {
    bandId: 'NEURAL-58',
    rulePart: '47 CFR Part 15 Subpart E (U-NII 5.8 GHz)',
    serviceClass: 'Unlicensed High-Throughput Telemetry',
    authorizationRequirement: 'Permitted on FCC-certified Part 15 equipment observing DFS/non-interference rules.',
    operationalTechnique: 'Maintain redundant fallback channel & transcript-first logging.',
  },
  'MMW-28': {
    bandId: 'MMW-28',
    rulePart: '47 CFR Part 30 (Upper Microwave Flexible Use)',
    serviceClass: 'Licensed Point-to-Point / Broadband',
    authorizationRequirement: 'Requires licensed spectrum authority or carrier lease; modeled here for architectural simulation.',
    operationalTechnique: 'Pair directional link design with verified plain-language status telemetry.',
  },
};

export function getFccBandCompliance(bandId: string): FccBandComplianceMeta {
  return (
    FCC_BAND_COMPLIANCE_MAP[bandId] ?? {
      bandId,
      rulePart: '47 CFR Part 15 (General Unlicensed Guidance)',
      serviceClass: 'Simulated Communications Link',
      authorizationRequirement: 'Verify FCC licensing rules before any real-world RF transmission.',
      operationalTechnique: 'Apply plain-language alerting and cryptographic sender authentication.',
    }
  );
}

export function filterFccTechniques(
  category: FccTechniqueCategory | 'all'
): FccCommunicationTechnique[] {
  if (category === 'all') return PUBLIC_FCC_TECHNIQUES;
  return PUBLIC_FCC_TECHNIQUES.filter((tech) => tech.category === category);
}

export function getFccTechniqueById(id: string): FccCommunicationTechnique | undefined {
  return PUBLIC_FCC_TECHNIQUES.find((tech) => tech.id === id);
}

export function buildFccCommunicationDirectiveBlock(techniqueId?: string): string {
  const selected = techniqueId ? getFccTechniqueById(techniqueId) : undefined;
  const activeTechniques = selected ? [selected] : PUBLIC_FCC_TECHNIQUES.slice(0, 4);

  return [
    '=== APPLIED FCC COMMUNICATION STRATEGY & TECHNIQUES ===',
    'Transparency Notice: Unclassified public FCC standards only (Communications Act, Plain Writing Act, PSHSB alerting doctrine, Part 15/90/97 boundaries, and public Federal Register records)—no restricted FCC NORS/DIRS or internal bureau access.',
    ...activeTechniques.map(
      (tech) => `- ${tech.name} (${tech.authority}): ${tech.executionRule}`
    ),
  ].join('\n');
}

export function buildFccDoctrinePromptBlock(): string {
  return [
    '=== PUBLIC FEDERAL COMMUNICATIONS COMMISSION (FCC) STRATEGY & COMMUNICATION TECHNIQUES ===',
    'Transparency Notice: You do NOT have access to restricted or internal FCC systems (such as NORS, DIRS, or non-public Enforcement Bureau portals). Apply strictly unclassified, publicly published FCC strategic goals, Plain Writing Act / accessibility rules, PSHSB emergency alerting techniques, Part 15/90/97 licensing boundaries, and live public Federal Register FCC documents.',
    '',
    ...PUBLIC_FCC_DOCTRINE_SECTIONS.map(
      (sec) =>
        `[${sec.title} — ${sec.authority}]\n${sec.summary}\nPrinciples:\n${sec.principles
          .map((p) => `- ${p}`)
          .join('\n')}\nJB-EG Application: ${sec.jbEgMapping}`
    ),
    '',
    'Actionable FCC Communication Techniques to Apply:',
    ...PUBLIC_FCC_TECHNIQUES.map(
      (t) =>
        `- **${t.name}** [${t.categoryLabel} | ${t.jbEgCode}]: ${t.executionRule}`
    ),
  ].join('\n\n');
}
