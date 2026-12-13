# EyeReport — deploying to cPanel (reports.eyemedia.ng)

EyeReport is a separate Node.js app with its own database. Set it up once, then each release is upload + restart.

## One-time setup
1. **Subdomain:** cPanel → **Domains** → create `reports.eyemedia.ng` (document root e.g. `reports.eyemedia.ng`). Wait for **AutoSSL** to issue its certificate.
2. **Database:** cPanel → **MySQL Databases** → create a database (e.g. `eyemedia_report`) and a user with a strong password, and give the user **All privileges** on it. Do not reuse Eye TV's database or user.
3. **Mailbox for codes:** cPanel → **Email Accounts** → create `no-reply@eyemedia.ng` with a strong password. Note the **Outgoing Server** shown under **Connect Devices** (the hosting server's name, e.g. `das132.truehost.cloud`, port 465): it goes in `SMTP_TLS_SERVERNAME`.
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
   | `IP_HASH_SECRET` | 64 random **letters and numbers only**, **different from Eye TV's**. cPanel drops values with quotes or symbols such as `£`; `eyereport:check-setup` suggests one. |
   | `SMTP_HOST` | `localhost` (the mail server on the same cPanel account; see the email note below) |
   | `SMTP_PORT` | `465` |
   | `SMTP_TLS_SERVERNAME` | the Outgoing Server from step 3, e.g. `das132.truehost.cloud` (the name on the mail server's certificate) |
   | `SMTP_USER` | `no-reply@eyemedia.ng` |
   | `SMTP_PASS` | the mailbox password |
   | `MAIL_FROM` | `EyeReport` (the sender name; emails come from the `SMTP_USER` address. cPanel deletes anything typed in `< >`) |
   | `EYE_TV_URL` | `https://webtv.eyemedia.ng` (footer link, and where videos are sent to Eye TV, step 11) |
   | `STORAGE_DIR` | where report photos are kept, e.g. `/home/CPANELUSER/eyereport-storage` (see step 6) |
   | `NODE_OPTIONS` | `--v8-pool-size=2` (keeps Node.js within the hosting account's thread limit, D46) |
   | `TRUSTED_IP_HEADER` | `cf-connecting-ip`, **only if** the Cloudflare record for reports.eyemedia.ng is proxied (orange cloud) |

   **Special characters in the database password.** `DATABASE_URL` is an address, so characters such as `#`, `@`, `/`, `?`, `:`, `%`
   in the password break it ("Invalid URL"). Either write them as codes (`#` → `%23`, `@` → `%40`, `/` → `%2F`, `?` → `%3F`,
   `:` → `%3A`, `%` → `%25`, `&` → `%26`, `+` → `%2B`), or simplest, give the database user a new password made of letters and
   numbers only (cPanel → MySQL Databases → Change Password), at least 24 characters long.

   **Email.** Sending through `localhost` works even when the host blocks outgoing mail connections, or when
   `mail.eyemedia.ng` goes through Cloudflare (Cloudflare does not pass email). `SMTP_TLS_SERVERNAME` keeps the
   connection checked against the real certificate. After saving, run **eyereport:check-setup** under *Run JS script*
   (it marks each setting OK or WRONG without showing values, and finds a variable cPanel skipped), then **eyereport:mail-test**:
   it sends a test email to the no-reply mailbox (or to `MAIL_TEST_TO` if you set it) and says exactly what is
   wrong if it fails.

   **Emails accepted but never arriving at Gmail.** The mail test only proves the server took the email. Set
   `MAIL_TEST_TO` to a Gmail address, run the test again, then look the address up in cPanel → **Track Delivery**: it
   shows Gmail's reason. Gmail refuses mail from a server with no matching **reverse DNS** (cPanel → Email Deliverability
   shows "Reverse DNS" as a problem). Only the host can fix that: ask Truehost support to set the reverse DNS (PTR) of the
   server's sending IP to its hostname (e.g. `das132.truehost.cloud`).

   **Using an email service instead (recommended for sign-up codes).** A shared server's reputation is outside our
   control. An email delivery service such as Brevo (free up to 300 emails a day) or Resend (3,000 a month) delivers
   reliably. In the service: add the domain `eyemedia.ng` and add the DNS records it lists in **Cloudflare** (the DKIM
   record, and its `include:` added to the existing SPF record, so there is only one `v=spf1` record). Then change:

   | Name | Brevo | Resend |
   |---|---|---|
   | `SMTP_HOST` | `smtp-relay.brevo.com` | `smtp.resend.com` |
   | `SMTP_PORT` | `587` | `465` |
   | `SMTP_USER` | the SMTP login Brevo shows (ends in `@smtp-brevo.com`) | `resend` |
   | `SMTP_PASS` | the SMTP key Brevo creates | an API key |
   | `MAIL_FROM_ADDRESS` | `no-reply@eyemedia.ng` | `no-reply@eyemedia.ng` |

   Delete `SMTP_TLS_SERVERNAME` (it is only for `localhost`), Save, restart, and run **eyereport:mail-test** with
   `MAIL_TEST_TO` set to a Gmail address.

   **If the host blocks every outgoing mail port** (the mail test says `ECONNREFUSED` on 587 and 2525, as on Truehost
   shared hosting), send through **Brevo's web API** instead: it uses normal HTTPS, which hosts do not block.
   1. Brevo → **SMTP & API** → **API Keys** → **Generate a new API key**. It starts with `xkeysib-` (the SMTP key,
      `xsmtpsib-`, does not work here).
   2. In cPanel add `BREVO_API_KEY` = that key and `MAIL_METHOD` = `api`. Keep `MAIL_FROM` = `EyeReport` and
      `MAIL_FROM_ADDRESS` = `no-reply@eyemedia.ng`.
   3. Save, restart, run **eyereport:check-setup** (its `MAIL_METHOD` line says which way email goes), then
      **eyereport:mail-test**.
   4. If the test says Brevo does not recognise the IP address, it prints the server's address: add it in Brevo →
      **Security → Authorised IPs** (or turn that blocking off), and run the test again.

   **Switching between the two.** Keep both sets of settings saved and change only `MAIL_METHOD`: `api` for Brevo's
   web API, `smtp` for the `SMTP_…` settings (for example after moving to a host that allows outgoing mail, or to go
   back to a cPanel mailbox). Save and restart after changing it. Without `MAIL_METHOD`, EyeReport uses the web API
   whenever `BREVO_API_KEY` is set.

   If cPanel says it **skipped an environment variable** when you save or run a script, one name or value was not accepted.
   Check every name is spelled exactly as above (capital letters, underscores, no spaces) and no value has a line break.

6. **Photo folder:** File Manager → your home folder → **+ Folder** → `eyereport-storage`. It must be **outside** `public_html`
   and outside the `eyereport` app folder: then photos have no public address, and uploading a new release never deletes them.
   Put its full path (shown at the top of File Manager, e.g. `/home/CPANELUSER/eyereport-storage`) in `STORAGE_DIR`.
   Include this folder in your cPanel backups. Once Cloudflare R2 is set up (step 9), new photos go there instead (D44).

   Leave `SITE_INDEXING` unset until the lawyer has approved the terms (D18).

7. **First administrator** (once): add `ADMIN_EMAIL` (your work email) and `ADMIN_NAME` under Environment variables,
   **Save**, then *Run JS script* → **eyereport:create-admin**. It prints a **one-time password**. Open
   `https://reports.eyemedia.ng/admin/login`, sign in with it and choose your own password (at least 12 characters).
   Then **delete** `ADMIN_EMAIL` and `ADMIN_NAME` and Save. Add editors and moderators from **Staff** in the staff area;
   each gets a one-time password to pass on in person or by phone. If every administrator is ever locked out, run
   the same script again: it gives that account a new one-time password.

8. **Video (optional; until this is done the report form simply offers no video).** Video goes straight from the
   citizen's phone to Mux, never through cPanel (D42).
   1. In the Mux dashboard, create a **new environment** called *EyeReport* (keep it apart from Eye TV's).
   2. In that environment: **Settings → Access Tokens → Generate new token**, with **Mux Video: Read and Write**
      ticked. Copy the *Token ID* into `MUX_TOKEN_ID` and the *Token Secret* into `MUX_TOKEN_SECRET`.
   3. **Settings → Signing Keys → Generate new key** (for Video). Copy the *Signing Key ID* into `MUX_SIGNING_KEY_ID`
      and the *Base64-encoded Private Key* (one long line) into `MUX_SIGNING_KEY_PRIVATE`. Mux shows the private key
      only once.
   4. Optional but recommended: **Settings → Webhooks → Create new webhook** for this environment, URL
      `https://reports.eyemedia.ng/api/webhooks/mux`. Copy its *Signing Secret* into `MUX_WEBHOOK_SECRET`. Without it
      videos still work; they just take a little longer to appear after processing.
   5. Optional: `MUX_VIDEO_QUALITY` = `basic` (default, cheapest), `plus` or `premium`.
   6. **Save**, **Restart**, then *Run JS script* → **eyereport:check-setup**: the `MUX_` lines should say *Set*.
      Never add `MUX_API_BASE`: it is for tests only.

9. **Photos in Cloudflare R2 (D44).** Photos then live in a private R2 bucket instead of on this server. They still
   only reach people through EyeReport, after the same permission check, so nothing changes for citizens or staff.
   The Cloudflare screens' wording may differ slightly from this.
   1. Cloudflare dashboard → **R2 Object Storage** → **Create bucket**. Name: `eyereport-media`, location *Automatic*.
      Leave **public access off** (no public r2.dev address, no custom domain): photos must not have a public link.
   2. On the R2 overview page, copy the **Account ID** into `R2_ACCOUNT_ID`, and put `eyereport-media` in `R2_BUCKET`.
   3. R2 → **Manage API tokens** → **Create API token**: permission **Object Read & Write**, applied to **only the
      `eyereport-media` bucket**, no expiry. Copy the **Access Key ID** into `R2_ACCESS_KEY_ID` and the **Secret Access
      Key** into `R2_SECRET_ACCESS_KEY`. Cloudflare shows the secret only once. (Do not use the token value shown
      above them; EyeReport needs the Access Key ID and Secret pair.)
   4. **Keep `STORAGE_DIR` as it is.** **Save**, **Restart**, then *Run JS script* → **eyereport:check-setup**.
      The line *R2 (live test)* should say *Stored, read back and deleted a test file*. From now on new photos go
      to R2, and older photos are still shown from the folder.
   5. *Run JS script* → **eyereport:move-photos-to-r2**. It copies every older photo to R2 and says how many. It
      is safe to run again (photos already in R2 are skipped), and it deletes nothing.
   6. Check a few older reports with photos on the site. Keep the folder and `STORAGE_DIR` for a couple of weeks as
      a backup. After that you may delete `STORAGE_DIR` (and later the folder); photos then come only from R2.
   Never add `R2_ENDPOINT`: it is for tests only.

10. **Bot check: Cloudflare Turnstile (D45).** Protects *Create account*, citizen *Sign in* and the staff sign-in.
    Most people never see it; now and then someone is asked to tick a box.
    1. Cloudflare dashboard → **Turnstile** → **Add widget**. Name: `EyeReport`. Hostname: `reports.eyemedia.ng`
       (add `eyemedia.ng` too only if a form ever moves there). Widget mode: **Managed**. Pre-clearance: **No**.
       **Create**.
    2. Copy the **Site Key** into `TURNSTILE_SITE_KEY` and the **Secret Key** into `TURNSTILE_SECRET_KEY`.
    3. **Save**, **Restart**, then *Run JS script* → **eyereport:check-setup**. *Turnstile (live test)* should say
       *Cloudflare accepts the secret key*.
    4. Open `https://reports.eyemedia.ng/login` in a private window and sign in as usual: it should just work.
    If Cloudflare is ever unreachable, the forms keep working (the rate limits still apply) and the app log says so.
    Never add `TURNSTILE_VERIFY_URL` or `TURNSTILE_SCRIPT_URL`: they are for tests only.

11. **Send report videos to Eye TV (D47).** Once set up, the video of every report published on EyeReport goes to the
    Eye TV editors' queue, with the report's title, description, public place (area, council, state) and category.
    Never the reporter's name, phone, email, street address or phone position. Eye TV's editors decide whether to use it.
    1. Make a new secret: 64 letters and numbers. Use a password manager, or in cPanel *Terminal*:
       `openssl rand -hex 32`. Use **one secret for staging and another for production**.
    2. On **EyeReport** (Setup Node.js App → Environment variables): add `EYE_REPORT_WEBHOOK_SECRET` = that secret.
       Check `EYE_TV_URL` is the Eye TV site, e.g. `https://webtv.eyemedia.ng`. **Save**, **Restart**.
    3. On **Eye TV** (its own Node.js app): add `EYE_REPORT_WEBHOOK_SECRET` = **the same secret**, and
       `EYE_REPORT_CALLBACK_URL` set to this address, then **Save**, **Restart**:

       ```
       https://reports.eyemedia.ng/api/integrations/eye-tv
       ```
    4. On EyeReport, *Run JS script* → **eyereport:check-setup**. *Eye TV (live test)* should say
       *Eye TV at https://webtv.eyemedia.ng accepted the signature*. The test creates nothing on Eye TV.
    5. Publish a report that has a video. On its staff page the **Eye TV** box shows the progress: *Mux is making an
       MP4 copy*, then *With the Eye TV editors*. When Eye TV publishes it, the box says *Live on Eye TV*, and the
       public page and the reporter's page get a *Watch on Eye TV* link.
    Reports published before this step have a **Send to Eye TV** button in the same box; a hand-off that failed has
    **Send again**. Mux only makes an MP4 copy of videos that are sent to Eye TV, so storage costs stay small.
    Never add `EYETV_JOB_INTERVAL_MS`: it is for tests only.

## Each release
1. **File Manager** → the `eyereport` folder → upload `eyereport-release.zip` → **Extract** (overwrite).
2. **Setup Node.js App** → EyeReport → **Restart**. Database changes are applied automatically on start.
   You can also run **eyereport:migrate** under *Run JS script*.
3. Open `https://reports.eyemedia.ng/api/health`: it should say `{"status":"ok"}`.
4. Create an account with your own phone number and email, and check that the code arrives (also look in spam).

### Council ratings (switched off until the legal review is signed off)
Ratings and rankings arrive switched **off**: nobody sees them. An administrator controls them under
**Staff → Settings**:
- **Off**: nothing is shown and nobody can rate. Keep this until the legal review (ClickUp 2.13) is signed off.
- **Preview for staff**: anyone signed in to the staff area sees the rating section on council pages, the
  *Rankings* page and the *Rate* form, to check the wording. Citizens see nothing.
- **Public**: everyone sees scores and rankings, and signed-in citizens can rate.

*Ratings needed before a score is shown* (default 10) stops a council getting a score from one or two people.
Comments people add to a rating wait under **Staff → Rating comments** until a moderator approves them. Every
change of setting is in the activity log.

### Council figures (chairman, population, allocations)
Editors and administrators keep these under **Staff → Council figures**. They show on council pages straight away
(they are public facts, not behind a switch), each with its source and date.
- **One figure:** choose the state, then the local government, then *Add a figure*.
- **Many at once** (e.g. a month's FAAC allocations): *Download a template with every local government*, fill in
  the rows you have (delete the rest), save as CSV, then *Import a CSV file*. If any line is wrong nothing is
  imported, and the wrong lines are listed.
- **A mistake:** add the right figure, then *Withdraw* the wrong one with a reason. It stays in the history.
- Use official sources only: state electoral commission results (chairmen), National Population Commission figures
  (population), the monthly FAAC reports (allocations). Do not copy other websites' tables.

### Government projects (also switched off until the legal review is signed off)
Project tracking has its own switch under **Staff → Settings → Government projects**, with the same three
choices (Off, Preview for staff, Public). Whatever it is set to, new projects and every new piece of evidence wait
under **Staff → Projects** until an editor or administrator publishes or approves them; moderators can turn them
down. On a project's staff page, editors can also merge a duplicate into the original (all photos and evidence move
across) or take a project down with a reason.

## If something goes wrong
| What you see | Likely cause | Fix |
|---|---|---|
| “We could not send the email just now” | SMTP settings wrong, or the mailbox password changed | Run **eyereport:mail-test** under *Run JS script*: it names the problem and the fix. The same reason is in `stderr.log` (`[eyereport] email not sent`). |
| Mail test says the certificate does not match | `SMTP_HOST` is `localhost` but `SMTP_TLS_SERVERNAME` is missing or wrong | The test names the certificate, e.g. `das132.truehost.cloud`: set `SMTP_TLS_SERVERNAME` to that name, Save, run it again. |
| Mail test says the login was refused | Wrong mailbox password, or `SMTP_USER` is not the full address | Reset the password in **Email Accounts** and update `SMTP_PASS`. |
| 503 / “Service Unavailable” on every page, and `stderr.log` or a script says `pthread_create: Resource temporarily unavailable` | The hosting account ran out of threads (D46) | Check `NODE_OPTIONS=--v8-pool-size=2` is set (and on Eye TV's app if it shares the account). **Stop App**, wait 2 minutes, **Start App**. If it persists, ask Truehost to stop all node processes on the account. |
| 503 on every page | Wrong Node.js version, or database settings wrong | `stderr.log` in the app folder says which. Node.js must be **22**. For the database, `stderr.log` shows `database setup failed` with the reason. |
| *eyereport:migrate* says `Invalid URL` or “DATABASE_URL is not a valid address” | A special character in the database password | See the note on special characters in step 5. |
| *eyereport:migrate* says “DATABASE_URL is not set” | The variable was not saved or was skipped | Add it again under Environment variables, **Save**, restart. |
| “Photo upload is not available yet” on the report form | Neither R2 nor `STORAGE_DIR` is set up | Set up R2 (step 9), or create the folder (step 6) and set `STORAGE_DIR`; restart. |
| “The security check did not pass” or “Please wait for the security check” on sign-in | Turnstile could not run (an ad-blocker, or the hostname is not on the widget) | Try another browser; in Cloudflare → Turnstile → EyeReport, check the hostname is `reports.eyemedia.ng`. Run eyereport:check-setup. |
| The Eye TV box on a report says *Not sent* | The reason is shown under *Why* | *Eye TV did not accept the signature*: the secret differs between the two sites (step 11), fix it and press **Send again**. *Eye TV refused it*: tell the Eye TV team the reason shown. *The video could not be used*: nothing to send. |
| The Eye TV box stays on *With the Eye TV editors* | Eye TV's editors have not decided yet, or Eye TV cannot reach EyeReport | Check `EYE_REPORT_CALLBACK_URL` on Eye TV is `https://reports.eyemedia.ng/api/integrations/eye-tv` and the secret is the same on both. Eye TV keeps retrying for 6 hours. |
| “The photo could not be saved just now” | R2 refused or did not answer | Run eyereport:check-setup: the *R2 (live test)* line says what is wrong (key, bucket or account ID). |
| An older photo is missing after moving to R2 | `STORAGE_DIR` was removed before eyereport:move-photos-to-r2 copied it | Put `STORAGE_DIR` back, restart, run eyereport:move-photos-to-r2 again. |
| Photos fail to upload | The folder is missing or not writable | Check the path in `STORAGE_DIR` exists; its permissions should be 700. |
| cPanel says it **skipped an environment variable** | A value has quotes or symbols cPanel cannot pass on | Run **eyereport:check-setup**: the skipped one shows as Missing. Re-enter it with letters and numbers only. |
| *eyereport:create-admin* says “Set ADMIN_EMAIL” | The variable is missing or not saved | Add `ADMIN_EMAIL` and `ADMIN_NAME`, **Save**, run it again. |
| Staff sign-in says the email and password do not match | Wrong password, or the account was deactivated | Ask an administrator for a new one-time password (Staff → New one-time password). |
| Codes go to spam | The domain has no SPF/DKIM for the mail server | cPanel → **Email Deliverability** → repair SPF and DKIM for eyemedia.ng. |
| An older report shows the local government as “Not set” | It was sent before reports chose their local government, and its area did not name one exactly | Open it in the staff area and choose the local government under **Local government → Set it**. |
| Mail test works but codes never reach Gmail | The server has no reverse DNS, so Gmail refuses its mail | Check cPanel → **Track Delivery** for the reason. Ask Truehost to set reverse DNS, or use an email service (step 5). |
| Mail test says `ECONNREFUSED` on 587 and 2525 | The host blocks outgoing mail ports | Use Brevo's web API: `BREVO_API_KEY` and `MAIL_METHOD=api` (step 5). |
| check-setup says `MAIL_METHOD` is wrong | A value other than `api` or `smtp` | Set it to `api` or `smtp`, Save, restart. |
| Mail test says Brevo does not recognise the IP address | Brevo's Authorised IPs protection | Add the address the test prints in Brevo → Security → Authorised IPs. |
| Mail test says to set `MAIL_FROM_ADDRESS` | An email service's login is not an email address | Set `MAIL_FROM_ADDRESS=no-reply@eyemedia.ng` (step 5). |
