/// <reference types="node" />
import type { FullConfig } from '@playwright/test'
import { defineConfig } from '@playwright/test'
import { createRequire } from 'node:module'
// import { execSync } from 'node:child_process'
// import { chdir } from 'node:process'
// import path from 'node:path'
// import { wp, enableDebugLog } from '@chrono-meter/wp-playwright-helper/wpcli'

const require = createRequire(import.meta.url)


/**
 * Fill in environment variables before importing `@wordpress/e2e-test-utils-playwright`.
 * 
 * @link https://github.com/WordPress/gutenberg/blob/trunk/packages/e2e-test-utils-playwright/src/config.ts
 */
process.env.WP_BASE_URL = process.env.WP_BASE_URL || 'http://localhost/.e2etest/'  // Must be ends with a slash.


// In dev container environment, Playwright's HTML reporter should listen on all interfaces to be accessible from host machine.
process.env.PLAYWRIGHT_HTML_HOST = process.env.PLAYWRIGHT_HTML_HOST || (process.env.REMOTE_CONTAINERS === 'true' ? '0.0.0.0' : 'localhost')


/**
 * @see https://playwright.dev/docs/test-configuration
 */
export default defineConfig({
    globalSetup: require.resolve('./src/playwright-global-setup'),
    // Uncomment the following line to use the global setup from the package instead of the local one.
    // globalSetup: require.resolve('@chrono-meter/wp-playwright-helper/global-setup'),

    use: {
        // The subdirectory where the test instance will be installed is determined by `baseURL`.
        baseURL: process.env.WP_BASE_URL,
        // locale: 'ja-JP',  // Testing using only the "en-US" locale no longer seems sufficient.
        ignoreHTTPSErrors: true,  // SHOULD be `true` for testing in dev container environment with self-signed certificate.
        // ...and more options
    },

    metadata: {
        globalSetup: {
            // adminUser: 'admin',
            // adminPassword: 'password',
            // adminEmail: 'admin@wordpress.local',
            // siteTitle: 'WordPress e2e Testing',
            // version: 'latest',
            // locale: 'ja',

            // Setup steps before WordPress installation, such as building the plugin and preparing the test environment.
            beforeInstallWordPress: async (config: FullConfig) => {
                // const cwd = process.cwd()
                // chdir(import.meta.dirname)
                // try {
                //     execSync('pnpm run build', { stdio: 'inherit' })
                //     // Package the plugin into a zip file for installation.
                // } finally {
                //     chdir(cwd)
                // }
            },

            // Setup steps after WordPress installation, such as activating the plugin and configuring settings.
            afterInstallWordPress: async (config: FullConfig, installationParams: { abspath: string }) => {
                // await enableDebugLog(installationParams.abspath)

                // Install small theme.
                // wp('theme', 'install', 'classic', '--activate', '--path=' + installationParams.abspath)

                // Install the plugin to be tested.
                // wp('plugin', 'install', path.join(import.meta.dirname, './release/test.zip'), '--path=' + installationParams.abspath)
            },
        },
    },

    // ...other global config options
    testDir: './test/e2e',
    testMatch: ['**/test-*.ts', '**/*.@(spec|test).ts'],  // Playwright's default pattern does not match `test-*.ts`.
})
