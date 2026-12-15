import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = await PGlite.create()
const run = async path => db.exec(await readFile('supabase/' + path, 'utf8'))
const inquiryMigration = 'migrations/20261215000100_listing_inquiries.sql'
const approved = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa002'
const draft = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa001'
const users = {
  owner: '11111111-1111-4111-8111-111111111111',
  other: '22222222-2222-4222-8222-222222222222',
  sender: '44444444-4444-4444-8444-444444444444',
  merchant: '55555555-5555-4555-8555-555555555555',
}
let passed = 0

async function check(actor, label, sql, expected, params = []) {
  const role = users[actor] ? 'authenticated' : actor
  assert(['anon', 'authenticated', 'service_role'].includes(role))
  await db.exec('begin; set local role ' + role)
  try {
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [users[actor] || ''])
    if (typeof expected === 'string') {
      await assert.rejects(db.query(sql, params), { code: expected }, label)
    } else {
      const { rows } = await db.query(sql, params)
      assert.deepEqual(rows, expected, label)
    }
    console.log('PASS', actor, label)
    passed++
  } finally {
    await db.exec('rollback')
  }
}

try {
  await run('local/auth-bootstrap.sql')
  // Select only the reviewed migrations. The old remote export drops tables.
  for (const file of [
    '20261025_create_core_tables.sql',
    '20261026_restrict_client_table_grants.sql',
    '20261118000400_restore_backend_contracts_rls.sql',
    '20261118000500_eligible_sponsors.sql',
    '20261118000700_midterm_profile_roles.sql',
    '20261119000200_sponsor_merchant_draft_permissions.sql',
  ]) await run('migrations/' + file)
  await run('local/backend-fixtures.sql')
  await run('local/listing-access-seed.sql')
  await run(inquiryMigration)
  await run(inquiryMigration)

  const tables = ['inquiries', 'profiles', 'properties', 'property_sponsors', 'sponsors']
  const { rows } = await db.query("select tablename, rowsecurity from pg_tables where schemaname='public'")
  for (const table of tables) assert(rows.some(row => row.tablename === table))
  assert(rows.every(row => row.rowsecurity))
  console.log('PASS clean rebuild, repeat migration and RLS on all public tables')

  await check('anon', 'only 20 Example Way at $600,000',
    'select id, street, price::int from properties',
    [{ id: approved, street: '20 Example Way', price: 600000 }])
  await check('anon', 'no listing changes', "update properties set title='Test'", '42501')
  await check('anon', 'no private profiles', 'select * from profiles', '42501')
  await check('anon', 'no raw sponsor details', 'select * from sponsors', '42501')
  const offers = "select business_name from eligible_sponsors_for_property($1, '90032', 'sidebar')"
  await check('anon', 'only Garden A is active and approved', offers, [{ business_name: 'Garden A' }], [approved])
  await check('anon', 'no offers for drafts', offers, [], [draft])
  await check('anon', 'no inquiry reads', 'select * from inquiries', '42501')

  const edit = "update properties set title='New title' where id=$1 returning id"
  await check('owner', 'can edit own draft', edit, [{ id: draft }], [draft])
  await check('owner', 'cannot edit published home', edit, [], [approved])
  await check('owner', 'cannot approve own draft', 'update properties set approved=true where id=$1', '42501', [draft])
  await check('other', 'cannot edit another draft', edit, [], [draft])
  const change = "update sponsors set name='New name' returning name"
  await check('merchant', 'can edit own draft only', change, [{ name: 'New name' }])
  await check('other', 'cannot edit another sponsor', change, [])
  await check('merchant', 'cannot self-approve', 'update sponsors set approved=true', '42501')

  const ask = 'insert into inquiries(property_id, sender_id, message) values ($1, $2, $3) returning message'
  const read = 'select message from inquiries'
  const sample = [{ message: 'Is a tour available?' }]
  await check('anon', 'cannot send messages', ask, '42501', [approved, users.sender, 'Tour?'])
  await check('sender', 'can inquire about approved home', ask, [{ message: 'Tour?' }], [approved, users.sender, 'Tour?'])
  await check('owner', 'cannot inquire about own draft', ask, '42501', [draft, users.owner, 'Tour?'])
  await check('other', 'cannot impersonate sender', ask, '42501', [approved, users.sender, 'Tour?'])
  await check('sender', 'blank text rejected', ask, '42501', [approved, users.sender, '  '])
  await check('sender', 'exact length limit accepted', ask, [{ message: 'X'.repeat(2000) }], [approved, users.sender, 'X'.repeat(2000)])
  await check('sender', 'oversized text rejected', ask, '42501', [approved, users.sender, 'X'.repeat(2001)])
  await check('sender', 'padded text over the limit rejected', ask, '42501', [approved, users.sender, 'X' + ' '.repeat(2000)])
  await check('sender', 'can read sent message', read, sample)
  await check('owner', 'can read received message', read, sample)
  await check('other', 'cannot read private messages', read, [])
  await check('sender', 'cannot rewrite messages', "update inquiries set message='New'", '42501')
  await check('service_role', 'server can read messages', read, sample)
  await check('service_role', 'server can approve', 'update properties set approved=true where id=$1 returning id', [{ id: draft }], [draft])

  // Simulate a newer install that has listings but no inquiries.
  const empty = await PGlite.create()
  try {
    for (const file of ['local/auth-bootstrap.sql', 'migrations/20261118000400_restore_backend_contracts_rls.sql', inquiryMigration]) {
      await empty.exec(await readFile('supabase/' + file, 'utf8'))
    }
    const result = await empty.query("select rowsecurity from pg_tables where schemaname='public' and tablename='inquiries'")
    assert.deepEqual(result.rows, [{ rowsecurity: true }])
    console.log('PASS creation when inquiries was missing')
  } finally {
    await empty.close()
  }
  console.log(passed, 'role checks passed')
} finally {
  await db.close()
}
