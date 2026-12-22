import { useEffect, useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/ibm-plex-sans/400.css'
import '@fontsource/ibm-plex-sans/500.css'
import '@fontsource/ibm-plex-sans/600.css'
import './style.css'
import { auth, ledger } from './api'
import { App } from './App'

type Auth = NonNullable<typeof auth>

function Login({ auth }: { auth: Auth }) {
  const [message, setMessage] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    setMessage('Вход…')
    const { error } = await auth.signInWithPassword({
      email: String(fields.get('email')),
      password: String(fields.get('password')),
    })
    if (error) setMessage('Не удалось войти. Проверьте почту и пароль.')
  }
  return (
    <form className="card login" onSubmit={submit}>
      <h1>Вход в NDA</h1>
      <label>
        Электронная почта
        <input type="email" name="email" autoComplete="email" required />
      </label>
      <label>
        Пароль
        <input type="password" name="password" autoComplete="current-password" required />
      </label>
      {message && <p role="status">{message}</p>}
      <button className="primary">Войти</button>
    </form>
  )
}

function Session({ auth }: { auth: Auth }) {
  const [user, setUser] = useState<string | null>()
  useEffect(() => {
    const { data } = auth.onAuthStateChange((_, session) => setUser(session?.user.id ?? null))
    return () => data.subscription.unsubscribe()
  }, [auth])
  if (user === undefined) return null
  return user ? (
    <App key={user} ledger={ledger} onSignOut={() => auth.signOut()} />
  ) : (
    <Login auth={auth} />
  )
}

createRoot(document.getElementById('root')!).render(
  auth ? <Session auth={auth} /> : <App ledger={ledger} />,
)
