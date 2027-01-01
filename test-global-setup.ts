/// <reference types="node" />
import path from 'node:path';
import apiFetch from '@wordpress/api-fetch';

// import { setup, setupApiFetch, installPlugin } from '@chrono-meter/wp-playwright-helper/setup';
import { setup, setupApiFetch, installPlugin } from './src/setup.ts';


// Enable WP-CLI debugging with Xdebug
process.env.XDEBUG_CONFIG = "idekey=VSCODE";


export async function globalSetup() {
    const pluginSlug = 'wp-playwright-helper';
    // const pluginSlug = basename(import.meta.dirname);

    await setup({
        slug: 'test-' + pluginSlug,
        version: 'latest',
        adminUser: 'admin',
        adminPassword: 'password',
        title: 'Test site for ' + pluginSlug,
        force: true,
    });

    await Promise.all([
        (async () => {
            await setupApiFetch({
                apiFetch,
                test: true,
                // xdebugSession: 'VSCODE',
            });
        })(),
        (async () => {
            await installPlugin({
                path: path.join(import.meta.dirname, 'test', 'test-plugin'),
                type: 'symlink',
                slug: 'sample-plugin',
            });
        })(),
    ]);
}
