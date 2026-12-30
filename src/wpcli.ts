import { spawnSync } from 'node:child_process'


export class WPCliError extends Error { }


/**
 * Execute a wp-cli command and return the spawn result when successful.
 */
export function wp(...args: readonly string[]) {
    console.group(`Running wp-cli: ${args.map(_ => _.replace(/(--dbpass=|--admin_password=)(.*)/, '$1***')).join(' ')}`)
    try {
        const result = spawnSync(
            'wp',
            args,
            {
                stdio: ['inherit', 'pipe', 'pipe'],
                encoding: 'utf8',
            },
        )

        if (result.status === null || result.status !== 0) {
            console.error(result.stderr)
            throw new WPCliError(result.stderr || 'Unknown error occurred while running wp-cli command.')
        }

        return result

    } catch (error) {
        if (error instanceof Error) {
            throw new WPCliError(error.message)
        } else {
            throw error
        }
    } finally {
        console.groupEnd()
    }
}
