# Infrastructure

- Services and database hosted on [Render](https://render.com/), defined via [render.yaml](../render.yaml)
- Email Service via [Resend](https://resend.com/)
- Uptime monitoring via [UptimeRobot](https://uptimerobot.com/)

## URLs

- Frontend: <https://cardcase.app>
- Backend: <https://api.cardcase.app>

DNS is managed via [Cloudflare](https://www.cloudflare.com/).

## Scheduled jobs

Scheduled jobs run from GitHub Actions, since cron jobs cost extra on Render's free plan.

- [Expiry reminders](../.github/workflows/expiry-reminders.yml) runs every hour (or manually from the Actions tab) and calls `POST /v1/expiry-reminders/run`, which sends due expiry reminder emails and returns the sent and failed counts. The run fails if any email fails to send, after 3 retries 30 seconds apart.
- The endpoint requires `Authorization: Bearer <CRON_SECRET>` and rejects every request when `CRON_SECRET` is unset.
- `CRON_SECRET` must be set to the same value in Render (`cardcase-backend` env var) and in GitHub (Actions secret).
