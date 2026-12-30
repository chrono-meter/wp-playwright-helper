import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import packageJson from '../package.json' with { type: 'json' };
const packageRoot = fileURLToPath(new URL('..', import.meta.url));


test('built package can be installed and its entry points imported', async () => {
    const tempDirectory = await mkdtemp(join(tmpdir(), '.package-install-'));

    try {
        const packResult = execFileSync(
            'npm',
            ['pack', '--json', '--pack-destination', tempDirectory],
            { cwd: packageRoot, encoding: 'utf8' },
        );
        const [{ filename }] = JSON.parse(packResult) as Array<{ filename: string }>;
        const consumerDirectory = join(tempDirectory, 'consumer');
        await mkdir(consumerDirectory);

        execFileSync(
            'pnpm',
            [
                'add',
                '--prefer-offline',
                '--lockfile=false',
                '--dir',
                consumerDirectory,
                join(tempDirectory, filename),
            ],
            { cwd: packageRoot, stdio: 'inherit' },
        );

        const builtFiles = await readdir(join(packageRoot, 'dist'));
        const moduleSpecifiers = builtFiles
            .filter((file) => file.endsWith('.js'))
            .map((file) => packageJson.name + `/${basename(file, '.js')}`);
        assert.ok(moduleSpecifiers.length > 0, 'Build should emit JavaScript entry points');

        moduleSpecifiers.push(packageJson.name + '/global-setup');

        const importAll = `await Promise.all(${JSON.stringify(moduleSpecifiers)}.map((specifier) => import(specifier)));`;

        execFileSync(
            process.execPath,
            ['--input-type=module', '--eval', importAll],
            { cwd: consumerDirectory, stdio: 'inherit' },
        );
    } finally {
        await rm(tempDirectory, { recursive: true, force: true });
    }
});
