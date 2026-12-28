import assert from 'node:assert/strict';
import {
    collectMonthlyDownloads,
    createDownloadsBadge
} from '../scripts/update-event-overlay-downloads.mjs';

const requestedUrls = [];
const total = await collectMonthlyDownloads(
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

assert.equal(total, 509);
assert.deepEqual(createDownloadsBadge(total), {
    schemaVersion: 1,
    label: '@event-overlay',
    message: '509/month',
    color: 'CB3837',
    logo: 'npm',
    logoColor: 'white'
});
assert.equal(requestedUrls.length, 2);
assert.ok(requestedUrls.every((url) => url.includes('%40event-overlay%2F')));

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
