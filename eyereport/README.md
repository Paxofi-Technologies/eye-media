# EyeReport

Citizen reporting platform of Eye Media Group, at **reports.eyemedia.ng**. A separate app from Eye TV (decision D30)
with its own database, built in this folder of the eye-media repository.

- Decisions: [docs/DECISIONS.md](docs/DECISIONS.md) (D24 onwards)
- Deploying: [docs/DEPLOYMENT-CPANEL.md](docs/DEPLOYMENT-CPANEL.md)

## Develop
```bash
cd eyereport
cp .env.example .env        # set DATABASE_URL to an empty database, and MAIL_OUTBOX_DIR=.mail to read codes locally
npm install
npm run db:migrate
npm run dev                 # http://localhost:3100
ADMIN_EMAIL=you@eyemedia.ng npm run create-admin   # prints a one-time password for http://localhost:3100/admin/login
```

## Check
```bash
npm run lint && npm run typecheck && npm test
npm run build && npm run test:e2e   # needs a migrated database; set CHROMIUM_PATH if Playwright's browser is elsewhere
```

## Release
```bash
npm run build:cpanel        # eyereport/eyereport-release.zip, uploaded as described in the deployment guide
```
