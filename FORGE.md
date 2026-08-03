# FORGE.md — Lauren Davis Photography

Authoritative context for the coder. Read this BEFORE editing. Keep it updated when
something surprises you (add a one-line gotcha) — the app teaches its own coder.

## What this is
A warm, editorial photography website: public landing page, an owner **/admin**, private
per-client **galleries**, a contact form, and a manager Forge board — for photographer Lauren.

## Stack & files
- **Single-file FastAPI + SQLite** (plain SQL, no ORM). Python. Pillow (PIL) for images.
- **Editable files** (only these): `webapp.py` (the whole FastAPI app — routes + logic),
  `index.html` (public landing), `admin.html` (owner admin), `gallery.html` (private client gallery).
- The `.html` files are served **raw** via `_page()` → `HTMLResponse(read_text)`. They are
  **static HTML + client-side JS**: markup goes in the `.html`, and it fetches data with JS from
  `/api/*`. Server logic/endpoints go in `webapp.py`.
- **Do not touch** other files. **Add no dependencies.**

## Data model (fmi is plain SQL; use the `q(sql, params)` read + `execw(sql, params)` write helpers)
- `content(key, value, updated_at)` — **owner-editable page text**, keyed. Keys come from
  `DEFAULT_CONTENT` (e.g. `site_title, hero_heading, hero_sub, intro_body, about_heading,
  about_body, gallery_heading, services_heading, svc1_name…svc4_name`, `commission_box_text`).
  Read at `GET /api/content`; edited in `/admin`. **If copy should be owner-editable, make it a
  content key — don't hardcode it in index.html.**
- `photos(id, filename, original_name, caption, section='gallery', sort, w, h, created_at)` —
  public portfolio images; served at `/media/{filename}`; listed at `GET /api/photos`.
- `enquiry(id, name, email, phone, service, message, ip, emailed, created_at)` — contact-form
  submissions (`POST /api/contact`); shown in the /admin Enquiries tab.
- `gallery(id, slug UNIQUE, name, code, welcome, event_date, created_at)` +
  `gallery_photo(id, gallery_id, filename, original_name, caption, sort, w, h, orig_filename,
  created_at)` — **private client galleries** at `/gallery/{slug}`, unlocked by an access `code`
  (HMAC-signed cookie), served ONLY via the code-checked `/api/gallery/*` routes.
- `feature_request` + `feature_attempt` — the Forge board (in /admin), incl. `restatement`.

## Conventions
- **Public endpoints are `/api/*`; owner endpoints are `/admin/api/*`.** `/admin` is gated by
  **Cloudflare Access** (owner only) — don't add your own auth for it.
- **Styling**: warm editorial theme — **Cormorant serif**, browser-following light/dark
  (`@media (prefers-color-scheme: dark)`). Match it; reuse existing classes; don't restyle wholesale.
- **Images**: every upload keeps an untouched full-res `orig_filename` beside a downscaled web
  copy; downloads serve the original; deletes remove BOTH.
- **Private galleries**: files live under `data/private/` and are served ONLY through the
  code-checked `/api/gallery/*` routes. **NEVER** expose them via `/media` or `/api/photos`.

## Gotchas (do not repeat)
- Use `q()`/`execw()`, not raw sqlite3. Money/dates are TEXT/REAL; statuses are strings.
- Don't hardcode copy that belongs in the `content` table.
- Don't leak private gallery files through public routes. Add no deps.
