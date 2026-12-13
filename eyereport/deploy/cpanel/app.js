/**
 * cPanel "Setup Node.js App" startup file (Phusion Passenger).
 *
 * Layout on the server (the application root you choose in cPanel):
 *   app.js        <- this file (set as "Application startup file")
 *   package.json  <- no dependencies; nothing to "Run NPM Install" for
 *   server/       <- Next.js standalone build incl. its own node_modules
 *
 * The Next.js build lives in server/ because CloudLinux's Node.js selector reserves the
 * application root's node_modules for its own virtualenv symlink.
 *
 * On boot we apply pending database migrations, then hand over to the Next.js server.
 * Passenger intercepts listen(), so the port does not matter on cPanel.
 */
const path = require('path')

// cPanel's Node.js selector can default to a very old version; Next.js 16 needs 22.
const major = Number(process.versions.node.split('.')[0])
if (major < 22) {
  console.error('[eyereport] Node.js ' + process.versions.node + ' is too old. In cPanel → Setup Node.js App, set Node.js version to 22, save, then restart.')
  process.exit(1)
}


// Shared hosting caps how many processes and threads an account may run (CloudLinux), and Node.js starts helper
// threads per CPU core, which on a big shared server is a lot ("pthread_create: Resource temporarily unavailable",
// D46). Cap the I/O thread pool here, before anything uses it. The JavaScript engine's own threads can only be capped
// when Node starts, so NODE_OPTIONS=--v8-pool-size=2 is set under Environment variables (eyereport:check-setup checks it).
process.env.UV_THREADPOOL_SIZE = process.env.UV_THREADPOOL_SIZE || '2'
if (!/--v8-pool-size=\d/.test(process.env.NODE_OPTIONS || '')) {
  console.error('[eyereport] NODE_OPTIONS=--v8-pool-size=2 is not set: Node.js will start one helper thread per CPU core. Add it under Environment variables (D46).')
}

process.env.NODE_ENV = 'production'
process.env.PORT = process.env.PORT || '3000'
process.env.HOSTNAME = process.env.HOSTNAME || '127.0.0.1'

const serverDir = path.join(__dirname, 'server')
const { runMigrations, describeError } = require(path.join(serverDir, 'scripts', 'migrate.cjs'))

runMigrations(process.env.DATABASE_URL, path.join(serverDir, 'drizzle'))
  .then(() => {
    console.log('[eyereport] migrations up to date')
    require(path.join(serverDir, 'server.js'))
  })
  .catch((err) => {
    console.error('[eyereport] database setup failed, refusing to start:\n  ' + describeError(err))
    process.exit(1)
  })
