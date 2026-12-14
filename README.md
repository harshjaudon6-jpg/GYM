# GymFlow-New (starter)

A fresh React + Vite owner portal connected to the new Supabase project.

## 1. Requirements
- Node.js 20 or newer
- npm

## 2. Configure
1. Copy `.env.example` to `.env`.
2. In `.env`, set `VITE_SUPABASE_PUBLISHABLE_KEY` to the project's **publishable** key from Supabase.
3. Keep the Supabase URL as shown unless the project changes.

The publishable key is intended for browser use. Never put a Supabase service-role or secret key in this frontend.

## 3. Run locally
```bash
npm install
npm run dev
```
Open the local URL printed by Vite (usually http://localhost:5173).

## 4. Auth redirect configuration
In Supabase Dashboard → Authentication → URL Configuration:
- Set Site URL to your deployed app URL when you deploy.
- Add `http://localhost:5173/**` to Redirect URLs for local testing.
- Add the deployed app URL (for example `https://your-domain.example/**`) after deployment.

For signup, Supabase may require email confirmation depending on the project's Auth settings. The owner signup stores `gym_name` in user metadata; the database trigger creates the gym profile.

## 5. Current scope
Included: owner signup, email/password login, password reset email, session persistence, logout, gym profile loading, dashboard summary cards.

Next: build members, attendance, payments, expiry management, CSV export, WhatsApp workflows, and the separate member-facing experience.

## Important
This is an initial development starter, not a production-ready launch. Test email confirmation and password reset in the Supabase project before inviting real gyms. Configure a custom SMTP sender before public launch.
