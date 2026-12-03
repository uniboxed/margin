# Connected Apps prototype

Connect Outlook, Teams, and Gmail in a local dashboard. Sign in with each provider and approve read access once. Close the service tabs, then use the dashboard's **Refresh data** button to fetch current data. You can reopen the dashboard in the same browser profile while the local process is running.

| Service | Data available |
| --- | --- |
| Outlook | Mail across the signed-in mailbox, with message previews and bodies. The primary calendar shows events from 30 days ago through 90 days ahead. |
| Teams | One-to-one and group chats for a work or school account. Optional channel threads and replies for directly joined teams. |
| Gmail | Mail across the signed-in account, including spam and trash, with message previews and bodies. |

The dashboard pages through results on demand. It displays bodies as text. Attachments, embedded media, and mail or chat actions are outside this prototype's read-only scope.

## Configure Microsoft

Use an app registration you or your organization controls.

1. Register an application in the Microsoft Entra admin center. For work and school accounts, select the applicable organizational account audience. For consumer Outlook.com, choose an audience that includes personal Microsoft accounts.
2. In **Authentication**, add the **Mobile and desktop applications** platform and select the `http://localhost` redirect. Enable **Allow public client flows**. Use the application (client) ID as `MARGIN_MICROSOFT_CLIENT_ID`. This registration uses the system browser and accepts the prototype's loopback port. [Microsoft desktop registration](https://learn.microsoft.com/en-us/entra/identity-platform/scenario-desktop-app-registration), [loopback redirect matching](https://learn.microsoft.com/en-us/entra/identity-platform/reply-url#localhost-exceptions)
3. Under **API permissions**, add the Microsoft Graph **Delegated** permissions `User.Read`, `Mail.Read`, `Calendars.Read`, and `Chat.Read` for the services you plan to use. The app also requests `offline_access` for renewal. Set `MARGIN_MICROSOFT_TENANT` to the directory (tenant) ID for a single-tenant registration. With no override, Outlook uses `common` and Teams uses `organizations`. Your organization's consent policy can require an administrator to approve the app. [Microsoft Graph permissions](https://learn.microsoft.com/en-us/graph/permissions-reference), [Microsoft app consent policies](https://learn.microsoft.com/en-us/entra/identity/enterprise-apps/manage-app-consent-policies)
4. To include Teams channels, add delegated `Team.ReadBasic.All`, `Channel.ReadBasic.All`, and `ChannelMessage.Read.All`, obtain administrator consent for `ChannelMessage.Read.All`, and set `MARGIN_TEAMS_CHANNELS=1` before starting. Teams chats are available with the smaller permission set above. [Channel message permissions](https://learn.microsoft.com/en-us/graph/api/channel-list-messages?view=graph-rest-1.0#permissions)

## Configure Google

1. In a Google Cloud project, enable the Gmail API and configure Google Auth Platform branding and audience. For an external app in Testing, add the Gmail account under **Test users**.
2. Add `https://www.googleapis.com/auth/gmail.readonly` under **Data Access**. Create an OAuth client with type **Desktop app**, then use its client ID and client secret as `MARGIN_GOOGLE_CLIENT_ID` and `MARGIN_GOOGLE_CLIENT_SECRET`. The desktop client's loopback redirect works with the local port. Gmail's read-only scope is restricted, and Google applies its verification and testing rules. For an external app in Testing, Google expires the refresh grant after seven days. [Google desktop OAuth](https://developers.google.com/identity/protocols/oauth2/native-app), [Gmail scopes](https://developers.google.com/workspace/gmail/api/auth/scopes), [Google refresh token lifetime](https://developers.google.com/identity/protocols/oauth2#expiration)

## Run locally

Use Node.js 24 or newer. Create a private environment file outside the repository, for example `~/.margin-connected-apps.env`. Include values only for the providers you are trying. The dashboard can start with any subset configured.

```dotenv
MARGIN_MICROSOFT_CLIENT_ID=<application-client-id>
MARGIN_GOOGLE_CLIENT_ID=<desktop-client-id>
MARGIN_GOOGLE_CLIENT_SECRET=<desktop-client-secret>
# Optional
# MARGIN_MICROSOFT_TENANT=<directory-tenant-id>
# MARGIN_TEAMS_CHANNELS=1
# MARGIN_CONNECTED_PORT=4317
```

From the repository root:

```sh
node --env-file="${HOME}/.margin-connected-apps.env" tools/connected-apps/server.mjs
```

Open [Connected Apps](http://127.0.0.1:4317). Use the printed address if you set a different port. Connect each service from the sidebar, browse its data, close the provider tabs, and click **Refresh data** in the dashboard.

Connections use OAuth authorization code with PKCE. The local process holds tokens in memory and calls Microsoft Graph and the Gmail API directly. It sends no account data to Margin or an AI service. Disconnect clears the local connection for that browser session. You can revoke provider consent in the provider's own account settings. Restarting the local process requires connecting again.

## Test

Run `npm ci` once to install the repository's test dependencies. Use the repository's existing Playwright Chromium installation.

```sh
node --test tools/connected-apps/prototype.test.mjs
```

These tests simulate provider sign-in and API responses. For a live check, use accounts authorized for the registrations above, open each connection, close its service tab, then refresh and open a mail message or chat in the dashboard.
