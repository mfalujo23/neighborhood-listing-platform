import { resolve, isAbsolute } from 'node:path'
import { verifyCliStartup } from './vercel-cli.mjs'

try {
  if (!isAbsolute(process.env.RUNNER_TEMP ?? '')) throw new Error('RUNNER_TEMP_INVALID')
  const result = await verifyCliStartup({ packageRoot: resolve(process.env.RUNNER_TEMP, 'vercel-cli/node_modules/vercel'), env: process.env })
  console.log('Release CLI startup: ' + JSON.stringify(result))
} catch (error) {
  const allowed = ['RUNNER_TEMP_INVALID', 'CLI_PACKAGE_NOT_READABLE', 'CLI_PACKAGE_MISMATCH', 'CLI_STARTUP_FAILED', 'CLI_VERSION_MISMATCH']
  console.log('Release CLI startup: ' + JSON.stringify({ passed: false, reason: allowed.includes(error.message) ? error.message : 'CLI_STARTUP_FAILED' }))
  process.exitCode = 1
}
