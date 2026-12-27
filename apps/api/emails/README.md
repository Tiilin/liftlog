# Email templates

Branded emails are stored as **Resend templates** and sent by alias from `src/mailer.ts`:

| Alias | File | Variables |
|---|---|---|
| `liftlog-code` | `code.html` / `.txt` | `CODE` (required), `USER_EMAIL_ADDRESS`, `EXPIRES_MINUTES` |
| `liftlog-magic-link` | `magic-link.html` / `.txt` | `SIGN_IN_URL` (required), `USER_EMAIL_ADDRESS`, `EXPIRES_MINUTES` |
| `liftlog-invite` | `invite.html` / `.txt` | `APP_URL`, `INVITEE_EMAIL` (required), `INVITER_NAME` |

These files are the source of truth. To change an email: edit `build.py`, run `python3 build.py` (writes the HTML/text and `*-preview.html` with sample values), then update the template in Resend (dashboard or API) and **publish** it. Variables use triple braces: `{{{NAME}}}`.

If a template send fails, the mailer falls back to a plain-text email so sign-in never breaks.
