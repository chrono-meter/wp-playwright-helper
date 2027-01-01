/// <reference types="node" />
import { test } from 'node:test';  // https://nodejs.org/api/test.html
import { exec } from 'node:child_process';
import { promisify } from 'node:util';
const execAsync = promisify(exec);


test('WordPress is installed', async (t) => {
    await execAsync('wp core is-installed --path=.', { cwd: process.env.ABSPATH });
});
