import { CORPUS_STATS } from './mergedCorpus';

export interface DoctrineSection {
  id: string;
  title: string;
  authority: string;
  summary: string;
  principles: string[];
  jbEgMapping: string;
}

export const PUBLIC_IC_TRADECRAFT_SECTIONS: DoctrineSection[] = [
  {
    id: 'ic-cycle-osint',
    title: 'Intelligence Cycle & Open-Source Synthesis',
    authority: 'CIA.gov & Public U.S. Intelligence Community Doctrine',
    summary:
      'Publicly documented intelligence workflow transforming raw multi-source inputs into decision-ready assessments through five disciplined phases.',
    principles: [
      'Planning & Direction: Define clear executive intelligence questions before collecting or synthesizing records.',
      'Collection & Exploitation: Separate primary verified source documents from unverified secondary claims.',
      'Analysis & Production: Cross-corroborate independent records, surface contradictions, and state gaps explicitly.',
      'Dissemination & Feedback: Deliver structured, decision-ready outputs tied to concrete operational actions.',
    ],
    jbEgMapping:
      `Maps directly to our ${CORPUS_STATS.totalPages}-page combined Master PDF (${CORPUS_STATS.totalFiles} files) workflow—separating verified primary IRS/Edovo/CypherWorx records from live web lookups.`,
  },
  {
    id: 'icd-203-tradecraft',
    title: 'Analytic Tradecraft Standards (Public ICD 203)',
    authority: 'Office of the Director of National Intelligence (ODNI)',
    summary:
      'Unclassified analytic rigor standards requiring objectivity, explicit uncertainty/confidence ratings, and distinction between facts and assumptions.',
    principles: [
      'Clearly distinguish underlying source facts from analytic judgments and projections.',
      'Express explicit analytic confidence (High, Moderate, Low) based on source corroboration and completeness.',
      'Identify key assumptions, unresolved information gaps, and alternative hypotheses.',
      'Remain independent of wishful thinking or biased framing when evaluating organizational readiness.',
    ],
    jbEgMapping:
      'Enforces strict High/Moderate/Low confidence ratings and explicit gap identification on every JB-EG Core Decision Verdict.',
  },
  {
    id: 'odni-ai-ethics',
    title: 'AI Ethics & Human Accountability Framework',
    authority: 'ODNI Principles of Artificial Intelligence Ethics for the IC',
    summary:
      'Publicly released Intelligence Community governance rules for deploying AI systems responsibly in analytical and operational environments.',
    principles: [
      'Lawful & Privacy-Preserving: Respect statutory boundaries, taxpayer confidentiality, and data minimization.',
      'Human Judgment & Accountability: AI augments analytical synthesis while humans retain final decision authority.',
      'Transparency & Traceability: Cite exact source pages, dates, and grounding URLs behind every AI output.',
      'Testing & Bias Mitigation: Continuously audit outputs against primary records to eliminate hallucinations.',
    ],
    jbEgMapping:
      'Aligns our Python/Intro to AI (Edovo) and InfoSec (RAKK7UK) training with verifiable citations across every directive and artifact.',
  },
  {
    id: 'federal-security-baseline',
    title: 'Unclassified Federal & IC Cybersecurity Controls',
    authority: 'NIST SP 800-53 · NIST SP 800-207 (Zero Trust) · IRS Pub 4557',
    summary:
      'Publicly mandated federal security architecture principles applicable to sensitive organizational, taxpayer, and public-sector records.',
    principles: [
      'Least Privilege & Need-to-Know: Restrict access to EIN notices, banking records, and personnel credentials by role.',
      'Zero Trust Verification: Never trust implicitly; authenticate users, devices, and requests continuously.',
      'OPSEC & Data Safeguarding: Encrypt stored taxpayer records, log external sharing, and sanitize public disclosures.',
      'Incident Command Readiness: Maintain clear escalation chains and continuity plans for security or operational incidents.',
    ],
    jbEgMapping:
      'Bridges IRS Publication 4557 (protecting EIN 43-3387304) with Information Security Awareness (RAKK7UK), ICS-100 (PKK17UK), and Executive ICS (N96L8TK).',
  },
];

export function buildIcTradecraftPromptBlock(): string {
  return [
    '=== UNCLASSIFIED PUBLIC IC ANALYTIC TRADECRAFT, AI ETHICS & FEDERAL SECURITY BASELINE ===',
    'Notice: The following principles reflect strictly unclassified, publicly published U.S. Intelligence Community (CIA.gov, ODNI ICD 203, ODNI AI Ethics Framework) and NIST federal security standards—NOT classified or internal systems.',
    '',
    ...PUBLIC_IC_TRADECRAFT_SECTIONS.map(
      (sec) =>
        `[${sec.title} — ${sec.authority}]\n${sec.summary}\nPrinciples:\n${sec.principles
          .map((p) => `- ${p}`)
          .join('\n')}\nJB-EG Application: ${sec.jbEgMapping}`
    ),
  ].join('\n\n');
}
