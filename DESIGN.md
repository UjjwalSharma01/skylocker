# SkyLocker DESIGN.md

Reference for mood and layout: concatapp.com. Use the style, never its logo, images, text or code.
This replaces the earlier light "locker" colour plan.

## Rules
- UI only. No changes to API, auth, encryption or web/src/telegram/.
- Packages allowed: gsap, @gsap/react, lenis, @fontsource/bricolage-grotesque, @fontsource/inter. No CDNs.
- All images and gradients are our own (CSS gradients + a small inline SVG grain).

## Tokens
- Page #0B0B0B, panel #161616, border #2A2A2A, text #F2F2F2, muted #9A9A9A
- Sky blue #0A66F5, lavender #CFC6FF, pink #FF7DA8, orange #FF8A2A, cream #FFD59A
- Danger #FF5C5C, warning #FFB020
- Headings: Bricolage Grotesque 600, tracking -0.04em, hero clamp(48px, 9vw, 132px)
- Body: Inter 400/500, 16px
- Radius: hero/footer 40px, cards 24px, buttons 14px

## Landing page (NEW, route "/", signed-out visitors)
1. Floating pill nav: logo, How it works, Security, GitHub (only once the repo is public), Sign in.
2. Hero, rounded gradient panel (blue to pink to orange):
   H1 "Your files. In your locker."
   Sub "Upload, preview and share files, stored on Telegram."
   Buttons "Open your locker" (login), "See how it works".
   Below: a screenshot of our own Drive with dummy files, in a window frame.
3. "Two ways to store": two large gradient cards.
   - SkyLocker Cloud: "Invite-only. Share links with passwords and limits."
   - Your own Telegram: "Files go to your Saved Messages, straight from your browser."
4. "Drop it. Keep it. Share it." with three rows of gradient bricks and four-point stars.
5. "How your files are protected": plain facts.
   - Cloud files are encrypted before they reach Telegram. The server holds the key, so the site owner can access them.
   - Own Telegram mode has an optional Vault: encrypted in your browser with your passphrase. Forget it and the files cannot be opened.
6. Closing card "Open your locker".
7. Blue footer: links, "Uses the Telegram API. Not affiliated with Telegram.", giant "SkyLocker" wordmark.

Never write "unlimited", "zero knowledge" for Cloud, or any speed claim.

## Motion (GSAP, heavy on landing)
- Hero: headline reveals line by line (SplitText), buttons follow, screenshot rises.
- Scroll (ScrollTrigger): screenshot tilts flat; two cards pin and stack; brick rows slide in opposite directions; footer wordmark rises letter by letter.
- Gradients drift slowly. Cards follow the pointer slightly. Buttons are magnetic.
- Use useGSAP() with a scope so everything cleans up. Animate transform and opacity only.

## Lenis (smooth scrolling)
- Landing page only. Drive it from gsap.ticker and call ScrollTrigger.update on scroll.
- Destroy it on leaving the page. Never use it in Drive, Admin or modals.

## Inside the app (calm and fast)
Same colours and fonts. Motion only on actions: panel open (0.25s), file added or removed,
upload finished. No scroll effects, no magnetic buttons.
- Drive: sidebar (folders, Trash, storage), top bar (search, Upload), grid/list, progress dock at bottom.
- Row actions: Preview, Download, then a "more" menu (Share, Rename, Move, Trash).
- Login: one centred card with a Cloud / Own Telegram switch.
- Share page: file name, size, one big Download button; "Report this file" small underneath.
- Admin: dense tables, no animation.

## Copy changes
| Now | Use |
|---|---|
| Option 1: SkyLocker Cloud | SkyLocker Cloud |
| Option 2: Your Own Telegram (Saved Messages) | Your own Telegram |
| Loading SkyLocker... | Opening your locker |
| Zero server involvement: | Straight from your browser to Telegram |
| Report abuse (disables link immediately) | Report this file |
| tagged #skylocker (in headings) | remove |
| End-to-end encryption (AES-256-GCM) | Vault (encrypt with your passphrase) |

Keep the privacy notice and the affiliation line.

## Quality bar
- prefers-reduced-motion: no Lenis, no scroll animation, everything visible.
- Phones: no pinning, lighter effects, no sideways scroll.
- Visible keyboard focus, readable contrast on gradients.
- Landing code lazy-loaded so the drive stays light.

## Build order (wait for approval after each; run build)
1. Tokens and fonts  2. Landing, static  3. Landing motion + Lenis
4. Login  5. Drive (split Drive.tsx)  6. Share page  7. Admin
