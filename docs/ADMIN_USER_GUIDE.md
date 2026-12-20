# Administrator User Guide

## Publishing a Complete Journal Issue (Step-by-Step)

1. **Sign In** to the Management Dashboard (`admin.yourdomain.com`).
2. **Create a Volume** under **Volumes → New Volume** (e.g., Volume 1, Year 2026).
3. **Create an Issue** under **Issues → New Issue** linked to that Volume. Enter the issue title, publication date, optional description, and editorial note.
4. **Open the Issue Workbench** by clicking **Manage** next to the issue.
5. **Add Papers** using either:
   - **Create New Paper** (opens the Article Editor pre-linked to the issue), or
   - Selecting an existing unassigned article and clicking **Add to Issue**.
6. **Upload Article PDFs & Metadata** for every paper: title, abstract, authors (with affiliations/ORCID), keywords, subject category, declarations (funding, COI, ethics, data availability, AI disclosure), and references. Enter a DOI **only** if officially registered.
7. **Reorder Papers** using the Up/Down arrow controls to set the table-of-contents sequence.
8. **Upload Cover Image** (optional, PNG/JPEG/WebP).
9. **Check Pre-Publication Validation** at the top of the Issue Workbench. Resolve any blocking errors (missing abstract, authors, publication date, or PDF).
10. **Click Preview Issue** to inspect the complete table of contents.
11. **Click Publish Issue** and confirm. The backend transactionally publishes the issue and all attached papers, triggers cache invalidation on the public website, refreshes the sitemap, and records the event in the Audit Log.

## Unpublishing an Issue
Open the published issue workbench and click **Unpublish**. Confirm the dialog. The issue and its articles immediately disappear from public discovery while all records and audit history remain safely preserved.

## Updating the Google Forms Submission Link
1. Go to **Journal Settings**.
2. Paste the active Google Form URL into **Google Forms Manuscript Submission URL**.
3. Click **Save Journal Settings**. All submission buttons across the public website update immediately.
