const insist = (value, code) => { if (!value) throw new Error(code) }
const validPath = path => typeof path === 'string' && path.length <= 400 && !/[\\\u0000-\u001f]/.test(path)
  && path.split('/').every(part => part && part !== '.' && part !== '..')
const knownTypes = ['directory', 'file', 'invalid', 'lambda', 'middleware', 'symlink']
class TreeDiagnosticError extends Error {
  constructor(code, node, position) {
    super(code)
    this.details = { position, nodeType: knownTypes.includes(node?.type) ? node.type : typeof node?.type,
      nameType: typeof node?.name, nameLength: typeof node?.name === 'string' ? node.name.length : null,
      nameHasSlash: typeof node?.name === 'string' && node.name.includes('/'), childrenArray: Array.isArray(node?.children),
      childrenType: typeof node?.children, childrenCount: Array.isArray(node?.children) ? node.children.length : null,
      uidType: typeof node?.uid, uidLength: typeof node?.uid === 'string' ? node.uid.length : null }
  }
}
export const sourceTreeFailureDetails = error => error instanceof TreeDiagnosticError ? error.details : undefined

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
  const seen = new Set()
  const nodeTypes = Object.fromEntries(knownTypes.map(type => [type, 0]))
  function walk(nodes, parent = '', indices = []) {
    if (!Array.isArray(nodes) || indices.length >= 20) throw new TreeDiagnosticError('DEPLOYMENT_FILE_TREE_INVALID', { children: nodes }, indices)
    for (const [index, node] of nodes.entries()) {
      const position = [...indices, index]
      if (++count > 4000 || typeof node?.name !== 'string' || parent && node.name.includes('/')
        || !validPath(node.name) || !knownTypes.includes(node.type)) throw new TreeDiagnosticError('DEPLOYMENT_FILE_TREE_INVALID', node, position)
      nodeTypes[node.type]++
      const path = parent ? parent + '/' + node.name : node.name
      if (seen.has(path)) throw new TreeDiagnosticError('DEPLOYMENT_FILE_TREE_INVALID', node, position)
      seen.add(path)
      if (node.type === 'directory') walk(node.children ?? [], path, position)
      else {
        // Unknown file contents and identifiers are not requested or reported.
        found.set(path, { type: node.type, uid: node.uid, position })
      }
    }
  }
  walk(tree)
  let wrapperRemoved = false
  let excludedOtherRootLeaves = 0
  // The source tree can share its response with build-output roots. Select only
  // the unique src subtree whose two package files match the reviewed bytes.
  const anchors = ['package.json', 'package-lock.json']
  if (anchors.every(path => !found.has(path))
    && tree.filter(node => node.type === 'directory' && node.name === 'src').length === 1
    && anchors.every(path => expected.has(path) && found.get('src/' + path)?.type === 'file'
      && found.get('src/' + path).uid === expected.get(path).sha1)) {
    const entries = [...found.entries()]
    found.clear()
    for (const [path, node] of entries) {
      if (path.startsWith('src/')) found.set(path.slice(4), node)
      else excludedOtherRootLeaves++
    }
    wrapperRemoved = true
  }
  const missing = [], different = [], unexpectedReviewedTypes = []
  let matched = 0
  for (const [path, file] of expected) {
    if (!found.has(path)) { missing.push(path); continue }
    const node = found.get(path)
    if (node.type !== 'file') { unexpectedReviewedTypes.push({ path, type: node.type }); continue }
    const uid = node.uid
    if (typeof uid !== 'string' || !/^[a-f0-9]{40}$/.test(uid)) throw new TreeDiagnosticError('DEPLOYMENT_FILE_UID_INVALID', node, node.position)
    if (uid === file.sha1) matched++
    else different.push({ path, expectedUploadSha1: file.sha1, providerUid: uid })
  }
  return { available: true, readOnly: true, scope: 'Provider source-file UID comparison; does not inspect build-time generated files',
    commit: manifest.commit, expectedSourceDigest: manifest.digest, expectedFiles: expected.size,
    matchedUploadIds: matched, missing, different, unexpectedReviewedTypes, allExpectedUploadIdsMatch: matched === expected.size,
    unreviewedFileCount: [...found.keys()].filter(path => !expected.has(path)).length,
    unreviewedRuntimeFileCount: [...found.keys()].filter(path => !expected.has(path) && path !== 'config/release-source.json'
      && (/^(?:src|scripts|config|data|fixtures|public|styles|supabase)\//.test(path)
        || /^(?:next\.config\..+|.+\.config\.(?:js|mjs|cjs|ts|json)|(?:middleware|proxy)\.(?:js|ts)|vercel\.(?:json|ts|toml)|now\.json)$/.test(path))).length,
    nodeTypes, wrapperRemoved, excludedOtherRootLeaves }
}
