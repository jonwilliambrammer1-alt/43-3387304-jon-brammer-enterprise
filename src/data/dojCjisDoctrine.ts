export interface DojCjisSection {
  id: string;
  title: string;
  authority: string;
  summary: string;
  principles: string[];
  jbEgMapping: string;
}

export interface DojPublicRelease {
  title: string;
  date: string;
  url: string;
  components: string[];
  excerpt: string;
}

export const PUBLIC_DOJ_CJIS_SECTIONS: DojCjisSection[] = [
  {
    id: 'cjis-security-policy',
    title: 'FBI CJIS Security Policy & NIST SP 800-53 Controls',
    authority: 'U.S. Department of Justice · FBI CJIS Security Policy (Public v5.9.5 / v6.x)',
    summary:
      'Unclassified federal technical and administrative safeguards protecting Criminal Justice Information (CJI) across its lifecycle, structured around NIST SP 800-53 control families.',
    principles: [
      'Boundary Rule & AI Isolation: Never send CJI into unauthorized public commercial AI endpoints; keep prompt logs and embeddings inside approved boundaries.',
      'Identity & Access Management: Enforce unique non-shared identities, least privilege, and multi-factor authentication (MFA).',
      'FIPS-Validated Cryptography: Protect sensitive data at rest and in transit with FIPS-validated 256-bit encryption.',
      'Audit & Personnel Screening: Maintain tamper-evident SIEM audit logs and verify background screening before granting system access.',
    ],
    jbEgMapping:
      'Directly reinforces Information Security Awareness (Corrections) (RAKK7UK) and IRS Publication 4557 data protection for EIN 43-3387304.',
  },
  {
    id: 'cjis-csa-governance',
    title: 'State CSA / CSO Governance & Security Addendum',
    authority: 'FBI CJIS Shared Management · Texas DPS (CSA) Governance',
    summary:
      'Clarifies that the FBI does not certify commercial software or AI products; compliance is governed through state CJIS Systems Agencies (CSAs) and signed vendor Security Addenda.',
    principles: [
      'No "CJIS-Certified AI" Myth: Software and AI tools are evaluated for policy alignment rather than carrying a federal product certification stamp.',
      'State CSA / CSO Oversight: In Texas, the Texas Department of Public Safety (TX DPS) serves as the CJIS Systems Agency overseeing compliance.',
      'Formal Security Addendum: Contractors and partner entities sign the CJIS Security Addendum committing to technical and audit standards.',
      'Human-in-the-Loop Accountability: Automated synthesis assists authorized personnel without replacing human legal or supervisory judgment.',
    ],
    jbEgMapping:
      'Guides JON BRAMMER ENTERPRISE GOVERNMENT (Austin, TX) when positioning corrections/law-enforcement training or technology partnerships with Texas agencies.',
  },
  {
    id: 'federal-law-corrections',
    title: 'Federal Employment, Civil Rights & Corrections Law Baseline',
    authority: 'DOJ Civil Rights · EEOC · Federal Criminal & Constitutional Foundations',
    summary:
      'Statutory compliance standards governing lawful interviewing, non-discrimination, corrections training, due process, and criminal procedure foundations.',
    principles: [
      'Title VII, ADA, ADEA & FCRA Compliance: Eliminate unlawful pre-employment inquiries and enforce equitable hiring/interviewing standards.',
      'Corrections Training Integrity: Deliver standardized, evidence-based staff and leadership instruction grounded in constitutional due process.',
      'Legal Research & Procedural Rigor: Complete foundational criminal law and procedure coursework before advising or operating in justice-adjacent contexts.',
      'Parliamentary & Governance Transparency: Document official organizational resolutions using structured rules of order.',
    ],
    jbEgMapping:
      'Maps to Interviewing Skills: Federal Laws (LDN368K), Train-the-Trainer (Corrections) (MDP68HK), Robert’s Rules (EWT9VNK), and flags the 3 incomplete Edovo criminal justice modules for completion.',
  },
  {
    id: 'doj-open-data',
    title: 'Public DOJ Open Data & Justice.gov Telemetry',
    authority: 'U.S. Department of Justice · justice.gov/api/v1/press_releases.json',
    summary:
      'Publicly accessible DOJ Open Data endpoint providing official press releases, cyber enforcement updates, grant announcements, and U.S. Attorney office actions without restricted access.',
    principles: [
      'Live Enforcement & Grant Awareness: Track public DOJ Cyber, Civil Rights, and OJP grant announcements in real time.',
      'Component Filtering: Inspect releases from DOJ components and U.S. Attorney districts (including Texas districts).',
      'Verified Public Attribution: Cite exact justice.gov release URLs and publication dates for audit traceability.',
      'Strict Unclassified Boundary: Operates solely on public justice.gov APIs—never restricted NCIC, NLETS, or internal law enforcement systems.',
    ],
    jbEgMapping:
      'Powered by JB-EG Core’s live public DOJ Open Data lookup tool (`query_doj_public_releases`).',
  },
];

export function buildDojCjisPromptBlock(): string {
  return [
    '=== PUBLIC U.S. DEPARTMENT OF JUSTICE (DOJ) & FBI CJIS SECURITY BASELINE ===',
    'Transparency Notice: There is NO federal agency named the "United States Department of Law Enforcement," and you do NOT have access to restricted federal or state law-enforcement computer systems (such as NCIC, NLETS, CJIS networks, or internal agency databases). Apply strictly unclassified, publicly published DOJ / FBI CJIS technical security baselines, federal employment/corrections law standards, and live public justice.gov Open Data.',
    '',
    ...PUBLIC_DOJ_CJIS_SECTIONS.map(
      (sec) =>
        `[${sec.title} — ${sec.authority}]\n${sec.summary}\nPrinciples:\n${sec.principles
          .map((p) => `- ${p}`)
          .join('\n')}\nJB-EG Application: ${sec.jbEgMapping}`
    ),
  ].join('\n\n');
}
