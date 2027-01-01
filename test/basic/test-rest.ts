/// <reference types="node" />
import assert from 'node:assert';
import { test, before } from 'node:test';  // https://nodejs.org/api/test.html
import apiFetch from '@wordpress/api-fetch';
import type { Post } from '@wordpress/core-data';

import { setupApiFetch } from '../../src/setup.ts';


/**
 * IMPORTANT: Load apiFetch middlewares before running tests.
 *
 * @link https://nodejs.org/api/test.html#test-runner-execution-model
 */
before(async () => await setupApiFetch({ apiFetch }));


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
