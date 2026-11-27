# First Evently administrator

The admin panel is available at `/admin` and is guarded by a server-read `profiles.role = 'admin'` check. User and event changes call the existing admin RPC functions; normal users cannot assign themselves the admin role from the browser. The connected Evently database currently has no admin profile.

## Assign the first administrator

1. Create a normal Evently account using the email address that will belong to the project owner/administrator.
2. Sign in to the Supabase Dashboard as the project owner and open SQL Editor.
3. Replace `OWNER_EMAIL@example.com` in the statement below with the exact email used for the account. Run it once:

```sql
update public.profiles as p
set role = 'admin'
from auth.users as u
where u.id = p.id
  and lower(u.email) = lower('OWNER_EMAIL@example.com');
```

4. Confirm that exactly one profile row was updated. Sign out and sign back in to refresh the user's session, then open `/admin`.

Run this only from the trusted Supabase SQL Editor as the project owner. Do not expose the SQL operation through a public page or client-side function. Do not assign admin to an account unless you control that mailbox and account.

## Admin capabilities

- Review accounts and change a user's role between `user` and `organizer`.
- Review event status, currency, organizer, and ticket totals.
- Open an event's bookings and issue a full or partial refund for a confirmed paid booking; the ticket is cancelled only after the full payment amount has been refunded.
- Cancel an event after its paid bookings have been refunded.

The admin RPC layer protects admin records and refuses role changes that would alter an administrator account. Payment transaction details and Stripe credentials are intentionally not exposed in this panel.
