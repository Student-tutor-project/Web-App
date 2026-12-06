# Student Tutor website

A Singapore marketplace where parents book checked student tutors. A landing page with a live 3D conference room (three.js), a booking page for parents and tutors, tutor checks for the team, a guardian consent page, and a community centres programme. Static Vite site on Vercel, with Supabase for accounts, data, files and one Edge Function.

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
| `book.html`, `src/book-page.js` | Parents browse tutors (signed out too), book and cancel; tutors fill in their profile, grades per subject, open hours and guardian consent |
| `admin.html`, `src/admin-page.js` | The team's tutor checks (admins only, password + authenticator code; see `../supabase/ADMIN-AUTH.md`) |
| `consent.html`, `src/consent-page.js` | The private link a guardian opens to agree for a tutor aged 13 to 17 |
| `volunteer.html`, `src/volunteer-page.js` | Student volunteers keep a profile, form VIA groups, apply to centre roles, and log the hours the centre then confirms |
| `centres.html`, `centre.html` | The founding centres pitch, and the centre dashboard: centre login with a single-use access code, roles (with a photo), applications, head counts, VIA hours and the impact summary. Live for centre staff once `20261130120000_centre_dashboard.sql` is run; `?demo` runs it on sample data |
| `safety.html` | Safety, privacy and terms (draft, needs a lawyer's review) |
| `../supabase/migrations/` | Every database table, rule (RLS) and function, in order. Files dated 20261126 are already live; later ones say at the top whether they have been run |
| `../supabase/functions/report-cards/` | Edge Function: OpenCerts check, AI report card check, and the daily deletion job (setup in `../supabase/VERIFICATION.md`) |

## Accounts (Supabase Auth)

Log in, and the top bar's Teach with us and Book a tutor (which open sign-up with the role preselected),
use Supabase Auth with email and password, in the **Student Tutors** project (`jyznsezzathcxoutpglt`).
Sign-up saves the name and role (`parent` or `tutor`) in the user's metadata. When someone is signed in,
the bar shows Log out, and the two bar buttons go straight to booking or the tutor section.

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

## Where a booking goes

Every Book button on the homepage opens `book.html`. Parents can look at checked tutors and their
free hours before signing up, then log in to book a real tutor's open hour, which is saved in
Supabase (`book_slot` / `cancel_booking`). All lessons are online, on the tutor's own Meet or Zoom
link. The parent and tutor get an email when a lesson is booked or cancelled, once the email setup
in `../supabase/README.md` is done. There are no in-app payments and no reviews.

## Placeholders to replace before launch

- Email `hello@studenttutor.example`, WhatsApp `+65 0000 0000`, Instagram `@studenttutor`
  (in `index.html`, footer and the mailto links)
- Starting prices S$20 (primary) and S$30 (secondary), in `index.html` and the meta description
- The same email and WhatsApp number also appear in `book.html`, `centres.html`, `centre.html`,
  `consent.html`, `safety.html`, `src/book-page.js` and `src/centre-page.js`. Search for
  `studenttutor.example` and `6500000000` to catch them all

## Testing the fallback

Open `/?nostage`: the page shows the poster with all copy readable, and the seat signs are hidden (the bar's buttons still open sign-up and log in).

## Rebuilding the room pieces

```bash
"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b -P ../assets/blender/build_room.py
```

The plan for the rest of the site and the hero animation is in `../copy/site-plan.md`.
