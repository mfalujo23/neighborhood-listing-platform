const insist = (value, code) => { if (!value) throw new Error(code) }
const validPath = path => typeof path === 'string' && path.length <= 400 && !/[\\\u0000-\u001f]/.test(path)
  && path.split('/').every(part => part && part !== '.' && part !== '..')

export async function compareCandidateUploads(config, manifest, { read }) {
  insist(/^dpl_[A-Za-z0-9_-]{5,95}$/.test(config.candidateId ?? '')
    && /^team_[A-Za-z0-9_-]+$/.test(config.teamId ?? '')
    && manifest?.commit === config.candidateCommit && /^[a-f0-9]{40}$/.test(manifest.commit)
    && /^[a-f0-9]{64}$/.test(manifest.digest) && Array.isArray(manifest.files)
    && manifest.files.length > 0 && manifest.files.length <= 200, 'SOURCE_DIAGNOSTIC_CONFIG_INVALID')
  const expected = new Map()
  for (const file of manifest.files) {
    insist(validPath(file.path) && !expected.has(file.path) && /^[a-f0-9]{40}$/.test(file.sha1)
      && /^[a-f0-9]{64}$/.test(file.sha256), 'SOURCE_DIAGNOSTIC_CONFIG_INVALID')
    expected.set(file.path, file)
  }
  const tree = await read('vercel', '/v6/deployments/' + encodeURIComponent(config.candidateId)
    + '/files?teamId=' + encodeURIComponent(config.teamId))
  let count = 0
  const found = new Map()
  function walk(nodes, parent = '', depth = 0) {
    insist(Array.isArray(nodes) && depth < 20, 'DEPLOYMENT_FILE_TREE_INVALID')
    for (const node of nodes) {
      insist(++count <= 4000 && typeof node?.name === 'string' && !node.name.includes('/')
        && validPath(node.name), 'DEPLOYMENT_FILE_TREE_INVALID')
      const path = parent ? parent + '/' + node.name : node.name
      if (node.type === 'directory') walk(node.children, path, depth + 1)
      else {
        insist(node.type === 'file' && !found.has(path), 'DEPLOYMENT_FILE_TREE_INVALID')
        // Unknown file contents and identifiers are not requested or reported.
        found.set(path, node.uid)
      }
    }
  }
  walk(tree)
  let wrapperRemoved = false
  // Some source trees expose a synthetic src root. Require both known root files.
  if (!found.has('package.json') && tree.length === 1 && tree[0].type === 'directory' && tree[0].name === 'src'
    && found.has('src/package.json') && found.has('src/package-lock.json')) {
    const entries = [...found.entries()]
    found.clear()
    for (const [path, uid] of entries) found.set(path.slice(4), uid)
    wrapperRemoved = true
  }
  const missing = [], different = []
  let matched = 0
  for (const [path, file] of expected) {
    if (!found.has(path)) { missing.push(path); continue }
    const uid = found.get(path)
    insist(typeof uid === 'string' && /^[a-f0-9]{40}$/.test(uid), 'DEPLOYMENT_FILE_UID_INVALID')
    if (uid === file.sha1) matched++
    else different.push({ path, expectedUploadSha1: file.sha1, providerUid: uid })
  }
  return { available: true, readOnly: true, scope: 'Provider source-file UID comparison; does not inspect build-time generated files',
    commit: manifest.commit, expectedSourceDigest: manifest.digest, expectedFiles: expected.size,
    matchedUploadIds: matched, missing, different, allExpectedUploadIdsMatch: matched === expected.size,
    unreviewedFileCount: [...found.keys()].filter(path => !expected.has(path)).length, wrapperRemoved }
}
