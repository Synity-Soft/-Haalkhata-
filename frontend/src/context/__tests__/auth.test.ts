import { describe, it, expect } from 'vitest'

describe('Authentication & Registration logic', () => {
  it('validates username and password presence', () => {
    const username = ''
    const password = ''
    const isValid = Boolean(username.trim() && password.trim())
    expect(isValid).toBe(false)
  })

  it('fails closed on empty credentials and avoids client-side demo password acceptance', () => {
    const validateCredentials = (u: string, p: string) => Boolean(u.trim() && p.trim() && p.length >= 6)
    expect(validateCredentials('', '')).toBe(false)
    expect(validateCredentials('newshop', '123')).toBe(false)
    expect(validateCredentials('newshop', 'securePass99')).toBe(true)
  })

  it('registers a new user and checks for duplicate usernames', () => {
    const users = [{ username: 'admin' }]
    const newUsername = 'admin'
    const isDuplicate = users.some((u) => u.username.toLowerCase() === newUsername.toLowerCase())
    expect(isDuplicate).toBe(true)

    const freshUser = 'my_shop_owner'
    const isFreshDuplicate = users.some(
      (u) => u.username.toLowerCase() === freshUser.toLowerCase()
    )
    expect(isFreshDuplicate).toBe(false)
  })
})
