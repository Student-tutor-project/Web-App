# Student Tutor website

A free Singapore site where student volunteers tutor children at community centres and log VIA hours the centre confirms. A landing page with a live 3D conference room (three.js), the student volunteer page and profile, community-centre pages and dashboard, chat for accepted volunteers, and a team desk. There is no paid tutoring and no parent accounts. Static Vite site on Vercel, with Supabase for accounts, data and one Edge Function (centre emails).

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # static site in dist/, relative paths, works on any host
npm run preview    # check the built site over HTTP (never open dist/index.html as a file)
```

## Where things live

| Path | What it is |
|---|---|
| `index.html` | All page copy and sections |
| `src/main.js` | Smooth scroll; starts the account panel and the 3D room |
| `src/room.js` | The 3D room: layout, daylight, the ten chairs, the three choices and their floating signs, the scroll camera beats, the camera glide when a seat is chosen |
| `src/city.js` | The futuristic city outside the glass, built in code: towers, halo rings, sky bridges, gliding craft, clouds |
| `src/particles.js` | Dust in the sunlight |
| `src/account.js` | The Log in / Sign up panel, using Supabase Auth |
| `src/supabase.js` | The shared Supabase client (reads `.env`) |
| `src/style.css` | Brand tokens (top of file) and all layout |
| `public/model/room.glb` | Table, laptop and window frames, modelled in Blender by `../assets/blender/build_room.py` |
| `public/model/chair.glb` | The chair (Tripo H3.1 from a generated studio photo, simplified to 76k triangles, 0.7 MB), used for all ten seats |
| `public/img/hero.jpg` | The poster, a render of the room's first frame: shows instantly, and stays if 3D can't run |
| `inspect.html` | Dev-only model review page (not part of the build) |
| `admin.html`, `src/admin-page.js` | The team desk: centre access codes and centre checks (only accounts listed in `admins`) |
| `volunteer.html`, `src/volunteer-page.js`, `profile.html` | Student volunteers keep a profile, form VIA groups, apply to centre roles, and log the hours the centre then confirms |
| `centres.html`, `centre.html` | The founding centres pitch, and the centre dashboard: centre login with a single-use access code, roles (with a photo), applications, head counts, VIA hours and the impact summary. Live for centre staff once `20261130120000_centre_dashboard.sql` is run; `?demo` runs it on sample data |
| `safety.html` | Safety, privacy and terms (draft, needs a lawyer's review) |
| `../supabase/migrations/` | Every database table, rule (RLS) and function, in order. Files dated 20261126 are already live; later ones say at the top whether they have been run |
| `../supabase/functions/centre-emails/` | Edge Function: emails a centre's staff when the team says yes or no (setup in `../supabase/README.md`) |

## Accounts (Supabase Auth)

Log in and Sign up to volunteer use Supabase Auth with email and password, in the **Student Tutors**
project (`jyznsezzathcxoutpglt`). Sign-up saves the name and role in the user's metadata. Student
volunteers keep the original role label `tutor` so older accounts still work; centre staff sign up on
`centre.html` as `centre`. Centre access always comes from `org_members`, never from metadata.
When someone is signed in, the bar shows Log out.

Setup: copy `.env.example` to `.env` and fill in the project URL and publishable key
(Project Settings > API Keys). `.env` is not committed. On Vercel, add the same two variables.

In the Supabase dashboard (Authentication):
- **Email confirmation is on**, so new users must click a link before they can log in.
- **URL Configuration:** set the Site URL to the live site and add `http://localhost:5173` to Redirect
  URLs, so the confirmation link brings people back to the right place.
- **Email (SMTP):** the built-in sender is for testing only, with tight limits. Add your own SMTP
  provider before launch so confirmation emails reach parents reliably.

## Centre login

Centres can't sign up on their own. After the team has spoken to a centre, an admin runs
`select public.admin_create_centre_invite('their@email.sg');` in the SQL editor and sends the centre
the code it returns (`CTR-` and 8 characters, single use, 14 days). The centre opens `centre.html`,
creates an account with that email, logs in, and redeems the code with its details. The centre starts
as *waiting for our check*: it can post roles, but students see them only after
`select public.admin_set_centre_status('<centre id>', 'verified');`. Add more staff with
`admin_add_centre_staff`.

## What was removed

Parent accounts, the booking page, paid tutors and their grade checks, guardian consent links, booking
emails and the "how we make money" page are gone. `../supabase/migrations/20261206000000_remove_parent_matchmaking.sql`
drops their tables and functions; it is not run automatically. Run it by hand once the new site is live.

## Placeholders to replace before launch

- Email `hello@studenttutor.example`, WhatsApp `+65 0000 0000`, Instagram `@studenttutor`
  (in `index.html`, footer and the mailto links)
- The same email and WhatsApp number also appear in `centres.html`, `centre.html`,
  `safety.html`, `guidelines.html` and `src/centre-page.js`. Search for
  `studenttutor.example` and `6500000000` to catch them all

## Testing the fallback

Open `/?nostage`: the page shows the poster with all copy readable, and the seat signs are hidden (the bar's buttons still open sign-up and log in).

## Rebuilding the room pieces

```bash
"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b -P ../assets/blender/build_room.py
```

The plan for the rest of the site and the hero animation is in `../copy/site-plan.md`.
