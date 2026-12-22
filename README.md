# Proford Enterprise LLC website

One-page parallax website for **profordusa.com** with a built-in content manager.

- **Website:** `https://profordusa.com/`
- **Admin panel:** `https://profordusa.com/admin` (login: `info@profordusa.com` + the password set at install)

## What the owner can change in the admin panel

| Tab | What it covers |
|---|---|
| Company details | Name, logo, phone numbers, email, website, address, footer text, Google title/description, share image |
| Home banner | Headline, intro, buttons, background photo, highlight numbers |
| About us | Story paragraphs, checklist, CEO name/photo/bio/quote, values, photo band |
| Services | Add, edit, hide, delete and reorder services, with photo, short and long text and "what's included" list |
| Special offer | Offer band text and photo, or hide it |
| Contact & form | Contact text, map, the email address form requests go to, thank-you message |
| Form requests | Every contact-form request, with status (new / contacted / done), search and CSV download |
| Login & password | Change the admin username and password |

Each service automatically gets its own card, "Read more" pop-up, "Get a Free Quote" button,
an option in the contact form's "Service needed" list and a line in the footer.

Contact-form requests are saved in the admin panel **and** emailed through
[FormSubmit](https://formsubmit.co) to the address set under *Contact & form*. The first time
a new address receives a request, FormSubmit sends an "Activate Form" email: click it once.

## How it is built

- Node.js + Express. The page is rendered on the server from `data/content.json` (good for Google).
- No database: content, form requests and the admin login are JSON files in `data/`;
  uploaded images go to `data/uploads/`. Every save keeps a backup in `data/backups/` (last 30).
- `public/` holds the CSS, JS and original photos. `views/index.ejs` is the page template.
- `data-default/content.json` is the starting content, copied to `data/` on first run.

## Install on the VPS (Docker)

```bash
cd /var/www/proford-website
git pull
cp .env.example .env && nano .env        # set ADMIN_PASSWORD
ss -tlnp | grep ':3070 ' || echo "3070 is free"
mkdir -p data && chown 1000:1000 data     # the container runs as user 1000
docker compose up -d --build
curl -I http://127.0.0.1:3070/
```

Then point Nginx at it with `deploy/nginx-profordusa.com.conf` (keeps the certbot SSL lines),
`nginx -t && systemctl reload nginx`.

The container only listens on `127.0.0.1:3070`, so it never touches ports 80/443 or other sites.
If 3070 is taken, set `PROFORD_PORT` in `.env` and change `proxy_pass` to match.

**The password in `.env` is only used the first time** (it is stored hashed in `data/admin.json`).
After that, change it in the admin panel. Forgot it? Set a new `ADMIN_PASSWORD` in `.env`, then
`rm data/admin.json && docker compose restart`.

## Updating the code

```bash
cd /var/www/proford-website && git pull && docker compose up -d --build
```

Content in `data/` is never overwritten by updates.

## Backups

Copy the `data/` folder. It holds everything the owner has changed.

## Run locally

```bash
npm install
ADMIN_PASSWORD=some-long-password npm start   # http://localhost:3000
```

## Photo credits

Photos are from Pexels (free to use): hero 8143675, epoxy 36230779, auto detailing 14615262,
pressure cleaning 5652626, janitorial 6197108, residential/commercial 6195125, landscaping 33350017.
