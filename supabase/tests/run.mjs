// Offline tests of the ApplyMate migrations on a real PostgreSQL engine (PGlite, no Docker).
// Usage (from supabase/tests): npm install, then npm test
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'

const here = fileURLToPath(new URL('.', import.meta.url))
const migrationsDir = join(here, '..', 'migrations')
const stubPath = join(here, 'supabase_stub.sql')

let passed = 0
let failed = 0
function report(ok, name, detail = '') {
  ok ? passed++ : failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? `  <-- ${detail}` : ''}`)
}
function section(title) {
  console.log(`\n== ${title}`)
}

const db = await PGlite.create()
console.log((await db.query('select version()')).rows[0].version.split(',')[0])
await db.exec(readFileSync(stubPath, 'utf8'))

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const C = '33333333-3333-4333-8333-333333333333'
const userA = { role: 'authenticated', uid: A }
const userB = { role: 'authenticated', uid: B }
const anon = { role: 'anon' }
const authAdmin = { role: 'supabase_auth_admin' }
const service = { role: 'service_role' }
const TABLES = ['profiles', 'education', 'experience', 'skills', 'resumes',
  'job_applications', 'application_answers', 'user_preferences']

async function as(who, fn) {
  return db.transaction(async (tx) => {
    if (who.uid) {
      await tx.query(`select set_config('request.jwt.claims', $1, true)`,
        [JSON.stringify({ sub: who.uid, role: who.role })])
    }
    await tx.exec(`set local role ${who.role}`)
    return fn(tx)
  })
}
async function expectRows(name, who, sql, params, n) {
  try {
    const r = await as(who, (tx) => tx.query(sql, params))
    report(r.rows.length === n, name, `got ${r.rows.length} rows, expected ${n}`)
    return r.rows
  } catch (e) {
    report(false, name, `error ${e.code}: ${e.message}`)
  }
}
async function expectError(name, who, sql, params, code) {
  try {
    await as(who, (tx) => tx.query(sql, params))
    report(false, name, `succeeded, expected error ${code}`)
  } catch (e) {
    report(e.code === code, name, `got ${e.code}: ${e.message}`)
  }
}

// ---------------------------------------------------------------- migrations
section('Apply migrations')
const files = readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()
for (const file of files) {
  const sql = readFileSync(join(migrationsDir, file), 'utf8')
  const code = sql.replace(/--.*$/gm, '')
  const destructive = code.match(
    /\b(drop|truncate)\b|\bdelete\s+from\b|\balter\s+table\s+(?!public\.\w+\s+enable\s+row\s+level\s+security)/gi)
  report(!destructive, `${file}: no DROP / TRUNCATE / DELETE / ALTER of existing tables`, String(destructive))
  try {
    await db.exec(sql)
    report(true, `${file}: applies cleanly`)
  } catch (e) {
    report(false, `${file}: applies cleanly`, `${e.code}: ${e.message}`)
    process.exit(1)
  }
}
try {
  await db.transaction((tx) => tx.exec(readFileSync(join(migrationsDir, files[0]), 'utf8')))
  report(false, 'Re-running migration 1 is refused (never silently overwrites)')
} catch (e) {
  report(true, 'Re-running migration 1 is refused (never silently overwrites)')
}

// ---------------------------------------------------------------- structure
section('Structure')
const rls = await db.query(`
  select c.relname, c.relrowsecurity,
         (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname)::int as policies
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' order by c.relname`)
report(rls.rows.length === 8, '8 tables in public schema', rls.rows.map((r) => r.relname).join(','))
for (const r of rls.rows) {
  const expected = r.relname === 'profiles' ? 3 : 4
  report(r.relrowsecurity && r.policies === expected,
    `${r.relname}: RLS enabled, ${expected} policies`, `rls=${r.relrowsecurity} policies=${r.policies}`)
}
const bucket = (await db.query(`select * from storage.buckets where id = 'resumes'`)).rows[0]
report(bucket && bucket.public === false && Number(bucket.file_size_limit) === 5242880 &&
  JSON.stringify(bucket.allowed_mime_types) === '["application/pdf"]',
  'Bucket "resumes": private, 5 MB, PDF only', JSON.stringify(bucket))
const storagePolicies = (await db.query(
  `select count(*)::int as n from pg_policies where schemaname = 'storage' and tablename = 'objects'`)).rows[0].n
report(storagePolicies === 4, 'storage.objects: 4 resume policies', `got ${storagePolicies}`)

// ---------------------------------------------------------------- sign-up trigger
section('Sign-up creates a profile (trigger runs as the Auth service)')
await as(authAdmin, (tx) => tx.query(
  `insert into auth.users (id, email, raw_user_meta_data) values
     ($1, 'a@test.dev', '{"full_name": "  User A  "}'),
     ($2, 'b@test.dev', '{}'),
     ($3, null, '{}')`, [A, B, C]))
const profiles = (await db.query(`select id, email, full_name from public.profiles order by id`)).rows
report(profiles.length === 3, 'One profile per new auth user', `got ${profiles.length}`)
report(profiles[0]?.email === 'a@test.dev' && profiles[0]?.full_name === 'User A',
  'Email copied, full_name trimmed from sign-up metadata', JSON.stringify(profiles[0]))
report(profiles[1]?.full_name === null, 'Missing full_name stays NULL', JSON.stringify(profiles[1]))
report(profiles[2]?.email === null, 'User without email (phone sign-up) still gets a profile', JSON.stringify(profiles[2]))

// ---------------------------------------------------------------- anon
section('Not signed in (anon) cannot read anything')
for (const t of TABLES) {
  await expectError(`anon: select ${t} -> permission denied`, anon, `select * from public.${t}`, [], '42501')
}

// ---------------------------------------------------------------- user A writes
section('User A creates their own data')
const ids = {}
try {
  await as(userA, async (tx) => {
    const one = async (sql, params) => (await tx.query(sql, params)).rows[0].id
    ids.education = await one(`insert into public.education (user_id, degree, institution, graduation_year, cgpa)
      values ($1, 'B.E. Computer Science', 'Test University', 2023, 8.4) returning id`, [A])
    ids.experience = await one(`insert into public.experience (user_id, company_name, designation, employment_type, start_date, is_current)
      values ($1, 'Test Corp', 'Software Engineer', 'full_time', '2023-07-01', true) returning id`, [A])
    ids.skills = await one(`insert into public.skills (user_id, skill_name, proficiency_level, category)
      values ($1, 'Python', 'advanced', 'Programming language') returning id`, [A])
    ids.user_preferences = await one(`insert into public.user_preferences (user_id, preferred_roles, preferred_work_mode, preferred_employment_type)
      values ($1, '{Backend Developer}', '{remote,hybrid}', '{full_time}') returning id`, [A])
    ids.resumes = await one(`insert into public.resumes (user_id, file_name, storage_path, is_active)
      values ($1, 'cv.pdf', $2, true) returning id`, [A, `${A}/cv.pdf`])
    ids.job_applications = await one(`insert into public.job_applications (user_id, company_name, job_title, application_platform)
      values ($1, 'Acme', 'Backend Developer', 'linkedin') returning id`, [A])
    ids.application_answers = await one(`insert into public.application_answers (user_id, application_id, question, generated_answer, source_type)
      values ($1, $2, 'Why are you looking for a change?', 'Draft answer', 'ai') returning id`, [A, ids.job_applications])
    ids.object = await one(`insert into storage.objects (bucket_id, name, owner) values ('resumes', $1, $2) returning id`,
      [`${A}/cv.pdf`, A])
    await tx.query(`update public.profiles set full_name = 'User A', expected_ctc = 450000, notice_period = 30 where id = $1`, [A])
  })
  report(true, 'User A inserts into all 7 child tables, uploads a file, updates own profile')
} catch (e) {
  report(false, 'User A inserts into all 7 child tables, uploads a file, updates own profile', `${e.code}: ${e.message}`)
}
for (const t of TABLES) {
  await expectRows(`User A reads own ${t}`, userA, `select * from public.${t}`, [], 1)
}
await expectRows('User A reads own file in storage', userA, `select * from storage.objects`, [], 1)

// ---------------------------------------------------------------- user B isolation
section('User B cannot see or change User A\'s data')
await expectRows('B: select profiles -> only own profile', userB, `select id from public.profiles`, [], 1)
await expectRows('B: select A\'s profile by id -> nothing', userB, `select * from public.profiles where id = $1`, [A], 0)
await expectRows('B: update A\'s profile -> 0 rows changed', userB,
  `update public.profiles set full_name = 'hacked' where id = $1 returning id`, [A], 0)
await expectError('B: insert a profile for A -> refused', userB, `insert into public.profiles (id) values ($1)`, [A], '42501')
for (const t of TABLES.filter((t) => t !== 'profiles')) {
  await expectRows(`B: select A's ${t} by id -> nothing`, userB, `select * from public.${t} where id = $1`, [ids[t]], 0)
  await expectRows(`B: update A's ${t} -> 0 rows changed`, userB,
    `update public.${t} set updated_at = now() where id = $1 returning id`, [ids[t]], 0)
  await expectRows(`B: delete A's ${t} -> 0 rows deleted`, userB,
    `delete from public.${t} where id = $1 returning id`, [ids[t]], 0)
}
const forgeries = {
  education: [`insert into public.education (user_id, degree, institution) values ($1, 'x', 'y')`, [A]],
  experience: [`insert into public.experience (user_id, company_name, designation, start_date) values ($1, 'x', 'y', '2020-01-01')`, [A]],
  skills: [`insert into public.skills (user_id, skill_name) values ($1, 'Go')`, [A]],
  user_preferences: [`insert into public.user_preferences (user_id) values ($1)`, [A]],
  resumes: [`insert into public.resumes (user_id, file_name, storage_path) values ($1, 'x.pdf', $2)`, [A, `${A}/x.pdf`]],
  job_applications: [`insert into public.job_applications (user_id, company_name, job_title) values ($1, 'x', 'y')`, [A]],
  application_answers: [`insert into public.application_answers (user_id, question, source_type) values ($1, 'q', 'manual')`, [A]],
}
for (const [t, [sql, params]] of Object.entries(forgeries)) {
  await expectError(`B: insert ${t} row owned by A -> refused`, userB, sql, params, '42501')
}
// Two statements: a single WITH ... INSERT ... UPDATE cannot see its own new row.
const handOver = 'B: hand own row over to A (change user_id) -> refused'
try {
  await as(userB, async (tx) => {
    const { rows } = await tx.query(`insert into public.skills (user_id, skill_name) values ($1, 'Rust') returning id`, [B])
    const updated = await tx.query(`update public.skills set user_id = $1 where id = $2 returning id`, [A, rows[0].id])
    throw Object.assign(new Error(`update succeeded on ${updated.rows.length} row(s)`), { code: 'NO_ERROR' })
  })
} catch (e) {
  report(e.code === '42501', handOver, `got ${e.code}: ${e.message}`)
}
await expectError('B: link own answer to A\'s application -> refused by foreign key', userB,
  `insert into public.application_answers (user_id, application_id, question, source_type) values ($1, $2, 'q', 'manual')`,
  [B, ids.job_applications], '23503')

section('Storage isolation')
await expectRows('B: list A\'s files -> nothing', userB, `select * from storage.objects where name like $1`, [`${A}/%`], 0)
await expectError('B: upload into A\'s folder -> refused', userB,
  `insert into storage.objects (bucket_id, name, owner) values ('resumes', $1, $2)`, [`${A}/evil.pdf`, B], '42501')
await expectError('B: upload to bucket root (no folder) -> refused', userB,
  `insert into storage.objects (bucket_id, name, owner) values ('resumes', 'cv.pdf', $1)`, [B], '42501')
await expectRows('B: upload into own folder -> allowed', userB,
  `insert into storage.objects (bucket_id, name, owner) values ('resumes', $1, $2) returning id`, [`${B}/cv.pdf`, B], 1)
await expectRows('anon: list files -> nothing', anon, `select * from storage.objects`, [], 0)
await expectRows('B: insert own skill -> allowed', userB,
  `insert into public.skills (user_id, skill_name) values ($1, 'Rust') returning id`, [B], 1)

// ---------------------------------------------------------------- constraints
section('Data rules (as User A)')
const rules = [
  ['Status "applied" without an application date', `insert into public.job_applications (user_id, company_name, job_title, application_status) values ($1, 'x', 'y', 'applied')`, [A], '23514'],
  ['Unknown application status', `insert into public.job_applications (user_id, company_name, job_title, application_status) values ($1, 'x', 'y', 'ghosted')`, [A], '23514'],
  ['Experience ending before it starts', `insert into public.experience (user_id, company_name, designation, start_date, end_date) values ($1, 'x', 'y', '2024-01-01', '2023-01-01')`, [A], '23514'],
  ['Current job with an end date', `insert into public.experience (user_id, company_name, designation, start_date, end_date, is_current) values ($1, 'x', 'y', '2024-01-01', '2024-06-01', true)`, [A], '23514'],
  ['Duplicate skill differing only in case/spaces', `insert into public.skills (user_id, skill_name) values ($1, '  python ')`, [A], '23505'],
  ['Second active resume', `insert into public.resumes (user_id, file_name, storage_path, is_active) values ($1, 'b.pdf', $2, true)`, [A, `${A}/b.pdf`], '23505'],
  ['Resume path outside the owner\'s folder', `insert into public.resumes (user_id, file_name, storage_path) values ($1, 'b.pdf', $2)`, [A, `${B}/b.pdf`], '23514'],
  ['LinkedIn URL without http(s)://', `update public.profiles set linkedin_url = 'linkedin.com/in/x' where id = $1`, [A], '23514'],
  ['Negative expected CTC', `update public.profiles set expected_ctc = -1 where id = $1`, [A], '23514'],
  ['Notice period over 365 days', `update public.profiles set notice_period = 400 where id = $1`, [A], '23514'],
  ['Approved answer without approval time', `insert into public.application_answers (user_id, question, approved_answer, source_type) values ($1, 'q', 'a', 'manual')`, [A], '23514'],
  ['Unknown answer source', `insert into public.application_answers (user_id, question, source_type) values ($1, 'q', 'guess')`, [A], '23514'],
  ['Unknown work mode', `update public.user_preferences set preferred_work_mode = '{office}' where user_id = $1`, [A], '23514'],
  ['Second preferences row', `insert into public.user_preferences (user_id) values ($1)`, [A], '23505'],
  ['Graduation year 1800', `insert into public.education (user_id, degree, institution, graduation_year) values ($1, 'x', 'y', 1800)`, [A], '23514'],
  ['Blank company name', `insert into public.job_applications (user_id, company_name, job_title) values ($1, '   ', 'y')`, [A], '23514'],
]
for (const [name, sql, params, code] of rules) {
  await expectError(`Rejected: ${name}`, userA, sql, params, code)
}
await expectRows('Accepted: status "applied" with a date', userA,
  `insert into public.job_applications (user_id, company_name, job_title, application_status, application_date)
   values ($1, 'Beta', 'Engineer', 'applied', current_date) returning id`, [A], 1)

// ---------------------------------------------------------------- functions & triggers
section('Functions and triggers')
await expectError('Signed-in user cannot call handle_new_user()', userA, `select public.handle_new_user()`, [], '42501')
await expectError('Signed-in user cannot call set_updated_at()', userA, `select public.set_updated_at()`, [], '42501')
await as(userA, (tx) => tx.query(`update public.education set cgpa = 8.6 where id = $1`, [ids.education]))
const edu = (await db.query(`select created_at, updated_at from public.education where id = $1`, [ids.education])).rows[0]
report(edu.updated_at > edu.created_at, 'updated_at advances on UPDATE by a signed-in user',
  `${edu.created_at.toISOString()} -> ${edu.updated_at.toISOString()}`)

// ---------------------------------------------------------------- delete behaviour
section('Delete behaviour')
await as(userA, (tx) => tx.query(`delete from public.job_applications where id = $1`, [ids.job_applications]))
const answer = (await db.query(`select application_id, user_id from public.application_answers where id = $1`,
  [ids.application_answers])).rows[0]
report(answer && answer.application_id === null && answer.user_id === A,
  'Deleting an application keeps its answer and unlinks it', JSON.stringify(answer))
const svc = await as(service, (tx) => tx.query(`select count(*)::int as n from public.profiles`))
report(svc.rows[0].n === 3, 'service_role (backend secret key) sees every profile', `got ${svc.rows[0].n}`)
await as(authAdmin, (tx) => tx.query(`delete from auth.users where id = $1`, [A]))
let leftovers = 0
for (const t of TABLES) {
  const col = t === 'profiles' ? 'id' : 'user_id'
  leftovers += (await db.query(`select count(*)::int as n from public.${t} where ${col} = $1`, [A])).rows[0].n
}
report(leftovers === 0, 'Deleting an auth user removes all of their rows in all 8 tables', `${leftovers} rows left`)
const bRows = (await db.query(`select count(*)::int as n from public.skills where user_id = $1`, [B])).rows[0].n
report(bRows === 1, 'Other users\' rows are untouched', `B skills = ${bRows}`)

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
