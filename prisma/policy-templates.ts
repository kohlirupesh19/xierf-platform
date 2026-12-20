export interface PolicyTemplate {
  slug: string;
  title: string;
  category: 'ABOUT' | 'ETHICS' | 'AUTHOR' | 'POLICY' | 'GENERAL';
  summary: string;
  displayOrder: number;
  contentHtml: string;
}

/**
 * Editable scholarly policy templates for IJFMA.
 * These avoid unverified claims (no COPE membership claim, no fake ISSN/DOI,
 * no fabricated institutional details) and are editable from the Admin Dashboard.
 */
export const POLICY_PAGE_TEMPLATES: PolicyTemplate[] = [
  {
    slug: 'about-the-journal',
    title: 'About the Journal',
    category: 'ABOUT',
    summary:
      'Mission, vision, publication model, readership, and core scholarly objectives of IJFMA.',
    displayOrder: 1,
    contentHtml: `
<h2>Overview</h2>
<p>The <strong>International Journal of Frontier Models and Agents (IJFMA)</strong> is an international, peer-reviewed, open-access scholarly journal dedicated to publishing original scientific research on frontier artificial intelligence models, autonomous intelligent agents, advanced machine learning, generative systems, and next-generation computational technologies.</p>
<h2>Vision</h2>
<p>To serve as a rigorous, transparent, and globally accessible venue for foundational discoveries and trustworthy engineering advances shaping intelligent computational systems.</p>
<h2>Mission</h2>
<p>IJFMA advances reproducible, methodologically sound, and ethically responsible research through fair double-anonymous peer review, open scholarly dissemination, and clear article-level publication metadata.</p>
<h2>Core Objectives</h2>
<ul>
  <li>Publish novel theoretical, algorithmic, and empirical contributions across frontier AI models and autonomous agent systems.</li>
  <li>Promote methodological transparency, reproducibility, and responsible disclosure of data, code, and limitations.</li>
  <li>Bridge foundational AI research with high-impact interdisciplinary scientific and industrial applications.</li>
  <li>Maintain rigorous editorial ethics, research integrity, and impartial peer review practices.</li>
</ul>
<h2>Publication Model</h2>
<ul>
  <li><strong>Access Model:</strong> Open Access (online publication).</li>
  <li><strong>Frequency:</strong> Quarterly (four issues annually).</li>
  <li><strong>Language:</strong> English.</li>
  <li><strong>Peer Review:</strong> Double-anonymous peer review.</li>
  <li><strong>Intended Readership:</strong> Researchers, faculty, doctoral candidates, systems engineers, policy scholars, and practitioners working in AI, agentic systems, and computational sciences.</li>
</ul>
`,
  },
  {
    slug: 'publication-ethics',
    title: 'Publication Ethics',
    category: 'ETHICS',
    summary:
      'Ethical standards governing authors, reviewers, and editors of IJFMA.',
    displayOrder: 10,
    contentHtml: `
<h2>Commitment to Publication Ethics</h2>
<p>The International Journal of Frontier Models and Agents (IJFMA) is committed to maintaining high standards of scholarly integrity, transparency, and editorial fairness. Our policies are informed by widely recognized international scholarly publishing ethics guidance.</p>
<h2>Responsibilities of Authors</h2>
<ul>
  <li>Submit strictly original work that has not been published previously and is not under simultaneous consideration elsewhere.</li>
  <li>Present accurate experimental methods, observations, and analytical findings without fabrication, falsification, or selective misrepresentation.</li>
  <li>Properly cite and acknowledge all prior scholarship, datasets, software, and intellectual contributions.</li>
  <li>Disclose funding sources, competing interests, ethics approvals, and the use of generative AI tools where applicable.</li>
</ul>
<h2>Responsibilities of Editors</h2>
<ul>
  <li>Evaluate manuscripts purely on scholarly merit, originality, rigor, and alignment with journal scope.</li>
  <li>Preserve confidentiality of submitted manuscripts and identities in double-anonymous review.</li>
  <li>Recuse themselves from handling manuscripts where a real or perceived conflict of interest exists.</li>
  <li>Respond promptly and fairly to integrity concerns, complaints, corrections, and retraction requests.</li>
</ul>
<h2>Responsibilities of Reviewers</h2>
<ul>
  <li>Provide objective, constructive, and evidence-based assessments within agreed timelines.</li>
  <li>Maintain strict confidentiality and refrain from using unpublished manuscript material for personal or institutional advantage.</li>
  <li>Declare conflicts of interest and decline assignments where impartiality cannot be assured.</li>
  <li>Identify relevant uncited literature and notify editors of suspected ethical or methodological concerns.</li>
</ul>
`,
  },
  {
    slug: 'peer-review-policy',
    title: 'Peer Review Policy',
    category: 'ETHICS',
    summary:
      'Double-anonymous peer review workflow, editorial screening, and decision criteria.',
    displayOrder: 11,
    contentHtml: `
<h2>Double-Anonymous Peer Review</h2>
<p>IJFMA operates a <strong>double-anonymous peer review</strong> process in which both author identities and reviewer identities are concealed throughout the evaluation cycle.</p>
<h2>Review Stages</h2>
<ol>
  <li><strong>Initial Editorial Screening:</strong> Manuscripts are checked for scope alignment, originality, completeness, anonymization, and ethical compliance. Out-of-scope or incomplete submissions may be desk-rejected.</li>
  <li><strong>Peer Reviewer Assignment:</strong> Qualified independent reviewers with relevant domain expertise evaluate the anonymized manuscript.</li>
  <li><strong>Evaluation Criteria:</strong> Originality, theoretical or methodological rigor, empirical validation, reproducibility, clarity of exposition, ethical soundness, and significance to the field.</li>
  <li><strong>Editorial Decision:</strong> Based on reviewer reports and editorial judgment, decisions include Accept, Minor Revision, Major Revision, or Reject.</li>
  <li><strong>Revision and Verification:</strong> Revised submissions must include a point-by-point anonymized response addressing reviewer feedback.</li>
  <li><strong>Final Production Check:</strong> Accepted manuscripts undergo metadata verification, licensing confirmation, and publication formatting prior to online release.</li>
</ol>
<p>Editorial decisions are independent and documented. Manuscripts authored by editors are handled exclusively by uninvolved editors with no conflict of interest.</p>
`,
  },
  {
    slug: 'plagiarism-policy',
    title: 'Plagiarism and Similarity Policy',
    category: 'ETHICS',
    summary:
      'Standards for originality, proper attribution, text recycling, and similarity screening.',
    displayOrder: 12,
    contentHtml: `
<h2>Originality Requirement</h2>
<p>All submissions to IJFMA must represent original scholarly work. Plagiarism in any form—including verbatim copying, unattributed paraphrasing, idea appropriation, figure/table duplication, or redundant publication—is strictly prohibited.</p>
<h2>Screening and Assessment</h2>
<p>Manuscripts undergo editorial originality checks prior to peer review. Automated similarity indicators are evaluated qualitatively by editors to distinguish legitimate quoted definitions, standard methodological phrasing, and reference lists from improper copying.</p>
<h2>Consequences</h2>
<p>Confirmed plagiarism may result in immediate desk rejection, notification to authors and relevant institutional officers where appropriate, or retraction and formal publication notice if discovered after publication.</p>
`,
  },
  {
    slug: 'research-integrity',
    title: 'Research Integrity',
    category: 'ETHICS',
    summary:
      'Standards for empirical rigor, honest reporting, verification, and responsible science.',
    displayOrder: 13,
    contentHtml: `
<h2>Standards of Scientific Conduct</h2>
<p>IJFMA expects all published research to uphold honesty, accountability, transparency, and methodological rigor across every stage of the research lifecycle—from problem formulation and data collection to statistical analysis, visualization, and reporting.</p>
<h2>Image and Data Integrity</h2>
<p>Figures, charts, model outputs, and tabular results must accurately reflect underlying data. Selective omission of contradictory results, deceptive cropping, or unacknowledged image manipulation is prohibited.</p>
`,
  },
  {
    slug: 'research-misconduct',
    title: 'Research Misconduct Policy',
    category: 'ETHICS',
    summary:
      'Definitions and editorial handling procedures for suspected fabrication, falsification, or unethical conduct.',
    displayOrder: 14,
    contentHtml: `
<h2>Scope of Misconduct</h2>
<p>Research misconduct includes data fabrication, data falsification, plagiarism, citation manipulation, peer review manipulation, undisclosed duplicate submission, and unethical treatment of human or animal subjects.</p>
<h2>Investigation Procedure</h2>
<p>Credible allegations of misconduct are reviewed confidentially by the editorial leadership following documented procedures. Authors are given an opportunity to respond with verifiable evidence. Where substantiated, IJFMA may reject submissions, issue corrections or expressions of concern, retract published articles, or notify relevant institutional authorities.</p>
`,
  },
  {
    slug: 'authorship-and-contributions',
    title: 'Authorship and Contributions',
    category: 'ETHICS',
    summary:
      'Criteria for authorship, contributor roles, corresponding author duties, and authorship changes.',
    displayOrder: 15,
    contentHtml: `
<h2>Authorship Criteria</h2>
<p>Authorship should be limited to individuals who have made substantial intellectual contributions to conception or design, data acquisition or analysis, methodology, implementation, or drafting and critical revision of the manuscript, and who approve the final submitted version and agree to be accountable for its accuracy.</p>
<h2>Author Contribution Statements</h2>
<p>Manuscripts must include a clear contributor statement detailing each author's specific role (for example, conceptualization, methodology, software, validation, writing, or supervision).</p>
<h2>Authorship Changes</h2>
<p>Requests to add, remove, or reorder authors after submission require written justification and signed consent from all authors prior to editorial approval.</p>
`,
  },
  {
    slug: 'conflict-of-interest',
    title: 'Conflict of Interest',
    category: 'ETHICS',
    summary:
      'Disclosure obligations for financial, institutional, personal, and advisory relationships.',
    displayOrder: 16,
    contentHtml: `
<h2>Disclosure Mandate</h2>
<p>All authors, reviewers, and editors must disclose any financial, commercial, institutional, or personal relationship that could reasonably be perceived as influencing the research, evaluation, or editorial decision.</p>
<h2>Authors' Declarations</h2>
<p>Every manuscript must include a Conflict of Interest statement—even when authors declare that no competing interests exist. Grant numbers and sponsor roles in study design, analysis, and publication must be explicitly stated.</p>
`,
  },
  {
    slug: 'retraction-and-corrections',
    title: 'Retraction and Corrections',
    category: 'ETHICS',
    summary:
      'Post-publication stewardship including errata, corrigenda, expressions of concern, and retractions.',
    displayOrder: 17,
    contentHtml: `
<h2>Maintaining the Scholarly Record</h2>
<p>IJFMA preserves the integrity of the published record. When significant errors or ethical issues are identified after publication, appropriate notices are linked directly to the affected article.</p>
<ul>
  <li><strong>Correction (Erratum / Corrigendum):</strong> Issued for honest errors that affect accuracy without invalidating core findings.</li>
  <li><strong>Expression of Concern:</strong> Issued while serious, unresolved concerns regarding integrity or validity remain under investigation.</li>
  <li><strong>Retraction:</strong> Issued when findings are unreliable due to major error or misconduct, duplicate publication, or serious ethical breach. Retracted articles remain clearly marked in the archive to preserve transparency.</li>
</ul>
`,
  },
  {
    slug: 'complaints-and-appeals',
    title: 'Complaints and Appeals',
    category: 'ETHICS',
    summary:
      'Transparent procedures for appealing editorial decisions or raising process complaints.',
    displayOrder: 18,
    contentHtml: `
<h2>Editorial Decision Appeals</h2>
<p>Authors who believe an editorial decision was based on a substantive factual misunderstanding or procedural error may submit a formal appeal via the official editorial contact address, providing a clear, evidence-based rebuttal.</p>
<h2>Ethical and Process Complaints</h2>
<p>Complaints concerning peer review conduct, editorial impartiality, or publication ethics are logged confidentially and reviewed by an uninvolved senior editor. Complainants receive a timely acknowledgement and outcome summary.</p>
`,
  },
  {
    slug: 'ai-use-and-disclosure-policy',
    title: 'AI Use and Disclosure Policy',
    category: 'ETHICS',
    summary:
      'Policy governing generative AI tools in research workflows, manuscript preparation, and peer review.',
    displayOrder: 19,
    contentHtml: `
<h2>Authorship and Accountability</h2>
<p>Generative AI systems and large language models cannot be listed as authors because they cannot assume scholarly accountability, verify factual correctness, or consent to licensing terms.</p>
<h2>Permitted Assistance and Required Disclosure</h2>
<p>Authors who use generative AI tools for language editing, code assistance, synthetic data generation, or experimental workflows must disclose the tool name, version, and specific purpose in the manuscript's <em>AI Disclosure Statement</em>. Authors remain solely responsible for verifying accuracy, citations, figures, and originality.</p>
<h2>Peer Review Confidentiality</h2>
<p>Reviewers and editors must not upload confidential submitted manuscripts or reviewer reports to external public AI services that may retain or train on submitted content.</p>
`,
  },
  {
    slug: 'data-availability-and-reproducibility',
    title: 'Data Availability and Reproducibility',
    category: 'ETHICS',
    summary:
      'Requirements for documenting datasets, source code, experimental environments, and access restrictions.',
    displayOrder: 20,
    contentHtml: `
<h2>Data Availability Statement</h2>
<p>All empirical manuscripts must include a Data Availability Statement specifying whether underlying datasets, code, model checkpoints, and evaluation scripts are openly archived, available upon reasonable request, or restricted for privacy, legal, or safety reasons.</p>
<h2>Reproducibility Expectations</h2>
<p>Authors are encouraged to report hyperparameters, random seeds, hardware/software environments, dataset splits, and statistical significance measures sufficient for independent verification.</p>
`,
  },
  {
    slug: 'human-and-animal-research-ethics',
    title: 'Human and Animal Research Ethics',
    category: 'ETHICS',
    summary:
      'Ethics committee oversight and welfare compliance for studies involving human participants or animals.',
    displayOrder: 21,
    contentHtml: `
<h2>Ethics Approval</h2>
<p>Research involving human participants, personal data, clinical records, or animal subjects must comply with applicable national and institutional regulations and receive prior approval from a recognized ethics review board or institutional committee.</p>
<h2>Reporting Requirements</h2>
<p>Manuscripts must state the approving committee name, protocol or reference identifier, and compliance statement. When approval was formally waived, the basis for the exemption must be documented.</p>
`,
  },
  {
    slug: 'informed-consent',
    title: 'Informed Consent',
    category: 'ETHICS',
    summary:
      'Consent and privacy protection requirements for identifiable human data or participant studies.',
    displayOrder: 22,
    contentHtml: `
<h2>Participant Consent</h2>
<p>For studies involving human participants, authors must confirm that informed consent was obtained prior to data collection. Identifiable personal information, photographs, or case details may only be published with explicit written consent for open-access dissemination.</p>
`,
  },
  {
    slug: 'author-guidelines',
    title: 'Author Guidelines',
    category: 'AUTHOR',
    summary:
      'Comprehensive preparation, formatting, declarations, and ethical requirements for IJFMA submissions.',
    displayOrder: 30,
    contentHtml: `
<h2>Manuscript Eligibility and Originality</h2>
<p>Submissions must be original, written in clear academic English, aligned with the journal's scope, and not under simultaneous consideration at another venue.</p>
<h2>Required Manuscript Structure</h2>
<ol>
  <li><strong>Title Page (separate file for double-anonymous review):</strong> Title, author names, affiliations, countries, ORCID identifiers (where available), corresponding author contact, funding, and conflict-of-interest statements.</li>
  <li><strong>Anonymized Main Manuscript:</strong> Title, structured or concise abstract (150–300 words), 4–6 keywords, Introduction, Related Work, Methodology, Experiments/Results, Discussion, Limitations, Conclusion, and References.</li>
</ol>
<h2>Formatting Elements</h2>
<ul>
  <li><strong>Figures and Tables:</strong> High-resolution, numbered consecutively with descriptive captions, referenced in the main text, and readable in grayscale where practical.</li>
  <li><strong>Mathematical Equations:</strong> Properly typeset, numbered consecutively, with all variables clearly defined upon first use.</li>
  <li><strong>References and Citations:</strong> Consistent scholarly citation style (IEEE or APA recommended) with verified bibliographic metadata and DOI links only where genuinely registered.</li>
</ul>
<h2>Mandatory Declarations</h2>
<ul>
  <li>Author contributions statement.</li>
  <li>Funding statement.</li>
  <li>Conflict-of-interest declaration.</li>
  <li>Ethics approval and informed consent (where applicable).</li>
  <li>Data and code availability statement.</li>
  <li>Generative AI tool disclosure statement.</li>
</ul>
`,
  },
  {
    slug: 'manuscript-preparation',
    title: 'Manuscript Preparation',
    category: 'AUTHOR',
    summary:
      'Checklist and file requirements for preparing anonymized manuscripts and supplementary artifacts.',
    displayOrder: 31,
    contentHtml: `
<h2>File Preparation Standards</h2>
<ul>
  <li>Submit the anonymized manuscript in PDF or editable document format as specified in the submission instructions.</li>
  <li>Remove author names, institutional identifiers, grant numbers, and personal acknowledgements from the anonymized file and document metadata.</li>
  <li>Include clear section headings, page numbers, line numbers (recommended for review), and legible tables/figures.</li>
  <li>Ensure supplementary material (appendices, datasets, code links) does not inadvertently expose author identity during review.</li>
</ul>
<h2>Templates</h2>
<p>Official downloadable manuscript templates will be published here once uploaded by the editorial office.</p>
`,
  },
  {
    slug: 'copyright-and-licensing',
    title: 'Copyright and Licensing',
    category: 'POLICY',
    summary:
      'Open-access licensing terms, author rights, attribution rules, and reuse conditions.',
    displayOrder: 40,
    contentHtml: `
<h2>Open Access Licensing</h2>
<p>Articles published in IJFMA are distributed under open-access licensing terms clearly specified on each article record and in the journal settings. Unless otherwise noted on an individual article, the default license framework is Creative Commons Attribution 4.0 International (CC BY 4.0).</p>
<h2>Attribution and Reuse</h2>
<p>Readers may read, download, copy, distribute, print, search, or link to full-text published articles in compliance with the article's stated license, provided full scholarly credit is given to the authors and original publication venue.</p>
`,
  },
  {
    slug: 'open-access-policy',
    title: 'Open Access Policy',
    category: 'POLICY',
    summary:
      'Commitment to barrier-free global access to peer-reviewed scholarly research.',
    displayOrder: 41,
    contentHtml: `
<h2>Open Access Statement</h2>
<p>IJFMA provides immediate, free online access to all published articles without subscription barriers or reader registration requirements, supporting equitable global dissemination of scientific knowledge.</p>
`,
  },
  {
    slug: 'privacy-policy',
    title: 'Privacy Policy',
    category: 'POLICY',
    summary:
      'How IJFMA handles minimal public browsing data, editorial contacts, and administrative accounts.',
    displayOrder: 42,
    contentHtml: `
<h2>Public Website Privacy</h2>
<p>The IJFMA public journal website requires no user registration, login, or account creation. Visitors may freely browse issues, articles, policies, and editorial information without providing personal credentials.</p>
<h2>Manuscript Submissions</h2>
<p>Manuscript submissions are directed to an external Google Forms link configured by the journal. Submissions made through Google Forms are subject to the applicable form notice and Google's privacy terms, and are not stored directly in this public website database.</p>
<h2>Contact and Editorial Data</h2>
<p>Email addresses and institutional information displayed on the site are published solely for scholarly communication with the authorization of the respective individuals or offices.</p>
`,
  },
  {
    slug: 'disclaimer',
    title: 'Disclaimer',
    category: 'POLICY',
    summary:
      'Editorial disclaimer regarding author opinions, accuracy, and external links.',
    displayOrder: 43,
    contentHtml: `
<h2>Views and Responsibility</h2>
<p>The statements, analyses, and opinions expressed in articles published by IJFMA are solely those of the respective authors and do not necessarily represent the views of the editors, editorial board, or publisher.</p>
<h2>External Links</h2>
<p>This website may contain links to external resources (including submission forms, institutional profiles, ORCID records, and DOI resolvers). IJFMA does not control or assume responsibility for the content or availability of external sites.</p>
`,
  },
  {
    slug: 'publication-workflow',
    title: 'Publication Workflow',
    category: 'AUTHOR',
    summary:
      'Step-by-step lifecycle from manuscript submission to online publication.',
    displayOrder: 32,
    contentHtml: `
<h2>End-to-End Editorial Lifecycle</h2>
<ol>
  <li><strong>Preparation & Submission:</strong> Authors prepare an anonymized manuscript and submit via the official Google Forms submission link.</li>
  <li><strong>Editorial Intake & Screening:</strong> Scope check, formatting verification, anonymization review, and originality screening.</li>
  <li><strong>Double-Anonymous Peer Review:</strong> Evaluation by independent domain experts.</li>
  <li><strong>Revision & Decision:</strong> Authors address reviewer feedback; editors render the final decision.</li>
  <li><strong>Acceptance & Production:</strong> Metadata verification, proof confirmation, license assignment, and PDF finalization.</li>
  <li><strong>Online Publication & Archiving:</strong> Publication in an official volume/issue with permanent article URL, citation exports, and public archive listing.</li>
</ol>
`,
  },
  {
    slug: 'faq',
    title: 'Frequently Asked Questions',
    category: 'AUTHOR',
    summary:
      'Common questions about scope, submission, peer review, accounts, and publication charges.',
    displayOrder: 33,
    contentHtml: `
<h2>Do I need an account to read articles or submit a manuscript?</h2>
<p>No. The public journal website requires no login or registration to read or download published articles. Manuscript submissions are handled through the configured Google Forms submission link.</p>
<h2>What peer-review model does IJFMA use?</h2>
<p>IJFMA follows a double-anonymous peer-review model in which author and reviewer identities remain concealed during review.</p>
<h2>How often is the journal published?</h2>
<p>IJFMA follows a quarterly publication schedule (four issues annually), published online in English.</p>
<h2>Where can I find Article Processing Charge (APC) details?</h2>
<p>Current APC information is published on the dedicated Article Processing Charges page. When charges have not been finalized, an official announcement notice is displayed.</p>
<h2>How do I cite an article published in IJFMA?</h2>
<p>Every published article page provides ready-to-copy citation formats including APA, IEEE, Vancouver, and BibTeX.</p>
`,
  },
];
