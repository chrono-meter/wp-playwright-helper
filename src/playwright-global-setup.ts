import type { FullConfig } from '@playwright/test'
import {
    wp,
} from './wpcli.js'
import {
    createWordPressEnvironmentOnExistingInstallation,
    type InstallWordPressOptions,
} from './wpcli-utils.js'


export type GlobalSetupConfig = Pick<FullConfig, 'projects'> & {
    metadata?: {
        globalSetup?: {
            beforeInstallWordPress?: (config: GlobalSetupConfig) => Promise<void>,
            afterInstallWordPress?: (config: GlobalSetupConfig, installationOptions: ReturnType<typeof createWordPressEnvironmentOnExistingInstallation>) => Promise<void>,
            siteTitle?: InstallWordPressOptions['title'],
        } & Pick<InstallWordPressOptions, 'version' | 'locale' | 'adminUser' | 'adminPassword' | 'adminEmail' | 'force'>,
    },
}


export default async function (config: GlobalSetupConfig) {
    const metadata = config?.metadata?.globalSetup
    const url = config?.projects?.[0]?.use?.baseURL || process.env.WP_BASE_URL

    if (!url) {
        throw new Error('A baseURL is required to install the WordPress test site.')
    }

    // `createWordPressEnvironmentOnExistingInstallation()` appends `slug` to `url`, so split `baseURL` at the existing site's path.
    const siteUrl = wp('eval', '--skip-plugins', '--skip-themes', 'echo get_site_url();').stdout.trim()
    const sitePath = new URL(siteUrl).pathname.replace(/\/?$/, '/')
    const target = new URL(url)
    const slug = target.pathname.slice(sitePath.length).replace(/\/+$/, '')
    if (!target.pathname.startsWith(sitePath) || !slug) {
        throw new Error(`The baseURL ${url} must point to a subdirectory of the existing WordPress site ${siteUrl}.`)
    }

    if (metadata?.beforeInstallWordPress) {
        await metadata.beforeInstallWordPress(config)
    }

    const installationOptions = createWordPressEnvironmentOnExistingInstallation({
        url: new URL(sitePath, target).href,
        slug,
        version: metadata?.version,
        locale: metadata?.locale,
        adminUser: metadata?.adminUser,
        adminPassword: metadata?.adminPassword,
        adminEmail: metadata?.adminEmail,
        title: metadata?.siteTitle,
        force: metadata?.force ?? true,
    })

    if (metadata?.afterInstallWordPress) {
        await metadata.afterInstallWordPress(config, installationOptions)
    }
}
