# Try the redesign locally (before pushing)

1. Install Node.js 22 (see `.nvmrc`), then in this folder run:
   `npm install`
2. Start it: `npm run dev` and open the address it prints (usually http://localhost:5173).
   - Without a `.env.local` you see the sample-data preview with the new design.
   - To test login/booking/payment, copy `.env.example` to `.env.local` and set
     `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (publishable key only).
3. Before pushing: `npm run check` (lint + tests + build).

What to look at: the 3D ticket in the hero (move the mouse, scroll), tilting event cards,
the ticker under the hero, page transitions, the sign-in page, and the inner pages.
If something looks off, note the page and what you see.
