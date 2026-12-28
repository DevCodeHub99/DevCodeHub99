import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function collectMonthlyDownloads(packageNames, fetchImpl = fetch) {
    const results = await Promise.all(
        packageNames.map(async (packageName) => {
            const url = `https://api.npmjs.org/downloads/point/last-month/${encodeURIComponent(packageName)}`;
            const response = await fetchImpl(url);
            if (response.status === 404) {
                return { packageName, downloads: 0, missing: true };
            }
            if (!response.ok) {
                throw new Error(`npm downloads API returned HTTP ${response.status} for ${packageName}`);
            }

            const data = await response.json();
            if (!Number.isInteger(data.downloads) || data.downloads < 0) {
                throw new Error(`npm downloads API returned an invalid count for ${packageName}`);
            }
            return { packageName, downloads: data.downloads, missing: false };
        })
    );

    return {
        total: results.reduce((total, result) => total + result.downloads, 0),
        missing: results.filter((result) => result.missing).map((result) => result.packageName)
    };
}

export function createDownloadsBadge(totalDownloads) {
    return {
        schemaVersion: 1,
        label: '@event-overlay',
        message: `${totalDownloads}/month`,
        color: 'CB3837',
        logo: 'npm',
        logoColor: 'white'
    };
}

async function updateBadge() {
    const packagesDirectory = path.resolve(process.argv[2] ?? '');
    const badgeFile = path.resolve(process.argv[3] ?? '');
    if (!process.argv[2] || !process.argv[3]) {
        throw new Error('Usage: node scripts/update-event-overlay-downloads.mjs <packages-dir> <badge-file>');
    }

    const packageDirectories = await fs.readdir(packagesDirectory, { withFileTypes: true });
    const packageNames = await Promise.all(
        packageDirectories
            .filter((entry) => entry.isDirectory())
            .map(async (entry) => {
                const manifestPath = path.join(packagesDirectory, entry.name, 'package.json');
                const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
                if (typeof manifest.name !== 'string' || !manifest.name.startsWith('@event-overlay/')) {
                    throw new Error(`Invalid @event-overlay package name in ${manifestPath}`);
                }
                return manifest.name;
            })
    );
    if (packageNames.length === 0) {
        throw new Error(`No packages found in ${packagesDirectory}`);
    }

    const { total, missing } = await collectMonthlyDownloads(packageNames);
    await fs.mkdir(path.dirname(badgeFile), { recursive: true });
    await fs.writeFile(badgeFile, `${JSON.stringify(createDownloadsBadge(total), null, 2)}\n`);
    console.log(
        `Updated aggregate monthly downloads from ${packageNames.length - missing.length} published packages: ${total}.`
    );
    if (missing.length > 0) {
        console.warn(`Skipped unpublished npm packages: ${missing.join(', ')}`);
    }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
    updateBadge().catch((error) => {
        console.error(error);
        process.exitCode = 1;
    });
}
