# CareFlow Dashboard 2 design QA

## Source and target

- Reference: `/Users/jeehooyang/Desktop/실전프로젝트 관련/기획서 멘토링용/index.html`
- Published target: [careflow-dashboard2](https://careflow-dashboard2.abraham0925.chatgpt.site)
- Reference capture: local `index.html` served at `http://127.0.0.1:4174/index.html`.
- Published capture: the target URL after the public deployment succeeded.

## Checks

| Check | Result | Evidence |
| --- | --- | --- |
| Brand palette and rounded surface language | Pass | `#F3F3F5` page, white panels, green `#1E6B4F` accent, muted text, rounded cards and controls are used in `app/globals.css`. |
| Header, search/tools, horizontal navigation | Pass | The dashboard path keeps the `html-header`, search/tools row, tab navigation, sidebar, page context, KPI grid, panel grid, cards, tables, and responsive layout from the supplied design. |
| Authentication entry state | Pass | Published desktop capture shows the CareFlow-branded Supabase login gate before dashboard access. This is an intentional functional addition. |
| Login/signup controls | Pass | Published DOM contains login, signup tab, email/password fields, display-name field on signup, and Google OAuth action. |
| Responsive CSS | Pass | The source includes mobile breakpoints for the header, navigation, sidebar, KPI grid, cards, forms, tables, auth card, and typography. |
| Original site isolation | Pass | The new source and Sites project use a separate Supabase URL and separate Sites project ID; the original project was not edited. |

## Deferred runtime checks

- A real login/signup mutation was not submitted because it would create external auth state and requires a user-approved test account.
- Google OAuth callback behavior depends on the provider being enabled and the Supabase redirect settings.

final result: passed
