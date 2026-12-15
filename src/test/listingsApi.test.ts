import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { GET, POST } from '../app/api/listings/route'

const owner = '11111111-1111-4111-8111-111111111111'
const home = {
  title: 'Example home', street: '20 Example Way', city: 'Test City', state: 'CA',
  zip_code: '90032', price: 600000, bedrooms: 3, bathrooms: 2, square_feet: 1200,
}
const transport = vi.fn<typeof fetch>()
const post = (data: unknown, signedIn = true) => POST(new Request('https://example.invalid/api/listings', {
  method: 'POST', body: JSON.stringify(data),
  headers: signedIn ? { Authorization: 'Bearer example' } : {},
}))

beforeEach(() => {
  vi.stubEnv('SUPABASE_URL', 'https://example.invalid')
  vi.stubEnv('SUPABASE_ANON_KEY', 'example')
  vi.stubGlobal('fetch', transport)
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  transport.mockReset()
})

it('requests only public fields on approved listings', async () => {
  transport.mockResolvedValueOnce(Response.json([]))
  const response = await GET()
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ data: [] })
  const url = new URL(String(transport.mock.calls[0][0]))
  expect(url.pathname).toBe('/rest/v1/properties')
  expect(url.searchParams.get('approved')).toBe('eq.true')
  expect(url.searchParams.get('select')?.split(',')).toEqual([
    'id', 'title', 'description', 'street', 'city', 'state', 'zip_code', 'price',
    'bedrooms', 'bathrooms', 'square_feet', 'amenities', 'image_url', 'approved', 'created_at',
  ])
})

it('keeps database errors private', async () => {
  transport.mockResolvedValueOnce(Response.json({ message: 'internal detail' }, { status: 403 }))
  const response = await GET()
  expect(response.status).toBe(500)
  expect(await response.json()).toEqual({ error: 'Could not retrieve listings.' })
})

it('requires a signed-in user', async () => {
  expect((await post(home, false)).status).toBe(401)
  expect(transport).not.toHaveBeenCalled()
})

it.each([{ owner_id: owner }, { approved: true }, { price: -1 }, { zip_code: 'abc' }])(
  'rejects invalid input %j before saving', async change => {
    expect((await post({ ...home, ...change })).status).toBe(400)
    expect(transport).not.toHaveBeenCalled()
  },
)

it('rejects an invalid session before calling the database', async () => {
  transport.mockResolvedValueOnce(Response.json({ message: 'Expired' }, { status: 401 }))
  expect((await post(home)).status).toBe(401)
  expect(transport).toHaveBeenCalledTimes(1)
})

it('binds the draft to the verified account and keeps it unpublished', async () => {
  transport.mockResolvedValueOnce(Response.json({ id: owner }))
    .mockResolvedValueOnce(Response.json({ ...home, approved: false }, { status: 201 }))
  const response = await post(home)
  expect(response.status).toBe(201)
  expect(String(transport.mock.calls[0][0])).toContain('/auth/v1/user')
  const [url, init] = transport.mock.calls[1]
  expect(String(url)).toContain('/rest/v1/properties')
  expect(init?.method).toBe('POST')
  expect(JSON.parse(String(init?.body))).toEqual({
    ...home, description: '', amenities: [], owner_id: owner, approved: false,
  })
})

it('handles a denied write without exposing the policy text', async () => {
  transport.mockResolvedValueOnce(Response.json({ id: owner }))
    .mockResolvedValueOnce(Response.json({ code: '42501', message: 'internal detail' }, { status: 403 }))
  const response = await post(home)
  expect(response.status).toBe(403)
  expect(await response.json()).toEqual({ error: 'Could not create listing.' })
})
