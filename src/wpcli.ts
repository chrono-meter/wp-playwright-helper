import assert from 'node:assert';
import { spawnSync, SpawnSyncReturns, type SpawnSyncOptions } from 'node:child_process'
import fs from 'node:fs/promises'
import { join } from 'node:path'
import {
    existsSync,
    statSync,
    mkdirSync,
} from 'node:fs'
import {
    cwd,
    chdir,
} from 'node:process'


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


export class WPCliError extends Error { }
export class WPInstallError extends Error { }
export class WPAlreadyInstalledError extends Error { }
export class BaseUrlError extends Error { }


function generateString(length: number, chars: string = 'abcdefghijklmnopqrstuvwxyz0123456789') {
    const randomValues = new Uint32Array(length)
    crypto.getRandomValues(randomValues)
    return Array.from({ length }, (_, i) => chars[randomValues[i] % chars.length]).join('')
}


function existsFileSync(path: string) {
    try {
        const st = statSync(path)
        return st.isFile()
    } catch (e) {
        return false
    }
}


function existsDirectorySync(path: string) {
    try {
        const st = statSync(path)
        return st.isDirectory()
    } catch (e) {
        return false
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


/**
 * Check whether WordPress is already installed at the provided path.
 *
 * @link https://developer.wordpress.org/cli/commands/core/is-installed/
 * @link https://github.com/wp-cli/core-command/blob/v3.0.3/src/Core_Command.php#L438-L480
 * @link https://github.com/wp-cli/wp-cli/blob/v2.12.0/php/WP_CLI/Runner.php#L275-L282 If `--path` is specified, WP-CLI will not search by traversing up through parent directories.
 */
export function isWordPressInstalled(path: string) {
    const result = spawnSync('wp', ['core', 'is-installed', '--path=' + path, '--skip-plugins', '--skip-themes'], { stdio: 'ignore' })

    return result.status === 0
}


export function wpConstants(symbols: string[], path?: string, extraArgs: string[] = []) {
    const values = JSON.parse(wp(
        ...(path ? ['--path=' + path] : []),
        'eval',
        `echo json_encode([${symbols.join(',')}], JSON_FORCE_OBJECT | JSON_THROW_ON_ERROR);`,
        ...extraArgs,
    ).stdout.trim());

    const result: Record<string, string | number | null> = {};

    for (let i = 0; i < symbols.length; i++) {
        result[symbols[i]] = values[i];
    }

    return result;
}


export type InstallWordPressOptions = {
    /**
     * The URL to access the WordPress instance.
     */
    url: string;

    /**
     * Database name.
     */
    dbName: string;

    /**
     * Database user.
     */
    dbUser: string;

    /**
     * Database password.
     */
    dbPassword: string;

    /**
     * Database host.
     */
    dbHost?: string;

    /**
     * The table prefix to use when installing WordPress.
     * If not provided, a random prefix will be generated to avoid conflicts when running tests against the same database.
     */
    dbPrefix?: string;

    /**
     * The title of the WordPress site.
     */
    title?: string;

    /**
     * Administrator username.
     */
    adminUser?: string;

    /**
     * Administrator password.
     */
    adminPassword?: string;

    /**
     * Administrator email.
     */
    adminEmail?: string;

    /**
     * WordPress version.
     */
    version?: string;

    /**
     * WordPress locale.
     */
    locale?: string;

    /**
     * Force installation even if WordPress is already installed.
     */
    force?: boolean;
}


/**
 * Install a WordPress instance through wp-cli for automated testing.
 *
 * @link https://make.wordpress.org/cli/handbook/how-to/how-to-install/
 */
export function installWordPress(
    path: string,
    {
        url,
        dbName,
        dbUser,
        dbPassword,
        dbHost = 'localhost',
        dbPrefix,
        title = 'WordPress e2e Testing',
        adminUser = 'admin',
        adminPassword = 'password',
        adminEmail = 'admin@wordpress.local',
        version = 'latest',
        locale = 'en_US',
        force = false,
    }: InstallWordPressOptions,
) {
    console.group('Starting WordPress installation...')

    let isWpConfigCreateRequired: boolean = true

    try {
        if (!url) {
            throw new WPInstallError('Site URL is required to install WordPress. Please provide the "url" parameter.')
        }

        if (!dbName || !dbUser || !dbPassword) {
            throw new WPInstallError('Database credentials are required to install WordPress. Please provide dbName, dbUser, and dbPassword.')
        }

        if (!adminUser || !adminPassword || !adminEmail) {
            throw new WPInstallError('Administrator credentials are required to install WordPress. Please provide adminUser, adminPassword, and adminEmail.')
        }

        if (!dbPrefix) {
            while (1) {
                // Generate a random table prefix to avoid conflicts when running tests against the same database.
                dbPrefix = 'wp' + generateString(6) + '_'

                /**
                 * Directly query the database to check if the generated prefix already exists, as a bug in `wp db query`.
                 *
                 * @link https://github.com/wp-cli/db-command/pull/312
                 */
                const result = spawnSync(
                    'mysql',
                    [
                        '-h', dbHost,
                        '-u', dbUser,
                        `-p${dbPassword}`,
                        '-e', `SHOW TABLES LIKE '${dbPrefix}%'`,
                        dbName,
                    ],
                    {
                        stdio: ['inherit', 'pipe', 'pipe'],
                        encoding: 'utf8',
                    },
                )

                if (result.status !== 0) {
                    console.error(result.stderr)
                    throw new WPCliError(result.stderr || 'Unknown error occurred while checking database for existing table prefixes.')
                }

                if (!result.stdout.trim()) {
                    break
                }
            }
        }

        // console.debug('Installation parameters', { path, url, dbName, dbUser, dbHost, dbPrefix, title, adminUser, version, locale, force })

        if (isWordPressInstalled(path)) {
            if (!force) {
                throw new WPAlreadyInstalledError('WordPress is already installed.')
            }

            console.warn("\u001b[33mWordPress is already installed. Cleaning...\u001b[0m")

            // https://developer.wordpress.org/cli/commands/db/clean/
            wp('db', 'clean', '--path=' + path, '--defaults', '--yes', '--skip-themes', '--skip-plugins')
            // execCommand('rm', ['-rf', join(path, 'wp-content'), join(path, 'wp-includes'), join(path, 'wp-admin')])

            isWpConfigCreateRequired = false
        }

        mkdirSync(path, { recursive: true })

        // todo: Check existing file version by `wp core version`, that command will run without installation
        const existingCoreVersion = (function () {
            try {
                return wp('core', 'version', '--path=' + path).stdout.trim()
            } catch (error) {
                return null
            }
        })();

        // Step 1 – Download WordPress
        // https://developer.wordpress.org/cli/commands/core/download/
        if (existingCoreVersion !== version) {
            console.info('Downloading WordPress...')

            const baseInstallArgs = ['--path=' + path, '--skip-content']
            force && baseInstallArgs.push('--force')

            try {
                wp('core', 'download', ...baseInstallArgs, '--version=' + version)
            } catch (error) {
                if (!force && error instanceof WPCliError && error.message.includes('WordPress files seem to already be present here.')) {
                    // Retry with `--force`.
                    wp('core', 'download', ...baseInstallArgs, '--version=' + version, '--force')

                } else if (error instanceof WPCliError && error.message.includes('Release not found. Double-check locale or version.')) {
                    // todo: Copy devlopment environment files if necessary? wp-admin, wp-includes, wp-*.php, index.php, xmlrpc.php, -wp-config.php
                    throw error;

                } else {
                    throw error
                }
            }
        } else {
            console.warn(`\u001b[33mWordPress ${version} is already downloaded.\u001b[0m`)
        }

        // Step 2 – Generate a config file
        if (isWpConfigCreateRequired) {
            console.info('Generating wp-config.php...')
            // https://developer.wordpress.org/cli/commands/config/create/
            const configArgs = [
                '--dbname=' + dbName,
                '--dbuser=' + dbUser,
                '--dbpass=' + dbPassword,
                '--dbhost=' + dbHost,
                '--dbprefix=' + dbPrefix,
            ]
            try {
                wp('config', 'create',
                    '--path=' + path,
                    ...configArgs,
                )
            } catch (error) {
                if (error instanceof WPCliError && error.message.includes('The \'wp-config.php\' file already exists.')) {
                    // Retry with `--force`.
                    wp('config', 'create',
                        '--path=' + path,
                        ...configArgs,
                        '--force'
                    )
                }
            }
        }

        // // Step 3 – Create the database
        // console.info('Creating database...')
        // // https://developer.wordpress.org/cli/commands/db/create/
        // wp('db', 'create', '--path=' + path, '--defaults')

        // Step 4 – Install WordPress
        console.info('Installing WordPress...')
        // https://developer.wordpress.org/cli/commands/core/install/
        // https://github.com/wp-cli/core-command/blob/v3.0.3/src/Core_Command.php#L774-L850
        wp('core', 'install',
            '--path=' + path,
            '--url=' + url,
            '--title=' + title,
            '--admin_user=' + adminUser,
            '--admin_password=' + adminPassword,
            '--admin_email=' + adminEmail,
            '--locale=' + locale,
            '--skip-email',
        )

        // // Step 5 - wp language core install $locale --activate ; wp site switch-language $locale
        // wp('language', 'core', 'install', locale, '--activate', '--path=' + path)
        // wp('site', 'switch-language', locale, '--path=' + path)

        console.info("\u001b[32mWordPress installed successfully.\u001b[0m")

    } finally {
        console.groupEnd()
    }
}


export function createWordPressEnvironmentOnExistingInstallation(
    options: Readonly<
        Partial<InstallWordPressOptions>
        &
        {
            /**
             * The slug for the WordPress instance, used for subdirectory name under the existing environment path.
             */
            slug: string | ((abspath: string) => string);

            /**
             * The path to the existing environment where the WordPress instance will be created.
             *
             * @default `process.cwd()`
             */
            existingEnvironmentPath?: string;
        }
    >,
): InstallWordPressOptions & {
    /**
     * Absolute path to created WordPress instance directory.
     */
    abspath: string;
} {
    let {
        url,
        slug,
        existingEnvironmentPath,
        ...installOptions
    } = options;

    /**
     * The path to the WordPress instance, which should already have a wp-config.php file with valid database credentials.
     * This function will install WordPress using wp-cli commands, so the database should be accessible and properly configured in the wp-config.php file.
     */
    existingEnvironmentPath ||= wp('eval', '--skip-plugins', '--skip-themes', 'echo ABSPATH;').stdout.trim();

    const [
        ABSPATH,
        DB_HOST,
        DB_NAME,
        DB_USER,
        DB_PASSWORD,
        rootUrl,
        version,
        locale,
    ] = JSON.parse(wp(
        'eval',
        "echo json_encode([ABSPATH, DB_HOST, DB_NAME, DB_USER, DB_PASSWORD, get_site_url(), wp_get_wp_version(), get_locale()], JSON_THROW_ON_ERROR);",
        '--path=' + existingEnvironmentPath,
        '--skip-plugins',
        '--skip-themes',
    ).stdout);

    const subDirectoryName = typeof slug === 'function' ? slug(ABSPATH) : slug;

    const newInstancePath = join(ABSPATH, subDirectoryName);

    const installationOptions = {
        url: (url || rootUrl).replace(/\/?$/, '/') + subDirectoryName + '/',

        // Reuse the existing database credentials.
        dbHost: DB_HOST,
        dbName: DB_NAME,
        dbUser: DB_USER,
        dbPassword: DB_PASSWORD,

        // Inherit some values from the existing dev instance for convenience.
        version,
        locale,

        ...installOptions,
    };

    installWordPress(newInstancePath, installationOptions);

    return {
        ...installationOptions,
        abspath: newInstancePath,
    };
}


// /**
//  * Resolve ABSPATH for an installed instance.
//  */
// export function getInstalledRootDirectory(path: string) {
//     const lastWorkdir = process.cwd()

//     chdir(path)

//     try {
//         return wp('eval', '--skip-plugins', '--skip-themes', 'echo ABSPATH;').stdout.trim()

//     } finally {
//         chdir(lastWorkdir)
//     }
// }


// /**
//  * Return the absolute path to the active wp-config.php for an instance.
//  */
// export function getInstanceConfigPath(path: string) {
//     const result = wp('config', 'path', '--path=' + path, '--skip-plugins', '--skip-themes')
//     return result.stdout.trim()
// }


// /**
//  * Read wp-config constants and return them as a name/value map.
//  */
// export function getInstanceConfigValues(path: string) {
//     const result = wp('config', 'list', '--path=' + path, '--skip-plugins', '--skip-themes', '--format=json')

//     return JSON.parse(result.stdout.trim()).reduce((acc: Record<string, string>, { name, value }: { name: string, value: string }) => {
//         acc[name] = value
//         return acc
//     }, {}) as Record<string, string>
// }


// /**
//  * List installed plugins for the target WordPress instance.
//  */
// export function getInstanceInstalledPlugins(path: string) {
//     const result = wp('plugin', 'list', '--path=' + path, '--skip-update-check', '--skip-plugins', '--skip-themes', '--format=json')
//     return JSON.parse(result.stdout.trim())
// }


// /**
//  * List installed themes for the target WordPress instance.
//  */
// export function getInstanceInstalledThemes(path: string) {
//     const result = wp('theme', 'list', '--path=' + path, '--skip-update-check', '--skip-plugins', '--skip-themes', '--format=json')
//     return JSON.parse(result.stdout.trim())
// }


// /**
//  * Collect common runtime and configuration details for a WordPress instance.
//  */
// export function getInstanceParameters(path: string) {
//     const abspath = wp('eval', '--path=' + path, '--skip-plugins', '--skip-themes', 'echo ABSPATH;').stdout.trim()
//     const version = wp('core', 'version', '--path=' + path, '--skip-plugins', '--skip-themes').stdout.trim()
//     const locale = wp('option', 'get', 'WPLANG', '--path=' + path, '--skip-plugins', '--skip-themes').stdout.trim()
//     const url = wp('option', 'get', 'siteurl', '--path=' + path, '--skip-plugins', '--skip-themes').stdout.trim()
//     const title = wp('option', 'get', 'blogname', '--path=' + path, '--skip-plugins', '--skip-themes').stdout.trim()
//     const adminEmail = wp('option', 'get', 'admin_email', '--path=' + path, '--skip-plugins', '--skip-themes').stdout.trim()
//     const config = getInstanceConfigValues(path)
//     const plugins = getInstanceInstalledPlugins(path)
//     const themes = getInstanceInstalledThemes(path)

//     return {
//         abspath,
//         version,
//         locale,
//         url,
//         title,
//         dbHost: config.DB_HOST,
//         dbName: config.DB_NAME,
//         dbUser: config.DB_USER,
//         dbPassword: config.DB_PASSWORD,
//         adminEmail,
//         config,
//         plugins,
//         themes,
//     }
// }


/**
 * Try enabling "debug.log" with settings that seem useful for e2e testing.
 */
export async function enableDebugLog(path: string) {
    wp('config', 'set', 'WP_DEBUG', 'true', '--raw', '--path=' + path)
    wp('config', 'set', 'WP_DEBUG_LOG', 'true', '--raw', '--path=' + path)
    wp('config', 'set', 'WP_DEBUG_DISPLAY', 'false', '--raw', '--path=' + path)

    const wpConfigPath = wp('config', 'path', '--path=' + path, '--skip-plugins', '--skip-themes').stdout.trim()
    const wpConfigContent = await fs.readFile(wpConfigPath, 'utf-8')

    const sentinel = '/* Enable detailed error reporting. */';

    if (wpConfigContent.includes(sentinel)) {
        return
    }

    const newWpConfigContent = wpConfigContent.replace(
        '/* That\'s all, stop editing! Happy publishing. */',
        function (match) {
            return `
${sentinel}
error_reporting( E_ALL & ~E_NOTICE & ~E_STRICT & ~E_DEPRECATED & ~E_WARNING & ~E_USER_WARNING & ~E_USER_NOTICE & ~E_USER_DEPRECATED );
set_exception_handler( '\error_log' );
$GLOBALS['wp_filter']['wp_php_error_message'][10][] = array(
	'accepted_args' => 2,
	'function'      => function ( $message, $error ) {
		if ( $error instanceof \\Throwable ) {
			$message .= "\n" . $error->__toString();
		}
		return $message;
	},
);
$GLOBALS['wp_filter']['wp_login_errors'][10][] = array(
	'accepted_args' => 2,
	'function'      => function ( $errors, $redirect_to ) {
		error_log( 'Login error: ' . print_r( $errors, true ) . ' Redirect to: ' . $redirect_to );
		return $errors;
	},
);
` + match
        },
    )
    // Write back to wp-config.php
    await fs.writeFile(wpConfigPath, newWpConfigContent, 'utf-8')
}
