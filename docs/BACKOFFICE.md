# Back-office guide

The back-office lives at `/admin` (for example http://localhost:4200/admin). It is private, not indexed, and only in English. Your content is still entered in three languages.

## First sign-in

1. Create the admin account once (see the API README): `pnpm --filter @asa/api seed:admin`.
2. Open `/admin` and sign in with that email and password.
3. **Two-factor authentication is mandatory.** The first time, you scan a QR code with an authenticator app (or type the key by hand) and enter the 6-digit code.
4. You then get **ten recovery codes**. Save them somewhere safe (a password manager). Each works once if you lose your phone. They are shown only this one time.

Later sign-ins ask for the 6-digit code, or a recovery code ("Use a recovery code").

## Managing content

| Section                                                                         | What it is                                                         |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Profile                                                                         | One entry: name, headline, bio, photo, availability, social links. |
| Experience, Skills, Projects, Education, Certificates, Testimonials, Blog posts | Lists. **New** adds one, the title opens it for editing.           |

- **Languages.** Every text has English, French and Arabic boxes. Only English is required. The list marks FR and AR as complete once every field that has English text is also translated. A missing translation falls back to English on the site.
- **Draft or published.** New entries start as drafts and stay private until you publish them (button on the list, or the checkbox in the editor).
- **Empty sections are hidden.** A home section (experience, skills, projects, testimonials) or the blog with nothing published is left out of the page, the menu, the palette and the sitemaps; publishing its first entry brings it back after the next deploy (ADR 22).
- **Project status and professional work.** A project can carry a status badge (live, in development, pre-alpha) and be marked as professional: professional projects get their own label and come after the personal ones (ADR 24). Screenshots can be a path to a file in `apps/web/public/projects/` or an uploaded image, and each can be limited to one language's page ("Shown on").
- **Order.** The order in the list is the order on the site. Drag a row, or use the arrow buttons.
- **Images.** "Upload image" accepts JPEG, PNG, WebP, GIF or AVIF up to 5 MB. They are resized (1600px wide at most), converted to WebP, and stripped of camera and location data.
- **Blog posts and project descriptions use Markdown**: a toolbar for bold, italic, headings, lists, links and code, and a live preview next to the editor. Each language has its own tab.
- **Delete** asks for confirmation and cannot be undone.
- **Audience.** Visits per day, the pages and features recruiters use (CV, `/match`, the galaxy, contact links) and where visits came from, for 7, 30, 90 or 365 days. Counted without cookies or identifiers; robots, test browsers, visitors who ask not to be tracked and your own browser (from your first sign-in on it) are left out. The same page can count your browser again (ADR 29).

## If something goes wrong

- _"Your session expired":_ sign in again. A session lasts 7 days since you last used it, and never more than 30 days since you signed in with your code.
- _Too many attempts:_ sign-in is limited to 5 tries per minute, and the account locks for 15 minutes after 5 wrong passwords **or** 5 wrong codes in a row. Wait, or clear it with the command below.
- _Lost authenticator and recovery codes, forgot the password, or locked yourself out:_ there is no self-service reset on purpose (anything that lets you reset can let someone else take the site over). Run the recovery tool from your machine against the production database (put `MONGODB_URI` in `.env`, see [DEPLOYMENT.md](DEPLOYMENT.md)):

```bash
pnpm --filter @asa/api admin unlock <email>           # clear a lockout
pnpm --filter @asa/api admin reset-2fa <email>        # lost authenticator: the next sign-in enrolls a new one
NEW_ADMIN_PASSWORD='…' pnpm --filter @asa/api admin set-password <email>   # at least 12 characters
pnpm --filter @asa/api admin revoke-sessions <email>  # sign out everywhere, for example if a device is lost
```

`reset-2fa` and `set-password` also sign every session out. The password is read from the environment, never from the command line, and never printed. If you think the password or the recovery codes leaked, change the password and run `reset-2fa` to get new codes.
