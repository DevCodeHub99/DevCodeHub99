import assert from 'node:assert/strict';
import {
    collectMonthlyDownloads,
    createDownloadsBadge,
    discoverPackageNames
} from '../scripts/update-event-overlay-downloads.mjs';

const discovered = await discoverPackageNames(async (url) => {
    assert.equal(url, 'https://registry.npmjs.org/-/org/event-overlay/package');
    return {
        ok: true,
        async json() {
            return {
                '@event-overlay/holi': 'write',
                '@event-overlay/core': 'write',
                'unrelated/package': 'write'
            };
        }
    };
});
assert.deepEqual(discovered, ['@event-overlay/core', '@event-overlay/holi']);

const requestedUrls = [];
const result = await collectMonthlyDownloads(
    ['@event-overlay/core', '@event-overlay/holi'],
    async (url) => {
        requestedUrls.push(url);
        return {
            ok: true,
            async json() {
                return { downloads: url.includes('core') ? 384 : 125 };
            }
        };
    }
);

assert.deepEqual(result, { total: 509, missing: [] });
assert.deepEqual(createDownloadsBadge(result.total), {
    schemaVersion: 1,
    label: '@event-overlay',
    message: '509/month',
    color: 'CB3837',
    logo: 'npm',
    logoColor: 'white'
});
assert.equal(requestedUrls.length, 2);
assert.ok(requestedUrls.every((url) => url.includes('%40event-overlay%2F')));

assert.deepEqual(
    await collectMonthlyDownloads(['@event-overlay/unpublished'], async () => ({
        ok: false,
        status: 404
    })),
    { total: 0, missing: ['@event-overlay/unpublished'] }
);

await assert.rejects(
    collectMonthlyDownloads(['@event-overlay/core'], async () => ({ ok: false, status: 503 })),
    /HTTP 503/
);
await assert.rejects(
    collectMonthlyDownloads(['@event-overlay/core'], async () => ({
        ok: true,
        async json() {
            return { downloads: -1 };
        }
    })),
    /invalid count/
);

console.log('PASS: Combined @event-overlay download badge.');
