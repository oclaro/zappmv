# zappmv

Grocery delivery MVP for Malé, Maldives. Customers can register with email and password, order groceries in MVR with cash on delivery, and track fulfillment. Picker, driver, admin, and superadmin views use database-backed rules.

## Supabase

1. Create a dedicated Supabase project in Mumbai (ap-south-1) and run [the schema](supabase/schema.sql) and then [the catalog migration](supabase/catalog_merchandising.sql) once in the SQL editor. This creates the tables, role checks, and sample groceries.
2. Enable email/password sign-in and email confirmation. In Authentication URL Configuration, set Site URL to your production Vercel URL and add that same origin as an allowed redirect. Add `http://localhost:5173` for local email link testing. Configure custom SMTP before sending confirmation and reset emails to customers.
3. Register the first owner through zappmv and confirm the email. Run the following once in the Supabase SQL editor using that confirmed address.

```sql
update public.profiles p
set role = 'superadmin'
from auth.users u
where p.id = u.id
  and u.email = 'replace-with-confirmed-owner@example.com'
  and u.email_confirmed_at is not null
returning p.email, p.role;
```

Sign in with that account and use **Account roles** to assign staff access after staff register. Sign out and back in or click **Refresh** to see role changes. Use separate Supabase projects for production and any preview where you want to test with disposable data.

## Vercel

1. Import this GitHub repository in Vercel and select the Vite preset.
2. Set `VITE_SUPABASE_URL` to the Supabase project URL and `VITE_SUPABASE_PUBLISHABLE_KEY` to its publishable key. These values are used in browser code. Keep secret and service-role keys out of the repository and Vercel client variables.
3. Deploy. Finish the Supabase redirect setup using the deployed URL, then test registration, email confirmation, and checkout.

## Local development

Copy `.env.example` to `.env.local` and fill in the two public Supabase values. Then run `npm ci` and `npm run dev`. Use `npm run build` to check the production bundle.

New signups get the customer role. Pickers claim new orders and pack them. Drivers claim packed orders before seeing the delivery address. Admins manage stock and prices. Superadmins also manage team roles and delivery fees. Orders and catalog changes live in Supabase. The basket stays on the customer's device.


## Storefront merchandising and footer

New Arrivals shows in-stock products added in the past 30 days. In Admin, enter the checkout price in Price and a higher, genuine regular price in Regular price to feature an in-stock product in Offers. Clear the regular price to end the offer.

Edit [support.js](support.js) to publish the store phone, email, verified social links, and approved return and refund terms. The Privacy panel describes the current app data flow and should be reviewed against the store’s full privacy policy before launch.

