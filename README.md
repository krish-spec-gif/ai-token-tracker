# AI Token Tracker

A private, installable phone web app that shows Krish's AI usage and limits. The site is public; the usage numbers are not. They live in `data.enc.json` as AES-256-GCM ciphertext and are decrypted only in the browser after you enter a passcode.

## Open on your phone

1. Open the live site: https://krish-spec-gif.github.io/ai-token-tracker/
2. Enter the passcode once. This device remembers it until you tap **Lock**.
3. On iPhone Safari: tap the Share button, then **Add to Home Screen**. The app opens full screen like a normal app.

## Privacy

- No logins, API keys, or plaintext usage data are stored in this repository.
- `data.enc.json` is encrypted. Without the passcode it is unreadable.
- After unlock, decrypted data is stored only in this device's localStorage. **Lock** forgets the passcode and the decrypted copy.

## Updating the numbers

Hourly refresh is done off-repo by a script that encrypts a plaintext JSON file and pushes only `data.enc.json`. See `/home/box/agent-data/tracker/README.md` on the operator box.
