import { UnFrameworkId } from '../types';
import { CORPUS_STATS } from './mergedCorpus';

export interface UnFrameworkDefinition {
  id: UnFrameworkId;
  title: string;
  shortLabel: string;
  authority: string;
  summary: string;
  principles: string[];
  draftingMapping: string;
}

export const ALL_UN_FRAMEWORK_IDS: UnFrameworkId[] = [
  'unesco-gdc',
  'un-pki',
  'unodc-rol',
  'un-sdg',
];

export const UN_FRAMEWORK_DEFINITIONS: UnFrameworkDefinition[] = [
  {
    id: 'unesco-gdc',
    title: 'UNESCO AI Ethics & UN Global Digital Compact',
    shortLabel: 'UNESCO AI & GDC',
    authority: 'UNESCO (193 Member States, 2021) · UN Pact for the Future (2024)',
    summary:
      'Publicly adopted international AI governance standards centering human rights, ethical impact assessment, algorithmic transparency, and inclusive global digital access.',
    principles: [
      'Proportionality & Do No Harm: Ensure AI and digital systems respect fundamental human rights and avoid discriminatory impact.',
      'Transparency & Explainability: Ground institutional outputs in auditable source documents and human accountability.',
      'Ethical Impact Assessment (EIA): Evaluate data governance, privacy, and societal risk before deploying automated workflows.',
      'Global Digital Inclusion: Support equitable multilingual access and cross-border interoperability.',
    ],
    draftingMapping:
      'Anchors JB-EG governance charters and capability briefs in verifiable primary citations, human-in-the-loop accountability, and multilingual accessibility.',
  },
  {
    id: 'un-pki',
    title: 'UN Peacekeeping Information & Analysis Policy',
    shortLabel: 'UN DPO Information Policy',
    authority: 'UN Department of Peace Operations (DPO) · PKI Policy & SOPs',
    summary:
      'Public UN peacekeeping information and analysis doctrine governing mandate-bounded collection, source verification, human-rights compliance, and de-confliction.',
    principles: [
      'Mandate-Bounded Scope: Collect and synthesize information strictly within lawful organizational mandates and public-interest objectives.',
      'Source Corroboration & Integrity: Separate confirmed primary evidence from uncorroborated reporting.',
      'Do No Harm & Protection of Civilians: Safeguard sensitive personal data and prevent retaliatory exposure.',
      'Clear Analytical Reporting: Deliver concise, neutral, decision-ready situation briefs to executive leadership.',
    ],
    draftingMapping:
      'Aligns Executive ICS (N96L8TK), ICS-100 (PKK17UK), and Information Security Awareness (RAKK7UK) with disciplined international operational reporting.',
  },
  {
    id: 'unodc-rol',
    title: 'UNODC Anti-Corruption & Rule-of-Law Standards',
    shortLabel: 'UNODC Rule of Law',
    authority: 'UN Office on Drugs and Crime (UNODC) · UNCAC',
    summary:
      'Global rule-of-law, anti-corruption (UNCAC), due-process, and institutional integrity standards for public-interest and corrections-adjacent entities.',
    principles: [
      'Financial & Governance Integrity: Maintain transparent accounting, annual Form 990 compliance, and conflict-of-interest controls.',
      'Rule-of-Law & Due Process: Uphold statutory procedures, lawful interviewing standards, and civil-rights protections.',
      'Anti-Corruption Safeguards: Enforce auditable procurement, grant stewardship, and whistleblower protections.',
      'Accountable Leadership: Follow structured parliamentary procedure and documented board resolutions.',
    ],
    draftingMapping:
      'Connects EIN 43-3387304 tax-exempt governance, Interviewing Skills: Federal Laws (LDN368K), and Robert’s Rules of Order (EWT9VNK) to UNCAC integrity standards.',
  },
  {
    id: 'un-sdg',
    title: 'UN Sustainable Development Goals (SDG) Alignment',
    shortLabel: 'UN SDGs',
    authority: 'UN 2030 Agenda for Sustainable Development (Goals 4, 8, 9, 16, 17)',
    summary:
      'Global impact taxonomy linking institutional governance, workforce education, safe workplaces, and resilient digital infrastructure to measurable SDG targets.',
    principles: [
      'SDG 4 (Quality Education): Expand accredited lifelong workforce training and digital literacy.',
      'SDG 8 & 3 (Decent Work & Safety): Advance workplace safety programs, supervisory readiness, and wellness initiatives.',
      'SDG 9 (Resilient Infrastructure & Innovation): Foster ethical technology adoption and cybersecurity competence.',
      'SDG 16 & 17 (Strong Institutions & Partnerships): Build accountable, transparent public-interest institutions and cross-border partnerships.',
    ],
    draftingMapping:
      `Maps all ${CORPUS_STATS.totalHours} IACET clock hours, Safety Program (A8PMDZK), Wellness Programs (WXJYF3K), and Computer Science/AI credentials into international grant language.`,
  },
];

export const UN_DRAFT_TEMPLATES = [
  {
    id: 'un-ethical-ai-charter',
    title: 'Ethical AI & Global Digital Governance Charter (UNESCO + GDC)',
    description:
      'International institutional charter aligning EIN 43-3387304, InfoSec (RAKK7UK), and Python/AI training with UNESCO AI Ethics and the UN Global Digital Compact.',
    recommendedFrameworks: ['unesco-gdc', 'unodc-rol'] as UnFrameworkId[],
  },
  {
    id: 'unodc-integrity-policy',
    title: 'UNODC Integrity, Anti-Corruption & Rule-of-Law Policy',
    description:
      'Cross-border compliance policy pairing IRS Form 990 transparency, Federal Interviewing Laws (LDN368K), and Robert’s Rules (EWT9VNK) with UNCAC safeguards.',
    recommendedFrameworks: ['unodc-rol', 'unesco-gdc'] as UnFrameworkId[],
  },
  {
    id: 'un-sdg-pki-brief',
    title: 'UN SDG Impact & Peacekeeping Information Readiness Brief',
    description:
      `Global donor & NGO capability dossier translating ${CORPUS_STATS.totalHours} IACET hours, ICS Command (N96L8TK), and Safety credentials into SDG 4/8/9/16 metrics and DPO reporting rigor.`,
    recommendedFrameworks: ['un-sdg', 'un-pki'] as UnFrameworkId[],
  },
];

export function buildUnDraftingPromptBlock(selectedIds: UnFrameworkId[]): string {
  const active = UN_FRAMEWORK_DEFINITIONS.filter((f) => selectedIds.includes(f.id));
  if (active.length === 0) return '';

  return [
    '=== PUBLIC UNITED NATIONS GOVERNANCE & DRAFTING STANDARDS (DRAFTING SCOPE ONLY) ===',
    'Transparency Notice: There is no formal "United Nations Intelligence Committee." Apply strictly publicly documented, unclassified UN standards selected below to structure and elevate this drafted document.',
    '',
    ...active.map(
      (f) =>
        `[${f.title} — ${f.authority}]\n${f.summary}\nKey Standards:\n${f.principles
          .map((p) => `- ${p}`)
          .join('\n')}\nJB-EG Document Application: ${f.draftingMapping}`
    ),
  ].join('\n\n');
}
