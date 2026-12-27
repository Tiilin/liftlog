LOGO = "https://liftlog.lindb.se/apple-touch-icon.png"
FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif"

def shell(preheader, body):
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<meta name="color-scheme" content="light">
<title>Liftlog</title>
</head>
<body style="margin:0;padding:0;background-color:#eef0f3;">
<div style="display:none;max-height:0;overflow:hidden;font-size:1px;line-height:1px;color:#eef0f3;">{preheader}</div>
<table width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#eef0f3" style="background-color:#eef0f3;">
<tr><td align="center" style="padding-top:32px;padding-bottom:32px;padding-left:12px;padding-right:12px;">
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;">
<tr><td bgcolor="#0f1115" style="background-color:#0f1115;border-top-left-radius:16px;border-top-right-radius:16px;padding-top:22px;padding-bottom:22px;padding-left:28px;padding-right:28px;">
<table cellpadding="0" cellspacing="0" border="0"><tr>
<td style="padding-right:12px;"><img src="{LOGO}" width="36" height="36" alt="Liftlog" border="0" style="display:block;border-radius:9px;"></td>
<td style="font-family:{FONT};font-size:20px;line-height:24px;font-weight:700;color:#ffffff;">Liftlog</td>
</tr></table>
</td></tr>
<tr><td bgcolor="#ffffff" style="background-color:#ffffff;border-bottom-left-radius:16px;border-bottom-right-radius:16px;padding-top:32px;padding-bottom:32px;padding-left:28px;padding-right:28px;">
{body}
</td></tr>
<tr><td align="center" style="padding-top:20px;font-family:{FONT};font-size:12px;line-height:18px;color:#8b93a1;">Liftlog · a workout tracker for friends</td></tr>
</table>
</td></tr>
</table>
</body>
</html>"""

def h1(t): return f'<h1 style="margin:0;font-family:{FONT};font-size:24px;line-height:30px;font-weight:700;color:#0f1115;">{t}</h1>'
def p(t, color="#3a414d", size=16, top=14): return f'<p style="margin:0;padding-top:{top}px;font-family:{FONT};font-size:{size}px;line-height:{int(size*1.55)}px;color:{color};">{t}</p>'
def button(label, href):
    return f"""<table cellpadding="0" cellspacing="0" border="0" style="margin-top:26px;"><tr>
<td bgcolor="#2563eb" style="background-color:#2563eb;border-radius:12px;">
<a href="{href}" target="_blank" style="display:inline-block;padding-top:15px;padding-bottom:15px;padding-left:28px;padding-right:28px;font-family:{FONT};font-size:16px;line-height:20px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px;">{label}</a>
</td></tr></table>"""
def code_box(t):
    return f"""<table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:24px;"><tr>
<td align="center" bgcolor="#eef0f3" style="background-color:#eef0f3;border-radius:12px;padding-top:18px;padding-bottom:18px;font-family:{FONT};font-size:34px;line-height:40px;font-weight:700;letter-spacing:8px;color:#0f1115;">{t}</td>
</tr></table>"""
def fallback(href):
    return p(f'Button not working? Copy this link into your browser:<br><a href="{href}" style="color:#2563eb;text-decoration:underline;word-break:break-all;">{href}</a>', color="#6b7280", size=13, top=26)

def steps(items):
    rows = "".join(f"""<tr>
<td valign="top" style="padding-top:12px;padding-right:12px;"><table cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="#e8efff" style="background-color:#e8efff;border-radius:12px;width:24px;height:24px;font-family:{FONT};font-size:13px;line-height:24px;font-weight:700;color:#2563eb;">{i}</td></tr></table></td>
<td valign="top" style="padding-top:14px;font-family:{FONT};font-size:15px;line-height:22px;color:#3a414d;">{t}</td>
</tr>""" for i, t in enumerate(items, 1))
    return f'<table cellpadding="0" cellspacing="0" border="0" style="margin-top:10px;">{rows}</table>'

code = shell(
    "Your Liftlog code. It works for {{{EXPIRES_MINUTES}}} minutes.",
    h1("Your Liftlog code")
    + p("Enter it in the app to continue as <strong style=\"color:#0f1115;\">{{{USER_EMAIL_ADDRESS}}}</strong>.")
    + code_box("{{{CODE}}}")
    + p("The code works once, for {{{EXPIRES_MINUTES}}} minutes.", color="#6b7280", size=14, top=20)
    + p("Didn't ask for it? Ignore this email, and don't share the code with anyone.", color="#8b93a1", size=13, top=20),
)
code_text = """Your Liftlog code is {{{CODE}}}

Enter it in the app to continue as {{{USER_EMAIL_ADDRESS}}}.
It works once, for {{{EXPIRES_MINUTES}}} minutes.

Didn't ask for it? Ignore this email, and don't share the code with anyone."""

magic = shell(
    "Your Liftlog sign-in link. It expires in {{{EXPIRES_MINUTES}}} minutes.",
    h1("Sign in to Liftlog")
    + p("Tap the button to sign in as <strong style=\"color:#0f1115;\">{{{USER_EMAIL_ADDRESS}}}</strong>. The link works once and expires in {{{EXPIRES_MINUTES}}} minutes.")
    + button("Sign in to Liftlog", "{{{SIGN_IN_URL}}}")
    + p("Tip: once you're in, set up Face ID under Profile and you won't need these emails again.", color="#6b7280", size=14, top=26)
    + fallback("{{{SIGN_IN_URL}}}")
    + p("Didn't ask to sign in? You can safely ignore this email.", color="#8b93a1", size=13, top=20),
)
magic_text = """Sign in to Liftlog

Open this link to sign in as {{{USER_EMAIL_ADDRESS}}}:
{{{SIGN_IN_URL}}}

The link works once and expires in {{{EXPIRES_MINUTES}}} minutes.
Didn't ask to sign in? You can safely ignore this email."""

invite = shell(
    "{{{INVITER_NAME}}} invited you to track your workouts with Liftlog.",
    h1("You're invited to Liftlog")
    + p("<strong style=\"color:#0f1115;\">{{{INVITER_NAME}}}</strong> invited you to Liftlog, a simple workout tracker: log your sets, follow your progress and run routines with heavy and light days.")
    + p("Getting started takes a minute:", top=20)
    + steps([
        "Open Liftlog on your phone.",
        "Share → <em>Add to Home Screen</em>, then open it from there.",
        "Enter <strong style=\"color:#0f1115;\">{{{INVITEE_EMAIL}}}</strong> and tap <em>Email me a code</em>.",
    ])
    + button("Open Liftlog", "{{{APP_URL}}}")
    + fallback("{{{APP_URL}}}")
    + p("Weren't expecting this? You can safely ignore this email.", color="#8b93a1", size=13, top=20),
)
invite_text = """You're invited to Liftlog

{{{INVITER_NAME}}} invited you to Liftlog, a simple workout tracker.

1. Open {{{APP_URL}}} on your phone.
2. Share -> Add to Home Screen, then open it from there.
3. Enter {{{INVITEE_EMAIL}}} and tap "Email me a code".

Weren't expecting this? You can safely ignore this email."""

for name, html, txt in [("code", code, code_text), ("magic", magic, magic_text), ("invite", invite, invite_text)]:
    open(f"{ {"magic": "magic-link"}.get(name, name)}.html", "w").write(html)
    open(f"{ {"magic": "magic-link"}.get(name, name)}.txt", "w").write(txt)
    sample = (html.replace("{{{SIGN_IN_URL}}}", "https://liftlog.lindb.se/api/auth/magic-link/verify?token=abc123")
        .replace("{{{CODE}}}", "482913").replace("{{{USER_EMAIL_ADDRESS}}}", "tim@example.com").replace("{{{EXPIRES_MINUTES}}}", "15")
        .replace("{{{INVITER_NAME}}}", "Timothy").replace("{{{APP_URL}}}", "https://liftlog.lindb.se").replace("{{{INVITEE_EMAIL}}}", "anna@example.com"))
    open(f"{name}-preview.html", "w").write(sample)
print(len(code), len(magic), len(invite))
