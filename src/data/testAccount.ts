// For tests: a device that is signed in. Signing out is `db.delete()`.
import { setLocal } from './local.ts'

export const testAccount = { user_id: '00000000-0000-4000-8000-00000000000a', email: 'a@example.test' }
export const signIn = () => setLocal('account', testAccount)
