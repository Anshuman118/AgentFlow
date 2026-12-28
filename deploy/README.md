# AgentFlow on Vercel and Supabase

Use a dedicated Supabase Free project and Vercel Hobby for a personal demo. The GitHub Pages demo stays independent. This starts an empty workspace. Existing reviews and provider keys stay on the original site.

## 1. Set up Supabase

1. Open [Supabase](https://supabase.com/dashboard) and select your project. In SQL Editor, run [schema.sql](schema.sql) once in a new query. Keep the agentflow schema private and out of the Data API.
2. Under Authentication, disable public signups for a private demo. In Users, add a user with your email and a new password and confirm your email. Use this account to sign into AgentFlow. A Supabase dashboard account alone cannot sign into the app.
3. Collect the project URL, publishable key and transaction pooler connection string from Connect and API Keys. Keep the database password private.

## 2. Deploy from GitHub

Open [Vercel import](https://vercel.com/new) or choose Add New → Project and import the existing Anshuman118/AgentFlow repository from GitHub. Use the repository root, Other framework, Node 24, and the defaults in vercel.json. Use a production domain such as agentflow-av.vercel.app if available.

Add these server environment variables in Vercel before deployment. Avoid exposing production secrets to preview builds or untrusted branches.

| Variable | Value |
|---|---|
| SUPABASE_URL | Project URL ending in .supabase.co |
| SUPABASE_PUBLISHABLE_KEY | Project publishable key |
| DATABASE_URL | Transaction pooler URI on port 6543 with the password placeholder replaced using a URL-encoded database password. Use the pooler hostname and omit query parameters. |
| VAULT_KEY | Output of the first command below. Save it securely. Replacing it breaks access to encrypted connections. |
| PUSH_SIGNER | Optional for push alerts. Use the single-line output from the second command. |

Run locally in Mac Terminal. Keep all output private.

```sh
openssl rand -base64 32
node -e "console.log(JSON.stringify(require('node:crypto').generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey.export({format:'jwk'})))"
```

Deploy, sign in, and choose Run demo. Sessions expire with the Supabase access token. Reload and sign in again when prompted. To add a reviewer, create another confirmed account on the same project. Revoke any MCP token before deleting its account.

## 3. Connect services

- Under Connections add your Gemini key and test a draft. Free usage depends on your Google project and model. Use sample data for testing.
- Gmail and Calendar require a Google OAuth web client and the relevant Google APIs enabled. Register the exact HTTPS callback shown in Connections ending in /api/google/callback. Add your Google account as a test user if needed. Enter the client details in Connections or set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Vercel and redeploy.
- Under Account & MCP, create a token. Configure your agent for the displayed HTTPS /mcp endpoint with an Authorization header using Bearer followed by a space and the token. This token can run due schedules. Keep it private. Rotating or revoking it invalidates the previous token.
- Schedules run when polled. No always-on worker or paid cron service is provisioned.

## Local checks

Use Node 24. The tests use temporary databases and simulated provider responses. They require no live accounts.

```sh
npm ci
npm run build
npm test
cd cloud
npm install --ignore-scripts
node verify.mjs
node verify.mjs --postgres
```
