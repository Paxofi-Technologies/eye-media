# EyeReport — deploying to cPanel (reports.eyemedia.ng)

EyeReport is a separate Node.js app with its own database. Set it up once, then each release is upload + restart.

## One-time setup
1. **Subdomain:** cPanel → **Domains** → create `reports.eyemedia.ng` (document root e.g. `reports.eyemedia.ng`). Wait for **AutoSSL** to issue its certificate.
2. **Database:** cPanel → **MySQL Databases** → create a database (e.g. `eyemedia_report`) and a user with a strong password, and give the user **All privileges** on it. Do not reuse Eye TV's database or user.
3. **Mailbox for codes:** cPanel → **Email Accounts** → create `no-reply@eyemedia.ng` with a strong password. Note the SMTP server shown under **Connect Devices** (usually `mail.eyemedia.ng`, port 465).
4. **Node.js app:** cPanel → **Setup Node.js App** → **Create Application**:
   - Node.js version **22** (pick it from the list: cPanel may preselect an old version such as 10, which cannot run EyeReport), mode **Production**
   - Application root: `eyereport` (a new folder, not Eye TV's)
   - Application URL: `reports.eyemedia.ng`
   - Application startup file: `app.js`
5. **Environment variables** (same screen → **Add Variable**), then **Save**:

   | Name | Value |
   |---|---|
   | `DATABASE_URL` | `mysql://USER:PASSWORD@localhost:3306/DATABASE` (see the note below on special characters) |
   | `SITE_URL` | `https://reports.eyemedia.ng` |
   | `IP_HASH_SECRET` | 64 random characters, **different from Eye TV's** (`openssl rand -hex 32`) |
   | `SMTP_HOST` | e.g. `mail.eyemedia.ng` |
   | `SMTP_PORT` | `465` |
   | `SMTP_USER` | `no-reply@eyemedia.ng` |
   | `SMTP_PASS` | the mailbox password |
   | `MAIL_FROM` | `EyeReport <no-reply@eyemedia.ng>` |
   | `EYE_TV_URL` | `https://webtv.eyemedia.ng` (footer link) |
   | `STORAGE_DIR` | where report photos are kept, e.g. `/home/CPANELUSER/eyereport-storage` (see step 6) |
   | `TRUSTED_IP_HEADER` | `cf-connecting-ip`, **only if** the Cloudflare record for reports.eyemedia.ng is proxied (orange cloud) |

   **Special characters in the database password.** `DATABASE_URL` is an address, so characters such as `#`, `@`, `/`, `?`, `:`, `%`
   in the password break it ("Invalid URL"). Either write them as codes (`#` → `%23`, `@` → `%40`, `/` → `%2F`, `?` → `%3F`,
   `:` → `%3A`, `%` → `%25`, `&` → `%26`, `+` → `%2B`), or simplest, give the database user a new password made of letters and
   numbers only (cPanel → MySQL Databases → Change Password), at least 24 characters long.

   If cPanel says it **skipped an environment variable** when you save or run a script, one name or value was not accepted.
   Check every name is spelled exactly as above (capital letters, underscores, no spaces) and no value has a line break.

6. **Photo folder:** File Manager → your home folder → **+ Folder** → `eyereport-storage`. It must be **outside** `public_html`
   and outside the `eyereport` app folder: then photos have no public address, and uploading a new release never deletes them.
   Put its full path (shown at the top of File Manager, e.g. `/home/CPANELUSER/eyereport-storage`) in `STORAGE_DIR`.
   Include this folder in your cPanel backups. (Photos move to Cloudflare R2 once that account exists, D28.)

   Leave `SITE_INDEXING` unset until the lawyer has approved the terms (D18).

## Each release
1. **File Manager** → the `eyereport` folder → upload `eyereport-release.zip` → **Extract** (overwrite).
2. **Setup Node.js App** → EyeReport → **Restart**. Database changes are applied automatically on start.
   You can also run **eyereport:migrate** under *Run JS script*.
3. Open `https://reports.eyemedia.ng/api/health`: it should say `{"status":"ok"}`.
4. Create an account with your own phone number and email, and check that the code arrives (also look in spam).

## If something goes wrong
| What you see | Likely cause | Fix |
|---|---|---|
| “We could not send the email just now” | SMTP settings wrong, or the mailbox password changed | Check `SMTP_*` and `MAIL_FROM`, restart. The exact reason is in `stderr.log` (`[eyereport] email not sent`). |
| 503 on every page | Wrong Node.js version, or database settings wrong | `stderr.log` in the app folder says which. Node.js must be **22**. For the database, `stderr.log` shows `database setup failed` with the reason. |
| *eyereport:migrate* says `Invalid URL` or “DATABASE_URL is not a valid address” | A special character in the database password | See the note on special characters in step 5. |
| *eyereport:migrate* says “DATABASE_URL is not set” | The variable was not saved or was skipped | Add it again under Environment variables, **Save**, restart. |
| “Photo upload is not available yet” on the report form | `STORAGE_DIR` is not set | Create the folder (step 6), set `STORAGE_DIR`, restart. |
| Photos fail to upload | The folder is missing or not writable | Check the path in `STORAGE_DIR` exists; its permissions should be 700. |
| Codes go to spam | The domain has no SPF/DKIM for the mail server | cPanel → **Email Deliverability** → repair SPF and DKIM for eyemedia.ng. |
