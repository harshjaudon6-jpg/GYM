
import { useEffect, useState } from 'react'
import { supabase } from './supabase'

export default function App() {
  const [session, setSession] = useState(null)
  const [gym, setGym] = useState(null)
  const [mode, setMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [gymName, setGymName] = useState('')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [stats, setStats] = useState({
    members: 0,
    attendance: 0,
    collections: 0,
    expiring: 0
  })

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
    })

    const { data } = supabase.auth.onAuthStateChange(
      (_event, newSession) => setSession(newSession)
    )

    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (session) loadDashboard()
  }, [session])

  async function loadDashboard() {
    const { data: gymData } = await supabase
      .from('gyms')
      .select('*')
      .eq('owner_id', session.user.id)
      .maybeSingle()

    setGym(gymData)

    if (!gymData) return

    const today = new Date().toLocaleDateString('en-CA', {
      timeZone: 'Asia/Kolkata'
    })

    const [members, attendance, payments, expiring] =
      await Promise.all([
        supabase.from('members')
          .select('id', { count: 'exact', head: true })
          .eq('gym_id', gymData.id),

        supabase.from('attendance')
          .select('id', { count: 'exact', head: true })
          .eq('gym_id', gymData.id)
          .eq('attendance_date', today),

        supabase.from('payments')
          .select('amount')
          .eq('gym_id', gymData.id)
          .gte('paid_at', `${today}T00:00:00+05:30`)
          .lt('paid_at', `${today}T23:59:59+05:30`),

        supabase.from('members')
          .select('id', { count: 'exact', head: true })
          .eq('gym_id', gymData.id)
          .gte('expiry_date', today)
          .lte('expiry_date', new Date(
            Date.now() + 7 * 86400000
          ).toLocaleDateString('en-CA', {
            timeZone: 'Asia/Kolkata'
          }))
      ])

    setStats({
      members: members.count || 0,
      attendance: attendance.count || 0,
      collections: (payments.data || []).reduce(
        (sum, p) => sum + Number(p.amount), 0
      ),
      expiring: expiring.count || 0
    })
  }

  async function handleAuth(e) {
    e.preventDefault()
    setLoading(true)
    setMessage('')

    let result

    if (mode === 'signup') {
      result = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { gym_name: gymName }
        }
      })
    } else {
      result = await supabase.auth.signInWithPassword({
        email,
        password
      })
    }

    setLoading(false)

    if (result.error) {
      setMessage(result.error.message)
    } else if (mode === 'signup' && !result.data.session) {
      setMessage('Account created! Check your email to confirm your account.')
    }
  }

  async function resetPassword() {
    if (!email) {
      setMessage('Enter your email address first.')
      return
    }

    const { error } = await supabase.auth.resetPasswordForEmail(email)

    setMessage(error ? error.message : 'Password reset email sent.')
  }

  async function logout() {
    await supabase.auth.signOut()
    setGym(null)
  }

  if (!session) {
    return (
      <main className="auth-page">
        <section className="auth-card">
          <div className="brand">GYM<span>FLOW</span></div>
          <p className="eyebrow">GYM MANAGEMENT, SIMPLIFIED</p>
          <h1>{mode === 'signup' ? 'Create your gym account' : 'Welcome back'}</h1>
          <p className="muted">
            {mode === 'signup'
              ? 'Start managing your gym smarter.'
              : 'Sign in to your owner dashboard.'}
          </p>

          <form onSubmit={handleAuth}>
            {mode === 'signup' && (
              <label>
                Gym name
                <input
                  value={gymName}
                  onChange={e => setGymName(e.target.value)}
                  placeholder="Your gym name"
                  required
                />
              </label>
            )}

            <label>
              Email address
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
              />
            </label>

            <label>
              Password
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                minLength={6}
                required
              />
            </label>

            <button disabled={loading}>
              {loading ? 'Please wait...' :
                mode === 'signup' ? 'Create account' : 'Sign in'}
            </button>
          </form>

          {mode === 'login' && (
            <button className="text-button" onClick={resetPassword}>
              Forgot password?
            </button>
          )}

          {message && <p className="message">{message}</p>}

          <p className="switch-mode">
            {mode === 'signup'
              ? 'Already have an account?'
              : "Don't have an account?"}
            <button
              className="text-button"
              onClick={() => {
                setMode(mode === 'signup' ? 'login' : 'signup')
                setMessage('')
              }}
            >
              {mode === 'signup' ? 'Sign in' : 'Create account'}
            </button>
          </p>
        </section>
      </main>
    )
  }

  return (
    <main className="dashboard">
      <header className="topbar">
        <div className="brand">GYM<span>FLOW</span></div>
        <button className="logout" onClick={logout}>Log out</button>
      </header>

      <section className="welcome">
        <p className="eyebrow">OWNER DASHBOARD</p>
        <h1>{gym?.name || 'Your Gym'}</h1>
        <p className="muted">Here's what's happening today.</p>
      </section>

      <section className="stats-grid">
        <article className="stat-card">
          <p>Total members</p>
          <h2>{stats.members}</h2>
        </article>
        <article className="stat-card">
          <p>Today's attendance</p>
          <h2>{stats.attendance}</h2>
        </article>
        <article className="stat-card">
          <p>Today's collection</p>
          <h2>₹{stats.collections.toLocaleString('en-IN')}</h2>
        </article>
        <article className="stat-card">
          <p>Expiring in 7 days</p>
          <h2>{stats.expiring}</h2>
        </article>
      </section>

      <section className="coming-soon">
        <h2>Your gym, under control.</h2>
        <p className="muted">
          Member management, attendance, payments and membership
          renewals are coming next.
        </p>
      </section>
    </main>
  )
}
