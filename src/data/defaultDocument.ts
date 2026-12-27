import { DocumentRecord } from '../types';

export const DEFAULT_DOCUMENT_ID = 'irs-cp575e-jon-brammer';

export const DEFAULT_DOCUMENT: DocumentRecord = {
  id: DEFAULT_DOCUMENT_ID,
  name: 'CP_575_E__1__2fbcd836.pdf',
  fileUrl: '/assets/aistudio/CP_575_E__1__2fbcd836.pdf',
  isDefault: true,
  pageCountLabel: '2 pages',
  uploadedAt: 'December 09, 2026',
  analysis: {
    documentTitle: 'IRS Notice CP575E — EIN Assignment & Non-Profit Filing Notice',
    issuingAuthority: 'Department of the Treasury · Internal Revenue Service (Philadelphia, PA 19255-0023)',
    noticeCode: 'CP575E',
    noticeDate: 'December 09, 2026',
    entityName: 'JON BRAMMER ENTERPRISE GOVERNMENT',
    entityType: 'Non-Profit Organization (EIN Application Classification)',
    careOf: 'JON WILLIAM BRAMMER',
    mailingAddress: '3801 SOUTH FIRST ST, AUSTIN, TX 78704',
    primaryIdentifierLabel: 'Employer Identification Number (EIN)',
    primaryIdentifierValue: '43-3387304',
    secondaryIdentifierLabel: 'IRS Name Control',
    secondaryIdentifierValue: 'JONB',
    executiveSummary:
      'The IRS assigned EIN 43-3387304 (Name Control: JONB) to JON BRAMMER ENTERPRISE GOVERNMENT on December 09, 2026. Receiving this EIN does not automatically grant federal tax-exempt status: the organization must file an applicable exemption application (Form 1023, 1023-EZ, 1024, or 1024-A) and begin annual Form 990 series filings starting with its year of legal formation to prevent 3-year automatic revocation.',
    extractedFields: [
      { label: 'Legal Entity Name', value: 'JON BRAMMER ENTERPRISE GOVERNMENT', category: 'entity' },
      { label: 'Care-Of Representative', value: 'JON WILLIAM BRAMMER', category: 'entity' },
      { label: 'Mailing Address', value: '3801 SOUTH FIRST ST, AUSTIN, TX 78704', category: 'contact' },
      { label: 'Employer ID Number (EIN)', value: '43-3387304', category: 'identifier', isMonospace: true },
      { label: 'Name Control', value: 'JONB', category: 'identifier', isMonospace: true },
      { label: 'Notice Code', value: 'CP575E', category: 'identifier', isMonospace: true },
      { label: 'Notice Date', value: 'December 09, 2026', category: 'compliance', isMonospace: true },
      { label: 'IRS Service Center', value: 'Philadelphia, PA 19255-0023', category: 'contact' },
      { label: 'IRS Charities Assistance', value: '800-829-4933 · IRS.gov/Charities', category: 'contact' },
      { label: 'IRS Forms Hotline', value: '800-829-3676 · IRS.gov/Forms', category: 'contact' },
    ],
    keyObligations: [
      'Use EIN 43-3387304 and exact legal name "JON BRAMMER ENTERPRISE GOVERNMENT" on all federal tax returns to prevent processing delays.',
      'Retain Notice CP575E permanently in official organizational records — the IRS issues this original notice only once.',
      'Submit a separate tax-exempt recognition application (Form 1023, 1023-EZ, 1024, or 1024-A) if federal tax-exempt status is sought.',
      'File an annual Form 990 series return (Form 990, 990-EZ, 990-PF, or 990-N e-Postcard) beginning with the year of legal formation, even if exemption recognition is pending.',
      'Avoid missing three consecutive annual returns starting from December 09, 2026, which triggers automatic revocation of tax-exempt status.',
      'Implement taxpayer data security safeguards per IRS Publication 4557 to protect EIN 43-3387304 from unauthorized use.',
    ],
    referencedForms: [
      {
        code: 'Form 1023',
        title: 'Application for Recognition of Exemption Under Section 501(c)(3)',
        purpose: 'Standard full application for charitable, educational, or scientific 501(c)(3) tax-exempt status.',
        urgency: 'immediate',
      },
      {
        code: 'Form 1023-EZ',
        title: 'Streamlined Application for Recognition of Exemption Under Section 501(c)(3)',
        purpose: 'Short-form electronic 501(c)(3) application for qualifying smaller nonprofits.',
        urgency: 'immediate',
      },
      {
        code: 'Form 1024 / 1024-A',
        title: 'Application for Recognition Under Section 501(a) or 501(c)(4)',
        purpose: 'Exemption applications for civic leagues, social welfare organizations, and non-501(c)(3) categories.',
        urgency: 'reference',
      },
      {
        code: 'Form 990 / 990-EZ / 990-PF / 990-N',
        title: 'Annual Information Return or Electronic Notice (e-Postcard)',
        purpose: 'Mandatory annual filing starting in the first year of legal formation (even short tax years).',
        urgency: 'annual',
      },
      {
        code: 'Publication 557',
        title: 'Tax-Exempt Status for Your Organization',
        purpose: 'Comprehensive IRS guide covering eligibility, governance, and application procedures.',
        urgency: 'reference',
      },
      {
        code: 'Publication 4557',
        title: 'Safeguarding Taxpayer Data: A Guide for Your Business',
        purpose: 'Security checklist and standards for protecting organizational EIN and sensitive taxpayer records.',
        urgency: 'reference',
      },
    ],
    riskFlags: [
      {
        title: 'EIN Assignment Does Not Confer Tax-Exempt Status',
        severity: 'critical',
        detail:
          'Although the EIN application indicated a non-profit organization, federal tax-exempt recognition requires filing Form 1023, 1023-EZ, 1024, or 1024-A (or confirming governmental exemption status).',
      },
      {
        title: '3-Year Auto-Revocation Clock Started December 09, 2026',
        severity: 'warning',
        detail:
          'Failure to file an annual Form 990 series return or Form 990-N notice for three consecutive years results in automatic loss of tax-exempt status.',
      },
      {
        title: 'One-Time Notice Issuance & Short First Tax Year',
        severity: 'info',
        detail:
          'The IRS sends CP575E only once. Even if the initial tax year is shorter than 12 months, an annual return is still required; contact the IRS if legal formation occurred in a different tax year.',
      },
    ],
    suggestedQuestions: [
      'Does JON BRAMMER ENTERPRISE GOVERNMENT need Form 1023, Form 1023-EZ, or Section 115 governmental status?',
      'When is our first Form 990-N or Form 990 due based on the December 09, 2026 EIN date?',
      'How do we correct the entity name or Austin, TX address on file with the IRS?',
      'What Texas Secretary of State and Comptroller filings align with this federal CP575E notice?',
    ],
  },
  roadmap: [
    {
      id: 'step-1',
      stepNumber: 1,
      title: 'Archive Original CP575E Notice & Verify Entity Details',
      category: 'Recordkeeping',
      priority: 'high',
      timingWindow: 'Immediate · Within 7 days of December 09, 2026',
      formOrReference: 'IRS Notice CP575E',
      actionSummary:
        'Confirm exact spelling of "JON BRAMMER ENTERPRISE GOVERNMENT", care-of "JON WILLIAM BRAMMER", EIN 43-3387304, and 3801 SOUTH FIRST ST, AUSTIN, TX 78704. Store digital and physical copies securely since CP575E is issued once.',
      verificationCriteria:
        'Verified copy archived in secure vault; correction letter mailed to IRS Philadelphia, PA 19255-0023 if any character differs.',
    },
    {
      id: 'step-2',
      stepNumber: 2,
      title: 'Determine Entity Classification & Exemption Pathway',
      category: 'Tax-Exempt Determination',
      priority: 'high',
      timingWindow: 'Days 1–30 · Before major fundraising or grants',
      formOrReference: 'IRS Pub 557 · Form 1023 / 1023-EZ / 1024',
      actionSummary:
        'Assess whether the organization qualifies as a 501(c)(3) charity (Form 1023 or 1023-EZ), 501(c)(4) social welfare entity (Form 1024-A), or a governmental unit/instrumentality under IRC Section 115.',
      verificationCriteria:
        'Written determination pathway selected and governing articles aligned with IRS organizational test language.',
    },
    {
      id: 'step-3',
      stepNumber: 3,
      title: 'Verify Alignment of Legal Formation Year & EIN Tax Year',
      category: 'Filing Calendar',
      priority: 'high',
      timingWindow: 'Within 30 days',
      formOrReference: 'IRS.gov/Charities · 800-829-4933',
      actionSummary:
        'Confirm your Texas formation effective date matches the 2026 tax year of your EIN assignment. If legally formed in a prior or subsequent tax year, contact IRS Charities at 800-829-4933 to align your 3-year clock.',
      verificationCriteria:
        'State Certificate of Formation date reconciled with IRS fiscal year-end and EIN issue date (December 09, 2026).',
    },
    {
      id: 'step-4',
      stepNumber: 4,
      title: 'Submit Federal Tax-Exempt Application (If Applicable)',
      category: 'Federal Filing',
      priority: 'high',
      timingWindow: 'Within 27 months of legal formation for retroactive 501(c)(3)',
      formOrReference: 'Form 1023 / Form 1023-EZ / Form 1024-A',
      actionSummary:
        'File the appropriate exemption application electronically via Pay.gov (Form 1023/1023-EZ) along with required bylaws, conflict-of-interest policy, and financial projections.',
      verificationCriteria:
        'Pay.gov submission receipt and IRS Determination Letter (CP575E companion record) received.',
    },
    {
      id: 'step-5',
      stepNumber: 5,
      title: 'Establish Annual Form 990 Series Filing Calendar',
      category: 'Annual Compliance',
      priority: 'medium',
      timingWindow: '15th day of 5th month after fiscal year end',
      formOrReference: 'Form 990 / 990-EZ / 990-PF / 990-N',
      actionSummary:
        'Calendar your mandatory annual return starting with your first short tax year (2026). Filing every year prevents automatic revocation after three consecutive missed years.',
      verificationCriteria:
        'Annual filing deadline logged with officer reminders 60 days prior to the 5th month deadline.',
    },
    {
      id: 'step-6',
      stepNumber: 6,
      title: 'Implement EIN & Taxpayer Data Safeguards',
      category: 'Security & Governance',
      priority: 'standard',
      timingWindow: 'Ongoing · Baseline within 30 days',
      formOrReference: 'IRS Publication 4557',
      actionSummary:
        'Adopt access controls, encrypted document storage, and restricted sharing protocols before distributing CP575E copies to banks, grantmakers, or future officers.',
      verificationCriteria:
        'Internal EIN safeguarding policy adopted and access log maintained for shared CP575E copies.',
    },
  ],
};
