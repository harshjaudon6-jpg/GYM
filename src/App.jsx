import { useEffect, useState } from 'react'
import { supabase } from './supabase'

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
const blankMember = { name: '', phone: '', plan: 'Monthly', fee: '', start_date: today(), expiry_date: '', notes: '' }
const monthsFor = p => p === 'Quarterly' ? 3 : p === 'Half-yearly' ? 6 : p === 'Yearly' ? 12 : 1
const money = n => `₹${Number(n || 0).toLocaleString('en-IN')}`
const status = d => !d ? 'Unknown' : d < today() ? 'Expired' : d === today() ? 'Expires today' : 'Active'
function addMonths(date, months) {
  const d = new Date(`${date}T12:00:00`)
  d.setMonth(d.getMonth() + months)
  return d.toLocaleDateString('en-CA')
}
function downloadCSV(filename, rows) {
  if (!rows.length) { alert('No records to export.'); return }
  const columns = Object.keys(rows[0])
  const csv = [columns.join(','), ...rows.map(row => columns.map(k => `"${String(row[k] ?? '').replaceAll('"', '""')}"`).join(','))].join('\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
  const a = document.createElement('a')
  a.href = url; a.download = filename; a.click()
  URL.revokeObjectURL(url)
}

export default function App() {
  const [session, setSession] = useState(null)
  const [gym, setGym] = useState(null)
  const [page, setPage] = useState('dashboard')
  const [mode, setMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [gymName, setGymName] = useState('')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [members, setMembers] = useState([])
  const [attendance, setAttendance] = useState([])
  const [payments, setPayments] = useState([])
  const [analyticsPayments, setAnalyticsPayments] = useState([])
  const [stats, setStats] = useState({ members: 0, attendance: 0, collections: 0, expiring: 0 })
  const [memberSearch, setMemberSearch] = useState('')
  const [attendanceSearch, setAttendanceSearch] = useState('')
  const [paymentSearch, setPaymentSearch] = useState('')
  const [memberModal, setMemberModal] = useState(false)
  const [editingMember, setEditingMember] = useState(null)
  const [memberForm, setMemberForm] = useState(blankMember)
  const [memberMessage, setMemberMessage] = useState('')
  const [memberLoading, setMemberLoading] = useState(false)
  const [attendanceMessage, setAttendanceMessage] = useState('')
  const [attendanceLoading, setAttendanceLoading] = useState('')
  const [paymentModal, setPaymentModal] = useState(false)
  const [paymentMember, setPaymentMember] = useState(null)
  const [paymentAmount, setPaymentAmount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('Cash')
  const [paymentMessage, setPaymentMessage] = useState('')
  const [paymentLoading, setPaymentLoading] = useState(false)
  const [profile, setProfile] = useState({ name: '', phone: '', address: '' })
  const [profileMessage, setProfileMessage] = useState('')
  const [profileLoading, setProfileLoading] = useState(false)
  const [theme, setTheme] = useState(() => localStorage.getItem('gymflow-theme') || 'midnight')

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => { localStorage.setItem('gymflow-theme', theme) }, [theme])

  useEffect(() => {
    if (session) loadDashboard()
    else { setGym(null); setMembers([]); setAttendance([]); setPayments([]); setAnalyticsPayments([]) }
  }, [session])

  async function loadDashboard() {
    const { data: g, error } = await supabase.from('gyms').select('*').eq('owner_id', session.user.id).maybeSingle()
    if (error) { setMessage(error.message); return }
    setGym(g)
    if (!g) return
    setProfile({ name: g.name || '', phone: g.phone || '', address: g.address || '' })
    const day = today()
    const nextWeek = new Date(Date.now() + 7 * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
    const sixMonthsAgo = new Date()
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5); sixMonthsAgo.setDate(1)
    const [mc, ar, pr, ex, history] = await Promise.all([
      supabase.from('members').select('id', { count: 'exact', head: true }).eq('gym_id', g.id),
      supabase.from('attendance').select('id,member_id,checked_in_at').eq('gym_id', g.id).eq('attendance_date', day),
      supabase.from('payments').select('amount').eq('gym_id', g.id).gte('paid_at', `${day}T00:00:00+05:30`).lt('paid_at', `${day}T23:59:59+05:30`),
      supabase.from('members').select('id', { count: 'exact', head: true }).eq('gym_id', g.id).lte('expiry_date', nextWeek),
      supabase.from('payments').select('amount,paid_at').eq('gym_id', g.id).gte('paid_at', sixMonthsAgo.toISOString()).order('paid_at')
    ])
    setAnalyticsPayments(history.data || [])
    setAttendance(ar.data || [])
    setStats({ members: mc.count || 0, attendance: ar.data?.length || 0, collections: (pr.data || []).reduce((s, x) => s + Number(x.amount), 0), expiring: ex.count || 0 })
    await Promise.all([loadMembers(g.id), loadPayments(g.id)])
  }

  async function loadMembers(id = gym?.id) {
    if (!id) return
    const { data, error } = await supabase.from('members').select('*').eq('gym_id', id).order('created_at', { ascending: false })
    if (error) setMemberMessage(error.message); else setMembers(data || [])
  }
  async function loadPayments(id = gym?.id) {
    if (!id) return
    const { data, error } = await supabase.from('payments').select('id,amount,method,paid_at,members(name,phone)').eq('gym_id', id).order('paid_at', { ascending: false }).limit(500)
    if (error) setPaymentMessage(error.message); else setPayments(data || [])
  }
  async function handleAuth(e) {
    e.preventDefault(); setLoading(true); setMessage('')
    const result = mode === 'signup'
      ? await supabase.auth.signUp({ email, password, options: { data: { gym_name: gymName } } })
      : await supabase.auth.signInWithPassword({ email, password })
    setLoading(false)
    if (result.error) setMessage(result.error.message)
    else if (mode === 'signup' && !result.data.session) setMessage('Account created! Check your email to confirm your account.')
  }
  async function resetPassword() {
    if (!email) { setMessage('Enter your email address first.'); return }
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin })
    setMessage(error ? error.message : 'Password reset email sent.')
  }
  async function logout() { await supabase.auth.signOut(); setGym(null) }
  function openAddMember() {
    setEditingMember(null); setMemberForm({ ...blankMember, start_date: today() }); setMemberMessage(''); setMemberModal(true)
  }
  function openEditMember(m) {
    setEditingMember(m)
    setMemberForm({ name: m.name || '', phone: m.phone || '', plan: m.plan || 'Monthly', fee: String(m.fee ?? ''), start_date: m.start_date || today(), expiry_date: m.expiry_date || '', notes: m.notes || '' })
    setMemberMessage(''); setMemberModal(true)
  }
  function updateMember(k, v) { setMemberForm(f => ({ ...f, [k]: v })) }
  function choosePlan(plan) {
    const start = memberForm.start_date || today()
    setMemberForm(f => ({ ...f, plan, expiry_date: addMonths(start, monthsFor(plan)) }))
  }
  async function saveMember(e) {
    e.preventDefault(); setMemberLoading(true); setMemberMessage('')
    const payload = { gym_id: gym.id, name: memberForm.name.trim(), phone: memberForm.phone.trim(), plan: memberForm.plan, fee: Number(memberForm.fee || 0), start_date: memberForm.start_date, expiry_date: memberForm.expiry_date, notes: memberForm.notes.trim() }
    const result = editingMember
      ? await supabase.from('members').update(payload).eq('id', editingMember.id).eq('gym_id', gym.id)
      : await supabase.from('members').insert(payload)
    setMemberLoading(false)
    if (result.error) { setMemberMessage(result.error.message); return }
    setMemberModal(false); await loadDashboard()
  }
  async function deleteMember(m) {
    if (!window.confirm(`Delete ${m.name} from your member list?`)) return
    const { error } = await supabase.from('members').delete().eq('id', m.id).eq('gym_id', gym.id)
    if (error) setMemberMessage(error.message); else await loadDashboard()
  }
  async function checkIn(m) {
    setAttendanceLoading(m.id); setAttendanceMessage('')
    const { error } = await supabase.from('attendance').insert({ gym_id: gym.id, member_id: m.id })
    setAttendanceLoading('')
    if (error) { setAttendanceMessage(error.code === '23505' ? 'Already checked in today.' : error.message); return }
    await loadDashboard(); setAttendanceMessage(`${m.name} checked in successfully.`)
  }
  function openPayment(m) {
    setPaymentMember(m); setPaymentAmount(String(m.fee || '')); setPaymentMethod('Cash'); setPaymentMessage(''); setPaymentModal(true)
  }
  async function savePayment(e) {
    e.preventDefault()
    if (!paymentMember || Number(paymentAmount) <= 0) { setPaymentMessage('Enter a valid payment amount.'); return }
    setPaymentLoading(true); setPaymentMessage('')
    const { error } = await supabase.rpc('record_membership_payment', { p_member_id: paymentMember.id, p_amount: Number(paymentAmount), p_method: paymentMethod })
    setPaymentLoading(false)
    if (error) { setPaymentMessage(error.message); return }
    setPaymentModal(false); setPaymentMember(null); await loadDashboard()
  }
  async function saveProfile(e) {
    e.preventDefault(); setProfileLoading(true); setProfileMessage('')
    const { data, error } = await supabase.from('gyms').update({ name: profile.name.trim(), phone: profile.phone.trim(), address: profile.address.trim() }).eq('id', gym.id).select().single()
    setProfileLoading(false)
    if (error) setProfileMessage(error.message)
    else { setGym(data); setProfileMessage('Gym profile saved successfully.') }
  }

  function sendWhatsApp(m, kind = 'renewal') {
    const digits = String(m.phone || '').replace(/\D/g, '')
    if (digits.length < 10) { alert('Please add a valid phone number for this member.'); return }
    const phone = digits.length === 10 ? `91${digits}` : digits
    const gymLabel = gym?.name || 'our gym'
    const text = kind === 'expired'
      ? `Hi ${m.name}, your membership at ${gymLabel} has expired. Contact us to renew and continue your workouts.`
      : `Hi ${m.name}, your membership at ${gymLabel} expires on ${m.expiry_date}. Please contact us to renew. Thank you!`
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer')
  }

  const checkedIn = new Set(attendance.map(x => x.member_id))
  const shownMembers = members.filter(m => (m.name || '').toLowerCase().includes(memberSearch.toLowerCase()) || (m.phone || '').includes(memberSearch))
  const shownAttendance = members.filter(m => (m.name || '').toLowerCase().includes(attendanceSearch.toLowerCase()) || (m.phone || '').includes(attendanceSearch))
  const shownPayments = payments.filter(p => (p.members?.name || '').toLowerCase().includes(paymentSearch.toLowerCase()) || (p.members?.phone || '').includes(paymentSearch))
  const alertMembers = members.filter(m => m.expiry_date && m.expiry_date <= new Date(Date.now() + 7 * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }))
  function exportMembers() {
    downloadCSV('gymflow-members.csv', members.map(m => ({ Name: m.name, Phone: m.phone, Plan: m.plan, Fee: m.fee, Start: m.start_date, Expiry: m.expiry_date, Status: status(m.expiry_date), Notes: m.notes })))
  }
  function exportPayments() {
    downloadCSV('gymflow-payments.csv', payments.map(p => ({ Member: p.members?.name, Phone: p.members?.phone, Amount: p.amount, Method: p.method, PaidAt: p.paid_at })))
  }

  if (!session) return <main className="auth-page"><section className="auth-card">
    <div className="brand">GYM<span>FLOW</span></div><p className="eyebrow">GYM MANAGEMENT, SIMPLIFIED</p>
    <h1>{mode === 'signup' ? 'Create your gym account' : 'Welcome back'}</h1>
    <p className="muted">{mode === 'signup' ? 'Start managing your gym smarter.' : 'Sign in to your owner dashboard.'}</p>
    <form onSubmit={handleAuth}>
      {mode === 'signup' && <label>Gym name<input value={gymName} onChange={e => setGymName(e.target.value)} required placeholder="Your gym name" /></label>}
      <label>Email address<input type="email" value={email} onChange={e => setEmail(e.target.value)} required placeholder="you@example.com" /></label>
      <label>Password<input type="password" value={password} onChange={e => setPassword(e.target.value)} minLength={6} required placeholder="At least 6 characters" /></label>
      <button disabled={loading}>{loading ? 'Please wait...' : mode === 'signup' ? 'Create account' : 'Sign in'}</button>
    </form>
    {mode === 'login' && <button className="text-button" onClick={resetPassword}>Forgot password?</button>}
    {message && <p className="message">{message}</p>}
    <p className="switch-mode">{mode === 'signup' ? 'Already have an account?' : "Don't have an account?"} <button className="text-button" onClick={() => { setMode(mode === 'signup' ? 'login' : 'signup'); setMessage('') }}>{mode === 'signup' ? 'Sign in' : 'Create account'}</button></p>
  </section></main>

  const nav = [['dashboard', '⌂', 'Home'], ['members', '♙', 'Members'], ['attendance', '✓', 'Check-in'], ['payments', '₹', 'Payments'], ['settings', '⚙', 'Settings']]
  const monthBars = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 5 + i)
    const key = d.toISOString().slice(0, 7)
    const total = analyticsPayments.filter(p => String(p.paid_at).slice(0, 7) === key).reduce((sum, p) => sum + Number(p.amount), 0)
    return { key, label: d.toLocaleDateString('en-IN', { month: 'short' }), total }
  })
  const maxRevenue = Math.max(1, ...monthBars.map(x => x.total))

  return <main className="dashboard app-shell" data-theme={theme}>
    <header className="topbar"><div><div className="brand">GYM<span>FLOW</span></div><small className="muted">{gym?.name || 'Owner workspace'}</small></div><button className="logout" onClick={logout}>Log out</button></header>
    <nav className="app-nav">{nav.map(([id, icon, label]) => <button key={id} className={page === id ? 'nav-item active' : 'nav-item'} onClick={() => setPage(id)}><span>{icon}</span>{label}</button>)}</nav>

    {page === 'dashboard' && <section className="page-content">
      <div className="welcome"><p className="eyebrow">OWNER DASHBOARD</p><h1>{gym?.name || 'Your Gym'}</h1><p className="muted">Here's what's happening today.</p></div>
      <div className="stats-grid">
        <article className="stat-card"><p>Total members</p><h2>{stats.members}</h2></article>
        <article className="stat-card"><p>Today's attendance</p><h2>{stats.attendance}</h2></article>
        <article className="stat-card"><p>Today's collection</p><h2>{money(stats.collections)}</h2></article>
        <article className="stat-card"><p>Expiring / expired</p><h2>{stats.expiring}</h2></article>
      </div>
      <section className="panel"><p className="eyebrow">QUICK ACTIONS</p><h2>Manage your gym</h2><div className="quick-actions"><button onClick={openAddMember}>＋ Add member</button><button onClick={() => setPage('attendance')}>✓ Take attendance</button><button onClick={() => setPage('payments')}>₹ View payments</button></div></section>
      <section className="panel"><p className="eyebrow">REVENUE ANALYTICS</p><h2>Last 6 months</h2><div className="analytics-bars">{monthBars.map(m => <div className="analytics-bar" key={m.key}><strong>{money(m.total)}</strong><div className="bar-track"><i style={{ height: `${Math.max(3, m.total / maxRevenue * 100)}%` }} /></div><small>{m.label}</small></div>)}</div><p className="muted tiny">Based on payments recorded in GymFlow.</p></section>
      <section className="panel"><p className="eyebrow">MEMBERSHIP ALERTS</p><h2>Expiring soon or expired</h2>{alertMembers.length ? alertMembers.slice(0, 12).map(m => <div className="alert-member" key={m.id}><div><strong>{m.name}</strong><small>{status(m.expiry_date)} · {m.expiry_date}</small></div><button className="small-button" onClick={() => sendWhatsApp(m, status(m.expiry_date) === 'Expired' ? 'expired' : 'renewal')}>WhatsApp</button></div>) : <p className="muted">No membership alerts right now.</p>}</section>
    </section>}

    {page === 'members' && <section className="page-content"><div className="section-heading"><div><p className="eyebrow">GYM DATABASE</p><h1>Members</h1><p className="muted">Add, search and manage memberships.</p></div><button className="primary-button" onClick={openAddMember}>＋ Add member</button></div>
      <input className="search-input" value={memberSearch} onChange={e => setMemberSearch(e.target.value)} placeholder="Search name or phone..." />
      {memberMessage && !memberModal && <p className="message">{memberMessage}</p>}
      {shownMembers.length === 0 ? <div className="empty-state"><h3>No members found</h3><p className="muted">Add your first member or change your search.</p></div> : <div className="member-list">{shownMembers.map(m => <article className="member-card" key={m.id}>
        <div className="member-main"><div className="member-avatar">{(m.name || '?').charAt(0).toUpperCase()}</div><div className="member-info"><h3>{m.name}</h3><p>{m.phone} · {m.plan}</p><small>Expires: {m.expiry_date}</small></div><span className={`status-pill ${status(m.expiry_date).toLowerCase().replaceAll(' ', '-')}`}>{status(m.expiry_date)}</span></div>
        <div className="member-bottom"><strong>{money(m.fee)}</strong><div><button className="small-button pay-button" onClick={() => openPayment(m)}>Pay</button><button className="small-button" onClick={() => sendWhatsApp(m, status(m.expiry_date) === 'Expired' ? 'expired' : 'renewal')}>WhatsApp</button><button className="small-button" onClick={() => openEditMember(m)}>Edit</button><button className="small-button danger-button" onClick={() => deleteMember(m)}>Delete</button></div></div>
      </article>)}</div>}
      <button className="secondary-button" onClick={exportMembers}>↓ Export members CSV</button>
    </section>}

    {page === 'attendance' && <section className="page-content"><div className="welcome"><p className="eyebrow">DAILY CHECK-IN</p><h1>Attendance</h1><p className="muted">{stats.attendance} members checked in today.</p></div>
      <input className="search-input" value={attendanceSearch} onChange={e => setAttendanceSearch(e.target.value)} placeholder="Find a member..." />
      {attendanceMessage && <p className="message">{attendanceMessage}</p>}
      <div className="attendance-list">{shownAttendance.map(m => <div className="attendance-row" key={m.id}><div className="attendance-member-info"><strong>{m.name}</strong><small>{m.phone} · {m.plan}</small></div>{checkedIn.has(m.id) ? <span className="checked-in-label">✓ Checked in</span> : <button className="checkin-button" disabled={attendanceLoading === m.id} onClick={() => checkIn(m)}>{attendanceLoading === m.id ? 'Saving...' : 'Check in'}</button>}</div>)}{shownAttendance.length === 0 && <p className="muted">No members found.</p>}</div>
    </section>}

    {page === 'payments' && <section className="page-content"><div className="section-heading"><div><p className="eyebrow">PAYMENT RECORDS</p><h1>Payments</h1><p className="muted">Latest {payments.length} recorded payments.</p></div><button className="secondary-button" onClick={exportPayments}>↓ Export CSV</button></div>
      <input className="search-input" value={paymentSearch} onChange={e => setPaymentSearch(e.target.value)} placeholder="Search by member..." />
      {paymentMessage && <p className="message">{paymentMessage}</p>}
      <div className="payment-list">{shownPayments.lengt