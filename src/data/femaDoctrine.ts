export interface FemaDoctrineSection {
  id: string;
  title: string;
  authority: string;
  summary: string;
  principles: string[];
  jbEgMapping: string;
}

export interface OpenFemaDisasterRecord {
  femaDeclarationString: string;
  disasterNumber: number;
  state: string;
  declarationType: string;
  declarationDate: string;
  incidentType: string;
  declarationTitle: string;
  designatedArea: string;
  region: number;
  paProgramDeclared: boolean;
  iaProgramDeclared: boolean;
  hmProgramDeclared: boolean;
}

export const PUBLIC_FEMA_DOCTRINE_SECTIONS: FemaDoctrineSection[] = [
  {
    id: 'nims-ics-command',
    title: 'National Incident Management System (NIMS) & ICS',
    authority: 'FEMA / DHS Public Doctrine · NIMS 3rd Edition',
    summary:
      'Nationwide, standardized all-hazard incident management framework enabling federal, state, local, tribal, and nonprofit entities to interoperate under unified terminology and command.',
    principles: [
      'Modular Organization & Unified Command: Scale command structure by incident complexity while preserving jurisdictional authority.',
      'Manageable Span of Control: Maintain 1-to-3 through 1-to-7 supervisory ratios and clear chain of command.',
      'Resource Management & Typed Credentials: Track personnel qualifications, certifications, and mutual-aid readiness before deployment.',
      'Common Operating Picture: Standardize communications and Incident Action Plans (IAPs) across all cooperating entities.',
    ],
    jbEgMapping:
      'Directly reinforces JON BRAMMER ENTERPRISE GOVERNMENT certificates: Executive ICS (N96L8TK) and ICS-100 (PKK17UK).',
  },
  {
    id: 'national-preparedness-goal',
    title: 'National Preparedness Goal (5 Mission Areas & 32 Capabilities)',
    authority: 'FEMA Presidential Policy Directive 8 · National Planning Frameworks',
    summary:
      'FEMA’s public capability-based architecture spanning Prevention, Protection, Mitigation, Response, and Recovery across 32 core operational capabilities.',
    principles: [
      'Prevention & Protection: Deter threats, safeguard critical information systems, and enforce physical/cyber hygiene.',
      'Mitigation: Reduce long-term hazard risk to communities, facilities, and organizational continuity.',
      'Response & Recovery: Deliver rapid operational coordination, life-safety communications, and community stabilization.',
      'Operational Coordination & Planning: Continuously test and update safety and continuity protocols.',
    ],
    jbEgMapping:
      'Maps to Creating a Safety Program (A8PMDZK), Safety Training for Supervisors (PRJDD0K), TB Enforcement (K28UC8K), and InfoSec Awareness (RAKK7UK).',
  },
  {
    id: 'whole-community-grants',
    title: 'Whole Community & FEMA Nonprofit / Public Assistance Readiness',
    authority: 'Robert T. Stafford Act · FEMA Public Assistance & Preparedness Grants',
    summary:
      'Public FEMA rules governing how community nonprofits and governmental organizations qualify for Public Assistance (PA), BRIC mitigation, and preparedness grants.',
    principles: [
      '501(c)(3) / Governmental Eligibility: Private nonprofits typically require an active IRS 501(c)(3) determination letter (Form 1023/1023-EZ) or state/local government charter.',
      'EIN & SAM.gov / UEI Readiness: Maintain accurate EIN records (CP575E), SAM.gov registration, and annual IRS Form 990 compliance.',
      'Procurement & Cost Documentation: Follow 2 CFR Part 200 procurement rules and auditable time/resource logs during declared events.',
      'Whole Community Partnerships: Coordinate with State Emergency Management (e.g., Texas TDEM in FEMA Region 6) before disasters strike.',
    ],
    jbEgMapping:
      'Ties IRS Notice CP575E (EIN 43-3387304, Austin TX — FEMA Region 6) directly to Form 1023/1023-EZ completion as a prerequisite for FEMA nonprofit grant eligibility.',
  },
  {
    id: 'openfema-public-data',
    title: 'OpenFEMA v2 Public Data & Disaster Telemetry',
    authority: 'FEMA Open Government Initiative · fema.gov/api/open/v2',
    summary:
      'Unauthenticated, publicly accessible REST API exposing real-time disaster declarations, Public Assistance grants, Hazard Mitigation summaries, and FEMA Region 6 data.',
    principles: [
      'Live Disaster Monitoring: Query DisasterDeclarationsSummaries v2 by state (e.g., TX), FEMA region, and incident type.',
      'Program Flag Tracking: Verify whether Public Assistance (PA), Individual Assistance (IA), or Hazard Mitigation (HM) is active.',
      'Geographic Targeting: Identify designated counties (such as Travis County, FIPS 48453) for grant or response alignment.',
      'Transparent Public Provenance: Cite exact femaDeclarationString codes (e.g., DR- / EM- / FM-) and declaration dates.',
    ],
    jbEgMapping:
      'Powered by JB-EG Core’s live OpenFEMA v2 tool for Texas (Region 6) and nationwide disaster awareness.',
  },
];

export function buildFemaDoctrinePromptBlock(): string {
  return [
    '=== PUBLIC FEMA, NIMS/ICS & OPENFEMA DOCTRINE BASELINE ===',
    'Transparency Notice: You do NOT have access to private, restricted, or internal DHS/FEMA networks (such as private WebEOC, NEMIS, or internal grant portals). Apply strictly unclassified, publicly published FEMA doctrines (NIMS, ICS, National Preparedness Goal, Stafford Act Whole Community guidance) and live public OpenFEMA v2 / fema.gov data.',
    '',
    ...PUBLIC_FEMA_DOCTRINE_SECTIONS.map(
      (sec) =>
        `[${sec.title} — ${sec.authority}]\n${sec.summary}\nPrinciples:\n${sec.principles
          .map((p) => `- ${p}`)
          .join('\n')}\nJB-EG Application: ${sec.jbEgMapping}`
    ),
  ].join('\n\n');
}
