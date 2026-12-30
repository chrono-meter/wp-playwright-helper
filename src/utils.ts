import { spawnSync, SpawnSyncReturns, type SpawnSyncOptions } from 'node:child_process'
import { statSync } from 'node:fs'


export function existsFileSync(path: string) {
    try {
        const st = statSync(path)
        return st.isFile()
    } catch (e) {
        return false
    }
}


export function existsDirectorySync(path: string) {
    try {
        const st = statSync(path)
        return st.isDirectory()
    } catch (e) {
        return false
    }
}


export class CommandError extends Error {
    status: SpawnSyncReturns<string>['status'];
    stdout: SpawnSyncReturns<string>['stdout'];
    stderr: SpawnSyncReturns<string>['stderr'];

    constructor(result: SpawnSyncReturns<string>) {
        super(result.stderr);
        this.status = result.status
        this.stdout = result.stdout
        this.stderr = result.stderr
    }
}


/**
 * Execute a shell command and throw when the command exits with a non-zero status.
 */
export function execCommand(command: string, args: string[], options: Omit<SpawnSyncOptions, 'stdio'> = {}) {
    const result = spawnSync(
        command,
        args,
        {
            ...options,
            stdio: ['inherit', 'pipe', 'pipe'],
            encoding: 'utf8',
        },
    )

    if (result.status === null || result.status !== 0) {
        throw new CommandError(result)
    }

    return result
}
