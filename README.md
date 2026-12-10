# Growth Spark Co. Website

Production-ready marketing site for [Growth Spark Co.](https://www.growthsparkco.com) — business expansion capital for growing companies. The apex domain redirects to this www host.

## Tech Stack

- Next.js 15 (App Router)
- TypeScript
- Tailwind CSS v4
- Reusable React components

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Pages

| Route | Description |
|-------|-------------|
| `/` | Homepage with lead form |
| `/about` | Company overview |
| `/how-it-works` | Three-step process |
| `/faq` | Full FAQ |
| `/contact` | Contact info + lead form |
| `/privacy-policy` | Privacy Policy |
| `/terms` | Terms & Conditions |
| `/disclaimer` | Disclaimer |

## Lead Form API

`POST /api/lead` — validates submissions, forwards leads to the Zoho CRM function execute URL, and emails a notification. Zoho and email run in parallel. The visitor sees the thank-you response when either Zoho or the notification email accepts the lead. The API returns an error only when both fail, or when the lead is not captured at all (Zoho rejects it and the email is skipped or fails). An invalid form does not call either and still returns 400.

Before the request is sent, the form asks the visitor to press and hold a button for 2 seconds. The JSON body includes `humanHoldMs`. A missing or too-short hold is rejected with 400 and is not sent to Zoho or email. A hidden `gs_hp` field must be empty; a filled value is rejected the same way. A normal submission that includes the hold is unchanged.

### Environment variables

Copy `.env.example` to `.env.local`. Set the same variables in Vercel for production.

```bash
ZOHO_CRM_FUNCTION_EXECUTE_URL=<the Zoho CRM function execute URL>
RESEND_API_KEY=re_xxxxxxxx
# Optional. Defaults shown in .env.example.
LEAD_EMAIL_FROM=Growth Spark Co. Leads <leads@growthsparkco.com>
LEAD_NOTIFY_TO=cs@growthsparkco.com
```

Use the REST API execute URL from Zoho CRM → **Setup** → **Developer Space** → **Functions** → this site's function → **REST API**. Set that value as `ZOHO_CRM_FUNCTION_EXECUTE_URL`. Do not point it at a function from a different campaign.

Field mapping is in `src/lib/zoho.ts`. If your Deluge function expects different argument names, update `buildZohoLeadArguments()` to match.

There is no other email provider in this repo. Notifications use [Resend](https://resend.com). `RESEND_API_KEY` is required to send. If it is missing, the API logs a warning and skips the email. `LEAD_EMAIL_FROM` defaults to `Growth Spark Co. Leads <leads@growthsparkco.com>`. `LEAD_NOTIFY_TO` defaults to `cs@growthsparkco.com` and accepts a comma-separated list.

The from-address domain has to be verified in Resend (Domains → add `growthsparkco.com`, then the DNS records Resend shows: DKIM, SPF via TXT and MX or the newer CNAME records). Copy those records exactly. Until the domain is verified, Resend rejects mail from `@growthsparkco.com`. The form still returns success when Zoho accepts the lead. Reply-To is the applicant's email.

## Legal Pages

Privacy Policy, Terms & Conditions, and Disclaimer content is sourced from counsel-provided documents in `src/lib/legal-content.tsx`. **Have legal counsel review before launch.**

## Configuration

Update placeholders in `src/lib/constants.ts`:

- `SITE_PHONE`
- `SITE_EMAIL`

## Build

```bash
npm run build
npm start
```
