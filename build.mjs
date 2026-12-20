import {copyFile, mkdir} from 'node:fs/promises';
import {build} from 'esbuild';

const url = (process.env.SUPABASE_URL || '').trim();
const key = (process.env.SUPABASE_PUBLISHABLE_KEY || '').trim();
if (url || key) {
  let project;
  try { project = new URL(url); } catch {}
  if (!project || project.protocol !== 'https:' || project.origin !== url.replace(/\/$/, '') ||
      !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) {
    throw new Error('Set SUPABASE_URL to the HTTPS project origin and use only a Supabase publishable key.');
  }
}

await mkdir('dist', {recursive:true});
await Promise.all([
  copyFile('index.html', 'dist/index.html'),
  build({
    entryPoints:['account-client.js'],
    outfile:'dist/account-client.js',
    bundle:true,
    format:'esm',
    platform:'browser',
    minify:true,
    define:{
      __ACCOUNT_URL__:JSON.stringify(url),
      __ACCOUNT_PUBLIC_KEY__:JSON.stringify(key)
    }
  })
]);
