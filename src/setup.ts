import { after } from 'node:test';  // https://nodejs.org/api/test.html
import assert from 'node:assert';
import fs from 'node:fs';
import { join, basename } from 'node:path';
import { symlink, unlink, readlink, stat } from 'node:fs/promises';
import makeFetchCookie from 'fetch-cookie';
import apiFetch from '@wordpress/api-fetch';
import type { User } from '@wordpress/core-data';

import {
    wp,
} from './wpcli.js';
import {
    createWordPressEnvironmentOnExistingInstallation,
    enableDebugLog,
} from './wpcli-utils.js';


const fetch = makeFetchCookie(global.fetch);
global.fetch = fetch;


declare global {
    namespace NodeJS {
        interface ProcessEnv {
            WP_ADMIN_USER: string;
            WP_ADMIN_PASSWORD: string;
            ABSPATH: string;
            URL: string;
            WP_CONTENT_DIR: string;
            WP_CONTENT_URL: string;
            LANGDIR: string;
            WP_PLUGIN_DIR: string;
            WP_PLUGIN_URL: string;
            REST_URL: string;
        }
    }
}


function addSuffixSlash(s: string): string {
    return s.replace(/\/?$/, '/');
}


let debugLogPath: string | undefined;
let debugLogStat: fs.Stats | undefined;
let allTestsPassed: boolean = true;


// todo: https://developer.wordpress.org/block-editor/reference-guides/packages/packages-env/#wp-env-json
export async function setup(options: Parameters<typeof createWordPressEnvironmentOnExistingInstallation>[0] & {
    enableDebugLog?: boolean;
}): Promise<boolean> {
    const {
        enableDebugLog: enableDebugLogArg = true,
        ...installOptions
    } = options;

    // Use fixed value for administrator credentials and some values, as they are required for e2e tests and it's more convenient to hardcode them here.
    installOptions.adminUser ||= process.env.WP_USERNAME || 'admin';
    installOptions.adminPassword ||= process.env.WP_PASSWORD || 'password';

    const { abspath, url } = createWordPressEnvironmentOnExistingInstallation(installOptions);

    assert.ok(abspath, 'Abspath should not be empty');
    console.debug('✅ Path:', abspath);

    assert.ok(url, 'URL should not be empty');
    console.debug('✅ URL:', url);

    // Expose via env
    process.env.WP_ADMIN_USER = installOptions.adminUser || 'admin';
    process.env.WP_ADMIN_PASSWORD = installOptions.adminPassword || 'password';
    process.env.ABSPATH = addSuffixSlash(abspath);
    process.env.URL = addSuffixSlash(url);

    // for (const [symbol, value] of Object.entries(wpConstants(['WP_CONTENT_DIR', 'WP_CONTENT_URL', 'LANGDIR', 'WP_PLUGIN_DIR', 'WP_PLUGIN_URL'], abspath))) {
    //     process.env[symbol] = addSuffixSlash(value as string);
    // }

    const [
        WP_CONTENT_DIR,
        WP_CONTENT_URL,
        LANGDIR,
        WP_PLUGIN_DIR,
        WP_PLUGIN_URL,
        restUrl,
    ] = JSON.parse(wp(
        'eval',
        "echo json_encode([WP_CONTENT_DIR, WP_CONTENT_URL, LANGDIR, WP_PLUGIN_DIR, WP_PLUGIN_URL, get_rest_url()], JSON_THROW_ON_ERROR);",
        '--path=' + abspath,
        '--skip-plugins',
        '--skip-themes',
    ).stdout);
    process.env.WP_CONTENT_DIR = addSuffixSlash(WP_CONTENT_DIR);
    process.env.WP_CONTENT_URL = addSuffixSlash(WP_CONTENT_URL);
    process.env.LANGDIR = addSuffixSlash(LANGDIR);
    process.env.WP_PLUGIN_DIR = addSuffixSlash(WP_PLUGIN_DIR);
    process.env.WP_PLUGIN_URL = addSuffixSlash(WP_PLUGIN_URL);
    process.env.REST_URL = restUrl;

    if (enableDebugLogArg) {
        await enableDebugLog(abspath);
        const logPath = wp('eval', '--path=' + abspath, '--skip-plugins', '--skip-themes', 'echo ini_get( "log_errors" ) ? ini_get("error_log") : "";').stdout.trim();
        if (logPath) {
            debugLogPath = logPath;
            debugLogStat = fs.statSync(debugLogPath, { throwIfNoEntry: false });
        }
    }

    return true;
}


process.on('uncaughtException', () => {
    allTestsPassed = false;
});


after(() => {
    // console.debug('After all tests', { allTestsPassed, debugLogPath, debugLogStat, debugLogLastStat: debugLogPath && fs.statSync(debugLogPath, { throwIfNoEntry: false }) });
    if (debugLogPath) {
        const debugLogLastStat = fs.statSync(debugLogPath, { throwIfNoEntry: false });
        if (
            // debugLogLastStat
            // NOTE: Unable to get updated file stat.
            (!debugLogStat && debugLogLastStat)
            ||
            (debugLogStat?.mtimeMs != debugLogLastStat?.mtimeMs)
            ||
            (debugLogStat?.size != debugLogLastStat?.size)
        ) {
            // error log is updated, check for help
            console.debug('\u001b[33mℹ Error log updated:\u001b[0m', debugLogPath);
        }
    }
});


export async function setupApiFetch({
    xdebugSession,
}: {
    xdebugSession?: string,
} = {}) {
    if (typeof xdebugSession === 'string' && xdebugSession.length > 0) {
        const addXdebugSession = (s: string | undefined) => s
            ? (s + (s.includes('?') ? '&' : '?') + 'XDEBUG_SESSION=' + xdebugSession)
            : s;

        apiFetch.use((options, next) => {
            const { path, url } = options;

            return next({
                ...options,
                path: addXdebugSession(path),
                url: addXdebugSession(url),
            });
        });
    }

    await Promise.all([
        /**
         * @link https://github.com/WordPress/gutenberg/blob/635118f4fbed5907d7882530724c49fa7f77840c/packages/e2e-test-utils-playwright/src/request-utils/rest.ts#L17-L32
         */
        (async function () {
            const restUrl = process.env.REST_URL;
            // const restUrl = wp('eval', '--path=' + process.env.ABSPATH, '--skip-plugins', '--skip-themes', 'echo get_rest_url();').stdout.trim();
            assert.ok(restUrl, 'REST base URL should not be empty');

            // const response = await fetch(process.env.URL);

            // assert.ok(response.ok, 'Failed to fetch homepage');

            // const linkHeader = response.headers.get('Link');
            // assert.ok(linkHeader, `Link header should not be empty: \n${[...response.headers.entries()].map(([key, value]) => `${key}: ${value}`).join('\n')}`);

            // const restUrl = linkHeader.match(/<([^>]+)>;\s*rel="https:\/\/api\.w\.org\/"/)?.[1];
            // assert.ok(restUrl, `REST base URL should not be empty: ${linkHeader}`);

            console.debug('✅ REST base URL:', restUrl);

            apiFetch.use(apiFetch.createRootURLMiddleware(restUrl));
        })(),

        /**
         * @link https://github.com/WordPress/gutenberg/blob/trunk/packages/api-fetch/src/middlewares/nonce.ts
         * @link https://github.com/WordPress/gutenberg/blob/trunk/packages/e2e-test-utils-playwright/src/request-utils/login.ts
         */
        (async function () {
            // To use application passwords, https or local environment type is required
            wp('--path=' + process.env.ABSPATH, 'config', 'set', 'WP_ENVIRONMENT_TYPE', 'local');

            const applicationPassword = wp('--path=' + process.env.ABSPATH, 'user', 'application-password', 'create', process.env.WP_ADMIN_USER!, 'test', '--porcelain').stdout.trim();

            apiFetch.use((options, next) => {
                const { headers = {} } = options;

                if (Object.keys(headers).map(_ => _.toLowerCase()).includes('authorization')) {
                    return next(options);
                }

                return next({
                    ...options,
                    headers: {
                        ...headers,
                        'Authorization': 'Basic ' + Buffer.from(process.env.WP_ADMIN_USER + ':' + applicationPassword).toString('base64'),
                    },
                });
            });

            // const loginResponse = await fetch(process.env.URL + 'wp-login.php', {
            //     method: 'POST',
            //     body: new URLSearchParams({ log: process.env.WP_ADMIN_USER!, pwd: process.env.WP_ADMIN_PASSWORD! }),
            // });
            // // console.debug('✅ Login response:', loginResponse.url, loginResponse.status);
            // assert.ok(!loginResponse.url.includes('/wp-login.php'), `Failed to login: ${loginResponse.url}`);

            // const response = await fetch(process.env.URL + 'wp-admin/admin-ajax.php?action=rest-nonce');

            // const nonce = await response.text();
            // assert.ok(nonce && nonce !== '0', 'REST nonce should not be empty');
            // console.debug('✅ REST nonce:', nonce);

            // apiFetch.use(apiFetch.createNonceMiddleware(nonce));
        })(),
    ]);

    const me = await apiFetch<User>({ path: '/wp/v2/users/me' });
    assert.strictEqual(me.slug, process.env.WP_ADMIN_USER);

    return apiFetch;
}


export async function installPlugin({
    path,
    slug,
    type = 'symlink',
    activate = true,
}: {
    path: string,
    slug?: string,
    type?: 'symlink',
    activate?: boolean,
}) {
    const pluginSlug = slug ?? basename(path);

    // Check pluginSlug is valid
    if (!/^[a-z0-9-_]+$/.test(pluginSlug)) {
        console.warn('Invalid plugin slug:', pluginSlug);
    }

    const targetPath = join(process.env.WP_PLUGIN_DIR, pluginSlug);

    if (type === 'symlink') {
        const st = await stat(targetPath, { throwIfNoEntry: false });
        const currentSourcePath = await readlink(targetPath).catch(() => null);

        if (st?.isSymbolicLink && currentSourcePath === path) {
            console.debug('✅ Plugin symlink already exists and points to the correct directory:', targetPath);

        } else if (st?.isDirectory) {
            throw new Error('Target path already exists and is not a symlink: ' + targetPath);

        } else if (!st) {
            if (currentSourcePath) {
                console.debug('Removing stale symlink at:', targetPath, 'which points to:', currentSourcePath);
                await unlink(targetPath);
            }

            await symlink(path, targetPath, 'dir');
            console.debug('✅ Created plugin symlink:', targetPath);

        } else {
            throw new Error('Target path exists but is not a directory or symlink: ' + targetPath);
        }

    } else {
        throw new Error('Unsupported install type: ' + type);
    }

    if (activate) {
        wp('--path=' + process.env.ABSPATH, 'plugin', 'activate', pluginSlug);
        
        // Verify plugin activation, `wp plugin activate ...` does not throw an error even if activation fails
        wp('--path=' + process.env.ABSPATH, 'plugin', 'is-active', pluginSlug);

        console.debug('✅ Activated plugin:', pluginSlug);
    }
}
