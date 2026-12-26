import { execSync } from 'node:child_process';
import { existsSync, renameSync } from 'node:fs';
import { join } from 'node:path';

const isCloudflare = process.env.CF_PAGES === '1';
const isStatic = isCloudflare || process.env.NEXT_PUBLIC_STATIC_EXPORT === '1';

const apiDir = join(process.cwd(), 'src', 'app', 'api');
const backupDir = join(process.cwd(), '.api-static-backup');
let moved = false;

const env = {
  ...process.env,
  ...(isStatic ? { NEXT_PUBLIC_STATIC_EXPORT: '1' } : {}),
  ...(isCloudflare && !process.env.NEXT_PUBLIC_BASE_PATH ? { NEXT_PUBLIC_BASE_PATH: '' } : {}),
};

try {
  if (isStatic && existsSync(apiDir)) {
    renameSync(apiDir, backupDir);
    moved = true;
  }
  execSync('npx next build', { stdio: 'inherit', env });
} finally {
  if (moved && existsSync(backupDir)) {
    renameSync(backupDir, apiDir);
  }
}
