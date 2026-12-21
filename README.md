# Proford Enterprise LLC – one-page website

Static site: no server, database or build step. Upload the whole folder to any web host
(cPanel/Hostinger/GoDaddy File Manager, Netlify, Cloudflare Pages, GitHub Pages) so that
`index.html` sits in the site root for profordusa.com.

## Files
- `index.html` – all content (Home, About Us, Services, Contact Us)
- `css/style.css` – design and responsive layout
- `js/main.js` – menu, parallax, scroll effects, contact form
- `images/` – logo mark, favicon and CEO photo

## Contact form (sends email, no backend)
The form uses FormSubmit (https://formsubmit.co), a free form-to-email service.
Messages go to **info@profordusa.com**.

**One-time activation:** the first time someone submits the form on the live site,
FormSubmit emails info@profordusa.com an "Activate Form" link. Click it once and every
message after that is delivered straight to the inbox. Visitors' replies go to the
email they typed (reply-to is set automatically).

To send to a different address (for example a Gmail account), change it in two places:
1. `js/main.js` – the `FORM_EMAIL` value near the top
2. `index.html` – the `action="https://formsubmit.co/info@profordusa.com"` on the form

## Photos
Service and background photos are real photographs from Pexels (free for commercial use,
no attribution required). They are saved in the `images/` folder, so the site does not depend
on any outside image server. Originals:

| Section | Pexels photo |
|---|---|
| Hero | https://www.pexels.com/photo/8143675/ |
| Band / Epoxy Flooring | https://www.pexels.com/photo/36230779/ |
| Auto Detailing | https://www.pexels.com/photo/14615262/ |
| Pressure Cleaning | https://www.pexels.com/photo/5652626/ |
| Janitorial | https://www.pexels.com/photo/6197108/ |
| Residential & Commercial | https://www.pexels.com/photo/6195125/ |
| Landscaping / Offer band | https://www.pexels.com/photo/33350017/ |
