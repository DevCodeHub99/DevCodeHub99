import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function discoverPackageNames(fetchImpl = fetch) {
    const response = await fetchImpl('https://registry.npmjs.org/-/org/event-overlay/package');
    if (!response.ok) {
        throw new Error(`npm organization API returned HTTP ${response.status}`);
    }

    const packages = await response.json();
    if (!packages || typeof packages !== 'object' || Array.isArray(packages)) {
        throw new Error('npm organization API returned an invalid package list');
    }

    const packageNames = Object.keys(packages)
        .filter((packageName) => packageName.startsWith('@event-overlay/'))
        .sort();
    if (packageNames.length === 0) {
        throw new Error('No published @event-overlay packages found');
    }
    return packageNames;
}

export async function collectMonthlyDownloads(packageNames, fetchImpl = fetch) {
    const results = await Promise.all(
        packageNames.map(async (packageName) => {
            const url = `https://api.npmjs.org/downloads/point/last-month/${encodeURIComponent(packageName)}`;
            try {
                const response = await fetchImpl(url);
                if (response.status === 404) {
                    return { packageName, downloads: 0, missing: true };
                }
                if (response.ok) {
                    const data = await response.json();
                    if (!Number.isInteger(data.downloads) || data.downloads < 0) {
                        throw new Error(`npm downloads API returned an invalid count for ${packageName}`);
                    }
                    return { packageName, downloads: data.downloads, missing: false };
                }
            } catch (error) {
                if (error?.message?.includes('invalid count')) {
                    throw error;
                }
            }

            const searchUrl = `https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(packageName)}&size=250`;
            const searchResponse = await fetchImpl(searchUrl);
            if (!searchResponse.ok) {
                throw new Error(`npm search API returned HTTP ${searchResponse.status} for ${packageName}`);
            }
            const searchData = await searchResponse.json();
            const match = searchData.objects?.find((object) => object.package?.name === packageName);
            if (!match || !Number.isInteger(match.downloads?.monthly) || match.downloads.monthly < 0) {
                return { packageName, downloads: 0, missing: true };
            }
            return { packageName, downloads: match.downloads.monthly, missing: false };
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
    const badgeFile = path.resolve(process.argv[2] ?? '');
    if (!process.argv[2]) {
        throw new Error('Usage: node scripts/update-event-overlay-downloads.mjs <badge-file>');
    }

    const packageNames = await discoverPackageNames();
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
