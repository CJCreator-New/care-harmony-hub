# Load tests

k6 scripts, run by hand against a test deployment. Never point them at production. Install k6
first: https://k6.io/docs/get-started/installation/

| Script                         | What it does                                         | Settings (`--env`)                                                 |
| ------------------------------ | ---------------------------------------------------- | ------------------------------------------------------------------ |
| `load-test.js`                 | Up to 500 people open the pages and the health check | `BASE_URL`, `HEALTH_URL`, `REALTIME_URL` (optional)                |
| `auth-flow.k6.js`              | 50 people sign in for 5 minutes                      | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `TEST_EMAIL`, `TEST_PASSWORD` |
| `realtime-subscriptions.k6.js` | 150 people listen for live updates                   | `REALTIME_URL`                                                     |

```bash
npm run test:load -- --env BASE_URL=<app address> --env HEALTH_URL=<health-check function address>
```
