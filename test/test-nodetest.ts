/// <reference types="node" />
import assert from 'node:assert';
import { test, before } from 'node:test';  // https://nodejs.org/api/test.html
import path from 'node:path';
import { exec } from 'node:child_process';
const execAsync = promisify(exec);
import { promisify } from 'node:util';
import apiFetch from '@wordpress/api-fetch';
import type { Post } from '@wordpress/core-data';
// import { addQueryArgs } from '@wordpress/url'

import { setup, setupApiFetch, installPlugin } from '../src/setup';


// Enable WP-CLI debugging with Xdebug
process.env.XDEBUG_CONFIG = "idekey=VSCODE";


before(async () => {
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
        test('Prepare `apiFetch()`', async () => {
            await setupApiFetch({
                xdebugSession: 'VSCODE',
                test: true,
            });
        }),
        test('Install plugin', async () => {
            await installPlugin({
                path: path.join(import.meta.dirname, 'test-plugin'),
                type: 'symlink',
                slug: 'hello-world-rest',
            });
        }),
    ]);
});


test('WordPress is installed', async (t) => {
    await execAsync('wp core is-installed --path=.', { cwd: process.env.ABSPATH });
});


test('REST API', async (t) => {
    const post: Post = await apiFetch({
        path: "/wp/v2/posts",
        method: "POST",
        data: {
            title: "Test Post",
            content: "This is a test post.",
            status: "publish",
        },
    });
    assert.notStrictEqual(post.id, undefined);
    assert.ok(post.id);

    const fetchedPost: Post = await apiFetch({
        path: `/wp/v2/posts/${post.id}`,
        method: "GET",
    });
    assert.strictEqual(fetchedPost.title.rendered, post.title.rendered);
});


test('Hello, World REST API', async (t) => {
    const response = await apiFetch<{ message: string }>({
        path: '/hello-world/v1/greet',
        method: 'GET',
    });
    assert.strictEqual(response.message, 'Hello, World');
});
