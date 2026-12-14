import { useEffect, useState } from 'react'
import { supabase } from './supabase'

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
const blankMember = { name: '', phone: '', plan: 'Monthly', fee: '', start_date: today(), expiry_date: '', notes: '' }
const monthsFor = plan => plan === 'Quarterly' ? 3 : plan === 'Half-yearly' ? 6 : plan === 'Yearly' ? 12 : 1
const money = amount => `₹${Number(amount || 0).toLocaleString('en-IN')}`

function addMonths(date, months) {
  const value = new Date(`${date}T12:00:00`)
  value.setMonth(value.getMonth() + months)
  return value.toLocaleDateString('en-CA')
}

function status(expiry) {
  if (!expiry) return 'Unknown'
  if (expiry < today()) return 'Expired'
  if (expiry === today()) return 'Expires today'
  return 'Active'
}

export default function App() {
  const [session, setSession] = useState(null)
  const [gym, setGym] = useState(null)
  const [mode, setMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [gymName, setGymName] = useState('')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')

  const [members, setMembers] = useState([])
  const [attendance, setAttendance] = useState([])
  const [payments, setPayments] = useState([])
  const [stats, setStats] = useState({ members: 0, attendance: 0, collections: 0, expiring: 0 })

  const [memberSearch, setMemberSearch] = useState('')
  const [attendanceSearch, setAttendanceSearch] = useState('')
  const [paymentSearch, setPaymentSearch] = useState('')
  const [attendanceMessage, setAttendanceMessage] = useState('')
  const [attendanceLoading, setAttendanceLoading] = useState('')

  const [showMemberForm, setShowMemberForm] = useState(false)
  const [editingMember, setEditingMember] = useState(null)
  const [memberForm, setMemberForm] = useState(blankMember)
  const [memberLoading, setMemberLoading] = useState(false)
  const [memberMessage, setMemberMessage] = useState('')

  const [showPaymentForm, setShowPaymentForm] = useState(false)
  const [paymentMember, setPaymentMember] = useState(null)
  const [paymentAmount, setPaymentAmount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('Cash')
  const [paymentLoading, setPaymentLoading] = useState(false)
  const [paymentMessage, setPaymentMessage] = useState('')

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => setSession(nextSession))
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (session) loadDashboard()
    else {
      setGym(null)
      setMembers([])
      setAttendance([])
      setPayments([])
    }
  }, [session])

  async function loadDashboard() {
    const { data: gymData, error } = await supabase.from('gyms').select('*').eq('owner_id', session.user.id).maybeSingle()
    if (error) { setMessage(error.message); return }
    setGym(gymData)
    if (!gymData) return

    const day = today()
    const nextWeek = new Date(Date.now() + 7 * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
    const [memberCount, todayRows, dailyPayments, expiringRows] = await Promise.all([
      supabase.from('members').select('id', { count: 'exact', head: true }).eq('gym_id', gymData.id),
      supabase.from('attendance').select('id, member_id, checked_in_at').eq('gym_id', gymData.id).eq('attendance_date', day),
      supabase.from('payments').select('amount').eq('gym_id', gymData.id).gte('paid_at', `${day}T00:00:00+05:30`).lt('paid_at', `${day}T23:59:59+05:30`),
      supabase.from('members').select('id', { count: 'exact', head: true }).eq('gym_id', gymData.id).gte('expiry_date', day).lte('expiry_date', nextWeek)
    ])
    if (todayRows.error) setAttendanceMessage(todayRows.error.message)
    setAttendance(todayRows.data || [])
    setStats({
      members: memberCount.count || 0,
      attendance: todayRows.data?.length || 0,
      collections: (dailyPayments.data || []).reduce((sum, row) => sum + Number(row.amount), 0),
      expiring: expiringRows.count || 0
    })
    await Promise.all([loadMembers(gymData.id), loadPayments(gymData.id)])
  }

  async function loadMembers(gymId = gym?.id) {
    if (!gymId) return
    const { data, error } = await supabase.from('members').select('*').eq('gym_id', gymId).order('created_at', { ascending: false })
    if (error) setMemberMessage(error.message)
    else setMembers(data || [])
  }

  async function loadPayments(gymId = gym?.id) {
    if (!gymId) return
    const { data, error } = await supabase.from('payments').select('id, amount, method, paid_at, members(name, phone)').eq('gym_id', gymId).order('paid_at', { ascending: false }).limit(100)
    if (error) setPaymentMessage(error.message)
    else setPayments(data || [])
  }

  async function handleAuth(event) {
    event.preventDefault()
    setLoading(true)
    setMessage('')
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

  async function logout() {
    await supabase.auth.signOut()
    setGym(null)
  }

  function openAddMember() {
    setEditingMember(null)
    setMemberForm({ ...blankMember, start_date: today() })
    setMemberMessage('')
    setShowMemberForm(true)
  }

  function openEditMember(member) {
    setEditingMember(member)
    setMemberForm({ name: member.name || '', phone: member.phone || '', plan: member.plan || 'Monthly', fee: String(member.fee ?? ''), start_date: member.start_date || today(), expiry_date: member.expiry_date || '', notes: member.notes || '' })
    setMemberMessage('')
    setShowMemberForm(true)
  }

  function updateMember(field, value) {
    setMemberForm(current => ({ ...current, [field]: value }))
  }

  function choosePlan(plan) {
    const start = memberForm.start_date || today()
    setMemberForm(current => ({ ...current, plan, expiry_date: addMonths(start, monthsFor(plan)) }))
  }

  async function saveMember(event) {
    event.preventDefault()
    if (!gym?.id) return
    setMemberLoading(true)
    setMemberMessage('')
    const payload = { gym_id: gym.id, name: memberForm.name.trim(), phone: memberForm.phone.trim(), plan: memberForm.plan, fee: Number(memberForm.fee || 0), start_date: memberForm.start_date, expiry_date: memberForm.expiry_date, notes: memberForm.notes.trim() }
    const result = editingMember
      ? await supabase.from('members').update(payload).eq('id', editingMember.id).eq('gym_id', gym.id)
      : await supabase.from('members').insert(payload)
    setMemberLoading(false)
    if (result.error) { setMemberMessage(result.error.message); return }
    setShowMemberForm(false)
    setEditingMember(null)
    await loadDashboard()
  }

  async function deleteMember(member) {
    if (!window.confirm(`Delete ${member.name} from your member list?`)) return
    const { error } = await supabase.from('members').delete().eq('id', member.id).eq('gym_id', gym.id)
    if (error) setMemberMessage(error.message)
    else await loadDashboard()
  }

  async function checkIn(member) {
    setAttendanceLoading(member.id)
    setAttendanceMessage('')
    const { error } = await supabase.from('attendance').insert({ gym_id: gym.id, member_id: member.id })
    setAttendanceLoading('')
    if (error) {
      setAttendanceMessage(error.code === '23505' ? 'This member is already checked in today.' : error.message)
      return
    }
    await loadDashboard()
    setAttendanceMessage(`${member.name} checked in successfully.`)
  }

  function openPayment(member) {
    setPaymentMember(member)
    setPaymentAmount(String(member.fee || ''))
    setPaymentMethod('Cash')
    setPaymentMessage('')
    setShowPaymentForm(true)
  }

  async function savePayment(event) {
    event.preventDefault()
    if (!paymentMember || Number(paymentAmount) <= 0) { setPaymentMessage('Enter a valid payment amount.'); return }
    setPaymentLoading(true)
    setPaymentMessage('')
    const { error } = await supabase.rpc('record_membership_payment', { p_member_id: paymentMember.id, p_amount: Number(paymentAmount), p_method: paymentMethod })
    setPaymentLoading(false)
    if (error) { setPaymentMessage(error.message); return }
    setShowPaymentForm(false)
    setPaymentMember(null)
    await loadDashboard()
  }

  const checkedIn = new Set(attendance.map(row => row.member_id))
  const filteredMembers = members.filter(member => member.name.toLowerCase().includes(memberSearch.toLowerCase()) || (member.phone || '').includes(memberSearch))
  const filteredAttendance = members.filter(member => member.name.toLowerCase().includes(attendanceSearch.toLowerCase()) || (member.phone || '').includes(attendanceSearch))
  const filteredPayments = payments.filter(row => (row.members?.name || '').toLowerCase().includes(paymentSearch.toLowerCase()) || (row.members?.phone || '').includes(paymentSearch))

  if (!session) return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="brand">GYM<span>FLOW</span></div>
        <p className="eyebrow">GYM MANAGEMENT, SIMPLIFIED</p>
        <h1>{mode === 'signup' ? 'Create your gym account' : 'Welcome back'}</h1>
        <p className="muted">{mode === 'signup' ? 'Start managing your gym smarter.' : 'Sign in to your owner dashboard.'}</p>
        <form onSubmit={handleAuth}>
          {mode === 'signup' && <label>Gym name<input value={gymName} onChange={event => setGymName(event.target.value)} placeholder="Your gym name" required /></label>}
          <label>Email address<input type="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="you@example.com" required /></label>
          <label>Password<input type="password" value={password} onChange={event => setPassword(event.target.value)} placeholder="At least 6 characters" minLength={6} required /></label>
          <button disabled={loading}>{loading ? 'Please wait...' : mode === 'signup' ? 'Create account' : 'Sign in'}</button>
        </form>
        {mode === 'login' && <button className="text-button" onClick={resetPassword}>Forgot password?</button>}
        {message && <p className="message">{message}</p>}
        <p className="switch-mode">{mode === 'signup' ? 'Already have an account?' : "Don't have an account?"} <button className="text-button" onClick={() => { setMode(mode === 'signup' ? 'login' : 'signup'); setMessage('') }}>{mode === 'signup' ? 'Sign in' : 'Create account'}</button></p>
      </section>
    </main>
  )

  return (
    <main className="dashboard">
      <header className="topbar"><div className="brand">GYM<span>FLOW</span></div><button className="logout" onClick={logout}>Log out</button></header>
      <section className="welcome"><p className="eyebrow">OWNER DASHBOARD</p><h1>{gym?.name || 'Your Gym'}</h1><p className="muted">Here's what's happening today.</p></section>

      <section className="stats-grid">
        <article className="stat-card"><p>Total members</p><h2>{stats.members}</h2></article>
        <article className="stat-card"><p>Today's attendance</p><h2>{stats.attendance}</h2></article>
        <article className="stat-card"><p>Today's collection</p><h2>{money(stats.collections)}</h2></article>
        <article className="stat-card"><p>Expiring in 7 days</p><h2>{stats.expiring}</h2></article>
      </section>

      <section className="attendance-section">
        <div className="section-heading"><div><p className="eyebrow">DAILY CHECK-IN</p><h2>Attendance</h2><p className="muted">{stats.attendance} members checked in today.</p></div></div>
        <input className="search-input" value={attendanceSearch} onChange={event => setAttendanceSearch(event.target.value)} placeholder="Find a member to check in..." />
        {attendanceMessage && <p className="message">{attendanceMessage}</p>}
        <div className="attendance-list">
          {filteredAttendance.map(member => <div className="attendance-row" key={member.id}><div className="attendance-member-info"><strong>{member.name}</strong><small>{member.phone}</small></div>{checkedIn.has(member.id) ? <span className="checked-in-label">✓ Checked in</span> : <button className="checkin-button" disabled={attendanceLoading === member.id} onClick={() => checkIn(member)}>{attendanceLoading === member.id ? 'Saving...' : 'Check in'}</button>}</div>)}
          {filteredAttendance.length === 0 && <p className="muted">No members found.</p>}
        </div>
      </section>

      <section className="members-section">
        <div className="section-heading"><div><p className="eyebrow">GYM DATABASE</p><h2>Members</h2><p className="muted">Add, find and manage your gym members.</p></div><button className="primary-button" onClick={openAddMember}>+ Add member</button></div>
        <input className="search-input" value={memberSearch} onChange={event => setMemberSearch(event.target.value)} placeholder="Search by name or phone..." />
        {memberMessage && !showMemberForm && <p className="message">{memberMessage}</p>}
        {filteredMembers.length === 0 ? <div className="empty-state"><h3>{memberSearch ? 'No matching members' : 'No members added yet'}</h3><p className="muted">{memberSearch ? 'Try another name or phone number.' : 'Add your first member to start your gym database.'}</p></div> :
          <div className="member-list">{filteredMembers.map(member => <article className="member-card" key={member.id}>
            <div className="member-main"><div className="member-avatar">{(member.name || '?').charAt(0).toUpperCase()}</div><div className="member-info"><h3>{member.name}</h3><p>{member.phone} · {member.plan}</p><small>Expires: {member.expiry_date}</small></div><span className={`status-pill ${status(member.expiry_date).toLowerCase().replaceAll(' ', '-')}`}>{status(member.expiry_date)}</span></div>
            <div className="member-bottom"><span>{money(member.fee)}</span><div><button className="small-button pay-button" onClick={() => openPayment(member)}>Pay</button><button className="small-button" onClick={() => openEditMember(member)}>Edit</button><button className="small-button danger-button" onClick={() => deleteMember(member)}>Delete</button></div></div>
          </article>)}</div>}
      </section>

      <section className="payments-section">
        <div className="section-heading"><div><p className="eyebrow">PAYMENT RECORDS</p><h2>Payments</h2><p className="muted">Latest 100 recorded payments.</p></div></div>
        <input className="search-input" value={paymentSearch} onChange={event => setPaymentSearch(event.target.value)} placeholder="Search payments by member..." />
        {paymentMessage && !showPaymentForm && <p className="message">{paymentMessage}</p>}
        <div className="payment-list">{filteredPayments.length === 0 ? <p className="muted">No payments recorded yet.</p> : filteredPayments.map(row => <article className="payment-row" key={row.id}><div><strong>{row.members?.name || 'Member'}</strong><small>{row.members?.phone || ''} · {row.method} · {new Date(row.paid_at).toLocaleString('en-IN')}</small></div><strong>{money(row.amount)}</strong></article>)}</div>
      </section>

      {showMemberForm && <div className="modal-backdrop" onClick={event => { if (event.target === event.currentTarget) setShowMemberForm(false) }}>
        <section className="member-modal"><div className="modal-heading"><div><p className="eyebrow">MEMBER DETAILS</p><h2>{editingMember ? 'Edit member' : 'Add new member'}</h2></div><button className="close-button" onClick={() => setShowMemberForm(false)}>×</button></div>
          <form onSubmit={saveMember}>
            <label>Full name<input value={memberForm.name} onChange={event => updateMember('name', event.target.value)} placeholder="Member's name" maxLength={80} required /></label>
            <label>Phone number<input type="tel" value={memberForm.phone} onChange={event => updateMember('phone', event.target.value)} placeholder="10-digit mobile number" minLength={5} maxLength={20} required /></label>
            <div className="form-two"><label>Membership plan<select value={memberForm.plan} onChange={event => choosePlan(event.target.value)}><option>Monthly</option><option>Quarterly</option><option>Half-yearly</option><option>Yearly</option></select></label><label>Fee (₹)<input type="number" min="0" step="1" value={memberForm.fee} onChange={event => updateMember('fee', event.target.value)} placeholder="e.g. 1500" required /></label></div>
            <div className="form-two"><label>Start date<input type="date" value={memberForm.start_date} onChange={event => updateMember('start_date', event.target.value)} required /></label><label>Expiry date<input type="date" value={memberForm.expiry_date} onChange={event => updateMember('expiry_date', event.target.value)} required /></label></div>
            <label>Notes (optional)<textarea value={memberForm.notes} onChange={event => updateMember('notes', event.target.value)} placeholder="Any useful notes..." rows="3" /></label>
            {memberMessage && <p className="message">{memberMessage}</p>}
            <button className="primary-button full-button" disabled={memberLoading}>{memberLoading ? 'Saving...' : editingMember ? 'Save changes' : 'Add member'}</button>
          </form>
        </section>
      </div>}

      {showPaymentForm && paymentMember && <div className="modal-backdrop" onClick={event => { if (event.target === event.currentTarget) setShowPaymentForm(false) }}>
        <section className="member-modal"><div className="modal-heading"><div><p className="eyebrow">MEMBERSHIP PAYMENT</p><h2>Record payment</h2><p className="muted">{paymentMember.name} · {paymentMember.plan}</p></div><button className="close-button" onClick={() => setShowPaymentForm(false)}>×</button></div>
          <form onSubmit={savePayment}><label>Amount (₹)<input type="number" min="1" step="0.01" value={paymentAmount} onChange={event => setPaymentAmount(event.target.value)} required /></label>
            <label>Payment method<select value={paymentMethod} onChange={event => setPaymentMethod(event.target.value)}><option>Cash</option><option>UPI</option><option>Card</option><option>Bank transfer</option></select></label>
            <p className="muted">This records the payment and renews the member's plan for its full duration. Enter the full membership fee.</p>
            {paymentMessage && <p className="message">{paymentMessage}</p>}
            <button className="primary-button full-button" disabled={paymentLoading}>{paymentLoading ? 'Saving...' : 'Save payment'}</button>
          </form>
        </section>
      </div>}
    </main>
  )
}
