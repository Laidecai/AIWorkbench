/**
 * 通过 GitHub REST API 推送本地 HEAD，绕开 github.com 的 git 协议（本机代理 CONNECT 502）。
 * 用 Git Data API 重建本地 commit（blob → tree → commit → update ref），
 * 保留原始 author/committer/message/parent，使远程 SHA 与本地一致，零分叉。
 * token 从 git credential 读取；所有错误输出都不含 token/命令行参数。
 */
import { execFileSync, spawnSync } from 'node:child_process';

const OWNER = 'Laidecai';
const REPO = 'AIWorkbench';
const BRANCH = 'main';
const API = 'https://api.github.com';

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', cwd: process.cwd(), maxBuffer: 40 * 1024 * 1024 }).trim();
}

const proxy = process.env.https_proxy || process.env.HTTPS_PROXY || '';
let token = '';
try {
  const cred = spawnSync('git', ['credential', 'fill'], {
    encoding: 'utf8', input: 'protocol=https\nhost=github.com\n\n',
  });
  token = (cred.stdout ?? '').split('\n').find((l) => l.startsWith('password='))?.slice(9) ?? '';
} catch { /* ignore */ }
if (!token) { console.error('无法从 git credential 获取 token'); process.exit(1); }

/** 用 curl 发请求；body 通过 stdin 传入，不进命令行参数（避免超长/泄露）。 */
function curl(path, method = 'GET', body) {
  const args = ['-sS', '--max-time', '60', '-x', proxy,
    '-H', `Authorization: Bearer ${token}`,
    '-H', 'Accept: application/vnd.github+json',
    '-H', 'Content-Type: application/json',
    '-H', 'User-Agent: aiworkbench-push-script'];
  if (body !== undefined) args.push('-X', method, '--data-binary', '@-');
  args.push(`${API}${path}`);
  const r = spawnSync('curl', args, {
    encoding: 'utf8', input: body === undefined ? undefined : JSON.stringify(body),
    maxBuffer: 40 * 1024 * 1024,
  });
  if (r.status !== 0) throw new Error(`curl 失败 (exit ${r.status}): ${(r.stderr ?? '').slice(0, 200)}`);
  try { return JSON.parse(r.stdout ?? ''); }
  catch { throw new Error(`API 返回非 JSON: ${(r.stdout ?? '').slice(0, 200)}`); }
}

const localHead = git('rev-parse', 'HEAD');
const parent = git('rev-parse', 'HEAD^');
const authorName = git('log', '-1', '--format=%an');
const authorEmail = git('log', '-1', '--format=%ae');
const authorDate = git('log', '-1', '--format=%aI');
const committerName = git('log', '-1', '--format=%cn');
const committerEmail = git('log', '-1', '--format=%ce');
const committerDate = git('log', '-1', '--format=%cI');
const message = git('log', '-1', '--format=%B');

console.log(`local HEAD: ${localHead}`);
console.log(`parent:     ${parent}`);

const remoteRef = curl(`/repos/${OWNER}/${REPO}/git/ref/heads/${BRANCH}`);
const remoteHead = remoteRef.object?.sha;
console.log(`remote HEAD (before): ${remoteHead}`);
if (remoteHead === localHead) { console.log('already up-to-date'); process.exit(0); }
if (remoteHead !== parent) {
  console.error(`远程 HEAD ${remoteHead} 不是本地 parent ${parent}，拒绝覆盖（避免丢历史）`);
  process.exit(2);
}

const treeEntries = git('ls-tree', '-r', localHead).split('\n').filter(Boolean).map((line) => {
  const [meta, path] = line.split('\t');
  const [, type, sha] = meta.split(' ');
  return { type, sha, path };
});
console.log(`tree entries: ${treeEntries.length}`);

let uploaded = 0;
const ghTree = [];
for (const e of treeEntries) {
  const raw = spawnSync('git', ['cat-file', 'blob', e.sha], { maxBuffer: 40 * 1024 * 1024 });
  const b64 = Buffer.from(raw.stdout ?? []).toString('base64');
  const res = curl(`/repos/${OWNER}/${REPO}/git/blobs`, 'POST', { content: b64, encoding: 'base64' });
  if (!res.sha) throw new Error(`blob 上传失败: ${e.path}`);
  ghTree.push({ path: e.path, mode: '100644', type: 'blob', sha: res.sha });
  uploaded++;
  if (uploaded % 20 === 0) console.log(`  uploaded ${uploaded}/${treeEntries.length}`);
}

console.log('creating tree...');
const newTree = curl(`/repos/${OWNER}/${REPO}/git/trees`, 'POST', { tree: ghTree });
if (!newTree.sha) throw new Error(`tree 创建失败: ${JSON.stringify(newTree).slice(0, 200)}`);
console.log(`tree: ${newTree.sha} (local: ${git('rev-parse', localHead + '^{tree}')})`);

console.log('creating commit...');
const newCommit = curl(`/repos/${OWNER}/${REPO}/git/commits`, 'POST', {
  message: message.trimEnd(),
  tree: newTree.sha,
  parents: [parent],
  author: { name: authorName, email: authorEmail, date: authorDate },
  committer: { name: committerName, email: committerEmail, date: committerDate },
});
if (!newCommit.sha) throw new Error(`commit 创建失败: ${JSON.stringify(newCommit).slice(0, 200)}`);
console.log(`created commit: ${newCommit.sha}`);
console.log(`local commit:   ${localHead}`);

console.log('updating ref...');
const updated = curl(`/repos/${OWNER}/${REPO}/git/refs/heads/${BRANCH}`, 'PATCH', {
  sha: newCommit.sha, force: false,
});
console.log(`ref updated: ${updated.object?.sha ?? JSON.stringify(updated).slice(0, 200)}`);
